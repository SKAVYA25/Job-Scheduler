import logging
import json
from datetime import datetime, timezone
from croniter import croniter
from sqlalchemy.orm import Session
from backend.app.core.redis_client import redis_client, dispatch_script
from backend.app.models.job import Job

logger = logging.getLogger(__name__)

def get_next_cron_execution(cron_expr: str, start_time: datetime = None) -> datetime:
    """Calculate the next execution timestamp based on a cron expression."""
    if not start_time:
        start_time = datetime.now(timezone.utc)
    # Ensure start_time is naive for croniter if timezone is not handled, 
    # but croniter supports timezone-aware datetime if passed.
    iter = croniter(cron_expr, start_time)
    return iter.get_next(datetime)

def enqueue_immediate_job(db: Session, job: Job):
    """Enqueues an immediate job into the active Redis list and marks it queued in SQL."""
    job.status = "queued"
    job.execute_at = datetime.now(timezone.utc)
    db.commit()
    
    redis_key = f"queue:active:{str(job.queue_id)}"
    redis_client.lpush(redis_key, str(job.id))
    logger.info(f"Enqueued immediate job {job.id} to Redis key {redis_key}")

def schedule_delayed_job(db: Session, job: Job, execute_at: datetime):
    """Schedules a delayed job in the Redis sorted set and marks it scheduled in SQL."""
    job.status = "scheduled"
    job.execute_at = execute_at
    db.commit()
    
    score = execute_at.timestamp()
    redis_client.zadd("queue:delayed", {str(job.id): score})
    logger.info(f"Scheduled delayed job {job.id} to run at {execute_at} (score: {score})")

def dispatch_expired_jobs(db: Session):
    """
    Polls the 'queue:delayed' sorted set for expired jobs, 
    moves them atomically to their active queues, and updates their DB state to 'queued'.
    """
    now_score = datetime.now(timezone.utc).timestamp()
    
    # Retrieve all job IDs that are due (score <= now_score)
    expired_jobs = redis_client.zrangebyscore("queue:delayed", "-inf", now_score)
    if not expired_jobs:
        return
        
    for job_id_str in expired_jobs:
        # Fetch the job from the DB to determine its queue
        job = db.query(Job).filter(Job.id == job_id_str).first()
        if not job:
            # Clean up orphaned Redis keys
            redis_client.zrem("queue:delayed", job_id_str)
            continue
            
        if job.status == "cancelled":
            redis_client.zrem("queue:delayed", job_id_str)
            continue
            
        active_key = f"queue:active:{str(job.queue_id)}"
        
        # Atomically remove from delayed and push to active list
        dispatched = dispatch_script(
            keys=["queue:delayed", active_key],
            args=[job_id_str]
        )
        
        if dispatched:
            # Update database status to queued
            job.status = "queued"
            db.commit()
            logger.info(f"Dispatched delayed job {job.id} to active queue list {active_key}")
