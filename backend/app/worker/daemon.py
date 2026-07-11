import time
import uuid
import socket
import signal
import sys
import logging
import concurrent.futures
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.core.redis_client import redis_client, claim_script
from backend.app.models.queue import Queue
from backend.app.models.worker import Worker
from backend.app.worker.heartbeat import HeartbeatThread
from backend.app.worker.executor import run_job_execution

# Configure Logger
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger("worker_daemon")

class WorkerDaemon:
    def __init__(self, max_concurrency: int = 5):
        # Generate unique worker ID combining hostname and uuid
        hostname = socket.gethostname()
        self.worker_id = f"worker-{hostname}-{uuid.uuid4().hex[:8]}"
        self.max_concurrency = max_concurrency
        self.running_futures = set()
        self.shutdown_requested = False
        
        # Threads
        self.heartbeat_thread = None
        self.thread_pool = None

    def register_worker(self):
        """Register the worker instance in the PostgreSQL database."""
        logger.info(f"Registering worker {self.worker_id} in database...")
        db = SessionLocal()
        try:
            worker = Worker(
                id=self.worker_id,
                status="active",
                max_concurrency=self.max_concurrency,
                current_concurrency=0,
                last_heartbeat_at=datetime.now(timezone.utc),
                registered_at=datetime.now(timezone.utc)
            )
            db.add(worker)
            db.commit()
            logger.info("Worker registered successfully.")
        except Exception as e:
            logger.error(f"Failed to register worker in database: {str(e)}")
            sys.exit(1)
        finally:
            db.close()

    def update_worker_status(self, status: str):
        """Updates the worker's status in the PostgreSQL database."""
        db = SessionLocal()
        try:
            worker = db.query(Worker).filter(Worker.id == self.worker_id).first()
            if worker:
                worker.status = status
                db.commit()
        except Exception as e:
            logger.error(f"Failed to update worker status to {status}: {str(e)}")
        finally:
            db.close()

    def handle_signal(self, signum, frame):
        """Catches termination signals to initiate a graceful shutdown."""
        logger.info(f"Signal {signum} received. Initiating graceful shutdown...")
        self.shutdown_requested = True

    def get_queues_by_priority(self, db: Session):
        """Retrieves and sorts all active queues from database based on high, medium, and low priority."""
        try:
            # Query all queues
            queues = db.query(Queue).filter(Queue.status == "active").all()
            
            # Map priorities to numeric weights for sorting: high=3, medium=2, low=1
            priority_weights = {"high": 3, "medium": 2, "low": 1}
            queues.sort(key=lambda q: priority_weights.get(q.priority.lower(), 0), reverse=True)
            return queues
        except Exception as e:
            logger.error(f"Failed to query queues from database: {str(e)}")
            return []

    def start(self):
        # 1. Register
        self.register_worker()

        # 2. Setup Heartbeat Thread
        self.heartbeat_thread = HeartbeatThread(worker_id=self.worker_id)
        self.heartbeat_thread.start()

        # 3. Setup signal hooks
        signal.signal(signal.SIGINT, self.handle_signal)
        signal.signal(signal.SIGTERM, self.handle_signal)

        # 4. Start concurrent execution pool
        self.thread_pool = concurrent.futures.ThreadPoolExecutor(max_workers=self.max_concurrency)
        logger.info(f"Worker {self.worker_id} daemon running with max concurrency={self.max_concurrency}...")

        db = SessionLocal()

        # 5. Worker polling loop
        while not self.shutdown_requested:
            # Clean up finished futures from our tracking set
            finished = {f for f in self.running_futures if f.done()}
            self.running_futures.difference_update(finished)

            # Enforce local concurrency limit check before claiming new work
            if len(self.running_futures) >= self.max_concurrency:
                time.sleep(0.5)
                continue

            # Fetch active queues sorted by priority
            queues = self.get_queues_by_priority(db)
            if not queues:
                time.sleep(1.0)
                continue

            job_claimed = False

            # Scan queues in priority order
            for queue in queues:
                active_key = f"queue:active:{str(queue.id)}"
                paused_key = f"queue:paused:{str(queue.id)}"
                concurrency_key = f"queue:concurrency:{str(queue.id)}"
                limit = queue.concurrency_limit

                try:
                    # Run atomic claim Lua script in Redis
                    job_id = claim_script(
                        keys=[active_key, paused_key, concurrency_key],
                        args=[limit]
                    )

                    if job_id:
                        logger.info(f"Atomically claimed job {job_id} from queue '{queue.name}'")
                        
                        # Spawn job in thread pool executor
                        future = self.thread_pool.submit(run_job_execution, job_id, self.worker_id)
                        self.running_futures.add(future)
                        job_claimed = True
                        break  # Break queue loop to check priorities again instantly
                except Exception as e:
                    logger.error(f"Error checking and claiming from queue {queue.name}: {str(e)}")

            if not job_claimed:
                # Idle poll sleep
                time.sleep(1.0)

        # 6. Shutdown flow
        self.shutdown()

    def shutdown(self):
        logger.info("Starting graceful shutdown sequence...")
        
        # Update state in DB to shutting_down so APIs know
        self.update_worker_status("shutting_down")

        # Stop heartbeat publisher
        if self.heartbeat_thread:
            self.heartbeat_thread.stop()
            self.heartbeat_thread.join()

        # Shutdown ThreadPool and wait for active running tasks
        logger.info(f"Awaiting completion of {len(self.running_futures)} running tasks...")
        if self.thread_pool:
            self.thread_pool.shutdown(wait=True)
        logger.info("All active tasks completed.")

        # Update final state to offline
        self.update_worker_status("offline")
        logger.info("Worker daemon terminated.")
        sys.exit(0)

if __name__ == "__main__":
    # Create the worker daemon process
    daemon = WorkerDaemon(max_concurrency=5)
    daemon.start()
