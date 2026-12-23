"""Load all datasets from the realdata/ directory into PostgreSQL."""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import time
from pathlib import Path
from typing import Any, Optional

import psycopg2
import psycopg2.extras

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings
from app.services.conflict_handler_service import compute_row_hash
from scripts.promotion_safety import assert_promotion_target
from etl.load_raw_sources import (
    DRUG_COL_MAP,
    OTC_COL_MAP,
    _derive_alpha_section,
    _pick_header_from_names,
    build_image_url_map,
    clean_image_url,
    iter_xlsx_dicts,
    parse_mrp_value,
    safe_str,
)


TSV_TABLE_SPECS: list[tuple[str, str, list[tuple[str, str, str]]]] = [
    (
        "clinicalVariants.tsv",
        "clinpgx_clinical_variants",
        [
            ("variant", "variant", "str"),
            ("gene", "gene", "str"),
            ("type", "type", "str"),
            ("level of evidence", "level_of_evidence", "str"),
            ("chemicals", "chemicals", "str"),
            ("phenotypes", "phenotypes", "str"),
        ],
    ),
    (
        "cpic-genes-drugs.tsv",
        "cpic_genes_drugs",
        [
            ("Drug", "drug", "str"),
            ("Gene", "gene", "str"),
            ("Guideline", "guideline", "str"),
            ("CPIC Level", "cpic_level", "str"),
            ("ClinPGx Level of Evidence", "clinpgx_level_of_evidence", "str"),
            ("PGx on FDA Label", "pgx_on_fda_label", "str"),
            ("CPIC Publications (PMID)", "cpic_publications_pmid", "str"),
        ],
    ),
    (
        "cpic-guidelines.tsv",
        "cpic_guidelines",
        [
            ("Guideline", "guideline", "str"),
            ("Drugs", "drugs", "str"),
            ("Genes", "genes", "str"),
        ],
    ),
    (
        "cpic-provisional-genes-drugs.tsv",
        "cpic_provisional_genes_drugs",
        [
            ("Drug", "drug", "str"),
            ("Gene", "gene", "str"),
            ("CPIC Level", "cpic_level", "str"),
            ("ClinPGx Level of Evidence", "clinpgx_level_of_evidence", "str"),
            ("PGx on FDA Label", "pgx_on_fda_label", "str"),
        ],
    ),
    (
        "drugLabels.byGene.tsv",
        "clinpgx_drug_labels_by_gene",
        [
            ("Gene ID", "gene_id", "str"),
            ("Gene Symbol", "gene_symbol", "str"),
            ("Label IDs", "label_ids", "str"),
            ("Label Names", "label_names", "str"),
        ],
    ),
    (
        "drugLabels.tsv",
        "clinpgx_drug_labels",
        [
            ("PharmGKB ID", "pharmgkb_id", "str"),
            ("Name", "name", "str"),
            ("Source", "source", "str"),
            ("Biomarker Flag", "biomarker_flag", "str"),
            ("Testing Level", "testing_level", "str"),
            ("Has Prescribing Info", "has_prescribing_info", "str"),
            ("Has Dosing Info", "has_dosing_info", "str"),
            ("Has Alternate Drug", "has_alternate_drug", "str"),
            ("Has Other Prescribing Guidance", "has_other_prescribing_guidance", "str"),
            ("Cancer Genome", "cancer_genome", "str"),
            ("Prescribing", "prescribing", "str"),
            ("Chemicals", "chemicals", "str"),
            ("Genes", "genes", "str"),
            ("Variants/Haplotypes", "variants_haplotypes", "str"),
            ("Latest History Date (YYYY-MM-DD)", "latest_history_date", "str"),
        ],
    ),
    (
        "relationships.tsv",
        "clinpgx_relationships",
        [
            ("Entity1_id", "entity1_id", "str"),
            ("Entity1_name", "entity1_name", "str"),
            ("Entity1_type", "entity1_type", "str"),
            ("Entity2_id", "entity2_id", "str"),
            ("Entity2_name", "entity2_name", "str"),
            ("Entity2_type", "entity2_type", "str"),
            ("Evidence", "evidence", "str"),
            ("Association", "association", "str"),
            ("PK", "pk", "str"),
            ("PD", "pd", "str"),
            ("PMIDs", "pmids", "str"),
        ],
    ),
    (
        "study_parameters.tsv",
        "clinpgx_study_parameters",
        [
            ("Study Parameters ID", "study_parameters_id", "str"),
            ("Variant Annotation ID", "variant_annotation_id", "str"),
            ("Study Type", "study_type", "str"),
            ("Study Cases", "study_cases", "str"),
            ("Study Controls", "study_controls", "str"),
            ("Characteristics", "characteristics", "str"),
            ("Characteristics Type", "characteristics_type", "str"),
            ("Frequency In Cases", "frequency_in_cases", "str"),
            ("Allele Of Frequency In Cases", "allele_of_frequency_in_cases", "str"),
            ("Frequency In Controls", "frequency_in_controls", "str"),
            ("Allele Of Frequency In Controls", "allele_of_frequency_in_controls", "str"),
            ("P Value", "p_value", "str"),
            ("Ratio Stat Type", "ratio_stat_type", "str"),
            ("Ratio Stat", "ratio_stat", "str"),
            ("Confidence Interval Start", "confidence_interval_start", "str"),
            ("Confidence Interval Stop", "confidence_interval_stop", "str"),
            ("Biogeographical Groups", "biogeographical_groups", "str"),
        ],
    ),
    (
        "summary_annotations.tsv",
        "clinpgx_summary_annotations",
        [
            ("Summary Annotation ID", "summary_annotation_id", "str"),
            ("Variant/Haplotypes", "variant_haplotypes", "str"),
            ("Gene", "gene", "str"),
            ("Level of Evidence", "level_of_evidence", "str"),
            ("Level Override", "level_override", "str"),
            ("Level Modifiers", "level_modifiers", "str"),
            ("Score", "score", "str"),
            ("Phenotype Category", "phenotype_category", "str"),
            ("PMID Count", "pmid_count", "int"),
            ("Evidence Count", "evidence_count", "int"),
            ("Drug(s)", "drugs", "str"),
            ("Phenotype(s)", "phenotypes", "str"),
            ("Latest History Date (YYYY-MM-DD)", "latest_history_date", "str"),
            ("URL", "url", "str"),
            ("Specialty Population", "specialty_population", "str"),
        ],
    ),
    (
        "summary_ann_alleles.tsv",
        "clinpgx_summary_ann_alleles",
        [
            ("Summary Annotation ID", "summary_annotation_id", "str"),
            ("Genotype/Allele", "genotype_allele", "str"),
            ("Annotation Text", "annotation_text", "str"),
            ("Allele Function", "allele_function", "str"),
        ],
    ),
    (
        "summary_ann_evidence.tsv",
        "clinpgx_summary_ann_evidence",
        [
            ("Summary Annotation ID", "summary_annotation_id", "str"),
            ("Evidence ID", "evidence_id", "str"),
            ("Evidence Type", "evidence_type", "str"),
            ("Evidence URL", "evidence_url", "str"),
            ("PMID", "pmid", "str"),
            ("Summary", "summary", "str"),
            ("Score", "score", "str"),
        ],
    ),
    (
        "summary_ann_history.tsv",
        "clinpgx_summary_ann_history",
        [
            ("Summary Annotation ID", "summary_annotation_id", "str"),
            ("Date (YYYY-MM-DD)", "history_date", "str"),
            ("Type", "type", "str"),
            ("Comment", "comment", "str"),
        ],
    ),
    (
        "var_drug_ann.tsv",
        "clinpgx_var_drug_annotations",
        [
            ("Variant Annotation ID", "variant_annotation_id", "str"),
            ("Variant/Haplotypes", "variant_haplotypes", "str"),
            ("Gene", "gene", "str"),
            ("Drug(s)", "drugs", "str"),
            ("PMID", "pmid", "str"),
            ("Phenotype Category", "phenotype_category", "str"),
            ("Significance", "significance", "str"),
            ("Notes", "notes", "str"),
            ("Sentence", "sentence", "str"),
            ("Alleles", "alleles", "str"),
            ("Specialty Population", "specialty_population", "str"),
            ("Metabolizer types", "metabolizer_types", "str"),
            ("isPlural", "is_plural", "str"),
            ("Is/Is Not associated", "is_associated", "str"),
            ("Direction of effect", "direction_of_effect", "str"),
            ("PD/PK terms", "pd_pk_terms", "str"),
            ("Multiple drugs And/or", "multiple_drugs_and_or", "str"),
            ("Population types", "population_types", "str"),
            ("Population Phenotypes or diseases", "population_phenotypes_or_diseases", "str"),
            ("Multiple phenotypes or diseases And/or", "multiple_phenotypes_or_diseases_and_or", "str"),
            ("Comparison Allele(s) or Genotype(s)", "comparison_alleles_or_genotypes", "str"),
            ("Comparison Metabolizer types", "comparison_metabolizer_types", "str"),
        ],
    ),
    (
        "var_fa_ann.tsv",
        "clinpgx_var_fa_annotations",
        [
            ("Variant Annotation ID", "variant_annotation_id", "str"),
            ("Variant/Haplotypes", "variant_haplotypes", "str"),
            ("Gene", "gene", "str"),
            ("Drug(s)", "drugs", "str"),
            ("PMID", "pmid", "str"),
            ("Phenotype Category", "phenotype_category", "str"),
            ("Significance", "significance", "str"),
            ("Notes", "notes", "str"),
            ("Sentence", "sentence", "str"),
            ("Alleles", "alleles", "str"),
            ("Specialty Population", "specialty_population", "str"),
            ("Assay type", "assay_type", "str"),
            ("Metabolizer types", "metabolizer_types", "str"),
            ("isPlural", "is_plural", "str"),
            ("Is/Is Not associated", "is_associated", "str"),
            ("Direction of effect", "direction_of_effect", "str"),
            ("Functional terms", "functional_terms", "str"),
            ("Gene/gene product", "gene_product", "str"),
            ("When treated with/exposed to/when assayed with", "when_treated_with", "str"),
            ("Multiple drugs And/or", "multiple_drugs_and_or", "str"),
            ("Cell type", "cell_type", "str"),
            ("Comparison Allele(s) or Genotype(s)", "comparison_alleles_or_genotypes", "str"),
            ("Comparison Metabolizer types", "comparison_metabolizer_types", "str"),
        ],
    ),
    (
        "var_pheno_ann.tsv",
        "clinpgx_var_pheno_annotations",
        [
            ("Variant Annotation ID", "variant_annotation_id", "str"),
            ("Variant/Haplotypes", "variant_haplotypes", "str"),
            ("Gene", "gene", "str"),
            ("Drug(s)", "drugs", "str"),
            ("PMID", "pmid", "str"),
            ("Phenotype Category", "phenotype_category", "str"),
            ("Significance", "significance", "str"),
            ("Notes", "notes", "str"),
            ("Sentence", "sentence", "str"),
            ("Alleles", "alleles", "str"),
            ("Specialty Population", "specialty_population", "str"),
            ("Metabolizer types", "metabolizer_types", "str"),
            ("isPlural", "is_plural", "str"),
            ("Is/Is Not associated", "is_associated", "str"),
            ("Direction of effect", "direction_of_effect", "str"),
            ("Side effect/efficacy/other", "side_effect_efficacy_other", "str"),
            ("Phenotype", "phenotype", "str"),
            ("Multiple phenotypes And/or", "multiple_phenotypes_and_or", "str"),
            ("When treated with/exposed to/when assayed with", "when_treated_with", "str"),
            ("Multiple drugs And/or", "multiple_drugs_and_or", "str"),
            ("Population types", "population_types", "str"),
            ("Population Phenotypes or diseases", "population_phenotypes_or_diseases", "str"),
            ("Multiple phenotypes or diseases And/or", "multiple_phenotypes_or_diseases_and_or", "str"),
            ("Comparison Allele(s) or Genotype(s)", "comparison_alleles_or_genotypes", "str"),
            ("Comparison Metabolizer types", "comparison_metabolizer_types", "str"),
        ],
    ),
]


