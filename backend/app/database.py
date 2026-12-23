from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar, Token
from typing import AsyncIterator, Iterator

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Session

from app.config import get_settings


class Base(DeclarativeBase):
    pass


_CURRENT_ORG_ID: ContextVar[str | None] = ContextVar("pgx_current_org_id", default=None)


def get_current_org_id() -> str | None:
    return _CURRENT_ORG_ID.get()


def set_current_org_id(org_id: str | None) -> Token[str | None]:
    clean = str(org_id).strip() if org_id else None
    return _CURRENT_ORG_ID.set(clean)


def reset_current_org_id(token: Token[str | None]) -> None:
    _CURRENT_ORG_ID.reset(token)


@contextmanager
def org_context(org_id: str | None) -> Iterator[str | None]:
    """Bind tenant org_id for SQLAlchemy/sync transactions in the current async task or thread."""
    tok = set_current_org_id(org_id)
    try:
        yield get_current_org_id()
    finally:
        reset_current_org_id(tok)


@event.listens_for(Session, "after_begin")
def _apply_rls_org_after_begin(session, transaction, connection) -> None:
    """Propagate app.current_org_id via SET LOCAL / set_config on every Postgres transaction."""
    if connection.dialect.name != "postgresql":
        return
    org_id = session.info.get("org_id") or _CURRENT_ORG_ID.get()
    if org_id:
        connection.execute(
            text("SELECT set_config('app.current_org_id', :oid, true)"),
            {"oid": org_id},
        )


async def set_session_org_id(session: AsyncSession, org_id: str | None) -> None:
    """Bind tenant org_id both on the AsyncSession/ContextVar and the active DB transaction."""
    clean = str(org_id).strip() if org_id else None
    set_current_org_id(clean)
    session.info["org_id"] = clean
    if clean:
        bind = session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            await session.execute(
                text("SELECT set_config('app.current_org_id', :oid, true)"),
                {"oid": clean},
            )


_engine = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine():
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = create_async_engine(
            settings.DATABASE_URL,
            pool_pre_ping=True,
            pool_size=max(1, int(getattr(settings, "DB_POOL_SIZE", 5))),
            max_overflow=max(0, int(getattr(settings, "DB_MAX_OVERFLOW", 5))),
            connect_args={
                "server_settings": {
                    "statement_timeout": str(getattr(settings, "DB_STATEMENT_TIMEOUT_MS", 15000)),
                    "idle_in_transaction_session_timeout": str(getattr(settings, "DB_IDLE_TX_TIMEOUT_MS", 30000)),
                }
            },
            future=True,
        )
    return _engine


def get_connection_budget() -> dict[str, int]:
    settings = get_settings()
    workers = int(getattr(settings, "WORKERS", 0) or 0)
    if workers <= 0:
        workers = 4
    async_per_worker = max(1, int(getattr(settings, "DB_POOL_SIZE", 5))) + max(
        0, int(getattr(settings, "DB_MAX_OVERFLOW", 5))
    )
    sync_per_worker = max(1, int(getattr(settings, "DB_SYNC_POOL_MAX", 4)))
    total_max = workers * (async_per_worker + sync_per_worker)
    return {
        "workers": workers,
        "async_per_worker": async_per_worker,
        "sync_per_worker": sync_per_worker,
        "max_total_connections": total_max,
        "statement_timeout_ms": int(getattr(settings, "DB_STATEMENT_TIMEOUT_MS", 15000)),
        "idle_in_transaction_session_timeout_ms": int(getattr(settings, "DB_IDLE_TX_TIMEOUT_MS", 30000)),
    }


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            bind=get_engine(), expire_on_commit=False, class_=AsyncSession
        )
    return _session_factory


async def get_db() -> AsyncIterator[AsyncSession]:
    token = set_current_org_id(get_current_org_id())
    session_factory = get_session_factory()
    try:
        async with session_factory() as session:
            yield session
    finally:
        reset_current_org_id(token)


@asynccontextmanager
async def session_scope(org_id: str | None = None) -> AsyncIterator[AsyncSession]:
    token = set_current_org_id(org_id if org_id is not None else get_current_org_id())
    session_factory = get_session_factory()
    try:
        async with session_factory() as session:
            if org_id:
                session.info["org_id"] = org_id
            yield session
    finally:
        reset_current_org_id(token)


async def check_db_connection() -> bool:
    global _engine, _session_factory
    from sqlalchemy import text

    for attempt in range(2):
        try:
            async with get_engine().connect() as conn:
                await conn.execute(text("SELECT 1"))
                if conn.dialect.name == "postgresql":
                    identity = (
                        await conn.execute(
                            text(
                                """
                                SELECT session_user, current_user, r.rolsuper, r.rolbypassrls
                                FROM pg_roles r
                                WHERE r.rolname = session_user
                                """
                            )
                        )
                    ).one()
                    session_user, current_user, is_superuser, bypasses_rls = identity
                    if (
                        session_user != "pgx_app_user"
                        or current_user != "pgx_app_user"
                        or is_superuser
                        or bypasses_rls
                    ):
                        raise RuntimeError(
                            "Runtime database connection must authenticate as pgx_app_user with NOBYPASSRLS."
                        )
                    visible_patients = await conn.execute(
                        text("SELECT count(*) FROM clinical_patients")
                    )
                    if visible_patients.scalar_one() != 0:
                        raise RuntimeError(
                            "Runtime database connection exposes tenant rows without organization context."
                        )
            return True
        except Exception:
            if attempt == 0 and _engine is not None:
                try:
                    await _engine.dispose()
                except Exception:
                    pass
                _engine = None
                _session_factory = None
                continue
            return False
    return False
