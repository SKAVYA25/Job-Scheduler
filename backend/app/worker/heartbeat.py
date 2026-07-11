import threading
import time
import logging
from datetime import datetime, timezone
from backend.app.core.database import SessionLocal
from backend.app.core.redis_client import redis_client
from backend.app.models.worker import Worker

logger = logging.getLogger(__name__)

class HeartbeatThread(threading.Thread):
    def __init__(self, worker_id: str, interval: int = 10):
        super().__init__()
        self.worker_id = worker_id
        self.interval = interval
        self.stop_event = threading.Event()
        self.daemon = True  # Allows thread to exit when main thread dies

    def stop(self):
        self.stop_event.set()

    def run(self):
        logger.info(f"Heartbeat thread started for worker: {self.worker_id}")
        db = SessionLocal()
        
        while not self.stop_event.is_set():
            try:
                # 1. Update Redis heartbeat expiration
                redis_key = f"worker:heartbeat:{self.worker_id}"
                redis_client.setex(redis_key, self.interval + 5, "1")

                # 2. Update PostgreSQL last_heartbeat_at
                worker = db.query(Worker).filter(Worker.id == self.worker_id).first()
                if worker:
                    worker.last_heartbeat_at = datetime.now(timezone.utc)
                    worker.status = "active"
                    db.commit()
                else:
                    # Re-register if somehow deleted
                    new_worker = Worker(
                        id=self.worker_id,
                        status="active",
                        last_heartbeat_at=datetime.now(timezone.utc),
                        registered_at=datetime.now(timezone.utc)
                    )
                    db.add(new_worker)
                    db.commit()
            except Exception as e:
                logger.error(f"Heartbeat update failed: {str(e)}")
                
            # Wait for interval or stop event
            self.stop_event.wait(self.interval)
            
        db.close()
        logger.info(f"Heartbeat thread stopped for worker: {self.worker_id}")
