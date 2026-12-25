import logging
import threading
import time
import uuid

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.cache import cache
from app.config import get_settings, validate_production_settings
from app.database import check_db_connection, get_connection_budget
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.security import SecurityMiddleware
from app.routers import auth, catalog, cds_workflow, config_meta, pharma, pgx, prescription, upload, reports, support, semantic
from app.schemas import HealthResponse
from app.services.gemini_service import get_ai_runtime_status, get_model_priority, redact_identifiers

settings = get_settings()

_METRICS_LOCK = threading.Lock()
_REQUEST_METRICS = {"total": 0, "status_5xx": 0}


class _PhiScrubFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            msg = record.getMessage()
            scrubbed = redact_identifiers(msg)
            if scrubbed != msg:
                record.msg = scrubbed
                record.args = ()
        except Exception:
            pass
        return True


logging.basicConfig(
    level=logging.INFO if settings.ENVIRONMENT == "production" else logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
for _h in logging.getLogger().handlers:
    _h.addFilter(_PhiScrubFilter())
logger = logging.getLogger(__name__)

if settings.ENVIRONMENT == "production":
    validate_production_settings(settings)
    if not settings.gemini_key:
        logger.warning("GEMINI_API_KEY or GOOGLE_API_KEY not configured in production; AI Vision OCR will use local fallback.")

app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Unified backend for the pharma intelligence platform: drug/OTC catalog "
        "search, AI-assisted drug-drug / drug-food / symptom analysis with "
        "pharmacogenomics grounding, and prescription-image extraction."
    ),
    version="1.0.0",
    docs_url="/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url="/redoc" if settings.ENVIRONMENT != "production" else None,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=settings.cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(SecurityMiddleware)

app.add_middleware(RateLimitMiddleware)



@app.on_event("startup")
async def startup():
    validate_production_settings(settings)
    logger.info("Starting %s (env=%s)", settings.APP_NAME, settings.ENVIRONMENT)
    if settings.AUTO_MIGRATE:
        logger.info("AUTO_MIGRATE is ignored inside the application; execute 'alembic upgrade head' externally.")
    configured_res_model = (getattr(settings, "LLM_RESOLUTION_MODEL", "") or "").strip()
    if "1.5" in configured_res_model:
        logger.warning("Configured LLM_RESOLUTION_MODEL '%s' refers to a retired family; falling back to %s.", configured_res_model, get_model_priority()[0])
    db_ok = await check_db_connection()
    if not db_ok:
        logger.error("Database connection failed runtime-role and RLS checks at startup.")
        raise RuntimeError(
            "Backend startup blocked: after migrations, provision a unique password for pgx_app_user, "
            "configure DATABASE_URL and DATABASE_URL_APP_SYNC with that secret, and verify tenant RLS."
        )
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



@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    req_id = request.headers.get("X-Request-Id") or uuid.uuid4().hex[:16]
    request.state.request_id = req_id
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    with _METRICS_LOCK:
        _REQUEST_METRICS["total"] += 1
        if response.status_code >= 500:
            _REQUEST_METRICS["status_5xx"] += 1
    response.headers["X-Process-Time"] = f"{elapsed:.4f}s"
    response.headers["X-Request-Id"] = req_id
    return response


_STATUS_ERROR_DEFAULTS: dict[int, tuple[str, str]] = {
    400: ("BAD_REQUEST", "Check the request parameters and try again."),
    401: ("AUTH_REQUIRED", "Sign in again to obtain an active session and retry."),
    403: ("FORBIDDEN", "Contact your institutional administrator if you need access."),
    404: ("NOT_FOUND", "Verify the resource identifier and try again."),
    409: ("CONFLICT", "Resolve the conflict described in the message before retrying."),
    413: ("FILE_TOO_LARGE", "Upload a smaller file (maximum 50 MB)."),
    415: ("UNSUPPORTED_MEDIA_TYPE", "Upload one of the supported genotype file formats."),
    422: ("VALIDATION_ERROR", "Review the invalid input fields and resubmit."),
    429: ("RATE_LIMIT_EXCEEDED", "Wait briefly before retrying or contact your administrator."),
    502: ("UPSTREAM_UNAVAILABLE", "Retry shortly; an external service is temporarily unavailable."),
    503: ("SERVICE_UNAVAILABLE", "Service is temporarily unavailable; retry shortly."),
}


