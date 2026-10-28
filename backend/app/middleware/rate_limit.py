"""
Per-IP rate limiting middleware using Redis sliding-window counters.

Falls back gracefully to no-rate-limiting if Redis is unavailable --
this keeps the API alive during a Redis outage, at the cost of
temporarily removing rate protection (acceptable for a cache outage).

Rate limits are configured per endpoint group in Settings:
    RATE_LIMIT_CATALOG       = 120 req/min  (search, products, categories)
    RATE_LIMIT_AI            = 20  req/min  (Gemini interaction / food / symptoms)
    RATE_LIMIT_PRESCRIPTION  = 10  req/min  (image OCR -- heaviest endpoint)
    RATE_LIMIT_PGX           = 15  req/min  (genome file upload + star-allele analysis)

Response headers added to every request (like GitHub's API):
    X-RateLimit-Limit      -- your limit for this endpoint group
    X-RateLimit-Remaining  -- requests left this minute
    X-RateLimit-Reset      -- UTC epoch second when the window resets
"""
import logging
import time
from typing import Optional

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import get_settings

logger = logging.getLogger(__name__)

# Path prefix → (limit_setting_attr, group_label)
RATE_LIMIT_RULES = [
    ("/api/prescription",       "RATE_LIMIT_PRESCRIPTION",  "prescription"),
    ("/api/pgx",                "RATE_LIMIT_PGX",           "pgx"),
    ("/api/analyze-",           "RATE_LIMIT_AI",            "ai"),
    ("/api/search-symptoms",    "RATE_LIMIT_AI",            "ai"),
    ("/api/dietary-suggestions","RATE_LIMIT_AI",            "ai"),
    ("/api/autocomplete",       "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/search",             "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/products",           "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/categories",         "RATE_LIMIT_CATALOG",       "catalog"),
]

# Paths that bypass rate limiting entirely
EXEMPT_PATHS = {"/", "/api/health", "/docs", "/redoc", "/openapi.json"}


def _get_client_ip(request: Request) -> str:
    """
    Returns the real client IP, respecting X-Forwarded-For set by Nginx.
    Falls back to the direct connection IP.
    """
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def _check_rate_limit(ip: str, group: str, limit: int) -> tuple[bool, int, int, int]:
    """
    Sliding-window rate limit using a Redis sorted set per (ip, group).
    Returns: (allowed, current_count, limit, reset_epoch)
    """
    from app.cache import _get_redis

    client = await _get_redis()
    if client is None:
        # Redis down → allow everything (fail open)
        return True, 0, limit, int(time.time()) + 60

    now = time.time()
    window_start = now - 60          # 1-minute sliding window
    reset_at = int(now) + 60
    key = f"rl:{group}:{ip}"

    try:
        pipe = client.pipeline()
        # Remove entries older than the window
        await pipe.zremrangebyscore(key, 0, window_start)
        # Add this request with current timestamp as score
        await pipe.zadd(key, {str(now): now})
        # Count requests in window
        await pipe.zcard(key)
        # Expire the key after 2 minutes (cleanup)
        await pipe.expire(key, 120)
        results = await pipe.execute()

        count = results[2]
        allowed = count <= limit
        return allowed, count, limit, reset_at
    except Exception as e:
        logger.debug("Rate limit check error: %s", e)
        return True, 0, limit, reset_at


class RateLimitMiddleware(BaseHTTPMiddleware):

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path

        if path in EXEMPT_PATHS:
            return await call_next(request)

        settings = get_settings()

        # Find the matching rule
        matched_limit: Optional[int] = None
        matched_group: Optional[str] = None

        for prefix, limit_attr, group in RATE_LIMIT_RULES:
            if path.startswith(prefix):
                matched_limit = getattr(settings, limit_attr, 60)
                matched_group = group
                break

        if matched_limit is None:
            # No rule matched → unconstrained endpoint (health, docs etc.)
            return await call_next(request)

        ip = _get_client_ip(request)
        allowed, count, limit, reset_at = await _check_rate_limit(ip, matched_group, matched_limit)

        if not allowed:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": (
                        f"Rate limit exceeded: {limit} requests/minute for {matched_group} endpoints. "
                        f"Try again after {reset_at}."
                    ),
                    "retry_after": reset_at - int(time.time()),
                },
                headers={
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": "0",
                    "X-RateLimit-Reset": str(reset_at),
                    "Retry-After": str(reset_at - int(time.time())),
                },
            )

        response = await call_next(request)

        remaining = max(0, limit - count)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        response.headers["X-RateLimit-Reset"] = str(reset_at)
        return response
