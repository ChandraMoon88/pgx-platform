"""Export non-PHI pharmacologist review pack directly from PostgreSQL.

Generates:
- draft_pgx_rules_review.csv         (all draft master_pgx_rules with blank sign-off columns)
- snp_allele_discrepancies_review.csv (panel vs dosage ref/alt mismatches)
- expanded_genes_variants_review.csv  (gene-by-gene coverage across active & staged releases)
- pharmacologist_review_summary.md    (human-readable overview & sign-off checklist)

Usage:
    python backend/scripts/export_pharmacologist_review_pack.py --output-dir /path/to/out
"""

from __future__ import annotations

import argparse
import csv
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import psycopg2
from psycopg2.extras import RealDictCursor

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _resolve_dsn(cli_dsn: str | None) -> str:
    raw = (
        cli_dsn
        or os.environ.get("PGX_DQ_DSN")
        or os.environ.get("DATABASE_URL_APP_SYNC")
        or os.environ.get("DATABASE_URL_SYNC")
    )
    if not raw:
        from app.config import get_settings

        settings = get_settings()
        raw = settings.DATABASE_URL_APP_SYNC or settings.DATABASE_URL_SYNC
    for prefix in ("postgresql+psycopg2://", "postgresql+psycopg://", "postgresql+asyncpg://"):
        if raw.startswith(prefix):
            return "postgresql://" + raw[len(prefix) :]
    return raw


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> int:
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
    return len(rows)


