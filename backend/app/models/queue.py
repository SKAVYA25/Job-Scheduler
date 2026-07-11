import uuid
from sqlalchemy import Column, String, DateTime, ForeignKey, Integer, Float
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from backend.app.models.base import Base

class RetryPolicy(Base):
    __tablename__ = "retry_policies"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)
    strategy = Column(String, default="fixed", nullable=False)  # fixed, linear, exponential
    max_retries = Column(Integer, default=3, nullable=False)
    base_delay_seconds = Column(Integer, default=5, nullable=False)
    backoff_factor = Column(Float, default=2.0, nullable=False)

    # Relationships
    queues = relationship("Queue", back_populates="retry_policy")

class Queue(Base):
    __tablename__ = "queues"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    priority = Column(String, default="medium", nullable=False)  # low, medium, high
    status = Column(String, default="active", nullable=False)    # active, paused
    concurrency_limit = Column(Integer, default=10, nullable=False)
    retry_policy_id = Column(String(36), ForeignKey("retry_policies.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    project = relationship("Project", back_populates="queues")
    retry_policy = relationship("RetryPolicy", back_populates="queues")
    jobs = relationship("Job", back_populates="queue", cascade="all, delete-orphan")
