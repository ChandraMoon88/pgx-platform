"""
Security compliance middleware.

Adds security headers to every API response that are not already handled
by Nginx, so the app is secure even when deployed without Nginx (local dev,
behind a different reverse proxy, etc.).

Headers added:
  Content-Security-Policy     -- restricts resource origins (API-only service)
  Strict-Transport-Security   -- force HTTPS for 1 year
  X-Content-Type-Options      -- prevents MIME sniffing
  X-Frame-Options             -- blocks clickjacking
  X-XSS-Protection            -- legacy XSS filter
  Permissions-Policy          -- disables browser features we don't need
  Referrer-Policy             -- limits referrer leakage
  Cache-Control               -- prevents caching of medical data responses

Input sanitization guard (OWASP A03 - Injection):
  Rejects requests whose query parameters contain SQL injection or shell
  injection patterns. This is defence-in-depth -- SQLAlchemy parameterized
  queries already prevent actual injection, but early rejection:
    - Creates an audit log entry of the attempt
    - Reduces load from automated scanners
    - Satisfies compliance requirements
"""
import logging
import re

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

# ── Security headers ──────────────────────────────────────────────────────────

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

# ── Injection detection patterns ──────────────────────────────────────────────

# SQL injection: covers quoted injections, UNION-based, stacked queries,
# comment sequences, and common stored procedure calls
_SQL_INJECTION_PATTERN = re.compile(
    r"""
    (
        --                                          # SQL comment
      | ;                                           # statement terminator
      | /\*                                         # block comment open
      | \*/                                         # block comment close
      | '\s*(or|and|union|select|insert|update
             |delete|drop|create|alter|exec)\s      # quoted keyword injection
      | \b(union\s+select                           # UNION SELECT (unquoted)
           |select\s+\S+.*\bfrom\b                 # SELECT ... FROM
           |insert\s+into                           # INSERT INTO
           |drop\s+table                            # DROP TABLE
           |drop\s+database                         # DROP DATABASE
           |exec\s*\(                               # EXEC(
           |execute\s*\(                            # EXECUTE(
           |xp_cmdshell                             # SQL Server shell
           |information_schema                      # schema enumeration
           |pg_sleep                                # time-based blind SQLi
           |waitfor\s+delay                         # MSSQL time-based
          )\b
    )
    """,
    re.IGNORECASE | re.VERBOSE,
)

# Shell injection / path traversal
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

        if "Server" in response.headers: del response.headers["Server"]
        if "X-Powered-By" in response.headers: del response.headers["X-Powered-By"]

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
