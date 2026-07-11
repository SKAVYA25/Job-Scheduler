import time
import logging
import random

logger = logging.getLogger(__name__)

def send_welcome_email(payload, log_fn):
    log_fn("INFO", f"Sending welcome email to {payload.get('email', 'unknown')}...")
    time.sleep(2)
    log_fn("INFO", f"Email successfully sent to {payload.get('email', 'unknown')}!")
    return {"status": "sent", "recipient": payload.get("email")}

def process_video_chunks(payload, log_fn):
    chunk_id = payload.get("chunk_id", 0)
    source_url = payload.get("source_url", "")
    log_fn("INFO", f"Downloading video chunk {chunk_id} from {source_url}...")
    time.sleep(3)
    log_fn("INFO", f"Processing chunk {chunk_id} (rendering effects)...")
    time.sleep(4)
    log_fn("INFO", f"Uploading output chunk {chunk_id} back to storage...")
    time.sleep(1)
    log_fn("INFO", f"Chunk {chunk_id} processing complete!")
    return {"chunk_id": chunk_id, "processed": True}

def cleanup_temp_files(payload, log_fn):
    log_fn("INFO", "Scanning temporary directory /tmp/scheduler/...")
    time.sleep(2)
    deleted_count = random.randint(10, 100)
    log_fn("INFO", f"Deleted {deleted_count} files older than 24 hours.")
    return {"deleted_files": deleted_count}

def long_running_simulation(payload, log_fn):
    duration = payload.get("duration_seconds", 10)
    log_fn("INFO", f"Starting heavy numerical simulation of {duration}s...")
    for i in range(1, duration + 1):
        time.sleep(1)
        log_fn("INFO", f"Simulation progress: {int(i / duration * 100)}% complete.")
    return {"simulation": "success"}

def fail_transiently(payload, log_fn):
    log_fn("INFO", "Initializing fragile API connection...")
    time.sleep(1)
    if random.random() < 0.7:
        log_fn("ERROR", "API connection failed due to rate limits (HTTP 429).")
        raise RuntimeError("Transient failure: Third-party API rate limit hit.")
    log_fn("INFO", "Fragile API call succeeded!")
    return {"status": "success"}

# Registry mapping task names in job payload to actual Python callables
TASK_REGISTRY = {
    "send_welcome_email": send_welcome_email,
    "process_video_chunks": process_video_chunks,
    "cleanup_temp_files": cleanup_temp_files,
    "long_running_simulation": long_running_simulation,
    "fail_transiently": fail_transiently
}
