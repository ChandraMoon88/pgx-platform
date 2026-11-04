"""
Single unified FastAPI application — production-ready.

Replaces three separate processes from the old setup:
  - backend/server.py          (Flask, port 5050) -> app.routers.catalog
  - backend_pharma/app.py      (Flask, port 5001) -> app.routers.pharma
  - backend/app.py Streamlit "MediScript AI"      -> app.routers.prescription

Run (development):
    uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

Run (production — use gunicorn.conf.py):
    gunicorn app.main:app -c gunicorn.conf.py
"""
import logging
import os
import subprocess
import sys
import time
from pathlib import Path
import asyncio

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.cache import cache
from app.config import get_settings
from app.database import check_db_connection
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.security import SecurityMiddleware
from app.routers import auth, catalog, cds_workflow, pharma, pgx, prescription, upload, reports
from app.schemas import HealthResponse

settings = get_settings()


def _apply_development_migrations() -> None:
    """Keep direct Uvicorn development runs aligned with the database schema."""
    root = Path(__file__).resolve().parents[1]
    env = os.environ.copy()
    if settings.DATABASE_URL_SYNC:
        env["DATABASE_URL_SYNC"] = settings.DATABASE_URL_SYNC
    if settings.DATABASE_URL:
        env["DATABASE_URL"] = settings.DATABASE_URL

    commands = [
        [sys.executable, "scripts/prepare_migrations.py"],
        [sys.executable, "-m", "alembic", "upgrade", "head"],
    ]
    for command in commands:
        result = subprocess.run(
            command,
            cwd=root,
            capture_output=True,
            text=True,
            timeout=120,
            env=env,
        )
        if result.stdout:
            logger.info("Migration output:\n%s", result.stdout.strip())
        if result.returncode != 0:
            logger.warning(
                "Migration notice for '%s':\n%s",
                " ".join(command),
                result.stderr.strip() or result.stdout.strip(),
            )
            break

if settings.ENVIRONMENT == "production":
    if not settings.gemini_key:
        raise RuntimeError("GEMINI_API_KEY or GOOGLE_API_KEY must be configured in production.")
    if not settings.SECRET_KEY or settings.SECRET_KEY in {
        "change-this-development-secret",
        "change_this_to_a_random_secret_in_production",
    }:
        raise RuntimeError("A unique SECRET_KEY must be configured in production.")

logging.basicConfig(
    level=logging.INFO if settings.ENVIRONMENT == "production" else logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Unified backend for the pharma intelligence platform: drug/OTC catalog "
        "search, AI-assisted drug-drug / drug-food / symptom analysis with "
        "pharmacogenomics grounding, and prescription-image extraction."
    ),
    version="1.0.0",
    # Disable docs in production (optional — comment out if you want docs in prod)
    docs_url="/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url="/redoc" if settings.ENVIRONMENT != "production" else None,
)

# ── Middlewares (order matters: outermost runs first on request, last on response) ──

# 1. CORS — must be before rate limiting so preflight OPTIONS passes through
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=settings.cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 2. Security headers + input guard
app.add_middleware(SecurityMiddleware)

# 3. Rate limiting — applied after CORS and security, before business logic
app.add_middleware(RateLimitMiddleware)


# ── Lifespan events ──

@app.on_event("startup")
async def startup():
    logger.info("Starting %s (env=%s)", settings.APP_NAME, settings.ENVIRONMENT)
    if settings.ENVIRONMENT == "development" and settings.AUTO_MIGRATE:
        await asyncio.to_thread(_apply_development_migrations)
    db_ok = await check_db_connection()
    if not db_ok:
        logger.error("Database connection failed at startup!")
    else:
        logger.info("Database connected.")

    if settings.redis_enabled:
        from app.cache import _get_redis
        client = await _get_redis()
        if client:
            logger.info("Redis connected.")
        else:
            logger.warning("Redis unavailable — running without cache/rate limiting.")


@app.on_event("shutdown")
async def shutdown():
    await cache.close()
    logger.info("Shutdown complete.")


# ── Request timing (adds X-Process-Time header to every response) ──

@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Process-Time"] = f"{elapsed:.4f}s"
    return response


# ── Global exception handler ──

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again later."},
    )


# ── Routers ──

app.include_router(auth.router)
app.include_router(auth.admin_router)
app.include_router(auth.public_router)
app.include_router(catalog.router)
app.include_router(pharma.router)
app.include_router(pgx.router)
app.include_router(prescription.router)
app.include_router(upload.router)
app.include_router(cds_workflow.router)
app.include_router(reports.router)
app.include_router(reports.public_report_router)


# ── Health ──

@app.get("/", response_model=HealthResponse, include_in_schema=False)
@app.get("/api/health", response_model=HealthResponse, tags=["health"])
async def health():
    db_ok = await check_db_connection()
    from app.cache import _get_redis
    redis_client = await _get_redis()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        database=db_ok,
        gemini_configured=bool(settings.gemini_key),
    )