class _ReconnectingConn:
    """Thin wrapper around psycopg2 connection with TCP keepalives and transparent reconnect."""

    def __init__(self, dsn: str):
        self._dsn = dsn
        self._conn = self._connect()

    def _connect(self):
        return psycopg2.connect(
            self._dsn,
            keepalives=1,
            keepalives_idle=30,
            keepalives_interval=10,
            keepalives_count=5,
        )

    def ensure_open(self):
        if self._conn is None or self._conn.closed:
            self._conn = self._connect()
        else:
            try:
                with self._conn.cursor() as cur:
                    cur.execute("SELECT 1")
            except psycopg2.Error:
                try:
                    self._conn.close()
                except Exception:
                    pass
                self._conn = self._connect()
        return self._conn

    def cursor(self):
        return self.ensure_open().cursor()

    def commit(self):
        if self._conn and not self._conn.closed:
            self._conn.commit()

    def close(self):
        if self._conn and not self._conn.closed:
            self._conn.close()


def _copy_rows(pg_cur, table: str, cols: list[str], rows: list[tuple], *, dedupe_hash: bool = False) -> int:
    if not rows:
        return 0
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerows(rows)
    buf.seek(0)
    col_list = ", ".join(cols)
    if dedupe_hash:
        stage = f"_tmp_stage_{table}"
        pg_cur.execute(f"CREATE TEMP TABLE IF NOT EXISTS {stage} (LIKE {table} INCLUDING DEFAULTS) ON COMMIT DROP")
        pg_cur.execute(f"TRUNCATE TABLE {stage}")
        pg_cur.copy_expert(f"COPY {stage} ({col_list}) FROM STDIN WITH (FORMAT csv, NULL '')", buf)
        pg_cur.execute(
            f"""
            INSERT INTO {table} ({col_list})
            SELECT {col_list} FROM {stage}
            ON CONFLICT (row_hash) DO NOTHING
            """
        )
        return pg_cur.rowcount or 0
    pg_cur.copy_expert(f"COPY {table} ({col_list}) FROM STDIN WITH (FORMAT csv, NULL '')", buf)
    return len(rows)


