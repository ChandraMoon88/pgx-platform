"""Read-only live PostgreSQL data-quality and data-contract checks for the PGx platform.

Connects directly to the running PostgreSQL database (``--dsn``, then the
``PGX_DQ_DSN`` environment variable, then ``DATABASE_URL_SYNC`` from
``backend/.env``) inside a READ ONLY session and reports:

* structural issues (missing primary keys, unvalidated constraints, invalid or
  missing indexes, backup tables left behind);
* hidden-link orphans such as genotype rows whose ``sample_id`` is not a
  ``samples.sample_code``;
* genotype encoding problems (mixed 0/1/2 dosage and allele-letter calls,
  indel/no-call values mixed into plus/minus alleles, missing genome builds,
  unverified strand/dosage conventions, out-of-range allele frequencies);
* category / taxonomy drift (CPIC levels, variant types, product types, retired
  pairs, missing prescription flags, plus every column in the EDA data contract);
* reference-release health (single active release, pinned versions, validation
  status, staleness, bundle completeness, stuck uploads, source-load freshness);
* schema, row-count and NULL-rate drift against a saved baseline snapshot.

The shipped ``data_quality_contract.json`` is the EDA-bootstrapped contract from
``pgx_production_eda_notebook.ipynb`` (section 22): its allowed values and
ranges describe what is in the data today, so a domain owner must review and
tighten them before treating violations as defects.  The shipped
``data_quality_baseline.json`` is likewise a snapshot of table/column
metadata, row counts and NULL percentages describing the database as-is on the
capture date -- including known defects -- so it detects drift from that
state, not "goodness".  Never refresh the baseline to make a failing check
pass; fix the source defect first, then refresh after an intentional
migration or reference load, and review the diff::

    python backend/scripts/check_data_quality.py \
        --write-baseline backend/scripts/data_quality_baseline.json

Run this in CI / on a schedule as a least-privilege read-only PostgreSQL role
(see ``data_quality_readonly_role.sql``) and route the JSON report's per-check
``owner`` to a named human; see ``DATA_QUALITY_CHECK.md``.

Exit codes: 0 = accepted, 1 = check threshold reached (``--fail-on``), 2 = usage,
configuration or connection error.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable, Optional

import psycopg2
import psycopg2.extras

SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings  # noqa: E402
try:
    from ._data_paths import optional_data_file  # noqa: E402
except ImportError:
    from _data_paths import optional_data_file  # noqa: E402

DEFAULT_CONTRACT_PATH = optional_data_file("backend/scripts/data_quality_contract.json")
DEFAULT_BASELINE_PATH = optional_data_file("backend/scripts/data_quality_baseline.json")
REPORT_SCHEMA_VERSION = 1
BASELINE_SCHEMA_VERSION = 1

MAX_DETAIL_ITEMS = 50
MAX_ALLOWED_VALUES = 30
MAX_ALLOWED_VALUE_LENGTH = 80

CPIC_LEVELS = ("A", "A/B", "B", "B/C", "C", "C/D", "D", "Retired")
MASTER_PGX_RULE_CPIC_LEVELS = ("A", "Actionable", "B", "C", "Level 1A")
VARIANT_TYPES = ("snv", "deletion", "insertion", "repeat")
PRODUCT_TYPES = ("DRUG", "OTC")
VALID_GENOME_BUILDS = ("GRCh37", "GRCh38")
STRING_DATA_TYPES = {"text", "character varying", "character", "varchar", "char"}
NUMERIC_DATA_TYPES = {"integer", "bigint", "smallint", "numeric", "double precision", "real", "decimal"}
CORE_RELEASE_TABLES = (
    "public.master_genes",
    "public.master_variants",
    "public.master_alleles",
    "public.master_pgx_rules",
    "public.canonical_drugs",
    "public.knowledge_release_genes",
    "public.gene_phenotype_map",
)


# ---------------------------------------------------------------------------
# Result types / registry
# ---------------------------------------------------------------------------


@dataclass
class Outcome:
    status: str
    summary: str
    observed: Any = None
    details: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class CheckResult:
    id: str
    category: str
    title: str
    owner: str
    status: str
    summary: str
    observed: Any = None
    details: list[dict[str, Any]] = field(default_factory=list)
    duration_ms: int = 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "category": self.category,
            "title": self.title,
            "owner": self.owner,
            "status": self.status,
            "summary": self.summary,
            "observed": self.observed,
            "details": self.details,
            "duration_ms": self.duration_ms,
        }


@dataclass(frozen=True)
class CheckSpec:
    id: str
    category: str
    title: str
    owner: str
    run: Callable[["CheckContext"], Outcome]


CHECKS: list[CheckSpec] = []


def ok(summary: str, observed: Any = None, details: Optional[list[dict[str, Any]]] = None) -> Outcome:
    return Outcome("pass", summary, observed, details or [])


def warn(summary: str, observed: Any = None, details: Optional[list[dict[str, Any]]] = None) -> Outcome:
    return Outcome("warn", summary, observed, details or [])


def fail(summary: str, observed: Any = None, details: Optional[list[dict[str, Any]]] = None) -> Outcome:
    return Outcome("fail", summary, observed, details or [])


def skip(summary: str, observed: Any = None) -> Outcome:
    return Outcome("skip", summary, observed, [])


class CheckSkipped(Exception):
    """Raised when a check cannot run because its schema prerequisites are absent."""


def register(check_id: str, category: str, title: str, owner: str):
    def decorator(fn: Callable[["CheckContext"], Outcome]):
        def runner(ctx: "CheckContext") -> CheckResult:
            started = time.perf_counter()
            try:
                outcome = fn(ctx)
            except CheckSkipped as exc:
                outcome = skip(str(exc))
            except psycopg2.Error as exc:
                first_line = (exc.pgerror or str(exc) or exc.__class__.__name__).strip().splitlines()
                outcome = Outcome("error", f"SQL error: {(first_line[0] if first_line else 'unknown')[:400]}")
            except Exception as exc:  # keep one broken check from hiding the rest of the report
                outcome = Outcome("error", f"{type(exc).__name__}: {str(exc)[:400]}")
            duration_ms = int(round((time.perf_counter() - started) * 1000))
            return CheckResult(
                id=check_id,
                category=category,
                title=title,
                owner=owner,
                status=outcome.status,
                summary=outcome.summary,
                observed=outcome.observed,
                details=outcome.details[:MAX_DETAIL_ITEMS],
                duration_ms=duration_ms,
            )

        CHECKS.append(CheckSpec(check_id, category, title, owner, runner))
        return fn

    return decorator


# ---------------------------------------------------------------------------
# Small utilities
# ---------------------------------------------------------------------------


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _json_default(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return "<binary>"
    return str(value)


def _quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


def _split_qualified(name: str) -> tuple[str, str]:
    parts = str(name).split(".", 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        raise ValueError(f"Expected schema-qualified table name, got {name!r}")
    return parts[0], parts[1]


def _quote_table(qualified: str) -> str:
    schema, table = _split_qualified(qualified)
    return f"{_quote_ident(schema)}.{_quote_ident(table)}"


def _normalise_dsn(raw: str) -> str:
    for prefix in ("postgresql+psycopg2://", "postgresql+psycopg://", "postgresql+asyncpg://"):
        if raw.startswith(prefix):
            return "postgresql://" + raw[len(prefix):]
    return raw


def _display_path(path: Optional[Path]) -> Optional[str]:
    if path is None:
        return None
    try:
        return str(path.resolve().relative_to(BACKEND_DIR.parent.resolve())).replace("\\", "/")
    except ValueError:
        return path.name


def _fmt_counts(counts: dict[str, int], limit: int = 8) -> str:
    items = sorted(counts.items(), key=lambda kv: kv[1], reverse=True)
    text = ", ".join(f"{key}={value:,}" for key, value in items[:limit])
    if len(items) > limit:
        text += f", +{len(items) - limit} more"
    return text


def _value_counts(rows: list[tuple[Any, Any]]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for value, count in rows:
        n = int(count or 0)
        if n <= 0:
            continue
        key = "<null>" if value is None else str(value)
        counts[key] = counts.get(key, 0) + n
    return counts


class CheckContext:
    def __init__(
        self,
        conn: Any,
        options: argparse.Namespace,
        contract: Optional[dict[str, Any]],
        baseline: Optional[dict[str, Any]],
        snapshot: dict[str, Any],
    ) -> None:
        self.conn = conn
        self.options = options
        self.contract = contract
        self.baseline = baseline
        self.snapshot = snapshot
        self.contract_tables: dict[str, dict[str, Any]] = contract if isinstance(contract, dict) else {}
        self.baseline_tables: dict[str, dict[str, Any]] = (
            baseline.get("tables", {}) if isinstance(baseline, dict) else {}
        )

    def query(self, sql: str, params: Any = None) -> list[tuple[Any, ...]]:
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            if cur.description is None:
                return []
            return cur.fetchall()

    def query_dicts(self, sql: str, params: Any = None) -> list[dict[str, Any]]:
        with self.conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            if cur.description is None:
                return []
            return [dict(row) for row in cur.fetchall()]

    def scalar(self, sql: str, params: Any = None) -> Any:
        rows = self.query(sql, params)
        return rows[0][0] if rows else None

    def has_table(self, qualified: str) -> bool:
        return qualified in self.snapshot.get("tables", {})

    def columns(self, qualified: str) -> dict[str, dict[str, Any]]:
        return self.snapshot.get("tables", {}).get(qualified, {}).get("columns", {})

    def has_columns(self, qualified: str, *columns: str) -> bool:
        table_columns = self.columns(qualified)
        return all(column in table_columns for column in columns)

    def require_columns(self, qualified: str, *columns: str) -> None:
        if not self.has_table(qualified):
            raise CheckSkipped(f"table {qualified} is not present")
        table_columns = self.columns(qualified)
        missing = [column for column in columns if column not in table_columns]
        if missing:
            raise CheckSkipped(f"column(s) {', '.join(missing)} missing from {qualified}")


# ---------------------------------------------------------------------------
# Snapshot capture / comparison helpers
# ---------------------------------------------------------------------------


def capture_snapshot(conn: Any) -> dict[str, Any]:
    """Capture table/column metadata, exact row counts and NULL counts in one pass."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT n.nspname || '.' || c.relname
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname IN ('public', 'cpic')
              AND c.relispartition = FALSE
              AND c.relkind IN ('r', 'p')
              AND c.relname !~* 'backup'
            ORDER BY 1
            """
        )
        tables = [row[0] for row in cur.fetchall()]

        cur.execute(
            """
            SELECT table_schema || '.' || table_name, column_name, data_type
            FROM information_schema.columns
            WHERE table_schema IN ('public', 'cpic')
            ORDER BY table_schema, table_name, ordinal_position
            """
        )
        columns_by_table: dict[str, list[tuple[str, str]]] = {}
        for table, column, data_type in cur.fetchall():
            columns_by_table.setdefault(table, []).append((column, data_type))

        cur.execute("SELECT current_database()")
        database = cur.fetchone()[0]

    snapshot_tables: dict[str, Any] = {}
    for table in tables:
        columns = columns_by_table.get(table, [])
        try:
            sql = f"SELECT count(*) FROM {_quote_table(table)}"
            if columns:
                null_exprs = ", ".join(
                    f"count(*) FILTER (WHERE {_quote_ident(column)} IS NULL)" for column, _ in columns
                )
                sql = f"SELECT count(*) AS __rows, {null_exprs} FROM {_quote_table(table)}"
            with conn.cursor() as cur:
                cur.execute(sql)
                row = cur.fetchone()
        except psycopg2.Error as exc:
            first_line = (exc.pgerror or str(exc)).strip().splitlines()
            snapshot_tables[table] = {
                "error": (first_line[0] if first_line else "query failed")[:300],
                "row_count": None,
                "columns": {
                    column: {"data_type": data_type, "null_count": None, "null_pct": None}
                    for column, data_type in columns
                },
            }
            continue
        row_count = int(row[0] or 0)
        column_stats: dict[str, Any] = {}
        for index, (column, data_type) in enumerate(columns, start=1):
            null_count = int(row[index] or 0)
            null_pct = round((null_count * 100.0) / row_count, 4) if row_count else 0.0
            column_stats[column] = {
                "data_type": data_type,
                "null_count": null_count,
                "null_pct": null_pct,
            }
        snapshot_tables[table] = {"row_count": row_count, "columns": column_stats}

    return {
        "schema_version": BASELINE_SCHEMA_VERSION,
        "generated_at": _utc_now(),
        "database": database,
        "purpose": (
            "Snapshot of the database as-is at capture time for drift detection only; "
            "NOT an approved-good baseline. Known defects present at capture remain "
            "defects until fixed at source -- do not refresh this file to silence a "
            "failing check."
        ),
        "tables": snapshot_tables,
    }


def compare_schemas(
    baseline_tables: dict[str, dict[str, Any]],
    live_tables: dict[str, dict[str, Any]],
) -> Outcome:
    baseline_keys = set(baseline_tables)
    live_keys = set(live_tables)
    missing_tables = sorted(baseline_keys - live_keys)
    new_tables = sorted(live_keys - baseline_keys)

    missing_columns: list[dict[str, str]] = []
    new_columns: list[dict[str, str]] = []
    type_changes: list[dict[str, str]] = []
    for table in sorted(baseline_keys & live_keys):
        bcols = baseline_tables[table].get("columns", {}) or {}
        lcols = live_tables[table].get("columns", {}) or {}
        for column in sorted(set(bcols) - set(lcols)):
            missing_columns.append({"table": table, "column": column})
        for column in sorted(set(lcols) - set(bcols)):
            new_columns.append({"table": table, "column": column})
        for column in sorted(set(bcols) & set(lcols)):
            base_type = bcols[column].get("data_type")
            live_type = lcols[column].get("data_type")
            if base_type and live_type and base_type != live_type:
                type_changes.append(
                    {"table": table, "column": column, "baseline": base_type, "live": live_type}
                )

    observed = {
        "baseline_tables": len(baseline_keys),
        "live_tables": len(live_keys),
        "missing_tables": len(missing_tables),
        "new_tables": len(new_tables),
        "missing_columns": len(missing_columns),
        "new_columns": len(new_columns),
        "type_changes": len(type_changes),
    }
    details = (
        [{"kind": "missing_table", "table": table} for table in missing_tables]
        + [{"kind": "missing_column", **item} for item in missing_columns]
        + [{"kind": "new_table", "table": table} for table in new_tables]
        + [{"kind": "new_column", **item} for item in new_columns]
        + [{"kind": "type_change", **item} for item in type_changes]
    )

    missing_total = len(missing_tables) + len(missing_columns)
    additive_total = len(new_tables) + len(new_columns) + len(type_changes)
    if missing_total:
        return fail(
            f"Schema drift: {len(missing_tables)} baseline table(s) and "
            f"{len(missing_columns)} column(s) are missing; {additive_total} new/type change(s)",
            observed,
            details,
        )
    if additive_total:
        return warn(
            f"Schema drift: {len(new_tables)} new table(s), {len(new_columns)} new column(s), "
            f"{len(type_changes)} type change(s) not in baseline",
            observed,
            details,
        )
    total_columns = sum(len(entry.get("columns", {}) or {}) for entry in live_tables.values())
    return ok(
        f"Schema matches baseline across {len(baseline_keys)} table(s) and {total_columns} column(s)",
        observed,
    )


def compare_row_counts(
    baseline_tables: dict[str, dict[str, Any]],
    live_tables: dict[str, dict[str, Any]],
    tolerance_pct: float,
    min_delta: int,
) -> Outcome:
    failures: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    compared = 0
    skipped_tables = 0

    for table in sorted(baseline_tables):
        baseline_count = baseline_tables[table].get("row_count")
        live_entry = live_tables.get(table)
        live_count = live_entry.get("row_count") if live_entry else None
        if baseline_count is None or live_count is None:
            skipped_tables += 1
            continue
        compared += 1
        delta = live_count - baseline_count
        pct_change = round((delta * 100.0) / baseline_count, 2) if baseline_count else None
        item = {
            "table": table,
            "baseline": baseline_count,
            "current": live_count,
            "delta": delta,
            "pct_change": pct_change,
        }
        if baseline_count > 0 and live_count == 0:
            failures.append({**item, "reason": "table emptied"})
        elif baseline_count == 0 and live_count >= max(min_delta, 1):
            warnings.append({**item, "reason": "baseline-empty table now populated"})
        elif (
            baseline_count > 0
            and pct_change is not None
            and abs(pct_change) > tolerance_pct
            and abs(delta) >= min_delta
        ):
            warnings.append({**item, "reason": "row count change exceeds threshold"})

    observed = {
        "tables_compared": compared,
        "tables_skipped": skipped_tables,
        "failures": len(failures),
        "warnings": len(warnings),
        "tolerance_pct": tolerance_pct,
        "min_delta": min_delta,
    }
    details = failures + warnings
    if failures:
        return fail(
            f"{len(failures)} table(s) emptied since baseline; {len(warnings)} additional "
            f"row-count warning(s) across {compared} table(s)",
            observed,
            details,
        )
    if warnings:
        return warn(
            f"{len(warnings)} table row-count anomaly(ies) exceed +/-{tolerance_pct:g}% "
            f"(min delta {min_delta} rows) across {compared} table(s)",
            observed,
            details,
        )
    return ok(
        f"All {compared} table row counts are within baseline thresholds "
        f"(+/-{tolerance_pct:g}%, min delta {min_delta} rows)",
        observed,
    )


def compare_null_fractions(
    baseline_tables: dict[str, dict[str, Any]],
    live_tables: dict[str, dict[str, Any]],
    threshold_pp: float,
) -> Outcome:
    jumps: list[dict[str, Any]] = []
    columns_compared = 0

    for table in sorted(baseline_tables):
        base_table = baseline_tables[table]
        live_table = live_tables.get(table)
        if not live_table:
            continue
        base_columns = base_table.get("columns", {}) or {}
        live_columns = live_table.get("columns", {}) or {}
        for column, base_stats in base_columns.items():
            live_stats = live_columns.get(column)
            if not live_stats:
                continue
            base_pct = base_stats.get("null_pct")
            live_pct = live_stats.get("null_pct")
            if base_pct is None or live_pct is None:
                continue
            columns_compared += 1
            delta_pp = round(live_pct - base_pct, 4)
            base_nulls = base_stats.get("null_count")
            live_nulls = live_stats.get("null_count")
            if delta_pp >= threshold_pp and (live_nulls or 0) > (base_nulls or 0):
                jumps.append(
                    {
                        "table": table,
                        "column": column,
                        "baseline_null_pct": base_pct,
                        "current_null_pct": live_pct,
                        "delta_pp": delta_pp,
                        "baseline_nulls": base_nulls,
                        "current_nulls": live_nulls,
                    }
                )

    jumps.sort(key=lambda item: item["delta_pp"], reverse=True)
    observed = {
        "columns_compared": columns_compared,
        "jumps": len(jumps),
        "threshold_pp": threshold_pp,
    }
    if jumps:
        return warn(
            f"{len(jumps)} column(s) increased NULL rate by at least {threshold_pp:g} percentage "
            f"points vs baseline (of {columns_compared} columns compared)",
            observed,
            jumps,
        )
    return ok(
        f"No column increased NULL rate by {threshold_pp:g}+ percentage points vs baseline "
        f"across {columns_compared} columns",
        observed,
    )


def summarize_call_encodings(
    counts: dict[str, int],
    unrecognized_examples: Optional[list[dict[str, Any]]] = None,
) -> Outcome:
    order = ("dosage_012", "allele_letters", "no_call", "missing", "unrecognized")
    breakdown = {key: int(counts.get(key, 0)) for key in order if int(counts.get(key, 0)) > 0}
    total = sum(breakdown.values())
    observed = {"breakdown": breakdown, "total_rows": total}

    if breakdown.get("unrecognized"):
        return fail(
            f"{breakdown['unrecognized']:,} genotype call(s) use unrecognized encoding value(s); "
            "expected 0/1/2 dosage, A/G allele letters or explicit no-call",
            observed,
            (unrecognized_examples or [])[:20],
        )
    if breakdown.get("dosage_012") and breakdown.get("allele_letters"):
        suffix = f"; no-call={breakdown['no_call']:,}" if breakdown.get("no_call") else ""
        return fail(
            f"Mixed genotype encodings across {total:,} calls: dosage 0/1/2="
            f"{breakdown['dosage_012']:,}, allele letters={breakdown['allele_letters']:,}{suffix}",
            observed,
        )
    if not total:
        return ok("No genotype calls present", observed)
    primary = "dosage 0/1/2" if breakdown.get("dosage_012") else (
        "allele letters" if breakdown.get("allele_letters") else "no primary encoding"
    )
    extras: list[str] = []
    if breakdown.get("no_call"):
        extras.append(f"{breakdown['no_call']:,} no-call")
    if breakdown.get("missing"):
        extras.append(f"{breakdown['missing']:,} missing")
    suffix = ("; " + "; ".join(extras)) if extras else ""
    return ok(f"{total:,} call(s) use a single genotype encoding ({primary}{suffix})", observed)


def summarize_plus_minus_encodings(
    counts: dict[str, int],
    unrecognized_examples: Optional[list[dict[str, Any]]] = None,
) -> Outcome:
    order = ("base_pair", "indel", "no_call", "missing", "unrecognized")
    breakdown = {key: int(counts.get(key, 0)) for key in order if int(counts.get(key, 0)) > 0}
    total = sum(breakdown.values())
    observed = {"breakdown": breakdown, "total_rows": total}

    if breakdown.get("unrecognized"):
        return fail(
            f"{breakdown['unrecognized']:,} plus/minus allele value(s) use unrecognized codes; "
            "expected two-base A/C/G/T pairs, I/D indel codes or explicit no-call",
            observed,
            (unrecognized_examples or [])[:20],
        )
    warnings: list[str] = []
    if breakdown.get("base_pair") and breakdown.get("indel"):
        warnings.append(
            f"mixes base-pair ({breakdown['base_pair']:,}) and indel ({breakdown['indel']:,}) codes"
        )
    if breakdown.get("no_call"):
        warnings.append(f"contains {breakdown['no_call']:,} no-call value(s)")
    if warnings:
        missing_suffix = f"; missing={breakdown['missing']:,}" if breakdown.get("missing") else ""
        return warn(f"{total:,} plus/minus allele value(s): " + "; ".join(warnings) + missing_suffix, observed)
    if not total:
        return ok("No plus/minus alleles present", observed)
    return ok(f"{total:,} plus/minus allele value(s) use consistent base-pair/indel encoding", observed)


def summarize_genome_builds(distribution: dict[str, int]) -> Outcome:
    counts = {str(key): int(value) for key, value in distribution.items() if int(value) > 0}
    total = sum(counts.values())
    invalid = sum(value for key, value in counts.items() if key not in VALID_GENOME_BUILDS)
    observed = {"distribution": counts, "total_samples": total}
    details = [{"genome_build": key, "samples": value} for key, value in sorted(counts.items())]
    if invalid:
        return fail(
            f"{invalid:,} of {total:,} sample(s) have missing/invalid genome_build; must be "
            f"GRCh37 or GRCh38 ({_fmt_counts(counts)})",
            observed,
            details,
        )
    if not total:
        return ok("No samples present", observed)
    return ok(f"All {total:,} sample(s) declare a valid genome build ({_fmt_counts(counts)})", observed)


# ---------------------------------------------------------------------------
# Structure checks
# ---------------------------------------------------------------------------


@register(
    "structure.unvalidated_constraints",
    "structure",
    "Constraints declared NOT VALID are not enforced on historical rows",
    "data-platform",
)
def check_unvalidated_constraints(ctx: CheckContext) -> Outcome:
    rows = ctx.query_dicts(
        """
        SELECT n.nspname || '.' || c.relname AS table_name,
               con.conname AS constraint_name,
               con.contype::text AS constraint_type,
               pg_get_constraintdef(con.oid) AS definition
        FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE NOT con.convalidated
          AND n.nspname IN ('public', 'cpic', 'maintenance')
        ORDER BY 1, 2
        """
    )
    if rows:
        return warn(
            f"{len(rows)} constraint(s) are NOT VALID (enforced for new rows only; validate after cleanup)",
            {"count": len(rows)},
            rows,
        )
    return ok("All declared constraints in public/cpic/maintenance are validated", {"count": 0})


@register(
    "structure.tables_without_primary_key",
    "structure",
    "Base tables without a primary key",
    "data-platform",
)
def check_tables_without_primary_key(ctx: CheckContext) -> Outcome:
    rows = ctx.query_dicts(
        """
        SELECT n.nspname || '.' || c.relname AS table_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public', 'cpic')
          AND c.relispartition = FALSE
          AND c.relkind IN ('r', 'p')
          AND c.relname !~* 'backup'
          AND NOT EXISTS (
              SELECT 1 FROM pg_constraint con
              WHERE con.conrelid = c.oid AND con.contype = 'p'
          )
        ORDER BY 1
        """
    )
    if rows:
        return warn(
            f"{len(rows)} base table(s) have no primary key (duplicate rows cannot be prevented)",
            {"count": len(rows)},
            rows,
        )
    return ok("Every non-backup base table in public/cpic has a primary key", {"count": 0})


@register(
    "structure.invalid_indexes",
    "structure",
    "Indexes marked invalid (e.g. interrupted concurrent build)",
    "data-platform",
)
def check_invalid_indexes(ctx: CheckContext) -> Outcome:
    rows = ctx.query_dicts(
        """
        SELECT n.nspname || '.' || ci.relname AS index_name,
               n.nspname || '.' || ct.relname AS table_name
        FROM pg_index i
        JOIN pg_class ci ON ci.oid = i.indexrelid
        JOIN pg_class ct ON ct.oid = i.indrelid
        JOIN pg_namespace n ON n.oid = ct.relnamespace
        WHERE NOT i.indisvalid
          AND n.nspname IN ('public', 'cpic')
        ORDER BY 1
        """
    )
    if rows:
        return warn(f"{len(rows)} index(es) are marked invalid", {"count": len(rows)}, rows)
    return ok("No invalid indexes in public/cpic", {"count": 0})


@register(
    "structure.backup_tables_present",
    "structure",
    "Backup tables still present in public/maintenance",
    "data-platform",
)
def check_backup_tables(ctx: CheckContext) -> Outcome:
    rows = ctx.query_dicts(
        """
        SELECT n.nspname || '.' || c.relname AS table_name,
               pg_total_relation_size(c.oid) AS total_bytes
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public', 'maintenance')
          AND c.relkind IN ('r', 'p')
          AND c.relname ~* 'backup'
        ORDER BY 1
        """
    )
    if rows:
        return warn(
            f"{len(rows)} backup table(s) remain in public/maintenance; archive and drop them",
            {"count": len(rows)},
            rows,
        )
    return ok("No backup tables present in public/maintenance", {"count": 0})


@register(
    "structure.unindexed_foreign_keys",
    "structure",
    "Foreign keys without a supporting index",
    "data-platform",
)
def check_unindexed_foreign_keys(ctx: CheckContext) -> Outcome:
    rows = ctx.query_dicts(
        """
        SELECT n.nspname || '.' || c.relname AS table_name,
               con.conname AS constraint_name,
               pg_get_constraintdef(con.oid) AS definition
        FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE con.contype = 'f'
          AND n.nspname IN ('public', 'cpic')
          AND NOT EXISTS (
              SELECT 1
              FROM pg_index i
              WHERE i.indrelid = con.conrelid
                AND i.indisvalid
                AND i.indpred IS NULL
                AND (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] = con.conkey
          )
        ORDER BY 1, 2
        """
    )
    if rows:
        return warn(
            f"{len(rows)} foreign key constraint(s) have no supporting index "
            "(parent deletes/joins may scan child tables)",
            {"count": len(rows)},
            rows,
        )
    return ok("All foreign keys in public/cpic have a supporting index", {"count": 0})


# ---------------------------------------------------------------------------
# Integrity / orphan checks
# ---------------------------------------------------------------------------


@register(
    "integrity.genotype_calls_orphan_samples",
    "integrity",
    "sample_genotype_records (accepted call) references missing samples.sample_code",
    "genomics-pipeline",
)
def check_calls_orphan_samples(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.sample_genotype_records", "sample_id", "record_kind", "status")
    ctx.require_columns("public.samples", "sample_code")
    rows = ctx.query(
        """
        SELECT count(*) AS orphan_rows,
               count(DISTINCT c.sample_id) AS orphan_samples,
               (SELECT count(*) FROM public.sample_genotype_records
                WHERE record_kind = 'call' AND status = 'accepted') AS total_rows
        FROM public.sample_genotype_records c
        WHERE c.record_kind = 'call' AND c.status = 'accepted'
          AND NOT EXISTS (
            SELECT 1 FROM public.samples s WHERE s.sample_code = c.sample_id
        )
        """
    )
    orphan_rows, orphan_samples, total_rows = (int(value or 0) for value in rows[0])
    observed = {"orphan_rows": orphan_rows, "orphan_samples": orphan_samples, "total_rows": total_rows}
    if orphan_rows:
        return fail(
            f"{orphan_rows:,} of {total_rows:,} genotype call(s) reference {orphan_samples:,} "
            "sample_id(s) not present in public.samples.sample_code",
            observed,
        )
    return ok(f"All {total_rows:,} accepted genotype calls reference existing samples", observed)


@register(
    "integrity.genotype_plus_minus_orphan_samples",
    "integrity",
    "sample_genotype_records (accepted plus_minus) references missing samples.sample_code",
    "genomics-pipeline",
)
def check_plus_minus_orphan_samples(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.sample_genotype_records", "sample_id", "record_kind", "status")
    ctx.require_columns("public.samples", "sample_code")
    rows = ctx.query(
        """
        SELECT count(*) AS orphan_rows,
               count(DISTINCT c.sample_id) AS orphan_samples,
               (SELECT count(*) FROM public.sample_genotype_records
                WHERE record_kind = 'plus_minus' AND status = 'accepted') AS total_rows
        FROM public.sample_genotype_records c
        WHERE c.record_kind = 'plus_minus' AND c.status = 'accepted'
          AND NOT EXISTS (
            SELECT 1 FROM public.samples s WHERE s.sample_code = c.sample_id
        )
        """
    )
    orphan_rows, orphan_samples, total_rows = (int(value or 0) for value in rows[0])
    observed = {"orphan_rows": orphan_rows, "orphan_samples": orphan_samples, "total_rows": total_rows}
    if orphan_rows:
        return fail(
            f"{orphan_rows:,} of {total_rows:,} plus/minus genotype row(s) reference "
            f"{orphan_samples:,} sample_id(s) not present in public.samples.sample_code",
            observed,
        )
    return ok(f"All {total_rows:,} accepted plus/minus genotype rows reference existing samples", observed)


@register(
    "integrity.samples_sample_code_unique",
    "integrity",
    "public.samples.sample_code is unique and non-null",
    "genomics-pipeline",
)
def check_sample_code_unique(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.samples", "sample_code")
    # Counts only: sample_code values must never be copied into a report/issue.
    duplicate_groups = int(
        ctx.scalar(
            """
            SELECT count(*) FROM (
                SELECT 1 FROM public.samples
                WHERE sample_code IS NOT NULL
                GROUP BY sample_code
                HAVING count(*) > 1
            ) duplicates
            """
        )
        or 0
    )
    null_count = int(ctx.scalar("SELECT count(*) FROM public.samples WHERE sample_code IS NULL") or 0)
    total = int(ctx.scalar("SELECT count(*) FROM public.samples") or 0)
    observed = {"total_samples": total, "duplicate_codes": duplicate_groups, "null_codes": null_count}
    if duplicate_groups or null_count:
        return fail(
            f"public.samples.sample_code has {duplicate_groups} duplicate value(s) and "
            f"{null_count} NULL row(s); it must be a stable unique key for genotype FKs",
            observed,
            [{"duplicate_sample_code_groups": duplicate_groups, "null_rows": null_count}],
        )
    return ok(f"public.samples.sample_code is unique and non-null across {total:,} sample(s)", observed)


@register(
    "integrity.cpic_genes_drugs_orphan_genes",
    "integrity",
    "cpic_genes_drugs gene symbols missing from clinpgx_genes",
    "genomics-pipeline",
)
def check_cpic_genes_drugs_orphan_genes(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.cpic_genes_drugs", "gene")
    ctx.require_columns("public.clinpgx_genes", "symbol")
    rows = ctx.query_dicts(
        """
        SELECT c.gene AS gene, count(*) AS rows
        FROM public.cpic_genes_drugs c
        WHERE c.gene IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM public.clinpgx_genes g WHERE g.symbol = c.gene
          )
        GROUP BY 1
        ORDER BY 2 DESC, 1
        LIMIT 20
        """
    )
    orphan_rows = sum(int(row["rows"]) for row in rows)
    observed = {"orphan_rows": orphan_rows, "unmatched_genes": len(rows)}
    if rows:
        return warn(
            f"{orphan_rows} cpic_genes_drugs row(s) reference gene symbol(s) absent from "
            f"public.clinpgx_genes ({', '.join(str(row['gene']) for row in rows[:5])})",
            observed,
            rows,
        )
    return ok("Every cpic_genes_drugs gene matches a clinpgx_genes symbol", observed)


@register(
    "integrity.products_canonical_drug_links",
    "integrity",
    "Products catalogue links to canonical_drugs",
    "clinical-informatics",
)
def check_product_canonical_links(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.products", "canonical_drug_id")
    ctx.require_columns("public.canonical_drugs", "id")
    row = ctx.query(
        """
        SELECT (SELECT count(*) FROM public.products) AS total,
               (SELECT count(canonical_drug_id) FROM public.products) AS linked,
               (SELECT count(*) FROM public.products p
                WHERE p.canonical_drug_id IS NOT NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM public.canonical_drugs d WHERE d.id = p.canonical_drug_id
                  )) AS dangling,
               (SELECT count(*) FROM public.canonical_drugs) AS canonical_total,
               (SELECT count(DISTINCT d.id) FROM public.canonical_drugs d
                JOIN public.products p ON p.canonical_drug_id = d.id) AS canonical_covered
        """
    )[0]
    total, linked, dangling, canonical_total, canonical_covered = (
        int(value or 0) for value in row
    )
    pct = round(linked * 100.0 / total, 2) if total else 0.0
    coverage_pct = (
        round(canonical_covered * 100.0 / canonical_total, 2) if canonical_total else 0.0
    )
    observed = {
        "total_products": total,
        "linked_products": linked,
        "linked_pct": pct,
        "dangling_links": dangling,
        "canonical_drugs_total": canonical_total,
        "canonical_drugs_covered": canonical_covered,
        "canonical_coverage_pct": coverage_pct,
    }
    if dangling:
        return fail(
            f"{dangling:,} product(s) reference a canonical_drug_id that does not exist",
            observed,
        )
    # The catalogue (644k rows) is mostly non-PGx products that should never
    # link to the 234 canonical PGx drugs, so coverage of canonical drugs —
    # not the catalogue-linked percentage — is the meaningful metric.
    if canonical_total and coverage_pct < 50.0:
        return warn(
            f"Only {coverage_pct:.1f}% of canonical drugs ({canonical_covered:,} of "
            f"{canonical_total:,}) have a linked product; improve generic-name matching "
            "before joining the catalogue to PGx drug data",
            observed,
        )
    return ok(
        f"{coverage_pct:.1f}% of canonical drugs ({canonical_covered:,} of "
        f"{canonical_total:,}) have linked products ({linked:,} of {total:,} catalogue rows)",
        observed,
    )


@register(
    "integrity.samples_repeat_source_files",
    "integrity",
    "Samples uploaded from repeated source file hashes",
    "genomics-pipeline",
)
def check_repeat_source_files(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.samples", "file_sha256", "sample_code")
    row = ctx.query(
        """
        WITH duplicate_hashes AS (
            SELECT file_sha256
            FROM public.samples
            WHERE file_sha256 IS NOT NULL AND btrim(file_sha256) <> ''
            GROUP BY file_sha256
            HAVING count(*) > 1
        )
        SELECT (SELECT count(*) FROM duplicate_hashes) AS hash_groups,
               (SELECT count(*)
                FROM public.samples s
                JOIN duplicate_hashes d ON d.file_sha256 = s.file_sha256) AS samples,
               (SELECT count(DISTINCT sample_code)
                FROM public.samples s
                JOIN duplicate_hashes d ON d.file_sha256 = s.file_sha256) AS distinct_sample_codes
        """
    )[0]
    groups, samples, distinct_codes = (int(value or 0) for value in row)
    observed = {
        "duplicate_hash_groups": groups,
        "samples_sharing_file": samples,
        "distinct_sample_codes_among_shared": distinct_codes,
    }
    if samples and distinct_codes < samples:
        return warn(
            f"{samples} sample(s) from {groups} repeated source file hash(es) include "
            "duplicate sample_code row(s); verify these are not duplicate uploads "
            "of the same subject",
            observed,
        )
    if samples:
        return ok(
            f"{samples} sample(s) share {groups} source file hash(es) as a multi-sample "
            "file split into distinct samples (by design)",
            observed,
        )
    return ok("Every sample has a distinct source file hash", observed)


# ---------------------------------------------------------------------------
# Genotype checks
# ---------------------------------------------------------------------------


@register(
    "genotype.sample_genome_build",
    "genotype",
    "Samples declare GRCh37 or GRCh38 genome build",
    "genomics-pipeline",
)
def check_sample_genome_build(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.samples", "genome_build")
    rows = ctx.query(
        """
        SELECT coalesce(nullif(btrim(genome_build), ''), '<null>') AS genome_build, count(*)
        FROM public.samples
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    return summarize_genome_builds(_value_counts(rows))


