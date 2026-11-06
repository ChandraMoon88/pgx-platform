from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "Pharma Intelligence Unified API"
    PORT: int = 8000
    ENVIRONMENT: str = "development"
    AUTO_MIGRATE: bool = True

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/pgx_platform"
    DATABASE_URL_SYNC: str = "postgresql://postgres:postgres@localhost:5432/pgx_platform"

    ALLOWED_ORIGINS: str = "*"

    GEMINI_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""

    SECRET_KEY: str = "change_this_to_a_random_secret_in_production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    REDIS_URL: str = "redis://redis:6379/0"

    WORKERS: int = 0

    CACHE_TTL_CATEGORIES: int = 3600
    CACHE_TTL_SEARCH: int = 300
    CACHE_TTL_AI_INSIGHT: int = 86400
    CACHE_TTL_PRODUCT: int = 600

    RATE_LIMIT_CATALOG: int = 120
    RATE_LIMIT_AI: int = 20
    RATE_LIMIT_PRESCRIPTION: int = 10
    RATE_LIMIT_PGX: int = 15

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
