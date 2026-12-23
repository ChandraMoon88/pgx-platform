import multiprocessing
import os


_env_workers = int(os.environ.get("WORKERS", "0"))
workers = _env_workers if _env_workers > 0 else min(4, (multiprocessing.cpu_count() * 2) + 1)

worker_class = "uvicorn.workers.UvicornWorker"


bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"

backlog = 2048


timeout = 120

graceful_timeout = 30


keepalive = 75


max_requests = 1000
max_requests_jitter = 100


loglevel = os.environ.get("LOG_LEVEL", "info")
accesslog = "-"
errorlog = "-"
access_log_format = (
    '%(h)s %(l)s %(u)s %(t)s "%(r)s" %(s)s %(b)s '
    '"%(f)s" "%(a)s" %(D)sµs'
)


proc_name = "pharma-api"


def on_starting(server):
    server.log.info(
        "Starting %s with %d workers (UvicornWorker)", proc_name, workers
    )

def worker_exit(server, worker):
    server.log.info("Worker %d exited", worker.pid)