def _safe_error_message(raw: object, fallback: str) -> str:
    msg = str(raw or "").strip()
    if not msg:
        return fallback
    low = msg.lower()
    if "traceback (most recent call last)" in low or "sqlalchemy.exc" in low or "psycopg2" in low or "asyncpg." in low:
        return fallback
    return msg


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    req_id = getattr(request.state, "request_id", None) or uuid.uuid4().hex[:16]
    default_code, default_action = _STATUS_ERROR_DEFAULTS.get(
        exc.status_code, (f"HTTP_{exc.status_code}", "Review the error details and retry.")
    )
    if isinstance(exc.detail, dict):
        raw_body = dict(exc.detail)
        message = _safe_error_message(raw_body.get("message") or raw_body.get("detail"), "Request failed.")
        code = str(raw_body.get("code") or raw_body.get("error_code") or default_code)
        action = str(raw_body.get("action") or default_action)
        body = {
            **raw_body,
            "code": code,
            "message": message,
            "detail": message,
            "request_id": req_id,
            "action": action,
        }
    else:
        message = _safe_error_message(exc.detail, "Request failed.")
        body = {
            "code": default_code,
            "message": message,
            "detail": message,
            "request_id": req_id,
            "action": default_action,
        }
    return JSONResponse(status_code=exc.status_code, content=body, headers={"X-Request-Id": req_id})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    req_id = getattr(request.state, "request_id", None) or uuid.uuid4().hex[:16]
    sanitized_errors = []
    messages: list[str] = []
    for err in exc.errors():
        loc_parts = [str(p) for p in (err.get("loc") or ()) if p != "body"]
        field_name = ".".join(loc_parts) or "request"
        msg = _safe_error_message(err.get("msg"), "Invalid value")
        sanitized_errors.append({"field": field_name, "message": msg, "type": str(err.get("type") or "value_error")})
        messages.append(f"{field_name}: {msg}")
    summary = "; ".join(messages[:5]) if messages else "Request validation failed."
    return JSONResponse(
        status_code=422,
        content={
            "code": "VALIDATION_ERROR",
            "message": summary,
            "detail": summary,
            "request_id": req_id,
            "action": "Check the highlighted fields and resubmit.",
            "errors": sanitized_errors,
        },
        headers={"X-Request-Id": req_id},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    req_id = getattr(request.state, "request_id", None) or uuid.uuid4().hex[:16]
    # Exception tracebacks from database drivers can contain genotype values and
    # bound SQL parameters. Keep the request reference and exception class only.
    logger.error(
        "Unhandled exception [%s] on %s %s (%s)",
        req_id,
        request.method,
        request.url.path,
        type(exc).__name__,
    )
    message = "Internal server error. Please try again later."
    return JSONResponse(
        status_code=500,
        content={
            "code": "INTERNAL_ERROR",
            "message": message,
            "detail": message,
            "request_id": req_id,
            "action": "Retry your request. If the issue persists, share the request_id with support.",
        },
        headers={"X-Request-Id": req_id},
    )



app.include_router(auth.router)
app.include_router(auth.admin_router)
app.include_router(catalog.router)
app.include_router(pharma.router)
app.include_router(pgx.router)
app.include_router(prescription.router)
app.include_router(upload.router)
app.include_router(cds_workflow.router)
app.include_router(reports.router)
app.include_router(config_meta.router)
app.include_router(config_meta.admin_config_router)
app.include_router(reports.public_report_router)
app.include_router(support.router)
app.include_router(semantic.router)

for _route in app.routes:
    _rpath = getattr(_route, "path", "")
    if _rpath.startswith("/api/") and not _rpath.startswith("/api/cds/"):
        _cds_counterpart = "/api/cds/" + _rpath[len("/api/"):]
        if any(getattr(r, "path", "") == _cds_counterpart for r in app.routes):
            _route.deprecated = True


@app.get("/", response_model=HealthResponse, include_in_schema=False)
@app.get("/health", response_model=HealthResponse, tags=["health"])
@app.get("/api/health", response_model=HealthResponse, tags=["health"])
async def health():
    db_ok = await check_db_connection()
    from app.cache import _get_redis
    await _get_redis()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        database=db_ok,
        gemini_configured=bool(settings.gemini_key),
        connection_budget=get_connection_budget(),
        ai_status=get_ai_runtime_status(),
    )


@app.get("/health/live", tags=["health"])
@app.get("/api/health/live", tags=["health"])
async def health_live():
    return {"status": "alive"}


@app.get("/health/ready", tags=["health"])
@app.get("/api/health/ready", tags=["health"])
async def health_ready(response: Response):
    db_ok = await check_db_connection()
    if not db_ok:
        response.status_code = 503
        return {"status": "not_ready", "database": False}
    return {"status": "ready", "database": True}


@app.get("/metrics", include_in_schema=False)
async def prometheus_metrics():
    db_ok = 1 if await check_db_connection() else 0
    budget = get_connection_budget()
    ai_stat = get_ai_runtime_status()
    with _METRICS_LOCK:
        total_req = _REQUEST_METRICS["total"]
        err_5xx = _REQUEST_METRICS["status_5xx"]
    lines = [
        "# HELP pgx_http_requests_total Total HTTP requests handled",
        "# TYPE pgx_http_requests_total counter",
        f"pgx_http_requests_total {total_req}",
        "# HELP pgx_http_5xx_total Total HTTP 5xx responses",
        "# TYPE pgx_http_5xx_total counter",
        f"pgx_http_5xx_total {err_5xx}",
        "# HELP pgx_db_up Database connectivity status",
        "# TYPE pgx_db_up gauge",
        f"pgx_db_up {db_ok}",
        "# HELP pgx_db_pool_max_connections Configured total DB connection budget",
        "# TYPE pgx_db_pool_max_connections gauge",
        f"pgx_db_pool_max_connections {budget['max_total_connections']}",
        "# HELP pgx_ai_circuit_open AI circuit breaker state (1=open, 0=closed)",
        "# TYPE pgx_ai_circuit_open gauge",
        f"pgx_ai_circuit_open {1 if ai_stat['circuit_state'] == 'open' else 0}",
    ]
    return PlainTextResponse("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")
