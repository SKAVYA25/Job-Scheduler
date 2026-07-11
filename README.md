# Distributed Job Scheduler

A production-inspired, highly reliable background job scheduler designed from scratch with **FastAPI**, **React.js**, **PostgreSQL**, and **Redis**—without utilizing Celery.

The platform executes heavy background tasks asynchronously across multiple concurrent worker instances, supporting prioritized queues, concurrency constraints, automatic retry backoffs, and dead letter queue (DLQ) containment.

---

## Architecture Overview

```mermaid
graph TD
    User([User]) <-->|Interacts| Frontend[React Frontend]
    Frontend <-->|REST APIs & WebSockets| Backend[FastAPI Backend]
    Backend <-->|Read / Write| Postgres[(PostgreSQL DB)]
    Backend <-->|Enqueue / Schedule| Redis[(Redis Broker)]
    WorkerService[Custom Worker Service] <-->|Atomic Poll & Heartbeat| Redis
    WorkerService <-->|Write Logs & State| Postgres
    WorkerService -->|Run Task| JobExecution[Job Execution Context]
```

1.  **React Frontend (Port 3000):** Renders dashboards showing worker nodes, live queue health, throughput logs, and DLQ retry actions.
2.  **FastAPI Backend (Port 8000):** Receives HTTP jobs, validates payload limits, logs states to PostgreSQL, and routes items to Redis. Runs light background threads to clean dead workers and dispatch delayed queues.
3.  **PostgreSQL Database (Port 5432):** Houses tables for Users, Projects, Queues, Jobs, Logs, and Workers (Base schemas loaded dynamically).
4.  **Redis Message Broker (Port 6379):** Maintains active queue queues (lists), delayed jobs (sorted sets), and concurrency mutex counts.
5.  **Custom Worker Daemon:** Independent Python loop executing claimed tasks, sending heartbeats, and handling OS signals for graceful shutdown.

---

## Directory Structure

```
distributed-job-scheduler/
├── backend/
│   ├── app/
│   │   ├── api/                  # API Routers (auth, projects, queues, jobs, metrics)
│   │   ├── core/                 # Configs, db connections, redis clients, security
│   │   ├── models/               # SQLAlchemy DB Models (user, project, queue, job, worker)
│   │   ├── schemas/              # Pydantic schemas for request validation
│   │   ├── services/             # Scheduler dispatcher and metrics aggregation
│   │   ├── worker/               # Custom Worker Daemon (daemon, executor, heartbeats, tasks)
│   │   └── main.py               # FastAPI core entry point
│   ├── tests/                    # Unit & integration tests
│   └── requirements.txt          # Python package requirements
├── frontend/
│   ├── src/
│   │   ├── components/           # Sidebar, Navbar, and layout panels
│   │   ├── contexts/             # Global Auth and active workspace projects Context
│   │   ├── pages/                # Pages (Dashboard, Projects, Queues, Jobs, DLQ, History, Workers)
│   │   ├── services/             # Axios API client setup
│   │   ├── App.jsx               # React Routing trees
│   │   └── index.css             # Tailwind styling rules
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js
├── docker-compose.yml            # Multi-container orchestration (DB & Redis)
└── README.md
```

---

## Database Schema (Relational Model)

*   **Users:** ID, email, password hash, created_at.
*   **Projects:** ID, name, owner_id (FK to users).
*   **Queues:** ID, name, project_id (FK to projects), priority (low/medium/high), status (active/paused), concurrency_limit, retry_policy_id.
*   **Retry Policies:** ID, strategy (fixed/linear/exponential), max_retries, base_delay_seconds, backoff_factor.
*   **Jobs:** ID, queue_id (FK), batch_id (FK, nullable), type (immediate/delayed/scheduled/recurring), status, payload (JSONB), execute_at, cron_expression, timeout_seconds, created_by, created_at.
*   **Batches:** ID, status, total_jobs, completed_jobs, failed_jobs, created_at.
*   **Workers:** ID, status (active/offline/shutting_down), max_concurrency, current_concurrency, last_heartbeat_at, registered_at.
*   **Job Executions:** ID, job_id (FK), worker_id (FK), attempt_number, status, started_at, finished_at, error_message, traceback.
*   **Job Logs:** ID, job_execution_id (FK), log_level, message, timestamp.

---

## Getting Started (Setup Guide)

### 1. Run Docker Containers
Initialize the local PostgreSQL database and Redis server containers:
```bash
docker-compose up -d
```

### 2. Setup and Run Backend API
Navigate to the backend directory, configure a Python virtual environment, install packages, and boot the server:
```bash
cd backend
python -m venv venv
# Windows activate:
venv\Scripts\activate
# macOS/Linux activate:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
*Note: The database tables will be automatically initialized during backend startup via `Base.metadata.create_all`.*

### 3. Run Custom Worker Daemon
Activate the virtual environment in a separate terminal and start a worker daemon node:
```bash
cd backend
# (Activate virtual env)
python -m app.worker.daemon
```
*Note: The worker registers itself dynamically and starts listening for jobs across priority queues.*

### 4. Setup and Run React Frontend
Navigate to the frontend directory, install npm packages, and launch Vite dev server:
```bash
cd ../frontend
npm install
npm run dev
```
Open `http://localhost:3000` in your web browser.