@register(
    "genotype.sample_conventions_unverified",
    "genotype",
    "Samples have verified strand/dosage conventions",
    "genomics-pipeline",
)
def check_sample_conventions(ctx: CheckContext) -> Outcome:
    ctx.require_columns(
        "public.samples",
        "convention_verified",
        "dosage_encoding",
        "dosage_counted_allele",
        "strand_convention",
    )
    row = ctx.query(
        """
        SELECT count(*) AS total,
               count(*) FILTER (WHERE convention_verified IS NOT TRUE) AS unverified,
               count(*) FILTER (
                   WHERE dosage_encoding IS NULL OR btrim(dosage_encoding) = ''
                      OR lower(btrim(dosage_encoding)) IN ('unspecified', 'unknown')
               ) AS dosage_encoding_missing,
               count(*) FILTER (
                   WHERE dosage_counted_allele IS NULL OR btrim(dosage_counted_allele) = ''
                      OR lower(btrim(dosage_counted_allele)) IN ('unspecified', 'unknown')
               ) AS counted_allele_missing,
               count(*) FILTER (
                   WHERE strand_convention IS NULL OR btrim(strand_convention) = ''
                      OR lower(btrim(strand_convention)) IN ('unspecified', 'unknown')
               ) AS strand_convention_missing
        FROM public.samples
        """
    )[0]
    total, unverified, dosage_missing, counted_missing, strand_missing = (
        int(value or 0) for value in row
    )
    observed = {
        "total_samples": total,
        "convention_unverified": unverified,
        "dosage_encoding_missing": dosage_missing,
        "counted_allele_missing": counted_missing,
        "strand_convention_missing": strand_missing,
    }
    issues: list[str] = []
    if unverified:
        issues.append(f"{unverified:,} with convention_verified=false")
    if dosage_missing:
        issues.append(f"{dosage_missing:,} with missing dosage_encoding")
    if counted_missing:
        issues.append(f"{counted_missing:,} with missing dosage_counted_allele")
    if strand_missing:
        issues.append(f"{strand_missing:,} with missing strand_convention")
    if issues:
        return warn(
            f"{total:,} sample(s): " + "; ".join(issues) + " — verify strand and counted allele per source file",
            observed,
        )
    return ok(f"All {total:,} sample(s) have verified strand/dosage conventions", observed)


