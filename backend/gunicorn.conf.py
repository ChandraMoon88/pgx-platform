"""
Gunicorn configuration for production.

Uses UvicornWorker so each Gunicorn worker is a full async Uvicorn
event loop. This gives you:
  - True parallelism across CPU cores (multiple OS processes)
  - Full async concurrency within each worker (thousands of in-flight
    requests per worker, not just one at a time like sync Flask)

Worker count formula: (2 × CPU cores) + 1
  - 2-core cloud VM  → 5 workers
  - 4-core cloud VM  → 9 workers
  - 8-core cloud VM  → 17 workers

Run with:
    gunicorn app.main:app -c gunicorn.conf.py
"""
import multiprocessing
import os

# ── Workers ──────────────────────────────────────────────────────────────────

# Auto-detect from WORKERS env var, else (2 × cores) + 1
_env_workers = int(os.environ.get("WORKERS", "0"))
workers = _env_workers if _env_workers > 0 else (multiprocessing.cpu_count() * 2) + 1

# Each worker is a full async Uvicorn event loop
worker_class = "uvicorn.workers.UvicornWorker"

# ── Networking ────────────────────────────────────────────────────────────────

bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"

# How many connections each worker keeps in its backlog queue while busy
backlog = 2048

# ── Timeouts ─────────────────────────────────────────────────────────────────

# Gemini Vision (prescription OCR) can take 20-40s under load.
# Keep timeout comfortably above that.
timeout = 120

# How long a worker can be silent during graceful shutdown
graceful_timeout = 30

# ── Keep-alive ────────────────────────────────────────────────────────────────

# Nginx upstream keep-alive is 65s; set this slightly higher so Gunicorn
# never closes a connection that Nginx still considers alive.
keepalive = 75

# ── Worker lifecycle ─────────────────────────────────────────────────────────

# Restart workers after this many requests to prevent memory leaks
# (e.g., pandas DataFrames pinned in ETL scripts loaded at import time)
max_requests = 1000
max_requests_jitter = 100          # random ±100 so all workers don't restart simultaneously

# ── Logging ──────────────────────────────────────────────────────────────────

loglevel = os.environ.get("LOG_LEVEL", "info")
accesslog = "-"                    # stdout → collected by Docker / cloud logging
errorlog = "-"                     # stderr
access_log_format = (
    '%(h)s %(l)s %(u)s %(t)s "%(r)s" %(s)s %(b)s '
    '"%(f)s" "%(a)s" %(D)sµs'
)

# ── Process naming ────────────────────────────────────────────────────────────

proc_name = "pharma-api"

# ── Hooks ────────────────────────────────────────────────────────────────────

def on_starting(server):
    server.log.info(
        "Starting %s with %d workers (UvicornWorker)", proc_name, workers
    )

def worker_exit(server, worker):
    server.log.info("Worker %d exited", worker.pid)
