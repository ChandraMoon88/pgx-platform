import os
from functools import lru_cache
from pathlib import Path
from typing import List
from urllib.parse import unquote, urlparse

from pydantic_settings import BaseSettings, SettingsConfigDict

_ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(_ENV_FILE), env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "Pharma Intelligence Unified API"
    PORT: int = 8000
    ENVIRONMENT: str = "development"
    AUTO_MIGRATE: bool = False

    DATABASE_URL: str = "postgresql+asyncpg://pgx_app_user:replace-me@localhost:5432/pgx_platform"
    # Optional request-time psycopg URL. Defaults to DATABASE_URL with the async driver removed.
    DATABASE_URL_APP_SYNC: str = ""
    # Alembic and operator-run ETL only; never use this privileged connection in request handlers.
    DATABASE_URL_SYNC: str = "postgresql://postgres:postgres@localhost:5432/pgx_platform"
    PGX_INPUT_ENCRYPTION_KEY: str = ""
    PGX_ENCRYPTION_KEY_ID: str = "k1"
    PGX_PREVIOUS_ENCRYPTION_KEYS: str = ""
    AUDIT_ANCHOR_DIR: str = ""

    ALLOWED_ORIGINS: str = "*"

    GEMINI_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""
    GEMINI_PRIMARY_MODEL: str = "gemini-2.5-flash"
    GEMINI_FALLBACK_MODELS: str = "gemini-2.5-flash-lite,gemini-2.0-flash"
    GEMINI_TIMEOUT_SECONDS: float = 30.0
    GEMINI_CIRCUIT_BREAKER_THRESHOLD: int = 5
    GEMINI_CIRCUIT_RESET_SECONDS: int = 60
    LLM_RESOLUTION_PROVIDER: str = "gemini"
    LLM_SELF_HOSTED_URL: str = ""
    LLM_RESOLUTION_MODEL: str = "gemini-2.5-flash"
    LLM_RESOLUTION_DAILY_CAP: int = 200
    SEMANTIC_MAX_TEXT_LENGTH: int = 4000
    PGX_DOSAGE_BUILD: str = "unspecified"
    PGX_DOSAGE_COUNTED_ALLELE: str = "alt"
    PGX_ENFORCE_APPROVED_ONLY: bool = False
    PGX_PHARMACOLOGIST_REVIEWER_EMAIL: str = ""
    # Single source for the organization assumed when a token carries no
    # organization_id. Override per deployment via env; never hardcode elsewhere.
    DEFAULT_ORGANIZATION_ID: str = "default"
    EHR_FHIR_ENDPOINT: str = ""
    # Absolute base for public report-verification links/QRs (e.g. https://verify.example.org).
    # Empty = emit relative /verify/<hash> links only; never invent a domain.
    PUBLIC_VERIFY_BASE_URL: str = ""

    SECRET_KEY: str = "change_this_to_a_random_secret_in_production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    JWT_ISSUER: str = "pharmasafe-api"
    JWT_AUDIENCE: str = "pharmasafe-clients"
    TRUSTED_PROXY_IPS: str = "127.0.0.1,::1"

    REDIS_URL: str = "redis://redis:6379/0"

    WORKERS: int = 0
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 5
    DB_SYNC_POOL_MIN: int = 1
    DB_SYNC_POOL_MAX: int = 4
    DB_STATEMENT_TIMEOUT_MS: int = 15000
    DB_IDLE_TX_TIMEOUT_MS: int = 30000
    ALLOW_STATIC_FALLBACK: bool = False

    CACHE_TTL_CATEGORIES: int = 3600
    CACHE_TTL_SEARCH: int = 300
    CACHE_TTL_AI_INSIGHT: int = 86400
    CACHE_TTL_PRODUCT: int = 600

    RATE_LIMIT_CATALOG: int = 120
    RATE_LIMIT_AI: int = 20
    RATE_LIMIT_PRESCRIPTION: int = 10
    RATE_LIMIT_PGX: int = 15
    RATE_LIMIT_AUTH: int = 10
    RATE_LIMIT_PUBLIC_VERIFY: int = 20
    RATE_LIMIT_SEMANTIC: int = 30

    def verify_url_for(self, verification_hash: str) -> str:
        base = (self.PUBLIC_VERIFY_BASE_URL or "").strip().rstrip("/")
        return f"{base}/verify/{verification_hash}" if base and verification_hash else ""

    @property
    def gemini_key(self) -> str:
        return self.GEMINI_API_KEY or self.GOOGLE_API_KEY

    @property
    def cors_origins(self) -> List[str]:
        if self.ALLOWED_ORIGINS.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def redis_enabled(self) -> bool:
        return bool(self.REDIS_URL and self.REDIS_URL.strip())

    @property
    def runtime_sync_database_url(self) -> str:
        raw = (self.DATABASE_URL_APP_SYNC or self.DATABASE_URL or "").strip()
        return (
            raw.replace("postgresql+asyncpg://", "postgresql://")
            .replace("postgresql+psycopg2://", "postgresql://")
            .replace("postgresql+psycopg://", "postgresql://")
        )


