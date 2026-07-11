from sqlalchemy import Column, String, DateTime, Integer
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from backend.app.models.base import Base

class Worker(Base):
    __tablename__ = "workers"

    id = Column(String, primary_key=True)  # unique worker node string or uuid
    status = Column(String, default="active", nullable=False)  # active, offline, shutting_down
    max_concurrency = Column(Integer, default=10, nullable=False)
    current_concurrency = Column(Integer, default=0, nullable=False)
    last_heartbeat_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    registered_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    executions = relationship("JobExecution", back_populates="worker")
