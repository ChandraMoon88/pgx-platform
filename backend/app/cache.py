"""
Redis-backed cache with graceful no-op fallback.

If Redis is unreachable or REDIS_URL is blank, every cache call silently
becomes a no-op so the app keeps running -- just without caching. This
means a Redis outage never brings down the API, it just makes it slower
and uses more Gemini quota until Redis recovers.

Usage:
    from app.cache import cache

    # Store a value
    await cache.set("key", value, ttl=300)

    # Read it back (returns None on miss or if Redis is down)
    value = await cache.get("key")

    # Decorator pattern for functions that return JSON-serialisable data
    @cache.cached(ttl=3600, key_prefix="categories")
    async def expensive_function(arg):
        ...
"""
import asyncio
import functools
import hashlib
import json
import logging
from typing import Any, Callable, Optional

logger = logging.getLogger(__name__)

_redis_client = None
_redis_available: bool | None = None   # None = not yet tested


async def _get_redis():
    """Returns a connected redis.asyncio client, or None if unavailable."""
    global _redis_client, _redis_available

    if _redis_available is False:
        return None

    if _redis_client is not None:
        return _redis_client

    from app.config import get_settings
    settings = get_settings()

    if not settings.redis_enabled:
        _redis_available = False
        return None

    try:
        import redis.asyncio as aioredis
        client = aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
            retry_on_timeout=False,
        )
        await client.ping()
        _redis_client = client
        _redis_available = True
        logger.info("Redis connected: %s", settings.REDIS_URL.split("@")[-1])
        return _redis_client
    except Exception as e:
        _redis_available = False
        logger.warning("Redis unavailable (%s) — running without cache.", e)
        return None


class Cache:
    """Thin async Redis wrapper with JSON serialisation and no-op fallback."""

    async def get(self, key: str) -> Optional[Any]:
        client = await _get_redis()
        if client is None:
            return None
        try:
            raw = await client.get(key)
            return json.loads(raw) if raw is not None else None
        except Exception as e:
            logger.debug("Cache GET error [%s]: %s", key, e)
            return None

    async def set(self, key: str, value: Any, ttl: int = 300) -> None:
        client = await _get_redis()
        if client is None:
            return
        try:
            await client.setex(key, ttl, json.dumps(value, default=str))
        except Exception as e:
            logger.debug("Cache SET error [%s]: %s", key, e)

    async def delete(self, key: str) -> None:
        client = await _get_redis()
        if client is None:
            return
        try:
            await client.delete(key)
        except Exception as e:
            logger.debug("Cache DELETE error [%s]: %s", key, e)

    async def delete_pattern(self, pattern: str) -> int:
        """Deletes all keys matching a glob pattern. Returns count deleted."""
        client = await _get_redis()
        if client is None:
            return 0
        try:
            keys = await client.keys(pattern)
            if keys:
                return await client.delete(*keys)
            return 0
        except Exception as e:
            logger.debug("Cache DELETE_PATTERN error [%s]: %s", pattern, e)
            return 0

    async def close(self) -> None:
        global _redis_client, _redis_available
        if _redis_client:
            try:
                await _redis_client.aclose()
            except Exception:
                pass
        _redis_client = None
        _redis_available = None

    def make_key(self, prefix: str, *args, **kwargs) -> str:
        """Deterministic cache key from prefix + arguments."""
        raw = json.dumps({"args": args, "kwargs": kwargs}, sort_keys=True, default=str)
        digest = hashlib.sha256(raw.encode()).hexdigest()[:16]
        return f"pharma:{prefix}:{digest}"

    def cached(self, ttl: int, key_prefix: str):
        """
        Decorator for async functions that return JSON-serialisable data.

        Usage:
            @cache.cached(ttl=3600, key_prefix="categories")
            async def get_categories(session):
                ...
        """
        def decorator(fn: Callable):
            @functools.wraps(fn)
            async def wrapper(*args, **kwargs):
                # Build key from args that are JSON-serialisable (skip sessions etc.)
                safe_args = []
                for a in args:
                    try:
                        json.dumps(a)
                        safe_args.append(a)
                    except (TypeError, ValueError):
                        safe_args.append(type(a).__name__)

                key = self.make_key(key_prefix, *safe_args, **kwargs)
                cached_val = await self.get(key)
                if cached_val is not None:
                    return cached_val

                result = await fn(*args, **kwargs)
                await self.set(key, result, ttl=ttl)
                return result
            return wrapper
        return decorator


cache = Cache()