def load_products_from_realdata(data_dir: Path, pg_conn, batch_size: int = 25_000) -> int:
    drug_files = sorted(data_dir.glob("Drugs Mar 25*.xlsx"))
    otc_files = sorted(data_dir.glob("OTC Mar 25*.xlsx"))
    drug_img_map = build_image_url_map(data_dir / "Drugs Image URL(Sheet1).csv")
    otc_img_map = build_image_url_map(data_dir / "OTC Image URL(Sheet1).csv")
    print(f"[products] Image URLs loaded: {len(drug_img_map):,} drug, {len(otc_img_map):,} OTC", flush=True)

    pg_cols = [
        "product_type", "original_id", "name", "brand", "generic_name",
        "mrp", "mrp_value", "primary_use", "side_effects", "directions_for_use",
        "prescription_required", "image_url", "alpha_section", "category", "row_hash",
    ]
    total_inserted = 0
    total_read = 0
    t0 = time.time()

    for product_type, files, col_map, img_map in [
        ("DRUG", drug_files, DRUG_COL_MAP, drug_img_map),
        ("OTC", otc_files, OTC_COL_MAP, otc_img_map),
    ]:
        for fpath in files:
            print(f"  [{product_type}] Streaming {fpath.name}...", flush=True)
            colmap: Optional[dict[str, Optional[str]]] = None
            batch: list[tuple] = []
            for raw_row in iter_xlsx_dicts(fpath):
                if colmap is None:
                    hdrs = list(raw_row.keys())
                    colmap = {k: _pick_header_from_names(hdrs, cands) for k, cands in col_map.items()}

                def g(field: str) -> Optional[str]:
                    c = colmap.get(field) if colmap else None
                    return safe_str(raw_row.get(c)) if c else None

                oid = g("original_id")
                name = g("name")
                if not oid or not name:
                    continue
                total_read += 1

                mrp = g("mrp")
                if product_type == "DRUG":
                    prim_use = g("primary_use") or safe_str(raw_row.get("use_of")) or safe_str(raw_row.get("benefits"))
                    side_eff = g("side_effects") or safe_str(raw_row.get("safety_advise"))
                    rx_req = g("prescription_required")
                    cat = g("category")
                    if not cat:
                        fb = safe_str(raw_row.get("Fact_Box")) or ""
                        if "Therapeutic Class ::" in fb:
                            cat = fb.split("Therapeutic Class ::", 1)[1].split("|", 1)[0].strip() or None
                else:
                    prim_use = g("primary_use") or safe_str(raw_row.get("product_highlights"))
                    side_eff = g("side_effects")
                    rx_req = g("prescription_required") or "No"
                    cat = g("category")
                    if cat and ">" in cat:
                        parts = [p.strip() for p in cat.split(">") if p.strip()]
                        cat = parts[1] if len(parts) > 1 and parts[0].lower() == "home" else parts[0]

                image_url = clean_image_url(g("image_url") or img_map.get(oid))
                row_dict = {
                    "product_type": product_type,
                    "original_id": oid,
                    "name": name,
                    "brand": g("brand"),
                    "generic_name": g("generic_name"),
                    "mrp": mrp,
                    "primary_use": prim_use,
                    "side_effects": side_eff,
                    "directions_for_use": g("directions_for_use"),
                    "prescription_required": rx_req,
                    "image_url": image_url,
                    "alpha_section": g("alpha_section") or _derive_alpha_section(name),
                    "category": cat,
                }
                batch.append((
                    row_dict["product_type"],
                    row_dict["original_id"],
                    row_dict["name"],
                    row_dict["brand"],
                    row_dict["generic_name"],
                    mrp,
                    parse_mrp_value(mrp),
                    row_dict["primary_use"],
                    row_dict["side_effects"],
                    row_dict["directions_for_use"],
                    row_dict["prescription_required"],
                    row_dict["image_url"],
                    row_dict["alpha_section"],
                    row_dict["category"],
                    compute_row_hash(row_dict),
                ))

                if len(batch) >= batch_size:
                    with pg_conn.cursor() as cur:
                        total_inserted += _copy_rows(cur, "products", pg_cols, batch, dedupe_hash=True)
                    pg_conn.commit()
                    print(f"    read={total_read:,} inserted={total_inserted:,} ({time.time() - t0:.1f}s)", flush=True)
                    batch = []

            if batch:
                with pg_conn.cursor() as cur:
                    total_inserted += _copy_rows(cur, "products", pg_cols, batch, dedupe_hash=True)
                pg_conn.commit()
            print(f"  [{product_type}] {fpath.name} complete: read={total_read:,} inserted={total_inserted:,}", flush=True)

    return total_inserted