---

## API Usage & Job Examples

Submit background executions by posting to `POST /api/jobs` carrying a JSON configuration:

### Immediate Job
```json
{
  "queue_id": "<queue-uuid>",
  "type": "immediate",
  "payload": {
    "task_name": "send_welcome_email",
    "email": "developer@company.com"
  },
  "timeout_seconds": 60
}
```

### Delayed Job
```json
{
  "queue_id": "<queue-uuid>",
  "type": "delayed",
  "delay_seconds": 300,
  "payload": {
    "task_name": "cleanup_temp_files"
  }
}
```

### Recurring Job (Cron)
```json
{
  "queue_id": "<queue-uuid>",
  "type": "recurring",
  "cron_expression": "*/15 * * * *",
  "payload": {
    "task_name": "fail_transiently"
  }
}
```

---

## Executing Test Suites

Run automated unit and integration checks verifying execution workflows, model relations, and retry backoffs:
```bash
cd backend
pytest -v

```
FEATURES!!

- ✅ Custom distributed worker system (No Celery)
- ✅ Priority-based job queues (High, Medium, Low)
- ✅ Immediate, Delayed, Scheduled & Recurring Jobs
- ✅ Configurable Retry Policies
- ✅ Fixed, Linear & Exponential Backoff
- ✅ Dead Letter Queue (DLQ)
- ✅ Worker Heartbeats & Health Monitoring
- ✅ Queue Concurrency Limits
- ✅ Multi-project Workspace Support
- ✅ JWT Authentication
- ✅ Real-time Dashboard
- ✅ Execution History & Logs
- ✅ Docker Support
- ✅ REST API + WebSocket Communication
---

## 🚀 Quick Run & Startup Commands (Windows PowerShell)

For a quick demonstration or project setup, follow these commands in separate PowerShell instances from `D:\Codity_AI`:

### 1. Start Backend API Server
```powershell
cd D:\Codity_AI
backend\venv\Scripts\activate
$env:PYTHONPATH="."
uvicorn backend.app.main:app --port 8000
```
- Access the API Interactive Docs (Swagger): [http://localhost:8000/docs](http://localhost:8000/docs)

### 2. Start Frontend App
```powershell
cd D:\Codity_AI\frontend
npm run dev
```
- Open in browser: [http://localhost:3000](http://localhost:3000)
- **Demo Credentials**: Email: `admin@demo.com` | Password: `admin123`

### 3. Run Background Worker Daemon
```powershell
cd D:\Codity_AI
backend\venv\Scripts\activate
$env:PYTHONPATH="."
python -m backend.app.worker.daemon
```
*Note: In mock mode, if Redis/Postgres services are not running, the application starts in **In-Memory SQLite and Mock Redis mode** automatically so you can still run and demonstrate the entire system seamlessly.*

---

## 📖 Project Brief & Page Documentation

### Project Summary
**Job Scheduler** is a distributed, multi-project background task processor. It allows developers to register execution worker nodes, configure distinct priority queues (High, Medium, Low) with concurrency limits, define custom Retry/Backoff policies, and submit immediate, delayed, scheduled, or recurring (cron-based) jobs. It implements automated queue polling, execution concurrency safety, live logging, and dead-letter queue (DLQ) isolation for failed tasks.

### Frontend Dashboard & Page Descriptions

1.  **Login & Registration Pages**
    - Secure user onboarding and session management using JWT (JSON Web Tokens) and bcrypt hashing. Users log in to view their scoped workspace.
2.  **Dashboard**
    - The core monitoring hub. Provides high-level metrics including total jobs processed, failure rates, active workers, queue throughput charts, and live job success/failure ratios.
3.  **Workspace / Projects Page**
    - Allows users to create and toggle between separate project environments (e.g., *Food Delivery* vs. *Production Billing*). All queues, jobs, and metrics are dynamically isolated by the chosen workspace.
4.  **Queue Management**
    - View, create, and pause background queues. Allows setting queue priorities, maximum concurrency limits, and custom retry policies (e.g. Exponential Backoff).
5.  **Job Explorer**
    - The interactive job hub. Submit new background jobs by defining type, timeout, and a custom JSON payload. View a live table of jobs: `queued`, `running`, `completed`, or `failed`.
6.  **Dead Letter Queue (DLQ)**
    - Captures jobs that have exhausted all configured retries. Offers debugging insights (error messages, stack traces) and a one-click **Retry** button to re-queue the task once the underlying issue is resolved.
7.  **Execution History**
    - An audit trail of every job run attempt. Displays details on start/end times, worker node assignments, attempt counters, and interactive log consoles showing step-by-step stdout/stderr output from the running task executor.
8.  **Workers**
    - Tracks all active and offline worker daemon instances. Monitored through live heartbeat signals; tells you which worker node is processing which jobs and its current load.
9.  **Settings**
    - Workspace settings, credentials adjustments, and configurations for retry templates.
PS D:\Codity_AI\frontend> npm run dev
PS D:\Codity_AI> backend\venv\Scripts\activate; $env:PYTHONPATH="."; python -m backend.app.worker.daemon
admin@demo.com
admin123
