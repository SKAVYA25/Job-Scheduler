from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.core.redis_client import redis_client
from backend.app.models.user import User
from backend.app.models.queue import Queue
from backend.app.models.project import Project
from backend.app.models.job import Job, Batch, JobExecution, JobLog
from backend.app.schemas.job import JobCreate, JobOut, JobExecutionOut, JobLogOut, BatchOut
from backend.app.services.scheduler_service import (
    enqueue_immediate_job,
    schedule_delayed_job,
    get_next_cron_execution
)

router = APIRouter(prefix="/jobs", tags=["Jobs"])

@router.post("/", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_job(
    job_in: JobCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Submit a new job (Immediate, Delayed, Scheduled, Recurring, or Batch)."""
    queue = db.query(Queue).join(Project).filter(
        Queue.id == job_in.queue_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not queue:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target queue not found or access denied."
        )

    if job_in.type == "batch":
        if not job_in.jobs:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Batch job submissions require a list of child jobs in 'jobs' parameter."
            )
            
        batch = Batch(
            status="pending",
            total_jobs=len(job_in.jobs),
            completed_jobs=0,
            failed_jobs=0
        )
        db.add(batch)
        db.commit()
        db.refresh(batch)

        first_job = None
        for item in job_in.jobs:
            child_job = Job(
                queue_id=job_in.queue_id,
                batch_id=batch.id,
                type="immediate",
                status="queued",
                payload=item.payload,
                timeout_seconds=item.timeout_seconds or 3600,
                created_by=current_user.id
            )
            db.add(child_job)
            db.commit()
            db.refresh(child_job)
            
            if not first_job:
                first_job = child_job
            enqueue_immediate_job(db, child_job)

        batch.status = "processing"
        db.commit()
        return first_job

    job = Job(
        queue_id=job_in.queue_id,
        type=job_in.type,
        payload=job_in.payload or {},
        timeout_seconds=job_in.timeout_seconds or 3600,
        created_by=current_user.id
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    if job_in.type == "immediate":
        enqueue_immediate_job(db, job)
        
    elif job_in.type == "delayed":
        if not job_in.delay_seconds:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Delayed jobs require 'delay_seconds' parameter."
            )
        exec_at = datetime.now(timezone.utc) + timedelta(seconds=job_in.delay_seconds)
        schedule_delayed_job(db, job, exec_at)
        
    elif job_in.type == "scheduled":
        if not job_in.execute_at:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Scheduled jobs require 'execute_at' timestamp parameter."
            )
        schedule_delayed_job(db, job, job_in.execute_at)
        
    elif job_in.type == "recurring":
        if not job_in.cron_expression:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Recurring jobs require a valid 'cron_expression'."
            )
        try:
            exec_at = get_next_cron_execution(job_in.cron_expression)
            job.cron_expression = job_in.cron_expression
            db.commit()
            schedule_delayed_job(db, job, exec_at)
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid cron expression: {str(e)}"
            )

    return job

@router.get("/", response_model=List[JobOut])
def list_jobs(
    queue_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    status: Optional[str] = None,
    type: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
    sort_by: str = "created_at",
    order: str = "desc",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List and search jobs with pagination, sorting, and multi-field filters."""
    query = db.query(Job).join(Queue).join(Project).filter(Project.owner_id == current_user.id)
    
    if queue_id:
        query = query.filter(Job.queue_id == queue_id)
    if batch_id:
        query = query.filter(Job.batch_id == batch_id)
    if status:
        query = query.filter(Job.status == status)
    if type:
        query = query.filter(Job.type == type)
        
    if hasattr(Job, sort_by):
        sort_attr = getattr(Job, sort_by)
        query = query.order_by(desc(sort_attr) if order == "desc" else asc(sort_attr))
    else:
        query = query.order_by(desc(Job.created_at))
        
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()

@router.get("/dlq", response_model=List[JobOut])
def list_dlq_jobs(
    page: int = 1,
    limit: int = 20,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve all jobs placed in the Dead Letter Queue (DLQ) state."""
    query = db.query(Job).join(Queue).join(Project).filter(
        Project.owner_id == current_user.id,
        Job.status == "dlq"
    ).order_by(desc(Job.updated_at))
    
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()

@router.get("/{job_id}", response_model=JobOut)
def read_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Fetch details of a specific job."""
    job = db.query(Job).join(Queue).join(Project).filter(
        Job.id == job_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or access denied."
        )
    return job

@router.post("/{job_id}/cancel", response_model=JobOut)
def cancel_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Cancel a queued or scheduled job."""
    job = db.query(Job).join(Queue).join(Project).filter(
        Job.id == job_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or access denied."
        )

    if job.status == "running":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Running jobs cannot be terminated instantly."
        )
    if job.status in ("completed", "cancelled", "dlq"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel job in state: {job.status}"
        )

    old_status = job.status
    job.status = "cancelled"
    db.commit()

    if old_status == "queued":
        redis_client.lrem(f"queue:active:{str(job.queue_id)}", 0, str(job.id))
    elif old_status == "scheduled":
        redis_client.zrem("queue:delayed", str(job.id))

    return job

@router.post("/{job_id}/retry", response_model=JobOut)
def retry_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Manually retry a failed or DLQ job immediately."""
    job = db.query(Job).join(Queue).join(Project).filter(
        Job.id == job_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or access denied."
        )

    if job.status not in ("failed", "dlq", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only failed, cancelled, or DLQ jobs can be retried."
        )

    enqueue_immediate_job(db, job)
    return job

@router.get("/{job_id}/executions", response_model=List[JobExecutionOut])
def read_job_executions(
    job_id: str,
    page: int = 1,
    limit: int = 20,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve all execution runs and attempt history logs for a specific job."""
    job = db.query(Job).join(Queue).join(Project).filter(
        Job.id == job_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or access denied."
        )
        
    query = db.query(JobExecution).filter(
        JobExecution.job_id == job_id
    ).order_by(desc(JobExecution.started_at))
    
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()

@router.get("/executions/{execution_id}/logs", response_model=List[JobLogOut])
def read_execution_logs(
    execution_id: str,
    page: int = 1,
    limit: int = 100,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve detailed terminal output logs for an execution attempt."""
    execution = db.query(JobExecution).join(Job).join(Queue).join(Project).filter(
        JobExecution.id == execution_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not execution:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Execution run logs not found or access denied."
        )
        
    query = db.query(JobLog).filter(
        JobLog.job_execution_id == execution_id
    ).order_by(asc(JobLog.timestamp))
    
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()