@register(
    "genotype.calls_encoding_mix",
    "genotype",
    "sample_genotype_records (call) uses one consistent genotype encoding",
    "genomics-pipeline",
)
def check_call_encoding(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.sample_genotype_records", "raw_value", "record_kind", "status")
    rows = ctx.query(
        """
        SELECT
            CASE
                WHEN raw_value IS NULL OR btrim(raw_value) = '' THEN 'missing'
                WHEN btrim(raw_value) IN ('0', '1', '2') THEN 'dosage_012'
                WHEN btrim(raw_value) ~ '^[ACGT]/[ACGT]$' THEN 'allele_letters'
                WHEN lower(btrim(raw_value)) IN (
                    'no-call', 'no_call', 'nocall', '--', './.', '.', 'na', 'n/a'
                ) THEN 'no_call'
                ELSE 'unrecognized'
            END AS encoding,
            count(*) AS rows
        FROM public.sample_genotype_records
        WHERE record_kind = 'call' AND status = 'accepted'
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    examples: list[dict[str, Any]] = []
    if counts.get("unrecognized"):
        example_rows = ctx.query(
            """
            SELECT left(raw_value, 120) AS value, count(*) AS rows
            FROM public.sample_genotype_records
            WHERE record_kind = 'call' AND status = 'accepted'
              AND raw_value IS NOT NULL AND btrim(raw_value) <> ''
              AND btrim(raw_value) NOT IN ('0', '1', '2')
              AND btrim(raw_value) !~ '^[ACGT]/[ACGT]$'
              AND lower(btrim(raw_value)) NOT IN (
                  'no-call', 'no_call', 'nocall', '--', './.', '.', 'na', 'n/a'
              )
            GROUP BY 1
            ORDER BY 2 DESC, 1
            LIMIT 20
            """
        )
        examples = [{"value": value, "rows": int(n)} for value, n in example_rows]
    return summarize_call_encodings(counts, examples)


@register(
    "genotype.plus_minus_allele_encoding",
    "genotype",
    "sample_genotype_records (plus_minus) separates base pairs, indels and no-calls",
    "genomics-pipeline",
)
def check_plus_minus_encoding(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.sample_genotype_records", "raw_value", "record_kind", "status")
    rows = ctx.query(
        """
        SELECT
            CASE
                WHEN raw_value IS NULL OR btrim(raw_value) = '' THEN 'missing'
                WHEN btrim(raw_value) ~ '^[ACGT]{2}$' THEN 'base_pair'
                WHEN upper(btrim(raw_value)) ~ '^(II|DD|ID|DI)$' THEN 'indel'
                WHEN btrim(raw_value) IN ('--', './.', '.')
                  OR lower(btrim(raw_value)) IN ('no-call', 'no_call', 'nocall', 'nc', 'na', 'n/a')
                THEN 'no_call'
                ELSE 'unrecognized'
            END AS encoding,
            count(*) AS rows
        FROM public.sample_genotype_records
        WHERE record_kind = 'plus_minus' AND status = 'accepted'
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    examples: list[dict[str, Any]] = []
    if counts.get("unrecognized"):
        example_rows = ctx.query(
            """
            SELECT left(raw_value, 120) AS value, count(*) AS rows
            FROM public.sample_genotype_records
            WHERE record_kind = 'plus_minus' AND status = 'accepted'
              AND raw_value IS NOT NULL AND btrim(raw_value) <> ''
              AND btrim(raw_value) !~ '^[ACGT]{2}$'
              AND upper(btrim(raw_value)) !~ '^(II|DD|ID|DI)$'
              AND btrim(raw_value) NOT IN ('--', './.', '.')
              AND lower(btrim(raw_value)) NOT IN ('no-call', 'no_call', 'nocall', 'nc', 'na', 'n/a')
            GROUP BY 1
            ORDER BY 2 DESC, 1
            LIMIT 20
            """
        )
        examples = [{"value": value, "rows": int(n)} for value, n in example_rows]
    return summarize_plus_minus_encodings(counts, examples)


@register(
    "genotype.master_variants_snv_alleles",
    "genotype",
    "SNV variants have single-base ref/alt alleles",
    "genomics-pipeline",
)
def check_snv_alleles(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.master_variants", "variant_type", "ref_allele", "alt_allele")
    row = ctx.query(
        """
        SELECT count(*) AS total_snvs,
               count(*) FILTER (
                   WHERE coalesce(ref_allele, '') !~ '^[ACGT]$'
                      OR coalesce(alt_allele, '') !~ '^[ACGT]$'
               ) AS bad_snvs
        FROM public.master_variants
        WHERE variant_type = 'snv'
        """
    )[0]
    total, bad = int(row[0] or 0), int(row[1] or 0)
    observed = {"total_snvs": total, "bad_snvs": bad}
    if bad:
        examples = ctx.query_dicts(
            """
            SELECT id, rsid, ref_allele, alt_allele
            FROM public.master_variants
            WHERE variant_type = 'snv'
              AND (coalesce(ref_allele, '') !~ '^[ACGT]$'
                   OR coalesce(alt_allele, '') !~ '^[ACGT]$')
            ORDER BY id
            LIMIT 20
            """
        )
        return fail(
            f"{bad} of {total:,} SNV row(s) have non-single-base ref/alt alleles",
            observed,
            examples,
        )
    return ok(f"All {total:,} SNV variant(s) have single-base ref/alt alleles", observed)


@register(
    "genotype.allele_frequency_range",
    "genotype",
    "Allele frequencies are between 0 and 1",
    "genomics-pipeline",
)
def check_allele_frequency_range(ctx: CheckContext) -> Outcome:
    violations: list[dict[str, Any]] = []
    checked = 0

    if ctx.has_table("public.cpic_allele_frequency") and ctx.has_columns("public.cpic_allele_frequency", "frequency"):
        row = ctx.query(
            """
            SELECT count(*) FILTER (
                       WHERE frequency IS NOT NULL AND (frequency < 0 OR frequency > 1)
                   ) AS bad,
                   count(*) AS total,
                   min(frequency) AS observed_min,
                   max(frequency) AS observed_max
            FROM public.cpic_allele_frequency
            """
        )[0]
        checked += 1
        bad, total, obs_min, obs_max = int(row[0] or 0), int(row[1] or 0), row[2], row[3]
        if bad:
            violations.append(
                {
                    "table": "public.cpic_allele_frequency",
                    "column": "frequency",
                    "rows": bad,
                    "total_rows": total,
                    "observed_min": obs_min,
                    "observed_max": obs_max,
                }
            )

    if ctx.has_table("public.master_alleles"):
        frequency_columns = [
            column
            for column in (
                "frequency_global",
                "frequency_african",
                "frequency_asian",
                "frequency_european",
                "frequency_hispanic",
            )
            if column in ctx.columns("public.master_alleles")
        ]
        if frequency_columns:
            exprs = ", ".join(
                f'count(*) FILTER (WHERE {_quote_ident(column)} IS NOT NULL '
                f'AND ({_quote_ident(column)} < 0 OR {_quote_ident(column)} > 1))'
                for column in frequency_columns
            )
            row = ctx.query(f"SELECT count(*), {exprs} FROM public.master_alleles")[0]
            total = int(row[0] or 0)
            for column, value in zip(frequency_columns, row[1:]):
                checked += 1
                bad = int(value or 0)
                if bad:
                    obs = ctx.query(
                        f"SELECT min({_quote_ident(column)}), max({_quote_ident(column)}) "
                        "FROM public.master_alleles"
                    )[0]
                    violations.append(
                        {
                            "table": "public.master_alleles",
                            "column": column,
                            "rows": bad,
                            "total_rows": total,
                            "observed_min": obs[0],
                            "observed_max": obs[1],
                        }
                    )

    if not checked:
        raise CheckSkipped("no allele-frequency tables/columns available")
    observed = {"columns_checked": checked, "violations": len(violations)}
    if violations:
        return fail(
            f"{sum(item['rows'] for item in violations):,} allele frequency value(s) fall outside [0, 1]",
            observed,
            violations,
        )
    return ok(f"All allele frequencies are within [0, 1] across {checked} column(s)", observed)


# ---------------------------------------------------------------------------
# Category / taxonomy checks
# ---------------------------------------------------------------------------


@register(
    "categories.cpic_pair_levels",
    "categories",
    "cpic_genes_drugs.cpic_level values are canonical CPIC levels",
    "clinical-informatics",
)
def check_cpic_pair_levels(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.cpic_genes_drugs", "cpic_level")
    rows = ctx.query(
        """
        SELECT coalesce(cpic_level, '<null>') AS cpic_level, count(*)
        FROM public.cpic_genes_drugs
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    valid = set(CPIC_LEVELS)
    invalid = {key: value for key, value in counts.items() if key not in valid}
    observed = {"distribution": counts, "invalid": invalid}
    if invalid:
        return warn(
            f"{sum(invalid.values())} pair row(s) use non-canonical cpic_level value(s): "
            f"{_fmt_counts(invalid)}",
            observed,
            [{"cpic_level": key, "rows": value} for key, value in invalid.items()],
        )
    return ok(
        f"All {sum(counts.values()):,} cpic_genes_drugs rows use canonical CPIC levels "
        f"({_fmt_counts(counts)})",
        observed,
    )


@register(
    "categories.cpic_genes_drugs_retired_rows",
    "categories",
    "Retired CPIC pairs mixed into cpic_genes_drugs",
    "clinical-informatics",
)
def check_retired_pairs(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.cpic_genes_drugs", "cpic_level")
    retired = int(
        ctx.scalar("SELECT count(*) FROM public.cpic_genes_drugs WHERE cpic_level = 'Retired'") or 0
    )
    total = int(ctx.scalar("SELECT count(*) FROM public.cpic_genes_drugs") or 0)
    observed = {"retired_rows": retired, "total_rows": total}
    if "is_retired" in ctx.columns("public.cpic_genes_drugs"):
        inconsistent = int(
            ctx.scalar(
                "SELECT count(*) FROM public.cpic_genes_drugs "
                "WHERE is_retired IS DISTINCT FROM (cpic_level = 'Retired')"
            )
            or 0
        )
        observed["is_retired_inconsistent_rows"] = inconsistent
        if inconsistent == 0:
            return ok(
                f"Retired cpic_genes_drugs rows ({retired}) are explicitly flagged is_retired; "
                "exclude them from active recommendations",
                observed,
            )
        return warn(
            f"{retired} cpic_genes_drugs row(s) are marked cpic_level='Retired' and "
            f"{inconsistent} row(s) have an inconsistent is_retired flag; exclude retired "
            "rows from active recommendations",
            observed,
        )
    if retired:
        return warn(
            f"{retired} cpic_genes_drugs row(s) are marked cpic_level='Retired'; exclude them "
            "from active recommendations or add an explicit is_retired flag",
            observed,
        )
    return ok("No Retired rows present in cpic_genes_drugs", observed)


@register(
    "categories.master_genes_cpic_level_taxonomy",
    "categories",
    "master_genes.cpic_level uses one canonical scale",
    "clinical-informatics",
)
def check_master_genes_cpic_level(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.master_genes", "cpic_level")
    rows = ctx.query(
        """
        SELECT coalesce(cpic_level, '<null>') AS cpic_level, count(*)
        FROM public.master_genes
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    valid = set(CPIC_LEVELS)
    non_canonical = {key: value for key, value in counts.items() if key not in valid}
    observed = {"distribution": counts, "non_canonical": non_canonical}
    if non_canonical:
        return warn(
            f"{sum(non_canonical.values())} master_genes row(s) use non-canonical cpic_level "
            f"spellings ({_fmt_counts(non_canonical)}); standardize to A/B/C/D or A/B-style levels",
            observed,
            [{"cpic_level": key, "rows": value} for key, value in non_canonical.items()],
        )
    return ok(f"All master_genes rows use canonical CPIC levels ({_fmt_counts(counts)})", observed)


@register(
    "categories.knowledge_release_genes_cpic_level_taxonomy",
    "categories",
    "knowledge_release_genes.cpic_level uses one canonical scale",
    "clinical-informatics",
)
def check_release_genes_cpic_level(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.knowledge_release_genes", "cpic_level")
    rows = ctx.query(
        """
        SELECT coalesce(cpic_level, '<null>') AS cpic_level, count(*)
        FROM public.knowledge_release_genes
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    valid = set(CPIC_LEVELS)
    non_canonical = {key: value for key, value in counts.items() if key not in valid}
    observed = {"distribution": counts, "non_canonical": non_canonical}
    if non_canonical:
        return warn(
            f"{sum(non_canonical.values())} knowledge_release_genes row(s) use non-canonical "
            f"cpic_level spellings ({_fmt_counts(non_canonical)})",
            observed,
            [{"cpic_level": key, "rows": value} for key, value in non_canonical.items()],
        )
    return ok(f"All knowledge_release_genes rows use canonical CPIC levels ({_fmt_counts(counts)})", observed)


@register(
    "categories.master_pgx_rules_cpic_level_domain",
    "categories",
    "master_pgx_rules.cpic_level stays inside the approved category list",
    "clinical-informatics",
)
def check_master_pgx_rules_cpic_level(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.master_pgx_rules", "cpic_level")
    rows = ctx.query(
        """
        SELECT coalesce(cpic_level, '<null>') AS cpic_level, count(*)
        FROM public.master_pgx_rules
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    valid = set(MASTER_PGX_RULE_CPIC_LEVELS) | {"<null>"}
    invalid = {key: value for key, value in counts.items() if key not in valid}
    observed = {"distribution": counts, "invalid": invalid}
    if invalid:
        return warn(
            f"{sum(invalid.values())} master_pgx_rules row(s) use new/unapproved cpic_level "
            f"value(s): {_fmt_counts(invalid)}",
            observed,
            [{"cpic_level": key, "rows": value} for key, value in invalid.items()],
        )
    return ok(
        f"All master_pgx_rules.cpic_level values are in {', '.join(MASTER_PGX_RULE_CPIC_LEVELS)}",
        observed,
    )


@register(
    "categories.master_variants_variant_type_domain",
    "categories",
    "master_variants.variant_type stays inside the approved category list",
    "clinical-informatics",
)
def check_master_variants_type(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.master_variants", "variant_type")
    rows = ctx.query(
        """
        SELECT coalesce(variant_type, '<null>') AS variant_type, count(*)
        FROM public.master_variants
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    invalid = {key: value for key, value in counts.items() if key not in set(VARIANT_TYPES)}
    observed = {"distribution": counts, "invalid": invalid}
    if invalid:
        return warn(
            f"{sum(invalid.values())} master_variants row(s) use new variant_type value(s): "
            f"{_fmt_counts(invalid)}",
            observed,
            [{"variant_type": key, "rows": value} for key, value in invalid.items()],
        )
    return ok(f"All master_variants rows use approved variant types ({_fmt_counts(counts)})", observed)


@register(
    "categories.products_product_type_domain",
    "categories",
    "products.product_type stays inside DRUG/OTC",
    "clinical-informatics",
)
def check_product_types(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.products", "product_type")
    rows = ctx.query(
        """
        SELECT coalesce(product_type, '<null>') AS product_type, count(*)
        FROM public.products
        GROUP BY 1
        ORDER BY 2 DESC
        """
    )
    counts = _value_counts(rows)
    invalid = {key: value for key, value in counts.items() if key not in set(PRODUCT_TYPES)}
    observed = {"distribution": counts, "invalid": invalid}
    if invalid:
        return warn(
            f"{sum(invalid.values())} product row(s) use new product_type value(s): "
            f"{_fmt_counts(invalid)}",
            observed,
            [{"product_type": key, "rows": value} for key, value in invalid.items()],
        )
    return ok(f"All products use approved product types ({_fmt_counts(counts)})", observed)


@register(
    "categories.products_missing_prescription_flag",
    "categories",
    "DRUG products carry a prescription_required value",
    "clinical-informatics",
)
def check_products_prescription_flag(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.products", "product_type", "prescription_required")
    row = ctx.query(
        """
        SELECT count(*) AS total_drugs,
               count(*) FILTER (
                   WHERE prescription_required IS NULL OR btrim(prescription_required) = ''
               ) AS missing
        FROM public.products
        WHERE product_type = 'DRUG'
        """
    )[0]
    total_drugs, missing = int(row[0] or 0), int(row[1] or 0)
    observed = {"total_drugs": total_drugs, "missing_prescription_required": missing}
    if missing:
        return warn(
            f"{missing:,} of {total_drugs:,} DRUG product(s) have no prescription_required value; "
            "backfill from generic/category or mark unknown explicitly",
            observed,
        )
    return ok(f"All {total_drugs:,} DRUG product(s) have a prescription_required value", observed)


# ---------------------------------------------------------------------------
# Reference-release checks
# ---------------------------------------------------------------------------


@register(
    "reference.active_release_exists",
    "reference",
    "Exactly one active knowledge release exists",
    "clinical-informatics",
)
def check_active_release_exists(ctx: CheckContext) -> Outcome:
    ctx.require_columns(
        "public.knowledge_releases",
        "id",
        "release_code",
        "source_authority",
        "clinical_validation_status",
        "is_active",
        "effective_date",
        "created_at",
    )
    rows = ctx.query_dicts(
        """
        SELECT id, release_code, source_authority, clinical_validation_status, is_active,
               effective_date, created_at
        FROM public.knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id
        """
    )
    observed = {"active_release_count": len(rows), "releases": [
        {"id": row["id"], "release_code": row["release_code"], "status": row["clinical_validation_status"]}
        for row in rows
    ]}
    if len(rows) != 1:
        return fail(
            f"Expected exactly 1 active knowledge release, found {len(rows)}",
            observed,
            [{"id": row["id"], "release_code": row["release_code"]} for row in rows],
        )
    row = rows[0]
    return ok(
        f"Active release is '{row['release_code']}' (id={row['id']})",
        observed,
    )


@register(
    "reference.active_release_metadata",
    "reference",
    "Active release pins source versions, effective date and checksum",
    "clinical-informatics",
)
def check_active_release_metadata(ctx: CheckContext) -> Outcome:
    ctx.require_columns(
        "public.knowledge_releases",
        "id",
        "release_code",
        "cpic_version",
        "dpwg_version",
        "pharmvar_version",
        "effective_date",
        "checksum",
        "is_active",
    )
    rows = ctx.query_dicts(
        """
        SELECT id, release_code, cpic_version, dpwg_version, pharmvar_version,
               effective_date, checksum
        FROM public.knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id DESC
        LIMIT 1
        """
    )
    if not rows:
        raise CheckSkipped("no active knowledge release")
    release = rows[0]
    missing = [
        field
        for field in ("cpic_version", "dpwg_version", "pharmvar_version", "effective_date", "checksum")
        if release.get(field) is None
        or (isinstance(release.get(field), str) and not release[field].strip())
    ]
    observed = {
        "release_id": release["id"],
        "release_code": release["release_code"],
        "missing_fields": missing,
    }
    if missing:
        return warn(
            f"Active release '{release['release_code']}' is missing pinned metadata: "
            f"{', '.join(missing)}",
            observed,
            [{"field": field} for field in missing],
        )
    return ok(
        f"Active release '{release['release_code']}' pins CPIC/DPWG/PharmVar versions, "
        "effective date and checksum",
        observed,
    )


@register(
    "reference.active_release_validation_status",
    "reference",
    "Active release is clinically validated",
    "clinical-informatics",
)
def check_active_release_validation(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.knowledge_releases", "release_code", "clinical_validation_status", "is_active")
    rows = ctx.query_dicts(
        """
        SELECT id, release_code, clinical_validation_status
        FROM public.knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id DESC
        LIMIT 1
        """
    )
    if not rows:
        raise CheckSkipped("no active knowledge release")
    release = rows[0]
    status = str(release.get("clinical_validation_status") or "").strip().lower()
    observed = {
        "release_id": release["id"],
        "release_code": release["release_code"],
        "clinical_validation_status": status,
    }
    if status != "validated":
        return warn(
            f"Active release '{release['release_code']}' has status "
            f"'{release.get('clinical_validation_status')}' (not validated); clinical sign-off is blocked",
            observed,
        )
    return ok(f"Active release '{release['release_code']}' is clinically validated", observed)


@register(
    "reference.active_release_staleness",
    "reference",
    "Active reference release is not stale",
    "clinical-informatics",
)
def check_active_release_staleness(ctx: CheckContext) -> Outcome:
    ctx.require_columns(
        "public.knowledge_releases",
        "id",
        "release_code",
        "is_active",
        "effective_date",
        "validated_at",
        "created_at",
    )
    rows = ctx.query_dicts(
        """
        SELECT id, release_code,
               COALESCE(effective_date, validated_at::date, created_at::date) AS anchor_date,
               CURRENT_DATE AS db_current_date
        FROM public.knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id DESC
        LIMIT 1
        """
    )
    if not rows:
        raise CheckSkipped("no active knowledge release")
    release = rows[0]
    anchor_date = release.get("anchor_date")
    if anchor_date is None:
        return warn(
            f"Active release '{release['release_code']}' has no effective, validation or creation date "
            "to assess staleness",
            {"release_id": release["id"], "release_code": release["release_code"]},
        )
    age_days = (release["db_current_date"] - anchor_date).days
    max_age = int(ctx.options.max_release_age_days)
    observed = {
        "release_id": release["id"],
        "release_code": release["release_code"],
        "anchor_date": anchor_date,
        "age_days": age_days,
        "max_release_age_days": max_age,
    }
    if age_days > max_age:
        return warn(
            f"Active release '{release['release_code']}' anchor date {anchor_date} is {age_days} "
            f"day(s) old (threshold {max_age} days); refresh reference data",
            observed,
        )
    if age_days < 0:
        return warn(
            f"Active release '{release['release_code']}' anchor date {anchor_date} is "
            f"{abs(age_days)} day(s) in the future",
            observed,
        )
    return ok(
        f"Active release '{release['release_code']}' is {age_days} day(s) old "
        f"(threshold {max_age} days)",
        observed,
    )


@register(
    "reference.active_release_bundle_completeness",
    "reference",
    "Active release populates core reference tables",
    "clinical-informatics",
)
def check_release_bundle_completeness(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.knowledge_releases", "id", "release_code", "is_active")
    rows = ctx.query_dicts(
        """
        SELECT id, release_code
        FROM public.knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id DESC
        LIMIT 1
        """
    )
    if not rows:
        raise CheckSkipped("no active knowledge release")
    release = rows[0]
    counts: dict[str, int] = {}
    for table in CORE_RELEASE_TABLES:
        if not ctx.has_table(table):
            continue
        if "release_id" not in ctx.columns(table):
            continue
        value = ctx.scalar(f"SELECT count(*) FROM {_quote_table(table)} WHERE release_id = %s", (release["id"],))
        counts[table] = int(value or 0)
    if not counts:
        raise CheckSkipped("no release-scoped core reference tables available")
    empty = [table for table, count in counts.items() if count == 0]
    observed = {"release_id": release["id"], "release_code": release["release_code"], "counts": counts}
    if empty:
        return warn(
            f"Active release '{release['release_code']}' has zero rows in {len(empty)} core "
            f"table(s): {', '.join(empty)}",
            observed,
            [{"table": table} for table in empty],
        )
    return ok(
        f"Active release '{release['release_code']}' populates all {len(counts)} core reference tables",
        observed,
    )


@register(
    "reference.stuck_uploads_in_staging",
    "reference",
    "Uploads are not left pending/previewed in staging",
    "clinical-informatics",
)
def check_stuck_uploads(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.file_uploads", "status", "created_at")
    max_hours = int(ctx.options.stale_upload_hours)
    rows = ctx.query_dicts(
        """
        SELECT status,
               count(*) AS rows,
               min(created_at) AS oldest_created_at
        FROM public.file_uploads
        WHERE status IN ('pending', 'previewed')
          AND created_at < now() - make_interval(hours => %s)
        GROUP BY 1
        ORDER BY 2 DESC
        """,
        (max_hours,),
    )
    total = sum(int(row["rows"]) for row in rows)
    observed = {"stale_uploads": total, "older_than_hours": max_hours}
    if rows:
        return warn(
            f"{total} upload(s) have been waiting in pending/previewed status for more than {max_hours} hour(s)",
            observed,
            rows,
        )
    return ok(f"No pending/previewed uploads older than {max_hours} hour(s)", observed)


@register(
    "reference.dataset_manifest_freshness",
    "reference",
    "Reference dataset loads are fresh",
    "clinical-informatics",
)
def check_dataset_freshness(ctx: CheckContext) -> Outcome:
    ctx.require_columns("public.dataset_manifest", "loaded_at")
    row = ctx.query(
        """
        SELECT max(loaded_at) AS latest_loaded_at,
               CURRENT_DATE - max(loaded_at)::date AS age_days
        FROM public.dataset_manifest
        """
    )[0]
    latest_loaded_at, age_days = row[0], row[1]
    max_age = int(ctx.options.max_release_age_days)
    observed = {"latest_loaded_at": latest_loaded_at, "age_days": age_days, "max_release_age_days": max_age}
    if latest_loaded_at is None:
        return warn("public.dataset_manifest has no loaded_at timestamps", observed)
    if age_days is not None and int(age_days) > max_age:
        return warn(
            f"Latest dataset manifest load is {int(age_days)} day(s) old (threshold {max_age} days); "
            "reference refresh may be stale",
            observed,
        )
    return ok(
        f"Latest dataset manifest load is {int(age_days) if age_days is not None else 0} day(s) old "
        f"(threshold {max_age} days)",
        observed,
    )


# ---------------------------------------------------------------------------
# Contract checks
# ---------------------------------------------------------------------------


def _contract_tables(ctx: CheckContext) -> dict[str, dict[str, Any]]:
    if not ctx.contract_tables:
        raise CheckSkipped("no data contract loaded (--contract)")
    return ctx.contract_tables


def _is_short_allowed_list(allowed: list[Any]) -> bool:
    return len(allowed) <= MAX_ALLOWED_VALUES and all(
        len(str(value)) <= MAX_ALLOWED_VALUE_LENGTH for value in allowed
    )


@register(
    "contract.tables_present",
    "contract",
    "All tables named in the data contract exist",
    "data-platform",
)
def check_contract_tables_present(ctx: CheckContext) -> Outcome:
    contract = _contract_tables(ctx)
    missing = sorted(table for table in contract if not ctx.has_table(table))
    observed = {"expected_tables": len(contract), "missing_tables": len(missing)}
    if missing:
        return fail(
            f"{len(missing)} of {len(contract)} data-contract table(s) are missing",
            observed,
            [{"table": table} for table in missing],
        )
    return ok(f"All {len(contract)} data-contract table(s) are present", observed)


@register(
    "contract.required_values_not_null",
    "contract",
    "Columns marked non-null in the data contract contain no NULLs",
    "data-platform",
)
def check_contract_required_values(ctx: CheckContext) -> Outcome:
    contract = _contract_tables(ctx)
    violations: list[dict[str, Any]] = []
    tables_checked = 0
    columns_checked = 0
    for table in sorted(contract):
        if not ctx.has_table(table):
            continue
        required = [
            column
            for column, spec in (contract[table].get("columns") or {}).items()
            if spec.get("nullable") is False and column in ctx.columns(table)
        ]
        if not required:
            continue
        exprs = ", ".join(
            f"count(*) FILTER (WHERE {_quote_ident(column)} IS NULL)" for column in required
        )
        row = ctx.query(f"SELECT {exprs} FROM {_quote_table(table)}")[0]
        tables_checked += 1
        for column, count in zip(required, row):
            columns_checked += 1
            null_count = int(count or 0)
            if null_count:
                violations.append({"table": table, "column": column, "null_rows": null_count})
    observed = {
        "tables_checked": tables_checked,
        "columns_checked": columns_checked,
        "violations": len(violations),
    }
    if violations:
        return fail(
            f"{len(violations)} contract-required column(s) contain NULL values across "
            f"{tables_checked} table(s)",
            observed,
            violations,
        )
    return ok(
        f"No NULLs in {columns_checked} contract-required columns across {tables_checked} table(s)",
        observed,
    )


@register(
    "contract.allowed_values",
    "contract",
    "Text columns stay inside the data-contract allowed value sets",
    "data-platform",
)
def check_contract_allowed_values(ctx: CheckContext) -> Outcome:
    contract = _contract_tables(ctx)
    violations: list[dict[str, Any]] = []
    columns_checked = 0
    for table in sorted(contract):
        if not ctx.has_table(table):
            continue
        live_columns = ctx.columns(table)
        selected: list[tuple[str, list[str]]] = []
        for column, spec in (contract[table].get("columns") or {}).items():
            allowed = spec.get("allowed")
            if not allowed or column not in live_columns:
                continue
            if str(live_columns[column].get("data_type", "")).lower() not in STRING_DATA_TYPES:
                continue
            allowed_strings = [str(value) for value in allowed]
            if not _is_short_allowed_list(allowed_strings):
                continue
            selected.append((column, allowed_strings))
        if not selected:
            continue
        exprs = ", ".join(
            f'count(*) FILTER (WHERE {_quote_ident(column)} IS NOT NULL '
            f'AND NOT ({_quote_ident(column)}::text = ANY(%s)))'
            for column, _ in selected
        )
        params = [allowed for _, allowed in selected]
        row = ctx.query(f"SELECT {exprs} FROM {_quote_table(table)}", params)[0]
        for (column, allowed), count in zip(selected, row):
            columns_checked += 1
            bad_rows = int(count or 0)
            if not bad_rows:
                continue
            examples = ctx.query(
                f"""
                SELECT left({_quote_ident(column)}::text, 200) AS value, count(*) AS rows
                FROM {_quote_table(table)}
                WHERE {_quote_ident(column)} IS NOT NULL
                  AND NOT ({_quote_ident(column)}::text = ANY(%s))
                GROUP BY 1
                ORDER BY 2 DESC, 1
                LIMIT 5
                """,
                (allowed,),
            )
            violations.append(
                {
                    "table": table,
                    "column": column,
                    "rows_outside_allowed": bad_rows,
                    "examples": [{"value": value, "rows": int(n)} for value, n in examples],
                }
            )
    observed = {"columns_checked": columns_checked, "violations": len(violations)}
    if violations:
        return warn(
            f"{len(violations)} column(s) contain values outside the contract allowed set "
            f"(new categories or uncleaned placeholders; {columns_checked} columns checked)",
            observed,
            violations,
        )
    return ok(
        f"All {columns_checked} contract-constrained text columns use allowed values",
        observed,
    )


@register(
    "contract.numeric_range_drift",
    "contract",
    "Numeric columns stay inside the data-contract min/max bounds",
    "data-platform",
)
def check_contract_numeric_ranges(ctx: CheckContext) -> Outcome:
    contract = _contract_tables(ctx)
    violations: list[dict[str, Any]] = []
    columns_checked = 0
    for table in sorted(contract):
        if not ctx.has_table(table):
            continue
        live_columns = ctx.columns(table)
        selected: list[tuple[str, dict[str, Any]]] = []
        for column, spec in (contract[table].get("columns") or {}).items():
            if "min" not in spec and "max" not in spec:
                continue
            if column not in live_columns:
                continue
            if str(live_columns[column].get("data_type", "")).lower() not in NUMERIC_DATA_TYPES:
                continue
            selected.append((column, spec))
        if not selected:
            continue
        exprs: list[str] = []
        evaluated: list[tuple[str, dict[str, Any]]] = []
        params: list[Any] = []
        for column, spec in selected:
            conditions: list[str] = []
            if spec.get("min") is not None:
                conditions.append(f"{_quote_ident(column)} < %s")
                params.append(spec["min"])
            if spec.get("max") is not None:
                conditions.append(f"{_quote_ident(column)} > %s")
                params.append(spec["max"])
            if not conditions:
                continue
            exprs.append(f"count(*) FILTER (WHERE {' OR '.join(conditions)})")
            evaluated.append((column, spec))
        if not exprs:
            continue
        row = ctx.query(f"SELECT {', '.join(exprs)} FROM {_quote_table(table)}", params)[0]
        for (column, spec), count in zip(evaluated, row):
            columns_checked += 1
            bad_rows = int(count or 0)
            if not bad_rows:
                continue
            observed_range = ctx.query(
                f"SELECT min({_quote_ident(column)}), max({_quote_ident(column)}) "
                f"FROM {_quote_table(table)}"
            )[0]
            violations.append(
                {
                    "table": table,
                    "column": column,
                    "rows_outside_range": bad_rows,
                    "baseline_min": spec.get("min"),
                    "baseline_max": spec.get("max"),
                    "observed_min": observed_range[0],
                    "observed_max": observed_range[1],
                }
            )
    observed = {"columns_checked": columns_checked, "violations": len(violations)}
    if violations:
        return warn(
            f"{len(violations)} numeric column(s) drifted outside the contract min/max bounds",
            observed,
            violations,
        )
    return ok(
        f"All {columns_checked} contract-constrained numeric columns are inside baseline bounds",
        observed,
    )


# ---------------------------------------------------------------------------
# Baseline monitoring checks
# ---------------------------------------------------------------------------


def _baseline_tables(ctx: CheckContext) -> dict[str, dict[str, Any]]:
    if not ctx.baseline_tables:
        raise CheckSkipped("no baseline snapshot loaded (--baseline)")
    return ctx.baseline_tables


@register(
    "monitoring.snapshot_capture",
    "monitoring",
    "All baseline tables were readable during the snapshot scan",
    "data-platform",
)
def check_snapshot_capture(ctx: CheckContext) -> Outcome:
    failed = [
        {"table": table, "error": entry.get("error")}
        for table, entry in sorted(ctx.snapshot.get("tables", {}).items())
        if entry.get("error")
    ]
    observed = {"tables_scanned": len(ctx.snapshot.get("tables", {})), "failed": len(failed)}
    if failed:
        return fail(
            f"{len(failed)} table(s) could not be scanned for row-count/NULL statistics "
            "(check connection privileges and statement timeout)",
            observed,
            failed,
        )
    return ok(
        f"Captured row-count/NULL statistics for all {len(ctx.snapshot.get('tables', {}))} table(s)",
        observed,
    )


@register(
    "monitoring.schema_drift",
    "monitoring",
    "Live schema matches the baseline snapshot",
    "data-platform",
)
def check_schema_drift(ctx: CheckContext) -> Outcome:
    baseline_tables = _baseline_tables(ctx)
    return compare_schemas(baseline_tables, ctx.snapshot.get("tables", {}))


@register(
    "monitoring.row_count_anomalies",
    "monitoring",
    "Table row counts stay near the baseline",
    "data-platform",
)
def check_row_count_anomalies(ctx: CheckContext) -> Outcome:
    baseline_tables = _baseline_tables(ctx)
    return compare_row_counts(
        baseline_tables,
        ctx.snapshot.get("tables", {}),
        float(ctx.options.row_count_tolerance_pct),
        int(ctx.options.row_count_min_delta),
    )


@register(
    "monitoring.null_jumps",
    "monitoring",
    "Column NULL rates do not jump versus the baseline",
    "data-platform",
)
def check_null_jumps(ctx: CheckContext) -> Outcome:
    baseline_tables = _baseline_tables(ctx)
    return compare_null_fractions(
        baseline_tables,
        ctx.snapshot.get("tables", {}),
        float(ctx.options.null_jump_pp),
    )


# ---------------------------------------------------------------------------
# CLI / report rendering
# ---------------------------------------------------------------------------


def _resolve_dsn(cli_dsn: Optional[str]) -> str:
    raw = cli_dsn or os.environ.get("PGX_DQ_DSN")
    if not raw:
        settings = get_settings()
        raw = settings.DATABASE_URL_SYNC
    if not raw:
        raise ValueError(
            "No PostgreSQL DSN configured; pass --dsn, set PGX_DQ_DSN, or set DATABASE_URL_SYNC"
        )
    return _normalise_dsn(raw.strip())


def _load_json_file(path: Optional[Path], label: str, explicit: bool) -> Optional[dict[str, Any]]:
    if path is None:
        return None
    if not path.exists():
        if explicit:
            raise FileNotFoundError(f"{label} file not found: {path}")
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{label} file must contain a JSON object: {path}")
    return data


def _connect(dsn: str, statement_timeout_ms: int) -> Any:
    conn = psycopg2.connect(
        dsn,
        connect_timeout=5,
        application_name="pgx_data_quality_check",
    )
    conn.set_session(readonly=True, autocommit=True)
    with conn.cursor() as cur:
        cur.execute(f"SET statement_timeout = {int(statement_timeout_ms)}")
    return conn


def _database_info(conn: Any) -> dict[str, Any]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT current_database(),
                   current_user,
                   COALESCE(host(inet_server_addr()), 'local'),
                   COALESCE(inet_server_port(), 0),
                   current_setting('server_version')
            """
        )
        name, user, host, port, version = cur.fetchone()
    return {"name": name, "user": user, "host": host, "port": port, "server_version": version}


def _format_text_report(report: dict[str, Any], verbose: bool) -> str:
    lines: list[str] = []
    database = report.get("database") or {}
    lines.append(
        f"PGx live data-quality check - database={database.get('name')} "
        f"user={database.get('user')} host={database.get('host')}:{database.get('port')} "
        "(read-only)"
    )
    summary = report["summary"]
    lines.append(
        f"Summary: {summary['pass']} pass, {summary['warn']} warn, {summary['fail']} fail, "
        f"{summary['error']} error, {summary['skip']} skip -> exit {summary['exit_code']}"
    )
    for check in report["checks"]:
        if not verbose and check["status"] == "pass":
            continue
        lines.append("")
        lines.append(
            f"[{check['status'].upper():5}] {check['id']} "
            f"({check['category']}, owner={check['owner']}, {check['duration_ms']} ms)"
        )
        lines.append(f"        {check['summary']}")
        details = check.get("details") or []
        for detail in details[:10]:
            lines.append("        - " + json.dumps(detail, ensure_ascii=False, default=_json_default))
        if len(details) > 10:
            lines.append(f"        ... {len(details) - 10} more item(s) in JSON report")
    if not verbose:
        passed = [check["id"] for check in report["checks"] if check["status"] == "pass"]
        if passed:
            lines.append("")
            lines.append("PASS: " + ", ".join(passed))
    return "\n".join(lines)


def _list_checks() -> str:
    lines = [f"{'ID':52} {'CATEGORY':12} {'OWNER':21} TITLE"]
    for spec in CHECKS:
        lines.append(f"{spec.id:52} {spec.category:12} {spec.owner:21} {spec.title}")
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--dsn",
        help="PostgreSQL DSN (default: PGX_DQ_DSN env var, else DATABASE_URL_SYNC from backend/.env)",
    )
    parser.add_argument("--json", action="store_true", help="Print the full report as JSON")
    parser.add_argument("--output", metavar="PATH", help="Also write the JSON report to PATH")
    parser.add_argument(
        "--contract",
        metavar="PATH",
        help="Data contract JSON (default: backend/scripts/data_quality_contract.json)",
    )
    parser.add_argument(
        "--baseline",
        metavar="PATH",
        help="Baseline snapshot JSON (default: backend/scripts/data_quality_baseline.json)",
    )
    parser.add_argument(
        "--write-baseline",
        metavar="PATH",
        help="Capture the current database snapshot to PATH and exit (no checks run)",
    )
    parser.add_argument(
        "--list-checks",
        action="store_true",
        help="List registered checks and exit",
    )
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        metavar="ID",
        help="Run only checks whose id starts with ID (repeatable)",
    )
    parser.add_argument(
        "--category",
        action="append",
        default=[],
        metavar="CATEGORY",
        help="Run only checks in CATEGORY (repeatable)",
    )
    parser.add_argument(
        "--fail-on",
        choices=("fail", "warn", "never"),
        default="fail",
        help="Exit 1 when this status or worse is present (default: fail)",
    )
    parser.add_argument("--verbose", action="store_true", help="Show passing checks in text output")
    parser.add_argument("--max-release-age-days", type=int, default=180)
    parser.add_argument("--stale-upload-hours", type=int, default=24)
    parser.add_argument("--row-count-tolerance-pct", type=float, default=25.0)
    parser.add_argument("--row-count-min-delta", type=int, default=5)
    parser.add_argument("--null-jump-pp", type=float, default=10.0)
    parser.add_argument(
        "--statement-timeout-ms",
        type=int,
        default=60000,
        help="Per-statement PostgreSQL timeout in milliseconds (default: 60000)",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.list_checks:
        print(_list_checks())
        return 0

    selected: list[CheckSpec] = []
    if not args.write_baseline:
        selected = [
            spec
            for spec in CHECKS
            if (not args.category or spec.category in set(args.category))
            and (
                not args.only
                or any(spec.id == prefix or spec.id.startswith(prefix) for prefix in args.only)
            )
        ]
        if not selected:
            print("ERROR: no checks match the requested --only/--category filter", file=sys.stderr)
            return 2

    try:
        dsn = _resolve_dsn(args.dsn)
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    try:
        conn = _connect(dsn, args.statement_timeout_ms)
    except Exception as exc:
        print(f"ERROR: cannot connect to PostgreSQL: {exc}", file=sys.stderr)
        return 2

    try:
        if args.write_baseline:
            snapshot = capture_snapshot(conn)
            failed_tables = {
                table: entry.get("error")
                for table, entry in snapshot["tables"].items()
                if entry.get("error")
            }
            if failed_tables:
                print(
                    f"ERROR: could not scan {len(failed_tables)} table(s); baseline not written: "
                    + ", ".join(sorted(failed_tables)[:10]),
                    file=sys.stderr,
                )
                return 2
            out_path = Path(args.write_baseline)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(
                json.dumps(snapshot, indent=2, ensure_ascii=False, default=_json_default) + "\n",
                encoding="utf-8",
            )
            print(
                f"Wrote baseline snapshot for {len(snapshot['tables'])} table(s) "
                f"({snapshot['database']}) to {out_path}"
            )
            return 0

        contract_path: Optional[Path]
        if args.contract:
            contract_path = Path(args.contract)
        else:
            contract_path = (
                DEFAULT_CONTRACT_PATH
                if DEFAULT_CONTRACT_PATH is not None and DEFAULT_CONTRACT_PATH.exists()
                else None
            )
        baseline_path: Optional[Path]
        if args.baseline:
            baseline_path = Path(args.baseline)
        else:
            baseline_path = (
                DEFAULT_BASELINE_PATH
                if DEFAULT_BASELINE_PATH is not None and DEFAULT_BASELINE_PATH.exists()
                else None
            )

        try:
            contract = _load_json_file(contract_path, "Data contract", explicit=bool(args.contract))
            baseline = _load_json_file(baseline_path, "Baseline snapshot", explicit=bool(args.baseline))
        except Exception as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 2
        if baseline is not None and not isinstance(baseline.get("tables"), dict):
            print("ERROR: baseline snapshot must contain a 'tables' object", file=sys.stderr)
            return 2

        database_info = _database_info(conn)
        snapshot = capture_snapshot(conn)
        ctx = CheckContext(conn, args, contract, baseline, snapshot)

        results: list[CheckResult] = []
        for spec in selected:
            results.append(spec.run(ctx))

        status_counts = {key: 0 for key in ("pass", "warn", "fail", "skip", "error")}
        for result in results:
            status_counts[result.status] = status_counts.get(result.status, 0) + 1

        blocking = status_counts["fail"] + status_counts["error"]
        if args.fail_on == "warn":
            blocking += status_counts["warn"]
        elif args.fail_on == "never":
            blocking = 0
        exit_code = 1 if blocking else 0

        report = {
            "tool": "check_data_quality",
            "schema_version": REPORT_SCHEMA_VERSION,
            "checked_at": _utc_now(),
            "database": database_info,
            "read_only": True,
            "contract": _display_path(contract_path),
            "baseline": _display_path(baseline_path),
            "summary": {**status_counts, "exit_code": exit_code},
            "checks": [result.to_dict() for result in results],
        }

        if args.output:
            out_path = Path(args.output)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(
                json.dumps(report, indent=2, ensure_ascii=False, default=_json_default) + "\n",
                encoding="utf-8",
            )
        if args.json:
            print(json.dumps(report, indent=2, ensure_ascii=False, default=_json_default))
        else:
            print(_format_text_report(report, args.verbose))
        return exit_code
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