def load_automated_annotations(data_dir: Path, pg_conn, batch_size: int = 10_000) -> int:
    xlsx_path = data_dir / "Automated-annotations.xlsx"
    if not xlsx_path.exists():
        print("[pgx_annotations] Automated-annotations.xlsx not found -- skipping.")
        return 0

    print(f"[pgx_annotations] Streaming {xlsx_path.name}...", flush=True)
    cols = ["chemical_name", "gene_symbols", "pmid", "variation_name", "annotation_text", "raw_data", "row_hash"]
    batch: list[tuple] = []
    inserted = 0
    t0 = time.time()

    for raw_row in iter_xlsx_dicts(xlsx_path):
        normalized_raw = {
            k.strip().lower().replace(" ", "_"): safe_str(v)
            for k, v in raw_row.items()
            if k and k.strip()
        }
        chem = normalized_raw.get("chemical_name")
        gene = normalized_raw.get("gene_symbols")
        pmid = normalized_raw.get("pmid")
        var = normalized_raw.get("variation_name")
        sentence = normalized_raw.get("sentence")

        row_dict = {
            "chemical_name": chem,
            "gene_symbols": gene,
            "pmid": pmid,
            "variation_name": var,
            "annotation_text": sentence,
        }
        batch.append((
            chem,
            gene,
            pmid,
            var,
            sentence,
            json.dumps(normalized_raw, ensure_ascii=False),
            compute_row_hash(row_dict),
        ))
        if len(batch) >= batch_size:
            with pg_conn.cursor() as cur:
                inserted += _copy_rows(cur, "pgx_annotations", cols, batch, dedupe_hash=True)
            pg_conn.commit()
            batch = []

    if batch:
        with pg_conn.cursor() as cur:
            inserted += _copy_rows(cur, "pgx_annotations", cols, batch, dedupe_hash=True)
        pg_conn.commit()

    print(f"[pgx_annotations] Inserted {inserted:,} rows in {time.time() - t0:.1f}s", flush=True)
    return inserted


