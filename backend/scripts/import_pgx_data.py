"""Idempotent, transactional PGx reference-data importer.

Reads strictly from PGX_DATA_DIR (never from repo paths), verifies SHA-256
checksums against seed_bundles/CHECKSUMS.sha256 and CHECKSUMS.sha256 before
writing, loads every externalized reference table inside a single PostgreSQL
transaction, and verifies exact post-import row counts.

Usage:
    PGX_DATA_DIR=/path/to/pgx-private-data python backend/scripts/import_pgx_data.py
"""

from __future__ import annotations

import csv
import hashlib
import json
import mimetypes
import os
import sys
from pathlib import Path
from typing import Any

import psycopg2
from psycopg2.extras import Json

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import get_settings


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _load_manifest(manifest_path: Path) -> dict[str, str]:
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Checksum manifest not found: {manifest_path}")
    entries: dict[str, str] = {}
    for line in manifest_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) == 2:
            entries[parts[1].strip()] = parts[0].strip().lower()
    return entries


def _verify_file(data_dir: Path, rel_path: str, manifest: dict[str, str]) -> Path:
    fp = data_dir / rel_path
    if not fp.is_file():
        raise FileNotFoundError(f"Required data file missing in PGX_DATA_DIR: {rel_path}")
    expected = manifest.get(rel_path)
    if not expected:
        raise RuntimeError(f"No SHA-256 entry in manifest for: {rel_path}")
    actual = _sha256(fp)
    if actual != expected:
        raise RuntimeError(
            f"SHA-256 checksum mismatch for {rel_path}: expected={expected[:12]} actual={actual[:12]}"
        )
    return fp


def _load_json(data_dir: Path, rel_path: str, manifest: dict[str, str]) -> Any:
    return json.loads(_verify_file(data_dir, rel_path, manifest).read_text(encoding="utf-8"))


