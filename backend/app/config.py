"""
Centralized configuration, loaded from environment variables / .env.

Nothing in this codebase hardcodes a secret -- everything sensitive
(API keys, DB credentials) must come from the environment. See
.env.example for the full list of variables this app understands.
"""
from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- App ---
    APP_NAME: str = "Pharma Intelligence Unified API"
    PORT: int = 8000
    ENVIRONMENT: str = "development"  # development | production
    AUTO_MIGRATE: bool = True

    # --- Database (PostgreSQL ONLY) ---
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/pgx_platform"
    DATABASE_URL_SYNC: str = "postgresql://postgres:postgres@localhost:5432/pgx_platform"

    # --- CORS ---
    ALLOWED_ORIGINS: str = "*"

    # --- Gemini / Google AI ---
    GEMINI_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""

    # --- Authentication ---
    SECRET_KEY: str = "change_this_to_a_random_secret_in_production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # --- Redis (caching + rate limiting) ---
    # Set to empty string "" to disable Redis entirely (falls back to no-cache mode)
    REDIS_URL: str = "redis://redis:6379/0"

    # --- Workers (Gunicorn) ---
    # 0 = auto-detect: (2 * CPU cores) + 1
    WORKERS: int = 0

    # --- Cache TTLs (seconds) ---
    CACHE_TTL_CATEGORIES: int = 3600        # 1 hour  — categories rarely change
    CACHE_TTL_SEARCH: int = 300             # 5 min   — search suggestions
    CACHE_TTL_AI_INSIGHT: int = 86400       # 24 hours — same drugs → same Gemini answer
    CACHE_TTL_PRODUCT: int = 600            # 10 min  — individual product pages

    # --- Rate limiting (requests per minute per IP) ---
    RATE_LIMIT_CATALOG: int = 120           # search / product listing
    RATE_LIMIT_AI: int = 20                 # AI interaction / food / symptom calls
    RATE_LIMIT_PRESCRIPTION: int = 10       # image OCR (heavy, Gemini Vision)
    RATE_LIMIT_PGX: int = 15                # genome file upload + star-allele analysis (CPU-bound parsing)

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


@lru_cache
def get_settings() -> Settings:
    return Settings()