def _cast_val(raw: Optional[str], kind: str) -> Any:
    s = safe_str(raw)
    if s is None:
        return None
    if kind == "int":
        try:
            return int(float(s))
        except ValueError:
            return None
    return s


def load_tsv_datasets(data_dir: Path, pg_conn, batch_size: int = 50_000) -> dict[str, int]:
    counts: dict[str, int] = {}
    for filename, table, col_spec in TSV_TABLE_SPECS:
        fpath = data_dir / filename
        if not fpath.exists():
            print(f"[{table}] Missing {filename} -- skipping.")
            continue
        t0 = time.time()
        db_cols = [c[1] for c in col_spec]
        batch: list[tuple] = []
        total = 0
        with fpath.open("r", encoding="utf-8", errors="replace", newline="") as f:
            reader = csv.DictReader(f, delimiter="\t")
            for row in reader:
                batch.append(tuple(_cast_val(row.get(src_col), kind) for src_col, _dst, kind in col_spec))
                if len(batch) >= batch_size:
                    with pg_conn.cursor() as cur:
                        total += _copy_rows(cur, table, db_cols, batch)
                    pg_conn.commit()
                    batch = []
            if batch:
                with pg_conn.cursor() as cur:
                    total += _copy_rows(cur, table, db_cols, batch)
                pg_conn.commit()
        counts[table] = total
        print(f"[{table}] Loaded {total:,} rows from {filename} ({time.time() - t0:.1f}s)", flush=True)
    return counts


