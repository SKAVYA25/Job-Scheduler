import logging
import traceback
import sys
import uuid
import concurrent.futures
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from backend.app.core.database import SessionLocal
from backend.app.core.redis_client import redis_client
from backend.app.models.job import Job, JobExecution, JobLog, Batch
from backend.app.models.queue import Queue, RetryPolicy
from backend.app.worker.tasks import TASK_REGISTRY

logger = logging.getLogger(__name__)

def log_to_db(db: Session, execution_id: uuid.UUID, level: str, message: str):
    """Utility to write a log line for a job execution to the database."""
    log_entry = JobLog(
        job_execution_id=execution_id,
        log_level=level,
        message=message,
        timestamp=datetime.now(timezone.utc)
    )
    db.add(log_entry)
    db.commit()

def calculate_backoff(policy: RetryPolicy, attempt: int) -> int:
    """Calculate delay seconds for the next retry attempt based on the queue's retry policy."""
    if not policy:
        return 5  # Default fallback
        
    strategy = policy.strategy.lower()
    base = policy.base_delay_seconds
    factor = policy.backoff_factor
    
    if strategy == "linear":
        return base * attempt
    elif strategy == "exponential":
        return int(base * (factor ** (attempt - 1)))
    else:  # fixed
        return base

def handle_batch_completion(db: Session, batch_id: uuid.UUID):
    """Updates batch metrics and transitions status once all child jobs are terminal."""
    if not batch_id:
        return
        
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        return
        
    # Query statuses of all child jobs
    child_jobs = db.query(Job).filter(Job.batch_id == batch_id).all()
    
    total = len(child_jobs)
    completed = sum(1 for j in child_jobs if j.status == "completed")
    failed = sum(1 for j in child_jobs if j.status in ("failed", "dlq"))
    
    batch.total_jobs = total
    batch.completed_jobs = completed
    batch.failed_jobs = failed
    
    if completed + failed >= total:
        if failed > 0:
            batch.status = "failed"
        else:
            batch.status = "completed"
    else:
        batch.status = "processing"
        
    db.commit()