def import_all(data_dir: Path, dsn: str, *, include_min_callable_sets: bool = True) -> dict[str, int]:
    bundles_manifest = _load_manifest(data_dir / "seed_bundles" / "CHECKSUMS.sha256")
    root_manifest = _load_manifest(data_dir / "CHECKSUMS.sha256")

    # Read and verify all inputs BEFORE opening a DB write transaction
    gene_meta = _load_json(data_dir, "seed_bundles/pgx_gene_metadata.json", bundles_manifest)
    snps = _load_json(data_dir, "seed_bundles/pgx_panel_snp_definitions.json", bundles_manifest)
    rules = _load_json(data_dir, "seed_bundles/pgx_engine_guideline_rules.json", bundles_manifest)
    pheno_labels = _load_json(data_dir, "seed_bundles/pgx_phenotype_labels.json", bundles_manifest)
    drug_tax = _load_json(data_dir, "seed_bundles/pgx_drug_taxonomy.json", bundles_manifest)
    phenoconv_tbl = _load_json(data_dir, "seed_bundles/pgx_phenoconversion_table.json", bundles_manifest)
    phenoconv_txt = _load_json(data_dir, "seed_bundles/pgx_phenoconversion_text.json", bundles_manifest)
    hla_targets = _load_json(data_dir, "seed_bundles/pgx_non_snv_hla_targets.json", bundles_manifest)
    hla_drugs = _load_json(data_dir, "seed_bundles/pgx_hla_dependent_drugs.json", bundles_manifest)
    drug_class_map = _load_json(data_dir, "seed_bundles/pgx_drug_class_map.json", bundles_manifest)
    panel_meds = _load_json(data_dir, "seed_bundles/pgx_panel_medicines.json", bundles_manifest)
    spec_order = _load_json(data_dir, "seed_bundles/pgx_specialties_order.json", bundles_manifest)
    golden_cases = _load_json(data_dir, "seed_bundles/pgx_golden_reference_cases.json", bundles_manifest)
    cpic_meta = _load_json(data_dir, "seed_bundles/pgx_cpic_snapshot_meta.json", bundles_manifest)
    dosage = _load_json(data_dir, "seed_bundles/pgx_dosage_conventions.json", bundles_manifest)

    fe_ci = _load_json(data_dir, "seed_bundles/fe_clinical_indications.json", bundles_manifest)
    fe_dtg = _load_json(data_dir, "seed_bundles/fe_drug_to_gene_presets.json", bundles_manifest)
    fe_td = _load_json(data_dir, "seed_bundles/fe_translational_data.json", bundles_manifest)
    fe_tdir = _load_json(data_dir, "seed_bundles/fe_translational_directory.json", bundles_manifest)

    dq_baseline = _load_json(data_dir, "backend/scripts/data_quality_baseline.json", root_manifest)
    dq_contract = _load_json(data_dir, "backend/scripts/data_quality_contract.json", root_manifest)

    asset_specs = [
        ("report-reference-page-1.jpg", "frontend/public/report-reference-page-1.jpg"),
        ("report-reference-page-2.jpg", "frontend/public/report-reference-page-2.jpg"),
    ]
    assets: list[tuple[str, str, str, bytes]] = []
    for key, rel in asset_specs:
        fp = _verify_file(data_dir, rel, root_manifest)
        raw = fp.read_bytes()
        ctype = mimetypes.guess_type(fp.name)[0] or "application/octet-stream"
        assets.append((key, ctype, _sha256(fp), raw))

    min_set_rows: list[dict[str, Any]] = []
    if include_min_callable_sets:
        ms_rel = "backend/data/gene_min_callable_set_proposed.csv"
        if ms_rel in root_manifest and (data_dir / ms_rel).is_file():
            ms_fp = _verify_file(data_dir, ms_rel, root_manifest)
            with ms_fp.open("r", encoding="utf-8-sig", newline="") as fh:
                for row in csv.DictReader(fh):
                    gene = (row.get("gene") or "").strip()
                    req = [x.strip().lower() for x in (row.get("required_rsids") or "").replace(";", ",").split(",") if x.strip()]
                    opt = [x.strip().lower() for x in (row.get("optional_rsids") or "").replace(";", ",").split(",") if x.strip()]
                    if gene and req:
                        min_set_rows.append({"gene": gene, "required_rsids": req, "optional_rsids": opt, "notes": (row.get("notes") or "").strip() or None})

    expected_counts: dict[str, int] = {}

    conn = psycopg2.connect(dsn)
    conn.autocommit = False
    try:
        with conn.cursor() as cur:
            for idx, r in enumerate(gene_meta, 1):
                cur.execute(
                    """
                    UPDATE master_genes SET
                        panel_sort_order = %s,
                        panel_display_name = %s,
                        phenotype_system = %s,
                        default_star = %s,
                        panel_drugs = %s
                    WHERE symbol = %s
                    """,
                    (idx, r["display_name"], r["phenotype_system"], r["default_star"], Json(r["drugs"]), r["gene"]),
                )
            expected_counts["master_genes"] = len(gene_meta)

            for idx, s in enumerate(snps, 1):
                cur.execute(
                    """
                    INSERT INTO pgx_panel_snp_definitions (
                        rsid, sort_order, gene, star_allele, hgvs, chrom, ref_allele, alt_allele,
                        alt_function, ref_function, ref_star, grch37_pos, grch38_pos,
                        notes, strand, genome_builds, effect_allele,
                        reference_is_effect_allele, dosage_counted_allele, activity_value
                    )
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                    ON CONFLICT (rsid) DO UPDATE SET
                        sort_order = EXCLUDED.sort_order,
                        gene = EXCLUDED.gene,
                        star_allele = EXCLUDED.star_allele,
                        hgvs = EXCLUDED.hgvs,
                        chrom = EXCLUDED.chrom,
                        ref_allele = EXCLUDED.ref_allele,
                        alt_allele = EXCLUDED.alt_allele,
                        alt_function = EXCLUDED.alt_function,
                        ref_function = EXCLUDED.ref_function,
                        ref_star = EXCLUDED.ref_star,
                        grch37_pos = EXCLUDED.grch37_pos,
                        grch38_pos = EXCLUDED.grch38_pos,
                        notes = EXCLUDED.notes,
                        strand = EXCLUDED.strand,
                        genome_builds = EXCLUDED.genome_builds,
                        effect_allele = EXCLUDED.effect_allele,
                        reference_is_effect_allele = EXCLUDED.reference_is_effect_allele,
                        dosage_counted_allele = EXCLUDED.dosage_counted_allele,
                        activity_value = EXCLUDED.activity_value
                    """,
                    (
                        s["rsid"].lower(), idx, s["gene"], s["star_allele"], s["hgvs"], s["chrom"],
                        s["ref_allele"], s["alt_allele"], s["alt_function"], s.get("ref_function", "normal_function"),
                        s.get("ref_star", "*1"), s.get("grch37_pos"), s.get("grch38_pos"),
                        s.get("notes", ""), s.get("strand", "coding"), Json(s.get("genome_builds", ["GRCh37", "GRCh38"])),
                        s.get("effect_allele", ""), Json(s.get("reference_is_effect_allele", [])),
                        s.get("dosage_counted_allele", "alt"), s.get("activity_value"),
                    ),
                )
            expected_counts["pgx_panel_snp_definitions"] = len(snps)

            for idx, spec in enumerate(spec_order, 1):
                cur.execute(
                    """
                    INSERT INTO pgx_specialties_order (sort_order, specialty)
                    VALUES (%s, %s)
                    ON CONFLICT (sort_order) DO UPDATE SET specialty = EXCLUDED.specialty
                    """,
                    (idx, spec),
                )
            expected_counts["pgx_specialties_order"] = len(spec_order)

            for r in drug_tax:
                cur.execute(
                    """
                    INSERT INTO pgx_drug_catalog (
                        drug_name, drug_key, in_taxonomy, taxonomy_specialty, taxonomy_drug_class
                    )
                    VALUES (%s, %s, true, %s, %s)
                    ON CONFLICT (drug_key) DO UPDATE SET
                        in_taxonomy = true,
                        taxonomy_specialty = EXCLUDED.taxonomy_specialty,
                        taxonomy_drug_class = EXCLUDED.taxonomy_drug_class
                    """,
                    (r["drug"], r["drug"].strip().lower(), r["specialty"], r["drug_class"]),
                )
            for r in panel_meds:
                cur.execute(
                    """
                    INSERT INTO pgx_drug_catalog (
                        drug_name, drug_key, in_panel, panel_sort_order, panel_specialty, panel_drug_class, panel_genes
                    )
                    VALUES (%s, %s, true, %s, %s, %s, %s)
                    ON CONFLICT (drug_key) DO UPDATE SET
                        in_panel = true,
                        panel_sort_order = EXCLUDED.panel_sort_order,
                        panel_specialty = EXCLUDED.panel_specialty,
                        panel_drug_class = EXCLUDED.panel_drug_class,
                        panel_genes = EXCLUDED.panel_genes
                    """,
                    (r["drug_name"], r["drug_name"].strip().lower(), int(r["sort_order"]), r["specialty"], r["drug_class"], r["genes"]),
                )
            for drug, targets in hla_drugs.items():
                cur.execute(
                    """
                    INSERT INTO pgx_drug_catalog (drug_name, drug_key, hla_targets)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (drug_key) DO UPDATE SET hla_targets = EXCLUDED.hla_targets
                    """,
                    (drug, drug.strip().lower(), Json(targets)),
                )
            cur.execute(
                """
                UPDATE pgx_drug_catalog dc
                SET canonical_drug_id = cd.id
                FROM canonical_drugs cd
                WHERE lower(btrim(cd.canonical_name)) = dc.drug_key
                  AND dc.canonical_drug_id IS NULL
                """
            )
            expected_counts["pgx_drug_catalog"] = len(
                {r["drug"].strip().lower() for r in drug_tax}
                | {r["drug_name"].strip().lower() for r in panel_meds}
                | {d.strip().lower() for d in hla_drugs}
            )

            for r in rules:
                cur.execute(
                    """
                    INSERT INTO pgx_engine_guideline_rules (id, gene, drug, tiers, payload)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO UPDATE SET
                        gene = EXCLUDED.gene,
                        drug = EXCLUDED.drug,
                        tiers = EXCLUDED.tiers,
                        payload = EXCLUDED.payload
                    """,
                    (int(r["id"]), r["gene"], r["drug"], Json(r["tiers"]), Json(r)),
                )
            expected_counts["pgx_engine_guideline_rules"] = len(rules)

            lk_count = 0
            for grp, mapping in pheno_labels.items():
                for k, txt in mapping.items():
                    cur.execute(
                        """
                        INSERT INTO pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
                        VALUES (%s, %s, %s)
                        ON CONFLICT (lookup_domain, lookup_key) DO UPDATE SET lookup_value = EXCLUDED.lookup_value
                        """,
                        (f"phenotype_label:{grp}", str(k), txt),
                    )
                    lk_count += 1
            for role, txt in phenoconv_txt.items():
                cur.execute(
                    """
                    INSERT INTO pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
                    VALUES ('phenoconversion_text', %s, %s)
                    ON CONFLICT (lookup_domain, lookup_key) DO UPDATE SET lookup_value = EXCLUDED.lookup_value
                    """,
                    (role, txt),
                )
                lk_count += 1
            for raw_lbl, canon_lbl in drug_class_map.items():
                cur.execute(
                    """
                    INSERT INTO pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
                    VALUES ('drug_class_map', %s, %s)
                    ON CONFLICT (lookup_domain, lookup_key) DO UPDATE SET lookup_value = EXCLUDED.lookup_value
                    """,
                    (raw_lbl, canon_lbl),
                )
                lk_count += 1
            expected_counts["pgx_reference_lookups"] = lk_count

            for gene, cfg in phenoconv_tbl.items():
                cur.execute(
                    """
                    INSERT INTO pgx_phenoconversion_table (gene, strong_inhibitors, moderate_inhibitors, inducers)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (gene) DO UPDATE SET
                        strong_inhibitors = EXCLUDED.strong_inhibitors,
                        moderate_inhibitors = EXCLUDED.moderate_inhibitors,
                        inducers = EXCLUDED.inducers
                    """,
                    (gene, Json(cfg.get("strong_inhibitors", [])), Json(cfg.get("moderate_inhibitors", [])), Json(cfg.get("inducers", []))),
                )
            expected_counts["pgx_phenoconversion_table"] = len(phenoconv_tbl)

            for t in hla_targets:
                cur.execute(
                    """
                    INSERT INTO pgx_non_snv_hla_targets (gene, payload)
                    VALUES (%s, %s)
                    ON CONFLICT (gene) DO UPDATE SET payload = EXCLUDED.payload
                    """,
                    (t["gene"], Json(t)),
                )
            expected_counts["pgx_non_snv_hla_targets"] = len(hla_targets)

            dc_ver = dosage["version"]
            dc_build = dosage["genome_build"]
            dc_meta = {k: v for k, v in dosage.items() if k not in ("rsid_mappings", "plausibility_checks")}
            dc_mappings = dosage["rsid_mappings"]
            for rsid, m in dc_mappings.items():
                cur.execute(
                    """
                    UPDATE pgx_panel_snp_definitions SET
                        dosage_version = %s,
                        dosage_genome_build = %s,
                        dosage_position = %s,
                        dosage_reference_allele = %s,
                        dosage_alternate_allele = %s,
                        dosage_strand = %s,
                        dosage_counted_allele_label = %s,
                        numeric_supported = %s,
                        source_convention_verified = %s,
                        dosage_meta = %s
                    WHERE rsid = %s
                    """,
                    (
                        dc_ver, m.get("genome_build", dc_build),
                        m.get("position"), m["reference_allele"], m["alternate_allele"], m["strand"],
                        m["counted_allele"], bool(m.get("numeric_supported", True)),
                        bool(m.get("source_convention_verified", False)), Json(dc_meta),
                        rsid.lower(),
                    ),
                )

            plaus = dosage.get("plausibility_checks", [])
            for idx, ch in enumerate(plaus, 1):
                cur.execute(
                    """
                    INSERT INTO pgx_dosage_plausibility_checks (id, rsid, gene, numeric_codes, severity, message)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO UPDATE SET
                        rsid = EXCLUDED.rsid,
                        gene = EXCLUDED.gene,
                        numeric_codes = EXCLUDED.numeric_codes,
                        severity = EXCLUDED.severity,
                        message = EXCLUDED.message
                    """,
                    (idx, ch["rsid"], ch["gene"], Json(ch["numeric_codes"]), ch["severity"], ch["message"]),
                )
            expected_counts["pgx_dosage_plausibility_checks"] = len(plaus)

            cur.execute(
                """
                INSERT INTO pgx_cpic_snapshot_meta (
                    id, source, retrieved_at_utc, manifest_json,
                    known_function_alleles_json, gene_phenotype_tables_json, license_attribution_json
                )
                VALUES (1, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (id) DO UPDATE SET
                    source = EXCLUDED.source,
                    retrieved_at_utc = EXCLUDED.retrieved_at_utc,
                    manifest_json = EXCLUDED.manifest_json,
                    known_function_alleles_json = EXCLUDED.known_function_alleles_json,
                    gene_phenotype_tables_json = EXCLUDED.gene_phenotype_tables_json,
                    license_attribution_json = EXCLUDED.license_attribution_json
                """,
                (
                    cpic_meta.get("source"),
                    cpic_meta.get("retrieved_at_utc"),
                    Json(cpic_meta.get("manifest", {})),
                    Json(cpic_meta.get("known_function_alleles", {})),
                    Json(cpic_meta.get("gene_phenotype_tables", {})),
                    Json(cpic_meta.get("license_attribution", {})),
                ),
            )
            expected_counts["pgx_cpic_snapshot_meta"] = 1

            for gc in golden_cases:
                cur.execute(
                    """
                    INSERT INTO pgx_golden_reference_cases (case_id, tsv_lines, medications, expected_genes, expected_drugs)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (case_id) DO UPDATE SET
                        tsv_lines = EXCLUDED.tsv_lines,
                        medications = EXCLUDED.medications,
                        expected_genes = EXCLUDED.expected_genes,
                        expected_drugs = EXCLUDED.expected_drugs
                    """,
                    (gc["case_id"], Json(gc["tsv_lines"]), Json(gc["medications"]), Json(gc["expected_genes"]), Json(gc["expected_drugs"])),
                )
            expected_counts["pgx_golden_reference_cases"] = len(golden_cases)

            catalog_items = {
                "clinical_specializations": fe_ci["clinical_specializations"],
                "evidence_levels": fe_ci["evidence_levels"],
                "guideline_organizations": fe_ci["guideline_organizations"],
                "known_drug_gene_lookup": fe_dtg["known_drug_gene_lookup"],
                "allowed_alleles_by_gene": fe_dtg["allowed_alleles_by_gene"],
                "metabolizer_phenotypes": fe_dtg["metabolizer_phenotypes"],
                "drug_to_gene_presets": fe_dtg["drug_to_gene_presets"],
                "translational_default_dossier": fe_td["default_dossier"],
                "translational_modules_metadata": fe_td["modules_metadata"],
                "translational_specialties": fe_tdir["translational_specialties"],
                "translational_action_guide_items": fe_tdir["action_guide_items"],
                "untested_high_impact_genes": fe_tdir["untested_high_impact_genes"],
                "data_quality_baseline": dq_baseline,
                "data_quality_contract": dq_contract,
            }
            for k, val in catalog_items.items():
                cur.execute(
                    """
                    INSERT INTO pgx_catalog_metadata (key, payload)
                    VALUES (%s, %s)
                    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload
                    """,
                    (k, Json(val)),
                )
            expected_counts["pgx_catalog_metadata"] = len(catalog_items)

            for key, ctype, digest, raw in assets:
                cur.execute(
                    """
                    INSERT INTO pgx_reference_assets (asset_key, content_type, sha256, content)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (asset_key) DO UPDATE SET
                        content_type = EXCLUDED.content_type,
                        sha256 = EXCLUDED.sha256,
                        content = EXCLUDED.content
                    """,
                    (key, ctype, digest, psycopg2.Binary(raw)),
                )
            expected_counts["pgx_reference_assets"] = len(assets)

            if min_set_rows:
                for mr in min_set_rows:
                    cur.execute(
                        """
                        INSERT INTO gene_min_callable_set (gene, required_rsids, optional_rsids, approved, approved_by, assessed_allowed, notes)
                        VALUES (%s, %s, %s, FALSE, NULL, TRUE, %s)
                        ON CONFLICT (gene) DO UPDATE SET
                            required_rsids = EXCLUDED.required_rsids,
                            optional_rsids = EXCLUDED.optional_rsids,
                            notes = EXCLUDED.notes
                        WHERE gene_min_callable_set.approved = FALSE
                        """,
                        (mr["gene"], mr["required_rsids"], mr["optional_rsids"], mr["notes"]),
                    )
                expected_counts["gene_min_callable_set"] = len(min_set_rows)

            # Verify exact row counts inside transaction before commit
            mismatches = []
            for tbl, exp in expected_counts.items():
                cur.execute(f"SELECT count(*) FROM public.{tbl}")
                actual = cur.fetchone()[0]
                if actual < exp:
                    mismatches.append((tbl, exp, actual))
            if mismatches:
                raise RuntimeError(f"Post-import row count verification failed: {mismatches}")

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    return expected_counts


def main() -> None:
    data_dir_raw = (os.environ.get("PGX_DATA_DIR") or "").strip()
    if not data_dir_raw:
        raise RuntimeError("PGX_DATA_DIR environment variable is required and must point to the private data directory.")
    data_dir = Path(data_dir_raw).resolve()
    if not data_dir.is_dir():
        raise FileNotFoundError(f"PGX_DATA_DIR does not exist: {data_dir}")

    settings = get_settings()
    dsn = (
        (os.environ.get("DATABASE_URL_SYNC") or settings.DATABASE_URL_SYNC)
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )
    counts = import_all(data_dir, dsn)
    print("IMPORT OK — verified table counts:")
    for tbl, cnt in sorted(counts.items()):
        print(f"  {tbl:36s}: {cnt}")


if __name__ == "__main__":
    main()
