"""
PostgreSQL native database adapter for Clinical Decision Support (CDS) Workflow.
Provides unified query execution, automatic '?' to '%s' parameter translation,
and row index/key duality (dict + tuple behavior).
STRICTLY POSTGRESQL ONLY — No SQLite.
"""
import logging
from typing import Any, List, Optional, Tuple, Union

import psycopg2
from psycopg2.extras import RealDictCursor

from app.config import get_settings

logger = logging.getLogger("cds_db")
settings = get_settings()


class CompactRow(dict):
    """
    A dict subclass that also supports integer index access row[0].
    """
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
        # Check if INSERT statement without RETURNING to capture lastrowid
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
    def __init__(self, dsn: str):
        self.conn = psycopg2.connect(dsn)
        self.conn.autocommit = True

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
        self.conn.close()


def get_cds_db() -> PGConnectionWrapper:
    """
    Returns a PostgreSQL database connection for CDS workflow.
    STRICTLY PostgreSQL ONLY.
    """
    pg_dsn = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://").replace("postgresql+asyncpg://", "postgresql://")
    if not pg_dsn or "localhost" not in pg_dsn:
        pg_dsn = "postgresql://postgres:postgres@localhost:5432/pgx_platform"

    try:
        return PGConnectionWrapper(pg_dsn)
    except Exception as e:
        logger.error(f"PostgreSQL connection failed: {e}")
        raise RuntimeError(f"PostgreSQL connection error: {e}. The platform operates strictly on PostgreSQL.")