_WEAK_SECRET_VALUES = frozenset(
    {
        "",
        "change-this-development-secret",
        "change_this_to_a_random_secret_in_production",
        "replace-with-a-long-random-secret",
    }
)

_PLACEHOLDER_DATABASE_PASSWORDS = frozenset(
    {"", "replace-me", "replace-with-a-long-random-password", "configure-in-secret-manager"}
)


_DEV_BYPASS_ENV_FLAGS = (
    "DISABLE_AUTH",
    "DEV_AUTH_BYPASS",
    "SKIP_AUTH",
    "ALLOW_OFFLINE_TOKEN",
    "ALLOW_STATIC_FALLBACK",
    "TESTING",
    "DEBUG",
)


def validate_production_settings(settings: Settings) -> None:
    if (settings.ENVIRONMENT or "").strip().lower() != "production":
        return
    secret = (settings.SECRET_KEY or "").strip()
    if secret in _WEAK_SECRET_VALUES or len(secret) < 32:
        raise RuntimeError(
            "Production startup blocked: SECRET_KEY must be set to a random secret of at least 32 characters."
        )
    enc_key = (settings.PGX_INPUT_ENCRYPTION_KEY or "").strip()
    if not enc_key or enc_key == "generate-a-fernet-key-and-keep-it-secret":
        raise RuntimeError(
            "Production startup blocked: PGX_INPUT_ENCRYPTION_KEY must be configured."
        )
    if settings.AUTO_MIGRATE:
        raise RuntimeError(
            "Production startup blocked: AUTO_MIGRATE must be false in production."
        )
    if settings.ALLOW_STATIC_FALLBACK:
        raise RuntimeError(
            "Production startup blocked: ALLOW_STATIC_FALLBACK cannot be enabled in production."
        )
    for setting_name in ("DATABASE_URL", "DATABASE_URL_APP_SYNC"):
        database_url = (getattr(settings, setting_name, "") or "").strip()
        if not database_url and setting_name == "DATABASE_URL_APP_SYNC":
            database_url = (settings.DATABASE_URL or "").strip()
        parsed_url = urlparse(database_url)
        username = unquote(parsed_url.username or "")
        if username != "pgx_app_user":
            raise RuntimeError(
                f"Production startup blocked: {setting_name} must authenticate as pgx_app_user (NOBYPASSRLS)."
            )
        password = unquote(parsed_url.password or "")
        if password.lower() in _PLACEHOLDER_DATABASE_PASSWORDS or len(password) < 32:
            raise RuntimeError(
                "Production startup blocked: provision a unique pgx_app_user password of at least 32 characters "
                "after migrations, then configure it in the runtime database URLs."
            )
    for flag in _DEV_BYPASS_ENV_FLAGS:
        val = (os.environ.get(flag) or "").strip().lower()
        if val in {"1", "true", "yes", "on"}:
            raise RuntimeError(
                f"Production startup blocked: development/bypass flag '{flag}' cannot be enabled in production."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()