def load_guideline_jsons(data_dir: Path, pg_conn) -> int:
    json_files = sorted(data_dir.glob("PA*.json"))
    if not json_files:
        print("[clinpgx_guideline_annotations] No PA*.json files found -- skipping.")
        return 0

    rows = []
    for jp in json_files:
        payload = json.loads(jp.read_text(encoding="utf-8"))
        g = payload.get("guideline") or {}
        gid = g.get("id") or jp.stem
        rows.append((
            gid,
            g.get("name"),
            g.get("source"),
            g.get("objCls"),
            g.get("version"),
            g.get("dosingInformation"),
            g.get("alternateDrugAvailable"),
            g.get("hasTestingInfo"),
            g.get("otherPrescribingGuidance"),
            g.get("cancerGenome"),
            g.get("pediatric"),
            json.dumps(g.get("relatedGenes") or []),
            json.dumps(g.get("relatedChemicals") or []),
            json.dumps(g.get("relatedAlleles") or []),
            json.dumps(payload.get("citations") or []),
            json.dumps(payload),
            jp.name,
        ))

    sql = """
        INSERT INTO clinpgx_guideline_annotations (
            guideline_id, name, source, obj_cls, version,
            dosing_information, alternate_drug_available, has_testing_info,
            other_prescribing_guidance, cancer_genome, pediatric,
            related_genes, related_chemicals, related_alleles,
            citations, raw_json, source_filename
        ) VALUES %s
        ON CONFLICT (guideline_id) DO NOTHING
    """
    with pg_conn.cursor() as cur:
        psycopg2.extras.execute_values(cur, sql, rows, page_size=50)
    pg_conn.commit()
    print(f"[clinpgx_guideline_annotations] Loaded {len(rows):,} guideline JSON files", flush=True)
    return len(rows)


def load_genotype_samples(data_dir: Path, pg_conn, batch_size: int = 100_000) -> dict[str, int]:
    counts: dict[str, int] = {}
    specs = [
        ("12024820.csv", "sample_genotype_calls", ["sample_id", "variant_id", "genotype"], "12024820"),
        ("12024820.Plus.Minus.csv", "sample_genotype_plus_minus", ["sample_id", "marker_name", "alleles"], "12024820"),
    ]
    for fname, table, cols, sample_id in specs:
        fpath = data_dir / fname
        if not fpath.exists():
            print(f"[{table}] Missing {fname} -- skipping.")
            continue
        t0 = time.time()
        total = 0
        batch: list[tuple] = []
        with fpath.open("r", encoding="utf-8", errors="replace", newline="") as f:
            reader = csv.reader(f)
            next(reader, None)  # header
            for row in reader:
                if len(row) < 2:
                    continue
                batch.append((sample_id, safe_str(row[0]) or "", safe_str(row[1])))
                if len(batch) >= batch_size:
                    with pg_conn.cursor() as cur:
                        total += _copy_rows(cur, table, cols, batch)
                    pg_conn.commit()
                    batch = []
            if batch:
                with pg_conn.cursor() as cur:
                    total += _copy_rows(cur, table, cols, batch)
                pg_conn.commit()
        counts[table] = total
        print(f"[{table}] Loaded {total:,} rows from {fname} ({time.time() - t0:.1f}s)", flush=True)
    return counts