def run_job_execution(job_id_str: str, worker_id: str):
    """
    Main job executor runner. Runs the job, logs the outputs, 
    calculates retry strategies, and updates state in PostgreSQL/Redis.
    """
    db = SessionLocal()
    job_id = uuid.UUID(job_id_str)
    
    # 1. Fetch job details
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        logger.error(f"Job {job_id} not found in database. Aborting.")
        db.close()
        return

    queue = db.query(Queue).filter(Queue.id == job.queue_id).first()
    if not queue:
        logger.error(f"Queue {job.queue_id} associated with Job {job_id} not found. Aborting.")
        db.close()
        return

    policy = None
    if queue.retry_policy_id:
        policy = db.query(RetryPolicy).filter(RetryPolicy.id == queue.retry_policy_id).first()

    # Calculate current attempt number
    past_attempts = db.query(JobExecution).filter(JobExecution.job_id == job_id).count()
    attempt = past_attempts + 1

    # 2. Initialize JobExecution entry
    execution = JobExecution(
        id=uuid.uuid4(),
        job_id=job_id,
        worker_id=worker_id,
        attempt_number=attempt,
        status="running",
        started_at=datetime.now(timezone.utc)
    )
    db.add(execution)
    
    # Update Job status
    job.status = "running"
    db.commit()

    exec_id = execution.id
    log_to_db(db, exec_id, "INFO", f"Job Execution started on worker node: {worker_id} (Attempt {attempt})")
    
    # 3. Locate task code
    task_name = job.payload.get("task_name")
    task_func = TASK_REGISTRY.get(task_name)
    
    if not task_func:
        error_msg = f"Task name '{task_name}' is not registered in worker's TASK_REGISTRY."
        log_to_db(db, exec_id, "ERROR", error_msg)
        
        execution.status = "failed"
        execution.finished_at = datetime.now(timezone.utc)
        execution.error_message = error_msg
        
        job.status = "dlq"  # Move straight to DLQ for configuration errors
        db.commit()
        
        handle_batch_completion(db, job.batch_id)
        # Decrement Redis concurrency counter
        redis_client.decr(f"queue:concurrency:{str(job.queue_id)}")
        db.close()
        return

    # 4. Execute function within timeout limits
    timeout = job.timeout_seconds or 3600
    log_to_db(db, exec_id, "INFO", f"Running task '{task_name}' with a timeout constraint of {timeout}s.")
    
    # Define execution lambda with logs helper
    def exec_lambda():
        return task_func(job.payload, lambda level, msg: log_to_db(db, exec_id, level, msg))

    success = False
    error_msg = None
    tb_str = None
    exec_status = "completed"

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(exec_lambda)
        try:
            # Block waiting for output, enforcing timeout
            result = future.result(timeout=timeout)
            log_to_db(db, exec_id, "INFO", f"Task succeeded with output: {result}")
            success = True
        except concurrent.futures.TimeoutError:
            error_msg = f"Task execution exceeded timeout limit of {timeout} seconds."
            exec_status = "timeout"
            log_to_db(db, exec_id, "ERROR", error_msg)
        except Exception as e:
            error_msg = str(e)
            exec_status = "failed"
            tb_str = "".join(traceback.format_exception(*sys.exc_info()))
            log_to_db(db, exec_id, "ERROR", f"Task crashed with exception: {error_msg}")
            log_to_db(db, exec_id, "ERROR", f"Traceback:\n{tb_str}")

    # 5. Finalize states based on success or failure
    execution.finished_at = datetime.now(timezone.utc)
    execution.status = exec_status
    execution.error_message = error_msg
    execution.traceback = tb_str

    if success:
        job.status = "completed"
        db.commit()
        
        # Check if recurring cron job. If yes, schedule next run
        if job.type == "recurring" and job.cron_expression:
            try:
                next_run = get_next_cron_execution(job.cron_expression)
                # Create a new job instance for the next scheduled occurrence
                from backend.app.services.scheduler_service import schedule_delayed_job
                new_job = Job(
                    queue_id=job.queue_id,
                    type="recurring",
                    status="scheduled",
                    payload=job.payload,
                    cron_expression=job.cron_expression,
                    timeout_seconds=job.timeout_seconds,
                    created_by=job.created_by
                )
                db.add(new_job)
                db.commit()
                schedule_delayed_job(db, new_job, next_run)
                log_to_db(db, exec_id, "INFO", f"Scheduled next recurring run for job in project at {next_run}.")
            except Exception as cron_err:
                log_to_db(db, exec_id, "ERROR", f"Failed to compute next cron run: {str(cron_err)}")
    else:
        # Evaluate retry policies
        max_retries = policy.max_retries if policy else 3
        if attempt < max_retries:
            delay = calculate_backoff(policy, attempt)
            execute_at = datetime.now(timezone.utc) + timedelta(seconds=delay)
            
            job.status = "scheduled"
            job.execute_at = execute_at
            db.commit()
            
            # Put back into Redis delayed sorted set
            redis_client.zadd("queue:delayed", {str(job.id): execute_at.timestamp()})
            log_to_db(db, exec_id, "WARNING", f"Job failed. Retrying (Attempt {attempt}/{max_retries}) in {delay}s at {execute_at}.")
        else:
            job.status = "dlq"
            db.commit()
            log_to_db(db, exec_id, "ERROR", f"Job failed and exhausted all {max_retries} retries. Moved to Dead Letter Queue (DLQ).")

    # Update parent batch metrics
    if job.batch_id:
        handle_batch_completion(db, job.batch_id)

    # Decrement active concurrency count in Redis
    redis_client.decr(f"queue:concurrency:{str(job.queue_id)}")
    db.close()
