from collections import defaultdict, deque
import ipaddress
import logging
import threading
import time
from typing import Optional

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import get_settings

logger = logging.getLogger(__name__)

_LOCAL_RL_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_LOCAL_RL_LOCK = threading.Lock()

RATE_LIMIT_RULES = [
    ("/api/auth/login",         "RATE_LIMIT_AUTH",          "auth"),
    ("/api/auth/signup",        "RATE_LIMIT_AUTH",          "auth"),
    ("/api/auth/refresh",       "RATE_LIMIT_AUTH",          "auth"),
    ("/api/public/verify",      "RATE_LIMIT_PUBLIC_VERIFY", "public_verify"),
    ("/api/prescription",       "RATE_LIMIT_PRESCRIPTION",  "prescription"),
    ("/api/semantic",           "RATE_LIMIT_SEMANTIC",      "semantic"),
    ("/api/pgx",                "RATE_LIMIT_PGX",           "pgx"),
    ("/api/analyze-",           "RATE_LIMIT_AI",            "ai"),
    ("/api/search-symptoms",    "RATE_LIMIT_AI",            "ai"),
    ("/api/dietary-suggestions","RATE_LIMIT_AI",            "ai"),
    ("/api/autocomplete",       "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/search",             "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/products",           "RATE_LIMIT_CATALOG",       "catalog"),
    ("/api/categories",         "RATE_LIMIT_CATALOG",       "catalog"),
]

EXEMPT_PATHS = {"/", "/api/health", "/docs", "/redoc", "/openapi.json"}


def reset_local_rate_limits() -> None:
    with _LOCAL_RL_LOCK:
        _LOCAL_RL_BUCKETS.clear()


def _is_trusted_proxy(peer_ip: str, trusted_raw: str) -> bool:
    for entry in (trusted_raw or "").split(","):
        candidate = entry.strip()
        if not candidate:
            continue
        if candidate == peer_ip:
            return True
        if "/" in candidate:
            try:
                if ipaddress.ip_address(peer_ip) in ipaddress.ip_network(candidate, strict=False):
                    return True
            except ValueError:
                continue
    return False


def _get_client_ip(request: Request) -> str:
    peer_ip = request.client.host if request.client else "unknown"
    settings = get_settings()
    trusted_raw = getattr(settings, "TRUSTED_PROXY_IPS", "") or ""
    if _is_trusted_proxy(peer_ip, trusted_raw):
        forwarded = request.headers.get("X-Forwarded-For") or request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return peer_ip


async def _check_rate_limit(ip: str, group: str, limit: int) -> tuple[bool, int, int, int]:
    from app.cache import _get_redis

    client = await _get_redis()
    if client is None:
        now = time.time()
        window_start = now - 60
        reset_at = int(now) + 60
        bucket_key = f"{group}:{ip}"
        with _LOCAL_RL_LOCK:
            dq = _LOCAL_RL_BUCKETS[bucket_key]
            while dq and dq[0] < window_start:
                dq.popleft()
            dq.append(now)
            count = len(dq)
        return count <= limit, count, limit, reset_at

    now = time.time()
    window_start = now - 60
    reset_at = int(now) + 60
    key = f"rl:{group}:{ip}"

    try:
        pipe = client.pipeline()
        await pipe.zremrangebyscore(key, 0, window_start)
        await pipe.zadd(key, {str(now): now})
        await pipe.zcard(key)
        await pipe.expire(key, 120)
        results = await pipe.execute()

        count = results[2]
        allowed = count <= limit
        return allowed, count, limit, reset_at
    except Exception as e:
        logger.debug("Rate limit Redis fallback error: %s", e)
        if group in ("auth", "public_verify", "pgx"):
            with _LOCAL_RL_LOCK:
                dq = _LOCAL_RL_BUCKETS[f"{group}:{ip}"]
                while dq and dq[0] < window_start:
                    dq.popleft()
                dq.append(now)
                count = len(dq)
            return count <= limit, count, limit, reset_at
        return True, 0, limit, reset_at


class RateLimitMiddleware(BaseHTTPMiddleware):

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path

        if path in EXEMPT_PATHS:
            return await call_next(request)

        settings = get_settings()

        matched_limit: Optional[int] = None
        matched_group: Optional[str] = None

        for prefix, limit_attr, group in RATE_LIMIT_RULES:
            if path.startswith(prefix):
                default_limit = 20 if group == "public_verify" else 60
                matched_limit = getattr(settings, limit_attr, default_limit)
                matched_group = group
                break

        if matched_limit is None:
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
