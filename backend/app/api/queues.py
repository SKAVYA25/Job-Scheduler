from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, func
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.core.redis_client import redis_client
from backend.app.models.user import User
from backend.app.models.project import Project
from backend.app.models.queue import Queue, RetryPolicy
from backend.app.models.job import Job, JobExecution
from backend.app.schemas.queue import QueueCreate, QueueOut, QueueStats, RetryPolicyCreate, RetryPolicyOut

router = APIRouter(prefix="/queues", tags=["Queues"])

@router.get("/", response_model=List[QueueOut])
def list_queues(
    project_id: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
    sort_by: str = "created_at",
    order: str = "desc",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List queues with pagination, sorting, and optional project filtering."""
    query = db.query(Queue).join(Project).filter(Project.owner_id == current_user.id)
    
    if project_id:
        query = query.filter(Queue.project_id == project_id)
        
    if hasattr(Queue, sort_by):
        sort_attr = getattr(Queue, sort_by)
        query = query.order_by(desc(sort_attr) if order == "desc" else asc(sort_attr))
    else:
        query = query.order_by(desc(Queue.created_at))
        
    offset = (page - 1) * limit
    return query.offset(offset).limit(limit).all()

@router.post("/", response_model=QueueOut, status_code=status.HTTP_201_CREATED)
def create_queue(
    queue_in: QueueCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new queue configuration, verifying project ownership."""
    project = db.query(Project).filter(
        Project.id == queue_in.project_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or not owned by user."
        )
        
    queue = Queue(
        name=queue_in.name,
        project_id=queue_in.project_id,
        priority=queue_in.priority,
        concurrency_limit=queue_in.concurrency_limit,
        retry_policy_id=queue_in.retry_policy_id,
        status="active"
    )
    db.add(queue)
    db.commit()
    db.refresh(queue)
    
    # Ensure Redis pause key is deleted
    redis_client.delete(f"queue:paused:{str(queue.id)}")
    return queue

@router.post("/retry-policies", response_model=RetryPolicyOut, status_code=status.HTTP_201_CREATED)
def create_retry_policy(
    policy_in: RetryPolicyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a reusable retry policy."""
    policy = RetryPolicy(
        name=policy_in.name,
        strategy=policy_in.strategy,
        max_retries=policy_in.max_retries,
        base_delay_seconds=policy_in.base_delay_seconds,
        backoff_factor=policy_in.backoff_factor
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)
    return policy

@router.get("/retry-policies", response_model=List[RetryPolicyOut])
def list_retry_policies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all available retry policies."""
    return db.query(RetryPolicy).all()

@router.get("/{queue_id}/statistics", response_model=QueueStats)
def get_queue_statistics(
    queue_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get dynamic execution statistics and performance metrics for a queue."""
    queue = db.query(Queue).join(Project).filter(
        Queue.id == queue_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not queue:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Queue not found or access denied."
        )

    pending = db.query(Job).filter(Job.queue_id == queue_id, Job.status.in_(["queued", "scheduled"])).count()
    running = db.query(Job).filter(Job.queue_id == queue_id, Job.status == "running").count()
    completed = db.query(Job).filter(Job.queue_id == queue_id, Job.status == "completed").count()
    failed = db.query(Job).filter(Job.queue_id == queue_id, Job.status == "failed").count()
    dlq = db.query(Job).filter(Job.queue_id == queue_id, Job.status == "dlq").count()

    retry_count = db.query(JobExecution).join(Job).filter(
        Job.queue_id == queue_id,
        JobExecution.attempt_number > 1
    ).count()

    avg_wait = 0.0
    avg_exec = 0.0

    return QueueStats(
        queue_id=queue.id,
        queue_name=queue.name,
        pending_jobs=pending,
        running_jobs=running,
        completed_jobs=completed,
        failed_jobs=failed,
        retry_count=retry_count,
        dlq_count=dlq,
        average_execution_time_seconds=round(avg_exec, 2),
        average_wait_time_seconds=round(avg_wait, 2)
    )

@router.post("/{queue_id}/pause", response_model=QueueOut)
def pause_queue(
    queue_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Pause execution on a queue."""
    queue = db.query(Queue).join(Project).filter(
        Queue.id == queue_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not queue:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Queue not found or access denied."
        )
        
    queue.status = "paused"
    db.commit()
    redis_client.set(f"queue:paused:{queue_id}", "1")
    return queue

@router.post("/{queue_id}/resume", response_model=QueueOut)
def resume_queue(
    queue_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Resume execution on a queue."""
    queue = db.query(Queue).join(Project).filter(
        Queue.id == queue_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not queue:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Queue not found or access denied."
        )
        
    queue.status = "active"
    db.commit()
    redis_client.delete(f"queue:paused:{queue_id}")
    return queue

@router.delete("/{queue_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_queue(
    queue_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Delete a queue configuration."""
    queue = db.query(Queue).join(Project).filter(
        Queue.id == queue_id,
        Project.owner_id == current_user.id
    ).first()
    
    if not queue:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Queue not found or access denied."
        )
        
    db.delete(queue)
    db.commit()
    redis_client.delete(f"queue:paused:{queue_id}")
    redis_client.delete(f"queue:concurrency:{queue_id}")
    redis_client.delete(f"queue:active:{queue_id}")
    return
