"""
Seed demo data for screenshots and project reports.

Run from repository root:
    backend\\venv\\Scripts\\activate
    $env:PYTHONPATH="."
    python backend/seed_demo_data.py
"""
from datetime import datetime, timezone, timedelta
import uuid

from backend.app.core.database import SessionLocal, init_db
from backend.app.core.security import get_password_hash
from backend.app.models.user import User
from backend.app.models.project import Project
from backend.app.models.queue import Queue, RetryPolicy
from backend.app.models.job import Job, JobExecution, JobLog, Batch
from backend.app.models.worker import Worker


DEMO_EMAIL = "demo@jobscheduler.com"
DEMO_PASSWORD = "demo123"


def _now():
    return datetime.now(timezone.utc)


def _hours_ago(hours: float) -> datetime:
    return _now() - timedelta(hours=hours)


def seed():
    init_db()
    db = SessionLocal()

    try:
        # Clear existing demo user data for idempotent re-runs
        existing = db.query(User).filter(User.email == DEMO_EMAIL).first()
        if existing:
            db.query(Project).filter(Project.owner_id == existing.id).delete()
            db.delete(existing)
            db.commit()
            print(f"Removed previous demo user ({DEMO_EMAIL}) and related data.")

        # --- User ---
        user = User(
            email=DEMO_EMAIL,
            password_hash=get_password_hash(DEMO_PASSWORD),
            first_name="Kavya",
            last_name="Demo",
        )
        db.add(user)
        db.flush()

        # --- Projects ---
        project_main = Project(name="E-Commerce Platform", owner_id=user.id)
        project_analytics = Project(name="Analytics Pipeline", owner_id=user.id)
        db.add_all([project_main, project_analytics])
        db.flush()

        # --- Retry Policies ---
        policy_exponential = RetryPolicy(
            name="Exponential Backoff",
            strategy="exponential",
            max_retries=5,
            base_delay_seconds=10,
            backoff_factor=2.0,
        )
        policy_fixed = RetryPolicy(
            name="Fixed Retry",
            strategy="fixed",
            max_retries=3,
            base_delay_seconds=30,
            backoff_factor=1.0,
        )
        policy_linear = RetryPolicy(
            name="Linear Backoff",
            strategy="linear",
            max_retries=4,
            base_delay_seconds=15,
            backoff_factor=1.5,
        )
        db.add_all([policy_exponential, policy_fixed, policy_linear])
        db.flush()

        # --- Queues ---
        queues = [
            Queue(
                name="email-notifications",
                project_id=project_main.id,
                priority="high",
                status="active",
                concurrency_limit=10,
                retry_policy_id=policy_exponential.id,
                created_at=_hours_ago(72),
            ),
            Queue(
                name="video-processing",
                project_id=project_main.id,
                priority="medium",
                status="active",
                concurrency_limit=5,
                retry_policy_id=policy_linear.id,
                created_at=_hours_ago(48),
            ),
            Queue(
                name="data-cleanup",
                project_id=project_main.id,
                priority="low",
                status="paused",
                concurrency_limit=3,
                retry_policy_id=policy_fixed.id,
                created_at=_hours_ago(36),
            ),
            Queue(
                name="report-generation",
                project_id=project_analytics.id,
                priority="high",
                status="active",
                concurrency_limit=8,
                retry_policy_id=policy_exponential.id,
                created_at=_hours_ago(24),
            ),
            Queue(
                name="batch-imports",
                project_id=project_analytics.id,
                priority="medium",
                status="active",
                concurrency_limit=6,
                retry_policy_id=policy_fixed.id,
                created_at=_hours_ago(12),
            ),
        ]
        db.add_all(queues)
        db.flush()

        q_email, q_video, q_cleanup, q_reports, q_batch = queues

        # --- Workers ---
        workers = [
            Worker(
                id="worker-demo-node-01",
                status="active",
                max_concurrency=5,
                current_concurrency=2,
                last_heartbeat_at=_now() - timedelta(seconds=5),
                registered_at=_hours_ago(48),
            ),
            Worker(
                id="worker-demo-node-02",
                status="active",
                max_concurrency=8,
                current_concurrency=1,
                last_heartbeat_at=_now() - timedelta(seconds=12),
                registered_at=_hours_ago(24),
            ),
            Worker(
                id="worker-demo-node-03",
                status="offline",
                max_concurrency=5,
                current_concurrency=0,
                last_heartbeat_at=_hours_ago(2),
                registered_at=_hours_ago(72),
            ),
        ]
        for w in workers:
            existing_worker = db.query(Worker).filter(Worker.id == w.id).first()
            if existing_worker:
                db.delete(existing_worker)
        db.add_all(workers)
        db.flush()

        w1, w2, w3 = workers

        # --- Batch ---
        batch = Batch(
            status="processing",
            total_jobs=5,
            completed_jobs=3,
            failed_jobs=1,
            created_at=_hours_ago(6),
        )
        db.add(batch)
        db.flush()

        def make_job(queue, job_type, status, payload, hours_ago=1, cron=None, batch_id=None):
            job = Job(
                queue_id=queue.id,
                batch_id=batch_id,
                type=job_type,
                status=status,
                payload=payload,
                execute_at=_hours_ago(hours_ago),
                cron_expression=cron,
                timeout_seconds=3600,
                created_by=user.id,
                created_at=_hours_ago(hours_ago + 0.1),
            )
            db.add(job)
            return job

        def add_execution(job, worker, attempt, status, started_hours_ago, duration_sec=30, error=None):
            started = _hours_ago(started_hours_ago)
            finished = started + timedelta(seconds=duration_sec) if status != "running" else None
            execution = JobExecution(
                job_id=job.id,
                worker_id=worker.id if worker else None,
                attempt_number=attempt,
                status=status,
                started_at=started,
                finished_at=finished,
                error_message=error,
                traceback=f"Traceback (most recent call last):\n  RuntimeError: {error}" if error else None,
            )
            db.add(execution)
            db.flush()

            logs = [
                JobLog(
                    job_execution_id=execution.id,
                    log_level="INFO",
                    message=f"Starting task: {job.payload.get('task_name', 'unknown')}",
                    timestamp=started,
                ),
            ]
            if status == "completed":
                logs.append(
                    JobLog(
                        job_execution_id=execution.id,
                        log_level="INFO",
                        message="Task completed successfully.",
                        timestamp=finished,
                    )
                )
            elif status == "failed":
                logs.append(
                    JobLog(
                        job_execution_id=execution.id,
                        log_level="ERROR",
                        message=error or "Task failed.",
                        timestamp=finished,
                    )
                )
            elif status == "running":
                logs.append(
                    JobLog(
                        job_execution_id=execution.id,
                        log_level="INFO",
                        message="Task in progress...",
                        timestamp=started + timedelta(seconds=5),
                    )
                )
            db.add_all(logs)
            return execution

        # --- Jobs with varied statuses ---
        jobs_spec = [
            # Completed jobs (spread across last 24h for throughput chart)
            (q_email, "immediate", "completed", {"task_name": "send_welcome_email", "email": "alice@example.com"}, 22),
            (q_email, "immediate", "completed", {"task_name": "send_welcome_email", "email": "bob@example.com"}, 18),
            (q_video, "immediate", "completed", {"task_name": "process_video_chunks", "video_id": "vid-001"}, 14),
            (q_video, "immediate", "completed", {"task_name": "process_video_chunks", "video_id": "vid-002"}, 10),
            (q_reports, "scheduled", "completed", {"task_name": "long_running_simulation", "duration_seconds": 5}, 8),
            (q_batch, "immediate", "completed", {"task_name": "cleanup_temp_files"}, 6),
            (q_email, "immediate", "completed", {"task_name": "send_welcome_email", "email": "carol@example.com"}, 4),
            (q_reports, "immediate", "completed", {"task_name": "cleanup_temp_files"}, 2),
            # Running
            (q_video, "immediate", "running", {"task_name": "process_video_chunks", "video_id": "vid-003"}, 0.05),
            (q_batch, "immediate", "running", {"task_name": "long_running_simulation", "duration_seconds": 120}, 0.02),
            # Queued / Scheduled
            (q_email, "immediate", "queued", {"task_name": "send_welcome_email", "email": "pending@example.com"}, 0.01),
            (q_email, "delayed", "scheduled", {"task_name": "send_welcome_email", "email": "delayed@example.com"}, -0.5),
            (q_cleanup, "scheduled", "scheduled", {"task_name": "cleanup_temp_files"}, -1),
            (q_reports, "recurring", "scheduled", {"task_name": "cleanup_temp_files"}, 1, "0 */6 * * *"),
            # Failed
            (q_email, "immediate", "failed", {"task_name": "fail_transiently"}, 3),
            (q_video, "immediate", "failed", {"task_name": "process_video_chunks", "video_id": "vid-err"}, 5),
            # DLQ
            (q_batch, "immediate", "dlq", {"task_name": "fail_transiently"}, 7),
            (q_email, "immediate", "dlq", {"task_name": "send_welcome_email", "email": "bad@invalid"}, 9),
            # Batch jobs
            (q_batch, "immediate", "completed", {"task_name": "send_welcome_email", "email": "batch1@test.com"}, 6, None, batch.id),
            (q_batch, "immediate", "completed", {"task_name": "send_welcome_email", "email": "batch2@test.com"}, 6, None, batch.id),
            (q_batch, "immediate", "completed", {"task_name": "send_welcome_email", "email": "batch3@test.com"}, 6, None, batch.id),
            (q_batch, "immediate", "failed", {"task_name": "fail_transiently"}, 6, None, batch.id),
            (q_batch, "immediate", "queued", {"task_name": "send_welcome_email", "email": "batch5@test.com"}, 0.01, None, batch.id),
            # Cancelled
            (q_cleanup, "immediate", "cancelled", {"task_name": "cleanup_temp_files"}, 12),
        ]

        created_jobs = []
        for spec in jobs_spec:
            queue, jtype, status, payload = spec[0], spec[1], spec[2], spec[3]
            hours = spec[4] if len(spec) > 4 else 1
            cron = spec[5] if len(spec) > 5 else None
            batch_id = spec[6] if len(spec) > 6 else None
            created_jobs.append((make_job(queue, jtype, status, payload, hours, cron, batch_id), hours))

        db.flush()

        # Add executions for completed/failed/running/dlq jobs
        worker_cycle = [w1, w2, w1, w2, w1]
        exec_index = 0

        for job, hours_ago in created_jobs:
            if job.status == "completed":
                add_execution(
                    job,
                    worker_cycle[exec_index % len(worker_cycle)],
                    1,
                    "completed",
                    hours_ago,
                    25 + (exec_index * 3),
                )
                exec_index += 1
            elif job.status == "failed":
                add_execution(job, w2, 2, "failed", hours_ago, 12, "Connection timeout after 3 retry attempts")
            elif job.status == "running":
                add_execution(job, w1, 1, "running", max(hours_ago, 0.05), 0)
            elif job.status == "dlq":
                add_execution(job, w3, 3, "failed", hours_ago, 8, "Max retries exceeded — moved to Dead Letter Queue")
                add_execution(job, w3, 2, "failed", hours_ago + 1, 6, "Transient network error")
                add_execution(job, w3, 1, "failed", hours_ago + 2, 5, "Initial attempt failed")

        db.commit()

        print("\n=== Demo data seeded successfully ===")
        print(f"Login email:    {DEMO_EMAIL}")
        print(f"Login password: {DEMO_PASSWORD}")
        print(f"Projects:       {project_main.name}, {project_analytics.name}")
        print(f"Queues:         {len(queues)}")
        print(f"Jobs:           {len(created_jobs)}")
        print(f"Workers:        {len(workers)} (2 active, 1 offline)")
        print("\nOpen http://localhost:3000 and sign in with the credentials above.")

    except Exception as exc:
        db.rollback()
        raise exc
    finally:
        db.close()


if __name__ == "__main__":
    seed()
