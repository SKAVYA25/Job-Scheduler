from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Literal

class RetryPolicyCreate(BaseModel):
    name: str
    strategy: Literal["fixed", "linear", "exponential"] = "fixed"
    max_retries: int = Field(default=3, ge=1)
    base_delay_seconds: int = Field(default=5, ge=1)
    backoff_factor: float = Field(default=2.0, ge=1.0)

class RetryPolicyOut(BaseModel):
    id: str
    name: str
    strategy: str
    max_retries: int
    base_delay_seconds: int
    backoff_factor: float

    class Config:
        from_attributes = True

class QueueCreate(BaseModel):
    name: str
    project_id: str
    priority: Literal["low", "medium", "high"] = "medium"
    concurrency_limit: int = Field(default=10, ge=1)
    retry_policy_id: Optional[str] = None

class QueueOut(BaseModel):
    id: str
    name: str
    project_id: str
    priority: str
    status: str
    concurrency_limit: int
    retry_policy_id: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True

class QueueStats(BaseModel):
    queue_id: str
    queue_name: str
    pending_jobs: int
    running_jobs: int
    completed_jobs: int
    failed_jobs: int
    retry_count: int
    dlq_count: int
    average_execution_time_seconds: float
    average_wait_time_seconds: float
