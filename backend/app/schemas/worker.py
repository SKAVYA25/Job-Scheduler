from pydantic import BaseModel
from datetime import datetime

class WorkerRegister(BaseModel):
    id: str
    max_concurrency: int = 10

class WorkerHeartbeat(BaseModel):
    current_concurrency: int = 0

class WorkerOut(BaseModel):
    id: str
    status: str
    max_concurrency: int
    current_concurrency: int
    last_heartbeat_at: datetime
    registered_at: datetime

    class Config:
        from_attributes = True