def export_pack(dsn: str, output_dir: Path) -> dict[str, int]:
    output_dir.mkdir(parents=True, exist_ok=True)
    conn = psycopg2.connect(dsn)
    try:
        conn.autocommit = True
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SET default_transaction_read_only = on")

            # 1. Draft rules review CSV
            cur.execute(
                """
                SELECT
                    r.id AS rule_id,
                    kr.release_code,
                    r.gene_symbol,
                    r.drug_name,
                    r.allele_or_phenotype,
                    r.recommendation_key,
                    r.cpic_level,
                    r.evidence_level,
                    r.classification,
                    r.population,
                    r.needs_tier_review,
                    r.cpic_recommendation_id,
                    r.action,
                    r.dose_directive,
                    r.rationale,
                    r.implications,
                    r.comments,
                    '' AS pharmacologist_decision,
                    '' AS assigned_recommendation_key,
                    '' AS pharmacologist_notes
                FROM public.master_pgx_rules r
                LEFT JOIN public.knowledge_releases kr ON kr.id = r.release_id
                WHERE r.approval_status = 'draft'
                ORDER BY r.gene_symbol, r.drug_name, r.id
                """
            )
            draft_rules = [dict(x) for x in cur.fetchall()]
            rules_cnt = _write_csv(
                output_dir / "draft_pgx_rules_review.csv",
                [
                    "rule_id",
                    "release_code",
                    "gene_symbol",
                    "drug_name",
                    "allele_or_phenotype",
                    "recommendation_key",
                    "cpic_level",
                    "evidence_level",
                    "classification",
                    "population",
                    "needs_tier_review",
                    "cpic_recommendation_id",
                    "action",
                    "dose_directive",
                    "rationale",
                    "implications",
                    "comments",
                    "pharmacologist_decision",
                    "assigned_recommendation_key",
                    "pharmacologist_notes",
                ],
                draft_rules,
            )

            # 2. Panel vs dosage SNP allele discrepancies
            cur.execute(
                """
                SELECT
                    rsid, gene, star_allele, chrom,
                    grch37_pos, grch38_pos, dosage_position,
                    strand, dosage_strand,
                    ref_allele AS panel_ref_allele,
                    alt_allele AS panel_alt_allele,
                    dosage_reference_allele,
                    dosage_alternate_allele,
                    dosage_counted_allele,
                    dosage_counted_allele_label,
                    source_convention_verified,
                    '' AS confirmed_ref_allele,
                    '' AS confirmed_alt_allele,
                    '' AS pharmacologist_notes
                FROM public.pgx_panel_snp_definitions
                WHERE ref_allele IS DISTINCT FROM dosage_reference_allele
                   OR alt_allele IS DISTINCT FROM dosage_alternate_allele
                ORDER BY gene, rsid
                """
            )
            discrepancies = [dict(x) for x in cur.fetchall()]
            disc_cnt = _write_csv(
                output_dir / "snp_allele_discrepancies_review.csv",
                [
                    "rsid",
                    "gene",
                    "star_allele",
                    "chrom",
                    "grch37_pos",
                    "grch38_pos",
                    "dosage_position",
                    "strand",
                    "dosage_strand",
                    "panel_ref_allele",
                    "panel_alt_allele",
                    "dosage_reference_allele",
                    "dosage_alternate_allele",
                    "dosage_counted_allele",
                    "dosage_counted_allele_label",
                    "source_convention_verified",
                    "confirmed_ref_allele",
                    "confirmed_alt_allele",
                    "pharmacologist_notes",
                ],
                discrepancies,
            )

            # 3. Gene-level coverage across releases
            cur.execute(
                """
                SELECT
                    mg.symbol AS gene_symbol,
                    mg.cpic_level_clean,
                    (mg.panel_sort_order IS NOT NULL) AS on_active_panel,
                    EXISTS (SELECT 1 FROM public.gene_min_callable_set gm WHERE gm.gene = mg.symbol) AS has_min_callable_set,
                    (SELECT count(*) FROM public.pgx_panel_snp_definitions s WHERE s.gene = mg.symbol) AS active_panel_snps,
                    (SELECT count(*) FROM public.master_variants mv WHERE mv.gene_symbol = mg.symbol AND mv.forward_strand_verified = true) AS verified_variants_all_releases,
                    (SELECT count(*) FROM public.master_alleles ma WHERE ma.gene_symbol = mg.symbol) AS alleles_all_releases,
                    (SELECT count(*) FROM public.master_pgx_rules r WHERE r.gene_symbol = mg.symbol AND r.approval_status = 'approved') AS approved_rules,
                    (SELECT count(*) FROM public.master_pgx_rules r WHERE r.gene_symbol = mg.symbol AND r.approval_status = 'draft') AS draft_rules,
                    (SELECT count(*) FROM public.master_pgx_rules r WHERE r.gene_symbol = mg.symbol AND r.needs_tier_review = true) AS needs_tier_review_rules,
                    '' AS expand_to_active_decision,
                    '' AS pharmacologist_notes
                FROM public.master_genes mg
                ORDER BY (mg.panel_sort_order IS NULL), mg.cpic_level_clean NULLS LAST, mg.symbol
                """
            )
            genes = [dict(x) for x in cur.fetchall()]
            gene_cnt = _write_csv(
                output_dir / "expanded_genes_variants_review.csv",
                [
                    "gene_symbol",
                    "cpic_level_clean",
                    "on_active_panel",
                    "has_min_callable_set",
                    "active_panel_snps",
                    "verified_variants_all_releases",
                    "alleles_all_releases",
                    "approved_rules",
                    "draft_rules",
                    "needs_tier_review_rules",
                    "expand_to_active_decision",
                    "pharmacologist_notes",
                ],
                genes,
            )

            # 4. Markdown summary
            with_key = sum(1 for r in draft_rules if r.get("recommendation_key"))
            needs_tier = sum(1 for r in draft_rules if r.get("needs_tier_review"))
            cur.execute(
                """
                SELECT kr.id, kr.release_code, kr.is_active, kr.clinical_validation_status,
                       (SELECT count(*) FROM public.assay_panels p WHERE p.release_id = kr.id) AS panels,
                       (SELECT count(*) FROM public.master_variants mv WHERE mv.release_id = kr.id) AS variants,
                       (SELECT count(*) FROM public.master_alleles ma WHERE ma.release_id = kr.id) AS alleles,
                       (SELECT count(*) FROM public.master_pgx_rules r WHERE r.release_id = kr.id AND r.approval_status = 'approved') AS approved_rules,
                       (SELECT count(*) FROM public.master_pgx_rules r WHERE r.release_id = kr.id AND r.approval_status = 'draft') AS draft_rules
                FROM public.knowledge_releases kr
                ORDER BY kr.id
                """
            )
            releases = [dict(x) for x in cur.fetchall()]

            ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
            lines = [
                "# Pharmacologist Review Pack",
                "",
                f"Generated: `{ts}` (read-only export, no PHI)",
                "",
                "## How Sign-Off Works",
                "1. Review the **generated Draft report** (UI/PDF) — unsigned Draft reports cannot be shared externally (`POST /api/reports/{id}/share` returns `409`).",
                "2. If accurate, sign off via `POST /api/reports/{id}/sign` (locks the report as immutable `Final`).",
                "3. If anything is wrong, reject and remove it via `POST /api/reports/{id}/reject` with `reason`, `affected_items`, and `requested_changes`. The rejection feedback is preserved in `clinical_audit_logs` (`REPORT_REJECTED_AND_REMOVED`) and the unsigned Draft report is deleted.",
                "",
                "## Review Files",
                f"- `draft_pgx_rules_review.csv`: **{rules_cnt:,}** draft rules (**{with_key:,}** already have `recommendation_key`; **{needs_tier:,}** flagged `needs_tier_review`).",
                f"- `snp_allele_discrepancies_review.csv`: **{disc_cnt}** panel vs dosage ref/alt allele discrepancies requiring confirmation.",
                f"- `expanded_genes_variants_review.csv`: **{gene_cnt}** genes comparing active panel vs staged forward-strand-verified variants.",
                "",
                "## SNP Allele Discrepancies",
                "| rsID | Gene | Star | Panel Ref/Alt | Dosage Ref/Alt | GRCh37 | GRCh38 |",
                "|---|---|---|---|---|---|---|",
            ]
            for d in discrepancies:
                lines.append(
                    f"| `{d['rsid']}` | {d['gene']} | {d['star_allele']} | "
                    f"`{d['panel_ref_allele']}/{d['panel_alt_allele']}` | "
                    f"`{d['dosage_reference_allele']}/{d['dosage_alternate_allele']}` | "
                    f"`{d['grch37_pos']}` | `{d['grch38_pos']}` |"
                )
            lines += [
                "",
                "## Knowledge Releases & Assay Panels",
                "> Note: `PGX-CORE-39-SNV-V1` appears twice in `assay_panels` intentionally — one row per release (`release_id=2` active validated, `release_id=7` draft). Neither row is a duplicate error.",
                "",
                "| ID | Release Code | Active | Validation Status | Panels | Variants | Alleles | Approved | Draft |",
                "|---|---|---|---|---|---|---|---|---|",
            ]
            for rel in releases:
                lines.append(
                    f"| {rel['id']} | `{rel['release_code']}` | {rel['is_active']} | "
                    f"{rel['clinical_validation_status']} | {rel['panels']} | {rel['variants']} | "
                    f"{rel['alleles']} | {rel['approved_rules']} | {rel['draft_rules']} |"
                )
            (output_dir / "pharmacologist_review_summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
            return {"draft_rules": rules_cnt, "discrepancies": disc_cnt, "genes": gene_cnt}
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Export non-PHI pharmacologist review pack CSVs.")
    parser.add_argument("--dsn", default=None, help="PostgreSQL DSN (defaults to PGX_DQ_DSN / DATABASE_URL_SYNC).")
    parser.add_argument("--output-dir", required=True, help="Directory to write review CSVs and summary Markdown.")
    args = parser.parse_args()
    counts = export_pack(_resolve_dsn(args.dsn), Path(args.output_dir))
    print("EXPORT OK:", counts)


if __name__ == "__main__":
    main()
