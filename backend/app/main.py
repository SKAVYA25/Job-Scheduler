import threading
import time
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.app.core.config import settings
from backend.app.core.database import init_db, SessionLocal
from backend.app.services.scheduler_service import dispatch_expired_jobs
from backend.app.api.workers import reap_dead_workers
from backend.app.api.auth import router as auth_router
from backend.app.api.projects import router as projects_router
from backend.app.api.queues import router as queues_router
from backend.app.api.jobs import router as jobs_router
from backend.app.api.workers import router as workers_router
from backend.app.api.metrics import router as metrics_router

# Configure Logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("app_main")

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Distributed background task and job scheduling platform.",
    version="1.0.0"
)

# CORS Policy configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust for production as needed
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API Routers
app.include_router(auth_router, prefix="/api")
app.include_router(projects_router, prefix="/api")
app.include_router(queues_router, prefix="/api")
app.include_router(jobs_router, prefix="/api")
app.include_router(workers_router, prefix="/api")
app.include_router(metrics_router, prefix="/api")

# Background tasks stopping event
stop_event = threading.Event()

def scheduler_background_loop():
    """Background polling loop for delayed/scheduled jobs."""
    logger.info("Background delayed job dispatcher loop started.")
    db = SessionLocal()
    while not stop_event.is_set():
        try:
            dispatch_expired_jobs(db)
        except Exception as e:
            logger.error(f"Error in scheduler dispatcher thread: {str(e)}")
        # Check every 1 second
        time.sleep(1.0)
    db.close()
    logger.info("Background delayed job dispatcher loop stopped.")

def worker_reaper_background_loop():
    """Background polling loop to clear crashed worker nodes."""
    logger.info("Background worker heartbeat reaper loop started.")
    db = SessionLocal()
    while not stop_event.is_set():
        try:
            # Reuses reaper logic
            from backend.app.models.worker import Worker
            from backend.app.models.job import Job, JobExecution
            from backend.app.core.redis_client import redis_client
            from datetime import datetime, timezone, timedelta
            
            threshold = datetime.now(timezone.utc) - timedelta(seconds=30)
            dead_nodes = db.query(Worker).filter(
                Worker.status.in_(["active", "shutting_down"]),
                Worker.last_heartbeat_at < threshold
            ).all()
            
            if dead_nodes:
                logger.warning(f"Reaper: Found {len(dead_nodes)} stale worker nodes. Marking offline.")
                for node in dead_nodes:
                    node.status = "offline"
                    # Locate and fail unfinished runs
                    runs = db.query(JobExecution).filter(
                        JobExecution.worker_id == node.id,
                        JobExecution.status == "running"
                    ).all()
                    
                    for run in runs:
                        run.status = "failed"
                        run.finished_at = datetime.now(timezone.utc)
                        run.error_message = "Crashed: Worker connection lost."
                        
                        job = db.query(Job).filter(Job.id == run.job_id).first()
                        if job and job.status == "running":
                            job.status = "queued"
                            redis_client.lpush(f"queue:active:{str(job.queue_id)}", str(job.id))
                db.commit()
        except Exception as e:
            logger.error(f"Error in worker reaper thread: {str(e)}")
        # Check every 15 seconds
        time.sleep(15.0)
    db.close()
    logger.info("Background worker heartbeat reaper loop stopped.")

@app.on_event("startup")
def on_startup():
    logger.info("Initializing relational database tables...")
    init_db()
    logger.info("Relational database tables initialized.")
    
    # Start scheduler thread
    t1 = threading.Thread(target=scheduler_background_loop, daemon=True)
    t1.start()
    
    # Start reaper thread
    t2 = threading.Thread(target=worker_reaper_background_loop, daemon=True)
    t2.start()

@app.on_event("shutdown")
def on_shutdown():
    logger.info("Shutting down background operations...")
    stop_event.set()
