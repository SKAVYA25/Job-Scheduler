import pytest
import uuid
from datetime import datetime, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.models.base import Base
from backend.app.models.queue import Queue, RetryPolicy
from backend.app.models.job import Job, JobExecution
from backend.app.worker.executor import calculate_backoff
from backend.app.services.scheduler_service import get_next_cron_execution

# Setup in-memory SQLite database for testing
DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="function")
def db_session():
    # Create tables
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        # Drop tables
        Base.metadata.drop_all(bind=engine)

def test_cron_execution_calculation():
    """Verify that get_next_cron_execution correctly parses cron strings and returns future dates."""
    cron_expr = "*/5 * * * *"
    start_time = datetime(2026, 7, 10, 12, 0, 0, tzinfo=timezone.utc)
    next_run = get_next_cron_execution(cron_expr, start_time)
    
    # Should run 5 minutes later
    assert next_run.minute == 5
    assert next_run.hour == 12

def test_retry_backoff_calculations():
    """Verify retry policy backoff mathematical calculations."""
    policy_fixed = RetryPolicy(strategy="fixed", base_delay_seconds=10, backoff_factor=2.0)
    policy_linear = RetryPolicy(strategy="linear", base_delay_seconds=5, backoff_factor=2.0)
    policy_expo = RetryPolicy(strategy="exponential", base_delay_seconds=5, backoff_factor=3.0)

    # Fixed: delay remains constant
    assert calculate_backoff(policy_fixed, attempt=1) == 10
    assert calculate_backoff(policy_fixed, attempt=3) == 10

    # Linear: base_delay * attempt
    assert calculate_backoff(policy_linear, attempt=1) == 5
    assert calculate_backoff(policy_linear, attempt=2) == 10
    assert calculate_backoff(policy_linear, attempt=3) == 15

    # Exponential: base_delay * (factor ^ (attempt - 1))
    assert calculate_backoff(policy_expo, attempt=1) == 5
    assert calculate_backoff(policy_expo, attempt=2) == 15
    assert calculate_backoff(policy_expo, attempt=3) == 45

def test_job_and_execution_relations(db_session):
    """Verify database foreign keys and relationship mapping between queues, jobs, and executions."""
    # 1. Create a dummy project/queue
    from backend.app.models.project import Project
    from backend.app.models.user import User

    user = User(id=uuid.uuid4(), email="test@example.com", password_hash="hash")
    db_session.add(user)
    db_session.commit()

    proj = Project(id=uuid.uuid4(), name="Test Project", owner_id=user.id)
    db_session.add(proj)
    db_session.commit()

    queue = Queue(
        id=uuid.uuid4(),
        name="test-queue",
        project_id=proj.id,
        priority="medium",
        status="active",
        concurrency_limit=5
    )
    db_session.add(queue)
    db_session.commit()

    # 2. Add a Job
    job = Job(
        id=uuid.uuid4(),
        queue_id=queue.id,
        type="immediate",
        status="queued",
        payload={"task_name": "send_welcome_email"},
        created_by=user.id
    )
    db_session.add(job)
    db_session.commit()

    assert job.status == "queued"
    assert job.queue.name == "test-queue"

    # 3. Add an Execution attempt
    exec_run = JobExecution(
        id=uuid.uuid4(),
        job_id=job.id,
        worker_id="test-worker-1",
        attempt_number=1,
        status="running",
        started_at=datetime.now(timezone.utc)
    )
    db_session.add(exec_run)
    db_session.commit()

    # Check relation link
    assert len(job.executions) == 1
    assert job.executions[0].worker_id == "test-worker-1"