def update_realdata_manifest(pg_conn, summary: dict[str, Any]) -> None:
    entries = [
        (
            "ClinPGx & PGxMine Genomic Variant Annotations",
            "realdata/Automated-annotations.xlsx",
            "PostgreSQL / Unified",
            summary.get("pgx_annotations", 0),
            "Automated pharmacogenomic literature annotations linking variants, chemicals, genes, PMIDs, and evidence sentences.",
        ),
        (
            "Standardized Drug & OTC Product Catalog",
            "realdata/Drugs Mar 25 - Part 1 of 2.xlsx / Part 2 / OTC Mar 25.xlsx",
            "PostgreSQL / Unified",
            summary.get("products", 0),
            "Unified pharmaceutical catalog uniting ethical Rx drugs and OTC formulations with alpha-indexing and image URLs.",
        ),
        (
            "ClinPGx Summary & Variant Annotations",
            "realdata/summary_annotations.tsv / var_drug_ann.tsv / var_pheno_ann.tsv / var_fa_ann.tsv",
            "PostgreSQL / Unified",
            summary.get("clinpgx_total", 0),
            "ClinPGx/PharmGKB curated clinical variants, drug labels, relationships, study parameters, and guideline JSONs.",
        ),
        (
            "Sample Microarray Genotype Datasets",
            "realdata/12024820.csv / 12024820.Plus.Minus.csv",
            "PostgreSQL / Unified",
            summary.get("genotype_total", 0),
            "Genotype array calls and Plus/Minus allele records for sample 12024820.",
        ),
    ]
    with pg_conn.cursor() as cur:
        for name, src, fmt, cnt, desc in entries:
            cur.execute(
                """
                INSERT INTO dataset_manifest (dataset_name, source_file, source_format, row_count, description)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (dataset_name) DO UPDATE SET
                    source_file = EXCLUDED.source_file,
                    row_count = EXCLUDED.row_count,
                    description = EXCLUDED.description,
                    loaded_at = NOW();
                """,
                (name, src, fmt, cnt, desc),
            )
    pg_conn.commit()


def main() -> int:
    parser = argparse.ArgumentParser(description="Load all datasets from realdata/ into PostgreSQL.")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "realdata",
        help="Path to realdata directory (default: <repo>/realdata).",
    )
    args = parser.parse_args()
    data_dir: Path = args.data_dir
    if not data_dir.exists():
        print(f"realdata directory not found: {data_dir}")
        return 1

    settings = get_settings()
    dsn = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://")
    assert_promotion_target(dsn, apply=True)
    pg_conn = _ReconnectingConn(dsn)
    try:
        summary: dict[str, Any] = {}
        summary["products"] = load_products_from_realdata(data_dir, pg_conn)
        summary["pgx_annotations"] = load_automated_annotations(data_dir, pg_conn)
        tsv_counts = load_tsv_datasets(data_dir, pg_conn)
        guideline_count = load_guideline_jsons(data_dir, pg_conn)
        geno_counts = load_genotype_samples(data_dir, pg_conn)

        summary["tsv_tables"] = tsv_counts
        summary["clinpgx_guideline_annotations"] = guideline_count
        summary["genotype_tables"] = geno_counts
        summary["clinpgx_total"] = sum(tsv_counts.values()) + guideline_count
        summary["genotype_total"] = sum(geno_counts.values())
        update_realdata_manifest(pg_conn, summary)
        print("\n=== REALDATA LOAD SUMMARY ===")
        print(json.dumps(summary, indent=2))
    finally:
        pg_conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
