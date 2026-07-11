from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc
from typing import List
from datetime import datetime, timezone, timedelta
from backend.app.core.database import get_db
from backend.app.core.redis_client import redis_client
from backend.app.core.security import get_current_user
from backend.app.models.user import User
from backend.app.models.worker import Worker
from backend.app.models.job import Job, JobExecution
from backend.app.schemas.worker import WorkerRegister, WorkerHeartbeat, WorkerOut

router = APIRouter(prefix="/workers", tags=["Workers"])

@router.post("/register", response_model=WorkerOut)
def register_worker(
    worker_in: WorkerRegister,
    db: Session = Depends(get_db)
):
    """Registers a worker daemon instance, receiving hostname configs."""
    existing = db.query(Worker).filter(Worker.id == worker_in.id).first()
    if existing:
        existing.status = "active"
        existing.max_concurrency = worker_in.max_concurrency
        existing.last_heartbeat_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(existing)
        return existing
        
    worker = Worker(
        id=worker_in.id,
        status="active",
        max_concurrency=worker_in.max_concurrency,
        current_concurrency=0,
        last_heartbeat_at=datetime.now(timezone.utc),
        registered_at=datetime.now(timezone.utc)
    )
    db.add(worker)
    db.commit()
    db.refresh(worker)
    return worker

@router.post("/{worker_id}/heartbeat", response_model=WorkerOut)
def update_heartbeat(
    worker_id: str,
    hb_in: WorkerHeartbeat,
    db: Session = Depends(get_db)
):
    """Heartbeat endpoint for worker daemons to send updates."""
    worker = db.query(Worker).filter(Worker.id == worker_id).first()
    if not worker:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Worker not registered."
        )
        
    worker.last_heartbeat_at = datetime.now(timezone.utc)
    worker.status = "active"
    worker.current_concurrency = hb_in.current_concurrency
    db.commit()
    db.refresh(worker)
    return worker

@router.get("/", response_model=List[WorkerOut])
def list_workers(
    page: int = 1,
    limit: int = 20,
    sort_by: str = "id",
    order: str = "asc",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all registered worker daemons (paginated, sorted)."""
    query = db.query(Worker)
    
    if hasattr(Worker, sort_by):
        sort_attr = getattr(Worker, sort_by)
        query = query.order_by(desc(sort_attr) if order == "desc" else asc(sort_attr))
    else:
        query = query.order_by(asc(Worker.id))
        
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()

@router.post("/reap", status_code=status.HTTP_200_OK)
def reap_dead_workers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Manually check for workers with no heartbeat in the last 30 seconds.
    Marks them 'offline' and transitions their active 'running' jobs back to 'queued'.
    """
    dead_threshold = datetime.now(timezone.utc) - timedelta(seconds=30)
    
    # Locate all active/shutting_down workers with stale heartbeats
    dead_workers = db.query(Worker).filter(
        Worker.status.in_(["active", "shutting_down"]),
        Worker.last_heartbeat_at < dead_threshold
    ).all()
    
    reaped_count = 0
    rescheduled_jobs = 0
    
    for worker in dead_workers:
        worker.status = "offline"
        
        # Locate executions currently running on this worker
        running_executions = db.query(JobExecution).filter(
            JobExecution.worker_id == worker.id,
            JobExecution.status == "running"
        ).all()
        
        for execution in running_executions:
            execution.status = "failed"
            execution.finished_at = datetime.now(timezone.utc)
            execution.error_message = "Worker process terminated abruptly (heartbeat lost)."
            
            # Re-queue job
            job = db.query(Job).filter(Job.id == execution.job_id).first()
            if job and job.status == "running":
                job.status = "queued"
                # Push back to active queue in Redis
                active_key = f"queue:active:{str(job.queue_id)}"
                redis_client.lpush(active_key, str(job.id))
                rescheduled_jobs += 1
                
        reaped_count += 1
        
    db.commit()
    return {
        "status": "success",
        "reaped_workers_count": reaped_count,
        "rescheduled_jobs_count": rescheduled_jobs
    }
