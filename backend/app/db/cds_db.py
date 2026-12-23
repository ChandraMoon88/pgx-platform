import logging
import os
import threading
from typing import Any, List, Optional, Tuple, Union

import psycopg2
from psycopg2.pool import ThreadedConnectionPool

from app.config import get_settings
from app.database import get_current_org_id

logger = logging.getLogger("cds_db")

_POOL_LOCK = threading.Lock()
_SYNC_POOL: Optional[ThreadedConnectionPool] = None
_SYNC_POOL_DSN: Optional[str] = None


def _resolve_sync_dsn() -> str:
    settings = get_settings()
    raw = (
        os.environ.get("DATABASE_URL_APP_SYNC")
        or settings.DATABASE_URL_APP_SYNC
        or os.environ.get("DATABASE_URL")
        or settings.DATABASE_URL
    )
    if not raw:
        raise RuntimeError("Runtime database URL is not configured.")
    return (
        raw.replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
        .replace("postgresql+asyncpg://", "postgresql://")
    )


def assert_safe_cds_db_target(dsn: str) -> None:
    guard = (os.environ.get("PGX_TEST_DB_GUARD") or "").strip().lower()
    if guard in {"1", "true", "strict"} and os.environ.get("PYTEST_CURRENT_TEST"):
        db_name = dsn.rsplit("/", 1)[-1].split("?")[0].lower()
        if "test" not in db_name:
            raise RuntimeError(
                f"Blocked test sync DB connection to non-test database '{db_name}' under PGX_TEST_DB_GUARD."
            )


def _get_sync_pool(dsn: str) -> ThreadedConnectionPool:
    global _SYNC_POOL, _SYNC_POOL_DSN
    settings = get_settings()
    with _POOL_LOCK:
        if _SYNC_POOL is None or _SYNC_POOL_DSN != dsn or _SYNC_POOL.closed:
            if _SYNC_POOL is not None and not _SYNC_POOL.closed:
                _SYNC_POOL.closeall()
            minconn = max(1, int(getattr(settings, "DB_SYNC_POOL_MIN", 1)))
            maxconn = max(minconn, int(getattr(settings, "DB_SYNC_POOL_MAX", 4)))
            stmt_ms = int(getattr(settings, "DB_STATEMENT_TIMEOUT_MS", 15000))
            idle_ms = int(getattr(settings, "DB_IDLE_TX_TIMEOUT_MS", 30000))
            options = f"-c statement_timeout={stmt_ms} -c idle_in_transaction_session_timeout={idle_ms}"
            _SYNC_POOL = ThreadedConnectionPool(minconn, maxconn, dsn=dsn, options=options)
            _SYNC_POOL_DSN = dsn
        return _SYNC_POOL


def reset_cds_db_pool() -> None:
    global _SYNC_POOL, _SYNC_POOL_DSN
    with _POOL_LOCK:
        if _SYNC_POOL is not None and not _SYNC_POOL.closed:
            _SYNC_POOL.closeall()
        _SYNC_POOL = None
        _SYNC_POOL_DSN = None


class CompactRow(dict):
    def __init__(self, values: List[Any], keys: List[str]):
        super().__init__(zip(keys, values))
        self._values = list(values)
        self._keys = list(keys)

    def __getitem__(self, item: Union[str, int]) -> Any:
        if isinstance(item, int):
            return self._values[item]
        return super().__getitem__(item)

    def get(self, key: Any, default: Any = None) -> Any:
        if isinstance(key, int):
            try:
                return self._values[key]
            except IndexError:
                return default
        return super().get(key, default)


class PGCursorWrapper:
    def __init__(self, raw_cursor):
        self._cur = raw_cursor
        self.lastrowid: Optional[int] = None

    def execute(self, sql: str, params: Union[Tuple, List] = ()):
        sql_pg = sql.replace("?", "%s")
        is_insert = sql_pg.strip().upper().startswith("INSERT INTO")
        has_returning = "RETURNING" in sql_pg.upper()

        if is_insert and not has_returning:
            try_sql = sql_pg.rstrip().rstrip(";") + " RETURNING id;"
            try:
                self._cur.execute(try_sql, params or ())
                row = self._cur.fetchone()
                if row:
                    self.lastrowid = row[0]
                return self
            except Exception:
                self._cur.connection.rollback()

        self._cur.execute(sql_pg, params or ())
        return self

    def fetchone(self) -> Optional[CompactRow]:
        row = self._cur.fetchone()
        if row is None:
            return None
        if not self._cur.description:
            return None
        keys = [d[0] for d in self._cur.description]
        return CompactRow(row, keys)

    def fetchall(self) -> List[CompactRow]:
        rows = self._cur.fetchall()
        if not rows:
            return []
        keys = [d[0] for d in self._cur.description]
        return [CompactRow(r, keys) for r in rows]

    def close(self):
        self._cur.close()


class PGConnectionWrapper:
    def __init__(self, dsn: str, pool: Optional[ThreadedConnectionPool] = None, org_id: Optional[str] = None):
        self._pool = pool
        self.conn = pool.getconn() if pool is not None else psycopg2.connect(dsn)
        self.conn.autocommit = True
        active_org = org_id if org_id is not None else get_current_org_id()
        self.set_org(active_org)

    def set_org(self, org_id: Optional[str]) -> None:
        val = str(org_id).strip() if org_id else ""
        with self.conn.cursor() as cur:
            cur.execute("SELECT set_config('app.current_org_id', %s, false)", (val,))

    def cursor(self) -> PGCursorWrapper:
        return PGCursorWrapper(self.conn.cursor())

    def execute(self, sql: str, params: Union[Tuple, List] = ()) -> PGCursorWrapper:
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def close(self):
        if self._pool is not None and not self._pool.closed:
            try:
                if not self.conn.closed:
                    try:
                        with self.conn.cursor() as cur:
                            cur.execute("SELECT set_config('app.current_org_id', '', false)")
                    except Exception:
                        pass
                    self._pool.putconn(self.conn)
                else:
                    self._pool.putconn(self.conn, close=True)
                return
            except Exception:
                pass
        self.conn.close()


def get_cds_db(org_id: Optional[str] = None) -> PGConnectionWrapper:
    pg_dsn = _resolve_sync_dsn()
    assert_safe_cds_db_target(pg_dsn)
    try:
        pool = _get_sync_pool(pg_dsn)
        return PGConnectionWrapper(pg_dsn, pool=pool, org_id=org_id)
    except Exception as e:
        logger.error(f"PostgreSQL connection failed: {e}")
        raise RuntimeError(f"PostgreSQL connection error: {e}. The platform operates strictly on PostgreSQL.")
