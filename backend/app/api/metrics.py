from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.user import User
from backend.app.models.worker import Worker
from backend.app.models.job import Job, JobExecution
from backend.app.models.queue import Queue
from backend.app.models.project import Project

router = APIRouter(prefix="/metrics", tags=["Dashboard Metrics"])

@router.get("/summary")
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve aggregate counts across all projects owned by the user."""
    # Fetch projects
    project_ids = [p.id for p in db.query(Project).filter(Project.owner_id == current_user.id).all()]
    if not project_ids:
        return {
            "active_workers": 0,
            "pending_jobs": 0,
            "running_jobs": 0,
            "completed_jobs": 0,
            "failed_jobs": 0,
            "dlq_count": 0
        }

    # Fetch active queues
    queue_ids = [q.id for q in db.query(Queue).filter(Queue.project_id.in_(project_ids)).all()]
    if not queue_ids:
        return {
            "active_workers": 0,
            "pending_jobs": 0,
            "running_jobs": 0,
            "completed_jobs": 0,
            "failed_jobs": 0,
            "dlq_count": 0
        }

    # Counts
    pending = db.query(Job).filter(Job.queue_id.in_(queue_ids), Job.status.in_(["queued", "scheduled"])).count()
    running = db.query(Job).filter(Job.queue_id.in_(queue_ids), Job.status == "running").count()
    completed = db.query(Job).filter(Job.queue_id.in_(queue_ids), Job.status == "completed").count()
    failed = db.query(Job).filter(Job.queue_id.in_(queue_ids), Job.status == "failed").count()
    dlq = db.query(Job).filter(Job.queue_id.in_(queue_ids), Job.status == "dlq").count()

    # Active Workers (registered in past 24h, updated heartbeat in past 30s)
    heartbeat_threshold = datetime.now(timezone.utc) - timedelta(seconds=30)
    active_workers = db.query(Worker).filter(
        Worker.status == "active",
        Worker.last_heartbeat_at >= heartbeat_threshold
    ).count()

    return {
        "active_workers": active_workers,
        "pending_jobs": pending,
        "running_jobs": running,
        "completed_jobs": completed,
        "failed_jobs": failed,
        "dlq_count": dlq
    }

@router.get("/throughput")
def get_throughput_chart_data(
    hours: int = 24,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve time-series completed and failed job counters grouped by hourly steps."""
    project_ids = [p.id for p in db.query(Project).filter(Project.owner_id == current_user.id).all()]
    if not project_ids:
        return []
        
    queue_ids = [q.id for q in db.query(Queue).filter(Queue.project_id.in_(project_ids)).all()]
    if not queue_ids:
        return []

    threshold = datetime.now(timezone.utc) - timedelta(hours=hours)
    
    # Executions in timeframe
    executions = db.query(JobExecution).join(Job).filter(
        Job.queue_id.in_(queue_ids),
        JobExecution.finished_at >= threshold
    ).all()

    # Initialize hour dictionary map
    time_series = {}
    now = datetime.now(timezone.utc)
    for i in range(hours):
        h_time = now - timedelta(hours=i)
        key = h_time.strftime("%Y-%m-%d %H:00")
        time_series[key] = {"time": h_time.strftime("%H:00"), "completed": 0, "failed": 0}

    # Populate data
    for exec in executions:
        if not exec.finished_at:
            continue
        key = exec.finished_at.strftime("%Y-%m-%d %H:00")
        if key in time_series:
            if exec.status == "completed":
                time_series[key]["completed"] += 1
            else:
                time_series[key]["failed"] += 1

    # Sort chronology
    sorted_keys = sorted(time_series.keys())
    return [time_series[k] for k in sorted_keys]
