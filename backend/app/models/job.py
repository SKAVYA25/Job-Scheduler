import uuid
from sqlalchemy import Column, String, DateTime, ForeignKey, Integer, JSON
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from backend.app.models.base import Base

class Batch(Base):
    __tablename__ = "batches"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    status = Column(String, default="pending", nullable=False)  # pending, processing, completed, failed
    total_jobs = Column(Integer, default=0, nullable=False)
    completed_jobs = Column(Integer, default=0, nullable=False)
    failed_jobs = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    jobs = relationship("Job", back_populates="batch")

class Job(Base):
    __tablename__ = "jobs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    queue_id = Column(String(36), ForeignKey("queues.id", ondelete="CASCADE"), nullable=False)
    batch_id = Column(String(36), ForeignKey("batches.id", ondelete="SET NULL"), nullable=True)
    type = Column(String, nullable=False)  # immediate, delayed, scheduled, recurring
    status = Column(String, default="queued", nullable=False, index=True)  # queued, scheduled, claimed, running, completed, failed, dlq, cancelled
    payload = Column(JSON, nullable=False)  # JSON dictionary payload
    execute_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False, index=True)
    cron_expression = Column(String, nullable=True)
    timeout_seconds = Column(Integer, default=3600, nullable=False)
    created_by = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    queue = relationship("Queue", back_populates="jobs")
    batch = relationship("Batch", back_populates="jobs")
    executions = relationship("JobExecution", back_populates="job", cascade="all, delete-orphan")
    creator = relationship("User")

class JobExecution(Base):
    __tablename__ = "job_executions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id = Column(String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(String, ForeignKey("workers.id", ondelete="SET NULL"), nullable=True)
    attempt_number = Column(Integer, default=1, nullable=False)
    status = Column(String, nullable=False)  # running, completed, failed, timeout
    started_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    finished_at = Column(DateTime, nullable=True)
    error_message = Column(String, nullable=True)
    traceback = Column(String, nullable=True)

    # Relationships
    job = relationship("Job", back_populates="executions")
    worker = relationship("Worker", back_populates="executions")
    logs = relationship("JobLog", back_populates="execution", cascade="all, delete-orphan")

class JobLog(Base):
    __tablename__ = "job_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    job_execution_id = Column(String(36), ForeignKey("job_executions.id", ondelete="CASCADE"), nullable=False, index=True)
    log_level = Column(String, default="INFO", nullable=False)  # INFO, WARNING, ERROR
    message = Column(String, nullable=False)
    timestamp = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    execution = relationship("JobExecution", back_populates="logs")
