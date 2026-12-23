import logging
import re

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)


SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; "
        "script-src 'none'; "
        "style-src 'none'; "
        "img-src 'none'; "
        "connect-src 'self'; "
        "frame-ancestors 'none';"
    ),
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-XSS-Protection": "1; mode=block",
    "Permissions-Policy": (
        "camera=(), microphone=(), geolocation=(), "
        "payment=(), usb=(), bluetooth=()"
    ),
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "Pragma": "no-cache",
}

CACHEABLE_PATHS = {"/docs", "/redoc", "/openapi.json"}


_SQL_INJECTION_PATTERN = re.compile(
    r"""
    (
        (?:^|\s)--
      | --\s*$
      | ;\s*(?:drop|delete|insert|update|alter|select|exec|shutdown)\b
      | /\*
      | \*/
      | '\s*(?:or|and|union|select|insert|update
              |delete|drop|create|alter|exec)\s
      | \b(union\s+select
           |select\s+\S+.*\bfrom\b
           |insert\s+into
           |drop\s+table
           |drop\s+database
           |exec\s*\(
           |execute\s*\(
           |xp_cmdshell
           |information_schema
           |pg_sleep
           |waitfor\s+delay
          )\b
    )
    """,
    re.IGNORECASE | re.VERBOSE,
)

_SHELL_INJECTION_PATTERN = re.compile(
    r"(\.\./|\.\.\\|/etc/passwd|/etc/shadow|/bin/sh|/bin/bash"
    r"|cmd\.exe|powershell|`[^`]+`|\$\([^)]+\)|\beval\b)",
    re.IGNORECASE,
)

MAX_PARAM_LENGTH = 2000


class SecurityMiddleware(BaseHTTPMiddleware):

    async def dispatch(self, request: Request, call_next) -> Response:
        guard_result = self._check_inputs(request)
        if guard_result:
            client_ip = (
                request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
                or (request.client.host if request.client else "unknown")
            )
            logger.warning(
                "Security guard rejected %s %s | reason: %s | ip: %s",
                request.method, request.url.path, guard_result, client_ip,
            )
            return JSONResponse(
                status_code=400,
                content={"detail": "Request contains invalid characters."},
            )

        response = await call_next(request)

        for header, value in SECURITY_HEADERS.items():
            if header in ("Cache-Control", "Pragma") and request.url.path in CACHEABLE_PATHS:
                continue
            response.headers[header] = value

        if "Server" in response.headers:
            del response.headers["Server"]
        if "X-Powered-By" in response.headers:
            del response.headers["X-Powered-By"]

        return response

    def _check_inputs(self, request: Request) -> str | None:
        for key, value in request.query_params.items():
            if len(key) > 200:
                return f"query key too long ({len(key)} chars)"
            if len(value) > MAX_PARAM_LENGTH:
                return f"query param '{key}' too long ({len(value)} chars)"
            if _SQL_INJECTION_PATTERN.search(value):
                return f"SQL injection pattern in '{key}'"
            if _SHELL_INJECTION_PATTERN.search(value):
                return f"shell injection pattern in '{key}'"
        return None
