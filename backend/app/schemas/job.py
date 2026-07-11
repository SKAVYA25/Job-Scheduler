from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Dict, Any, List, Literal

class BatchJobCreateItem(BaseModel):
    payload: Dict[str, Any]
    timeout_seconds: Optional[int] = 3600

class JobCreate(BaseModel):
    queue_id: str
    type: Literal["immediate", "delayed", "scheduled", "recurring", "batch"]
    payload: Optional[Dict[str, Any]] = None  # Nullable for batch
    delay_seconds: Optional[int] = None
    execute_at: Optional[datetime] = None
    cron_expression: Optional[str] = None
    timeout_seconds: Optional[int] = 3600
    jobs: Optional[List[BatchJobCreateItem]] = None  # Required only if type == "batch"

class JobOut(BaseModel):
    id: str
    queue_id: str
    batch_id: Optional[str]
    type: str
    status: str
    payload: Optional[Dict[str, Any]]
    execute_at: datetime
    cron_expression: Optional[str]
    timeout_seconds: int
    created_by: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class JobExecutionOut(BaseModel):
    id: str
    job_id: str
    worker_id: Optional[str]
    attempt_number: int
    status: str
    started_at: datetime
    finished_at: Optional[datetime]
    error_message: Optional[str]
    traceback: Optional[str]

    class Config:
        from_attributes = True

class JobLogOut(BaseModel):
    id: int
    job_execution_id: str
    log_level: str
    message: str
    timestamp: datetime

    class Config:
        from_attributes = True

class BatchOut(BaseModel):
    id: str
    status: str
    total_jobs: int
    completed_jobs: int
    failed_jobs: int
    created_at: datetime

    class Config:
        from_attributes = True
