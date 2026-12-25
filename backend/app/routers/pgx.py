import hashlib
import json
import logging
import re
import uuid
import time
from collections import defaultdict, deque
from io import BytesIO
from threading import Lock
from urllib.parse import quote

from typing import Any, Optional
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db, set_session_org_id
from app.schemas import (
    PgxAnalysisResponse, PgxDetectedVariant, PgxGeneResult, PgxLiteratureHit,
    PgxPhenoconversionAlert, PgxRecommendationNote, PgxRecommendationRow, PgxUploadedVariant,
)
from app.services import pgx_engine_service
from app.services.consent_service import record_consent_async, require_active_consent_async
from app.services.crypto_service import compute_content_sha256, current_key_id, get_multi_fernet
from app.services.drug_decomposition_service import screen_medications_async
from app.services.pgx_parser_service import GenomeFileParseError, parse_genome_file
from app.services.pgx_reason_codes import get_reason_text
from app.services.pgx_reference_data import (
    EVIDENCE_LEVELS, GENE_META, RECOMMENDATION_TYPES, SNP_PANEL,
)
from app.security import require_admin, require_module
from app.services.universal_parser import SUPPORTED_UPLOAD_CONFIG, parse_locale_decimal
from app.services.release_gate import (
    allow_static_knowledge_fallback,
    assert_release_usable,
    build_evidence_snapshot_async,
    compute_release_coverage_async,
    get_active_release_async,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/pgx", tags=["pgx"])


def _claims_org_id(claims: dict) -> str:
    """Organization for a request: token claim, else the configured default."""
    return str(claims.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID)
_INSPECT_USER_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_INSPECT_LOCK = Lock()


def _enforce_inspect_rate_limit(user_key: str) -> None:
    limit = int(getattr(get_settings(), "RATE_LIMIT_SEMANTIC", 30))
    now = time.monotonic()
    with _INSPECT_LOCK:
        bucket = _INSPECT_USER_BUCKETS[user_key]
        while bucket and now - bucket[0] >= 60.0:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded for file schema inspection.",
            )
        bucket.append(now)

MAX_FILE_SIZE_BYTES = int(SUPPORTED_UPLOAD_CONFIG["max_file_size_bytes"])
MAX_ANALYSIS_PAYLOAD_BYTES = 20 * 1024 * 1024
ALLOWED_EXTENSIONS = frozenset(SUPPORTED_UPLOAD_CONFIG["extensions"])
UNIVERSAL_ALLOWED_EXTENSIONS = ALLOWED_EXTENSIONS
UNSUPPORTED_CLINICAL_EXTENSIONS = frozenset(SUPPORTED_UPLOAD_CONFIG["unsupported_extensions"])
MAX_MEDICATIONS = 50
MAX_MEDICATION_NAME_LENGTH = 200
REPORT_LIMIT = 5


def _extract_upload_extension(filename: str) -> str:
    low = (filename or "").strip().lower()
    if low.endswith(".vcf.gz"):
        return ".vcf.gz"
    return "." + low.rsplit(".", 1)[-1] if "." in low else ""


def _validate_genotype_filename(filename: str) -> tuple[str, str]:
    safe_name = (
        re.sub(r"[\x00-\x1f\x7f]", "", re.split(r"[\\/]", filename or "upload.csv")[-1]).strip()[:255]
        or "upload.csv"
    )
    ext = _extract_upload_extension(safe_name)
    if ext in UNSUPPORTED_CLINICAL_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail={
                "code": "UNSUPPORTED_MEDIA_TYPE",
                "message": (
                    "Raw unaligned FASTQ files (.fastq/.fq) are not supported for clinical genotype calling. "
                    "Upload a QC-filtered aligned VCF or validated genotyping export."
                ),
                "action": "Upload one of the supported genotype file formats.",
            },
        )
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail={
                "code": "UNSUPPORTED_MEDIA_TYPE",
                "message": (
                    f"Unsupported genotype file extension '{ext}'. "
                    f"Supported: {', '.join(SUPPORTED_UPLOAD_CONFIG['extensions'])}."
                ),
                "action": "Upload one of the supported genotype file formats.",
            },
        )
    return safe_name, ext


def _quota_reached_exception(current_count: int, analysis_limit: int) -> HTTPException:
    return HTTPException(
        status_code=429,
        detail={
            "code": "ANALYSIS_QUOTA_REACHED",
            "message": (
                f"Report limit reached: You have completed {current_count} of {analysis_limit} "
                "allowed pharmacogenomic reports. Please contact your administrator to reset or upgrade your quota."
            ),
            "action": "Contact your administrator to reset or increase your analysis quota.",
        },
    )


def _build_upload_summary(conv, cov: dict, sc=None) -> dict:
    no_call_reasons: dict[str, int] = {}
    for rec in getattr(conv, "records", []) or []:
        if getattr(rec, "call_status", "") != "called":
            flags = list(getattr(rec, "qc_flags", ()) or ())
            if not flags:
                flags = [str(getattr(rec, "call_status", "no_call") or "no_call")]
            for fl in flags:
                no_call_reasons[fl] = no_call_reasons.get(fl, 0) + 1
    cov_by_gene: dict[str, dict] = {}
    genes_resolved: list[str] = []
    genes_indet: list[str] = []
    genes_not_assayed: list[str] = []
    called_snvs = 0
    total_panel_snvs = 0
    for g in cov.get("genes") or []:
        req_called = len(g.get("called_required_variants") or [])
        req_nocall = len(g.get("nocall_required_variants") or [])
        req_missing = len(g.get("missing_required_variants") or [])
        req_total = req_called + req_nocall + req_missing
        called_snvs += req_called
        total_panel_snvs += req_total
        cstatus = str(g.get("coverage_status") or "")
        gsym = str(g.get("gene_symbol") or "")
        cov_by_gene[gsym] = {
            "coverage_status": cstatus,
            "called_required": req_called,
            "nocall_required": req_nocall,
            "missing_required": req_missing,
            "total_required": req_total,
        }
        if req_total == 0 or cstatus in ("not_on_panel", "not_covered", "not_tested"):
            genes_not_assayed.append(gsym)
        elif cstatus in ("ready", "called_ready", "complete", "called_with_snv_caveats", "partial_callable"):
            genes_resolved.append(gsym)
        else:
            genes_indet.append(gsym)

    summary_counts = cov.get("summary") or {}
    total_genes = max(1, int(summary_counts.get("total_master_genes") or len(cov_by_gene) or 1))
    called_genes = int(summary_counts.get("genes_called_ready") or 0) + int(
        summary_counts.get("genes_called_with_snv_caveats") or 0
    )
    panel_coverage_pct = round((called_genes / total_genes) * 100.0, 2)
    snv_coverage_pct = round((called_snvs / total_panel_snvs) * 100.0, 1) if total_panel_snvs else 0.0
    src_enc = str(getattr(conv, "source_encoding", "") or "unknown")
    enc_verified = bool(getattr(conv, "convention_verified", False))
    enc_status = (
        "verified_nucleotide"
        if enc_verified and "dosage" not in src_enc.lower()
        else "user_declared_numeric_dosage"
        if "dosage" in src_enc.lower() or "0/1/2" in src_enc.lower()
        else "unverified_encoding"
    )
    external_supported: list[dict] = []
    if sc is not None:
        try:
            lim_rows = sc.execute(
                text(
                    "SELECT limitation_key, untested_markers, limitation_text, affected_drugs_mapping "
                    "FROM assay_panel_limitations WHERE is_active = TRUE ORDER BY id ASC"
                )
            ).mappings().all()
            for lr in lim_rows:
                external_supported.append({
                    "key": lr["limitation_key"],
                    "markers": lr["untested_markers"] or [],
                    "note": lr["limitation_text"] or "",
                    "affected_drugs": lr["affected_drugs_mapping"] or [],
                })
        except Exception:
            external_supported = []

    preflight_qc = {
        "file_format": str(getattr(conv, "source_format", "") or "unknown"),
        "source_encoding": src_enc,
        "encoding_status": enc_status,
        "encoding_verified": enc_verified,
        "panel_coverage": {
            "called_snvs": called_snvs,
            "total_panel_snvs": total_panel_snvs,
            "coverage_pct": snv_coverage_pct,
        },
        "genes_expected": {
            "resolved": sorted(set(genes_resolved)),
            "indeterminate": sorted(set(genes_indet)),
            "not_assayed": sorted(set(genes_not_assayed)),
        },
        "external_assays_supported": external_supported,
    }
    return {
        "lines_read": int(getattr(conv, "total_data_rows", 0) or 0),
        "lines_matched": int(getattr(conv, "matched_count", 0) or 0),
        "lines_no_called": int(getattr(conv, "no_call_count", 0) or 0),
        "no_call_reasons": no_call_reasons,
        "coverage_by_gene": cov_by_gene,
        "panel_coverage_pct": panel_coverage_pct,
        "preflight_qc": preflight_qc,
    }


@router.get("/upload-config")
async def get_pgx_upload_config():
    return dict(SUPPORTED_UPLOAD_CONFIG)


def _configured_pgx_cipher():
    s = get_settings()
    return get_multi_fernet(
        primary_key=s.PGX_INPUT_ENCRYPTION_KEY,
        previous_keys=getattr(s, "PGX_PREVIOUS_ENCRYPTION_KEYS", ""),
    )


def _parse_current_medications(raw: str) -> list[str]:
    if not raw:
        return []
    parts = [p.strip() for p in re.split(r"[\n,]+", raw) if p.strip()]
    return [p[:MAX_MEDICATION_NAME_LENGTH] for p in parts[:MAX_MEDICATIONS]]


def _parse_patient_age(raw: str):
    if not raw or not raw.strip():
        return None
    age = parse_locale_decimal(raw.strip())
    if age is None or age < 0 or age > 130:
        return None
    return age


def _specialty_lookup_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(value or "").casefold())


def _variant_to_schema(dv) -> PgxDetectedVariant:
    return PgxDetectedVariant(
        rsid=dv.rsid,
        star_allele=dv.star_allele,
        hgvs=dv.hgvs,
        zygosity=dv.zygosity,
        function=dv.function,
        genotype_observed=dv.genotype_observed,
        phased=getattr(dv, "phased", None),
        call_status=getattr(dv, "call_status", "called"),
    )


def _gene_result_to_schema(gr) -> PgxGeneResult:
    return PgxGeneResult(
        gene=gr.gene,
        display_name=gr.display_name,
        phenotype_system=gr.phenotype_system,
        diplotype=gr.diplotype,
        phenotype=gr.phenotype,
        activity_score=gr.activity_score,
        tier=gr.tier,
        data_available=gr.data_available,
        status=getattr(gr, "status", "Not Tested"),
        coverage_status=getattr(gr, "coverage_status", "not_tested"),
        called_snps=getattr(gr, "called_snps", 0),
        total_panel_snps=getattr(gr, "total_panel_snps", 0),
        phasing_uncertain=getattr(gr, "phasing_uncertain", False),
        assay_limitations=list(getattr(gr, "assay_limitations", [])),
        detected_variants=[_variant_to_schema(v) for v in gr.detected_variants],
        extra_findings=[_variant_to_schema(v) for v in gr.extra_findings],
        drugs=list(gr.drugs),
        note=gr.note,
        tested_alleles=list(gr.tested_alleles),
        missing_loci=list(getattr(gr, "missing_loci", [])),
        indeterminate_loci=list(getattr(gr, "indeterminate_loci", [])),
        locus_reasons=dict(getattr(gr, "locus_reasons", {}) or {}),
        locus_statuses=dict(getattr(gr, "locus_statuses", {}) or {}),
        coverage_text=str(getattr(gr, "coverage_text", "") or ""),
        candidate_diplotypes=list(getattr(gr, "candidate_diplotypes", []) or []),
        candidate_phenotypes=list(getattr(gr, "candidate_phenotypes", []) or []),
        phase_status=getattr(gr, "phase_status", None),
        most_cautious_phenotype=getattr(gr, "most_cautious_phenotype", None),
        review_required=bool(getattr(gr, "review_required", False)),
    )


@router.post("/preflight-qc")
@router.post("/inspect-file")
async def inspect_genotype_upload_file(
    file: UploadFile = File(...),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    from app.services.semantic_resolution_service import inspect_genotype_file_semantic

    org_id = claims.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=403, detail="Authenticated user has no assigned organization.")
    user_id = int(claims["sub"]) if claims.get("sub") else None
    _enforce_inspect_rate_limit(f"inspect:{user_id or 'anon'}")

    safe_name, _ext = _validate_genotype_filename(file.filename or "upload.csv")
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty file upload.")
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    try:
        inspect_out = await inspect_genotype_file_semantic(
            session,
            organization_id=org_id,
            user_id=user_id,
            raw_bytes=raw_bytes,
            filename=safe_name,
        )
    except GenomeFileParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    from app.services.pgx_coverage_service import compute_sample_coverage, load_coverage_catalog_sync
    from app.services.universal_parser import (
        UniversalParseError,
        convert_genotype_upload,
        load_variant_catalog_sync,
    )

    def _compute_inspect_summary(sc):
        try:
            vidx = load_variant_catalog_sync(sc)
            conversions = convert_genotype_upload(
                raw_bytes,
                vidx,
                filename=safe_name,
                multi_sample_mode="first",
            )
            cov_cat = load_coverage_catalog_sync(sc)
            conv = conversions[0]
            cov = compute_sample_coverage(conv, cov_cat)
            return _build_upload_summary(conv, cov, sc=sc)
        except UniversalParseError as parse_exc:
            return {
                "lines_read": 0,
                "lines_matched": 0,
                "lines_no_called": 0,
                "no_call_reasons": {parse_exc.error_code: 1},
                "coverage_by_gene": {},
                "panel_coverage_pct": 0.0,
                "parse_notice": str(parse_exc),
            }

    upload_summary = await session.run_sync(_compute_inspect_summary)
    return {
        **inspect_out,
        "upload_summary": upload_summary,
        **upload_summary,
    }


@router.post("/analyze", response_model=PgxAnalysisResponse)
async def analyze_genome_file(
    file: UploadFile = File(...),
    current_medications: str = Form(""),
    patient_age: str = Form(""),
    patient_height: str = Form(""),
    patient_weight: str = Form(""),
    user_id: Optional[int] = Form(None),
    clinical_patient_id: Optional[str] = Form(None),
    confirmed_mapping: Optional[str] = Form(None),
    dosage_counted_allele: Optional[str] = Form(None),
    dosage_build: Optional[str] = Form(None),
    vcf_sample: Optional[str] = Form(None),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    del user_id
    org_id = claims.get("organization_id")
    if clinical_patient_id:
        if not org_id:
            raise HTTPException(status_code=403, detail="Authenticated user has no assigned organization.")
        patient_check = (
            await session.execute(
                text("SELECT id FROM clinical_patients WHERE id = :pid AND organization_id = :org_id LIMIT 1"),
                {"pid": clinical_patient_id, "org_id": org_id},
            )
        ).mappings().first()
        if not patient_check:
            raise HTTPException(status_code=404, detail="Clinical patient record not found in your organization.")
        await require_active_consent_async(
            session,
            organization_id=org_id,
            patient_id=clinical_patient_id,
            scope="pgx_analysis",
        )
    user_row = None
    user_analysis_count = 0
    token_user_id = int(claims["sub"])
    user_id = token_user_id
    if user_id is not None:
        user_res = await session.execute(
            text("SELECT id, role, analysis_count, analysis_limit, is_active FROM users WHERE id = :uid LIMIT 1"),
            {"uid": user_id},
        )
        user_row = user_res.mappings().first()
        if user_row:
            if user_row.get("is_active") is False:
                raise HTTPException(status_code=403, detail="This account is deactivated.")
            current_count = user_row.get("analysis_count") or 0
            user_role = user_row.get("role") or "user"
            analysis_limit = user_row.get("analysis_limit") or REPORT_LIMIT
            user_analysis_count = current_count
            if user_role != "admin" and current_count >= analysis_limit:
                raise _quota_reached_exception(current_count, analysis_limit)

    filename, _ext = _validate_genotype_filename(file.filename or "upload.csv")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty file upload.")
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    meds = _parse_current_medications(current_medications)
    age = _parse_patient_age(patient_age)
    file_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    mapping_dict: Optional[dict] = None
    if confirmed_mapping and confirmed_mapping.strip():
        try:
            parsed_map = json.loads(confirmed_mapping)
            if isinstance(parsed_map, dict):
                mapping_dict = parsed_map
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Invalid confirmed_mapping JSON payload.") from exc

    retired_rsid_map: dict[str, Any] = {}
    try:
        retired_rows = (
            await session.execute(
                text(
                    "SELECT LOWER(retired_rsid) AS ret, LOWER(canonical_rsid) AS can, "
                    "COALESCE(variant_class, 'snv') AS variant_class, "
                    "COALESCE(allele_equivalence_verified, FALSE) AS allele_equivalence_verified "
                    "FROM retired_rsid_mappings"
                )
            )
        ).mappings().all()
        retired_rsid_map = {
            str(r["ret"]): {
                "canonical_rsid": str(r["can"]),
                "variant_class": str(r["variant_class"]),
                "allele_equivalence_verified": bool(r["allele_equivalence_verified"]),
            }
            for r in retired_rows
            if r.get("ret") and r.get("can")
        }
    except Exception:
        retired_rsid_map = {}

    if mapping_dict and mapping_dict.get("request_id") and org_id:
        try:
            await session.execute(
                text(
                    "UPDATE pgx_file_mappings "
                    "SET confirmed_mapping = CAST(:cmap AS jsonb), "
                    "    confirmed_by_user_id = :uid, "
                    "    confirmed_at = NOW() "
                    "WHERE organization_id = :oid AND request_id = :rid"
                ),
                {
                    "cmap": json.dumps(mapping_dict),
                    "uid": int(claims["sub"]) if claims.get("sub") else None,
                    "oid": org_id,
                    "rid": str(mapping_dict["request_id"]),
                },
            )
            await session.commit()
        except Exception:
            await session.rollback()

    req_basis: Optional[str] = None
    if dosage_counted_allele and dosage_counted_allele.strip():
        cand_basis = dosage_counted_allele.strip().lower()
        if cand_basis in ("undeclared", "unknown"):
            req_basis = None
        elif cand_basis in ("alt", "effect", "ref"):
            req_basis = cand_basis
        else:
            raise HTTPException(status_code=422, detail="dosage_counted_allele must be 'alt', 'effect', 'ref', or omitted/undeclared.")

    configured_build = str(getattr(get_settings(), "PGX_DOSAGE_BUILD", "GRCh38") or "GRCh38").strip()
    raw_build = (
        dosage_build.strip()
        if dosage_build and dosage_build.strip()
        else configured_build
    )
    build_lower = raw_build.lower()
    if build_lower in ("grch38", "38", "hg38"):
        req_build = "GRCh38"
    elif build_lower in ("unspecified", "unknown", "none", ""):
        req_build = "GRCh38"
    elif build_lower in ("grch37", "37", "hg19"):
        raise HTTPException(
            status_code=422,
            detail="GRCh37 (hg19) is no longer supported in Gene-to-Drug. Please provide a GRCh38 (hg38) file.",
        )
    else:
        raise HTTPException(status_code=422, detail="dosage_build must be 'GRCh38' (hg38).")

    try:
        parse_result = parse_genome_file(
            raw_bytes,
            filename,
            confirmed_mapping=mapping_dict,
            retired_rsid_map=retired_rsid_map,
            dosage_counted_allele=req_basis,
            dosage_build=req_build,
            vcf_sample=vcf_sample,
        )
    except GenomeFileParseError as e:
        if getattr(e, "parse_report", None):
            return JSONResponse(status_code=400, content={"detail": str(e), "parse_report": e.parse_report})
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        logger.exception("Unexpected error parsing PGx genome file")
        raise HTTPException(status_code=500, detail="Failed to parse the uploaded file.") from e

    try:
        from app.services.canonical_pgx_loader import load_active_pgx_engine_catalog
        db_catalog = await load_active_pgx_engine_catalog(session)
    except Exception as exc:
        logger.warning("Failed loading active DB PGx catalog: %s", exc)
        db_catalog = None

    if not db_catalog and not allow_static_knowledge_fallback():
        raise HTTPException(
            status_code=503,
            detail="Clinical PGx knowledge base is unavailable; static fallback is disabled in production.",
        )

    med_screening = await screen_medications_async(session, meds)
    effective_meds = list(meds)
    for ing in med_screening.get("resolved_ingredients") or []:
        if all(ing.lower() != m.lower() for m in effective_meds):
            effective_meds.append(ing)

    try:
        analysis = pgx_engine_service.analyze(
            parse_result,
            current_medications=effective_meds,
            patient_age=age,
            db_catalog=db_catalog,
            patient_height=patient_height or None,
            patient_weight=patient_weight or None,
        )
    except Exception as e:
        logger.exception("Unexpected error running PGx analysis engine")
        raise HTTPException(status_code=500, detail="Failed to analyze the parsed genotype data.") from e

    if user_id is not None and user_row:
        inc_res = await session.execute(
            text(
                "UPDATE users SET analysis_count = analysis_count + 1 "
                "WHERE id = :uid AND (role = 'admin' OR analysis_count < analysis_limit) "
                "RETURNING analysis_count"
            ),
            {"uid": user_id},
        )
        inc_row = inc_res.mappings().first()
        if not inc_row:
            await session.rollback()
            raise _quota_reached_exception(current_count, analysis_limit)
        await session.commit()
        user_analysis_count = int(inc_row["analysis_count"])

    gene_results_by_gene = {gr.gene: gr for gr in analysis.gene_results}
    db_rules = (db_catalog or {}).get("pgx_rules") or None
    rel_info = (db_catalog or {}).get("release") or {}
    notes = pgx_engine_service.gene_recommendation_notes(
        gene_results_by_gene,
        rules=db_rules,
        source_version=rel_info.get("release_code"),
    )

    detected_rsids = {
        dv.rsid for gr in analysis.gene_results for dv in gr.detected_variants if dv.rsid
    }
    for uv in (analysis.uploaded_variants or []):
        if getattr(uv, "rsid", None) and str(uv.rsid).lower().startswith("rs") and len(detected_rsids) < 250:
            detected_rsids.add(str(uv.rsid).lower())

    try:
        analysis.literature_hits = await pgx_engine_service.fetch_literature_hits(session, detected_rsids)
    except Exception as e:
        logger.warning("PGx literature cross-reference unavailable: %s", e)

    try:
        notes = await pgx_engine_service.enrich_with_database_evidence(session, analysis, notes)
    except Exception as e:
        logger.warning("PGx database catalog enrichment skipped: %s", e)

    literature_hits = analysis.literature_hits
    specialty_result = await session.execute(
        text(
            "SELECT DISTINCT cd.canonical_name, ms.id AS specialty_id, ms.name AS specialty_name, "
            "ms.sort_order FROM canonical_drug_specialties cds "
            "JOIN canonical_drugs cd ON cd.id = cds.canonical_drug_id "
            "JOIN master_specialties ms ON ms.id = cds.specialty_id "
            "JOIN knowledge_releases kr ON kr.id = cds.release_id "
            "WHERE kr.is_active = TRUE "
            "ORDER BY ms.sort_order, ms.name, ms.id, cd.canonical_name"
        )
    )
    db_specialty_mappings = specialty_result.mappings().all()
    specialty_mappings_by_drug: dict[str, list[dict]] = {}
    for mapping in db_specialty_mappings:
        drug_key = " ".join(str(mapping["canonical_name"] or "").casefold().split())
        specialty_mappings_by_drug.setdefault(drug_key, []).append(dict(mapping))

    specialty_by_drug: dict[str, str] = {}
    specialty_display_by_id: dict[str, str] = {}
    unmapped_drugs: set[str] = set()
    ambiguous_drugs: set[str] = set()
    for row in analysis.full_recommendation_table:
        drug_key = " ".join(str(row.medicine or "").casefold().split())
        mappings = specialty_mappings_by_drug.get(drug_key, [])
        row_specialty_key = _specialty_lookup_key(row.specialty or "")
        matched_mappings = [
            item for item in mappings
            if _specialty_lookup_key(item["specialty_id"]) == row_specialty_key
        ]
        if len(matched_mappings) == 1:
            mapped = matched_mappings[0]
        elif len(mappings) == 1:
            mapped = mappings[0]
        elif not mappings:
            unmapped_drugs.add(row.medicine)
            continue
        else:
            ambiguous_drugs.add(row.medicine)
            continue

        display_name = (
            row.specialty
            if row_specialty_key == _specialty_lookup_key(mapped["specialty_id"])
            else mapped["specialty_name"]
        )
        specialty_by_drug[drug_key] = display_name
        specialty_display_by_id.setdefault(mapped["specialty_id"], display_name)

    specialty_catalog = []
    seen_specialty_ids = set()
    for mapping in db_specialty_mappings:
        specialty_id = mapping["specialty_id"]
        if specialty_id in seen_specialty_ids:
            continue
        seen_specialty_ids.add(specialty_id)
        specialty_catalog.append(
            {
                "id": specialty_id,
                "name": specialty_display_by_id.get(specialty_id, mapping["specialty_name"]),
                "sort_order": mapping["sort_order"],
            }
        )

    specialty_catalog.sort(key=lambda item: (item["sort_order"], item["name"].casefold()))
    if unmapped_drugs:
        analysis.validation_errors.append(
            "PGx drugs have no active database specialty relation: "
            + ", ".join(sorted(unmapped_drugs))
        )
    if ambiguous_drugs:
        analysis.validation_errors.append(
            "PGx drugs have multiple active database specialty relations that do not match their result category: "
            + ", ".join(sorted(ambiguous_drugs))
        )

    uploaded_schema = [
        PgxUploadedVariant(
            rsid=getattr(uv, "rsid", None),
            gene=getattr(uv, "gene", None),
            chrom=getattr(uv, "chrom", None),
            pos=getattr(uv, "pos", None),
            raw_genotype=getattr(uv, "raw_genotype", None),
            normalized_genotype=getattr(uv, "normalized_genotype", None),
            call_status=getattr(uv, "call_status", "called"),
            matched_panel=bool(getattr(uv, "matched_panel", False)),
            source_sheet=getattr(uv, "source_sheet", None),
            source_row_number=getattr(uv, "source_row_number", None),
            raw_line=getattr(uv, "raw_line", ""),
            extra_fields=dict(getattr(uv, "extra_fields", {}) or {}),
            coordinate_note=getattr(uv, "coordinate_note", None),
            row_reason=getattr(uv, "row_reason", None),
            reason_code=getattr(uv, "reason_code", None),
            dosage_convention_assumed=bool(getattr(uv, "dosage_convention_assumed", False)),
            alt_allele_count=getattr(uv, "alt_allele_count", None),
            locus_status=getattr(uv, "locus_status", None),
        )
        for uv in (analysis.uploaded_variants or [])
    ]

    active_release = (db_catalog or {}).get("release")
    if not active_release:
        try:
            active_release = await get_active_release_async(session)
        except Exception:
            active_release = None
    gate_meta = assert_release_usable("pgx_analyze", active_release)
    analysis.knowledge_provenance.update(
        {
            "release_id": gate_meta["release_id"],
            "release_code": gate_meta["release_code"],
            "is_validated": gate_meta["is_validated"],
            "provisional": gate_meta["provisional"],
            "provisional_banner": gate_meta["banner"],
            "input_file_sha256": file_sha256,
        }
    )

    return PgxAnalysisResponse(
        format_id=analysis.format_id,
        format_label=analysis.format_label,
        genome_build=analysis.genome_build,
        dosage_convention=analysis.dosage_convention,
        panel_size=analysis.panel_size,
        variants_detected=analysis.variants_detected,
        supplemental_variants_detected=analysis.supplemental_variants_detected,
        total_file_rows=getattr(analysis, "total_file_rows", len(uploaded_schema)),
        rows_parsed=getattr(analysis, "rows_parsed", 0),
        rows_rejected=getattr(analysis, "rows_rejected", 0),
        duplicate_rows=getattr(analysis, "duplicate_rows", 0),
        discordant_duplicate_groups=getattr(analysis, "discordant_duplicate_groups", 0),
        rejected_row_reasons=list(getattr(analysis, "rejected_row_reasons", []) or []),
        uploaded_variants_truncated=bool(getattr(analysis, "uploaded_variants_truncated", False)),
        non_panel_variants_count=getattr(analysis, "non_panel_variants_count", 0),
        no_call_count=analysis.no_call_count,
        indeterminate_count=analysis.indeterminate_count,
        gene_results=[_gene_result_to_schema(gr) for gr in analysis.gene_results],
        summary_grid=analysis.summary_grid,
        recommendation_notes=[PgxRecommendationNote(**n) for n in notes],
        literature_hits=[
            PgxLiteratureHit(rsid=h.rsid, gene=h.gene, drug=h.drug, annotation=h.annotation, pmid=h.pmid)
            for h in literature_hits
        ],
        uploaded_variants=uploaded_schema,
        file_metadata_lines=list(getattr(analysis, "file_metadata_lines", []) or []),
        sample_column=getattr(parse_result, "sample_column", None),
        warnings=analysis.warnings,
        evidence_levels=EVIDENCE_LEVELS,
        recommendation_types=RECOMMENDATION_TYPES,
        phenoconversion_alerts=[
            PgxPhenoconversionAlert(
                gene=a.gene,
                medication=a.medication,
                effect=a.effect,
                genetic_phenotype=a.genetic_phenotype,
                note=a.note,
                gene_status=getattr(a, "gene_status", None),
            )
            for a in analysis.phenoconversion_alerts
        ],
        pediatric_notice=analysis.pediatric_notice,
        patient_input_warnings=list(getattr(analysis, "patient_input_warnings", []) or []),
        patient_age_years=getattr(analysis, "patient_age_years", age),
        cpic_activity_score_genes=list(getattr(analysis, "cpic_activity_score_genes", ["CYP2C9", "CYP2D6", "DPYD"])),
        gene_panel_metadata=list(getattr(analysis, "gene_panel_metadata", []) or []),
        palindromic_withheld_loci=list(getattr(analysis, "palindromic_withheld_loci", []) or []),
        current_medications=meds,
        full_recommendation_table=[
            PgxRecommendationRow(
                specialty=specialty_by_drug.get(
                    " ".join(str(r.medicine or "").casefold().split()),
                    r.specialty,
                ),
                drug_class=r.drug_class,
                medicine=r.medicine,
                primary_gene=getattr(r, "primary_gene", None),
                genes_involved=list(getattr(r, "genes_involved", []) or []),
                recommendation=r.recommendation,
                recommendation_key=str(getattr(r, "recommendation_key", r.recommendation) or r.recommendation),
                status_code=str(getattr(r, "status_code", "not_assessed") or "not_assessed"),
                assessment_status=getattr(r, "assessment_status", "Not Tested"),
                evidence=r.evidence,
                severity=getattr(r, "severity", "n/a"),
                tier=getattr(r, "tier", "Not Assessed"),
                actionability_basis=getattr(r, "actionability_basis", None),
                source_authority=getattr(r, "source_authority", None),
                source_version=getattr(r, "source_version", None),
                why_withheld=getattr(r, "why_withheld", None),
                fda_label_flag=str(getattr(r, "fda_label_flag", "none") or "none"),
                valid_from_partial=bool(getattr(r, "valid_from_partial", False)),
                approval_status=str(getattr(r, "approval_status", "draft") or "draft"),
                dosage_convention_assumed=bool(getattr(r, "dosage_convention_assumed", False)),
                provisional=bool(getattr(r, "provisional", False)),
            )
            for r in analysis.full_recommendation_table
        ],
        specialty_catalog=specialty_catalog,
        knowledge_provenance=analysis.knowledge_provenance,
        medication_screening=med_screening,
        validation_errors=analysis.validation_errors,
        reason_counts=dict(getattr(analysis, "reason_counts", {}) or {}),
        confirmed_mapping=getattr(analysis, "confirmed_mapping", None),
        unassayed_clinical_targets=list(getattr(analysis, "unassayed_clinical_targets", []) or []),
        dosage_convention_assumed=bool(getattr(analysis, "dosage_convention_assumed", False)),
        dosage_counted_allele=str(getattr(analysis, "dosage_counted_allele", req_basis) or req_basis),
        dosage_build=str(getattr(analysis, "dosage_build", req_build) or req_build),
        enforce_approved_rules_only=bool(getattr(analysis, "enforce_approved_rules_only", False)),
        parse_report=dict(getattr(analysis, "parse_report", {}) or {}),
        analysis_count=user_analysis_count,
        analysis_limit=(user_row.get("analysis_limit") or REPORT_LIMIT) if user_row else REPORT_LIMIT,
    )


@router.get("/coverage")
async def get_pgx_coverage_summary(
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    del claims
    active_release = await get_active_release_async(session)
    if not active_release:
        if not allow_static_knowledge_fallback():
            raise HTTPException(status_code=503, detail="No active clinical PGx knowledge release is configured.")
        return {"release": None, "panel_medicines_count": 0}
    return await compute_release_coverage_async(session, int(active_release["id"]))


@router.post("/reports", status_code=status.HTTP_201_CREATED)
async def save_pgx_report(
    clinical_patient_id: str = Form(...),
    patient_identity_confirmed: bool = Form(False),
    analysis_payload: str = Form(...),
    source_file: UploadFile = File(...),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    if not patient_identity_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Confirm that this genotype file belongs to the selected patient before saving.",
        )

    org_id = claims.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=403, detail="Authenticated user has no assigned organization.")
    patient_res = await session.execute(
        text(
            "SELECT id, mrn, name, consent_status, consent_version, consent_obtained_at "
            "FROM clinical_patients WHERE id = :patient_id AND organization_id = :org_id FOR UPDATE"
        ),
        {"patient_id": clinical_patient_id, "org_id": org_id},
    )
    patient = patient_res.mappings().first()
    if not patient:
        raise HTTPException(status_code=404, detail="Clinical patient record not found in your organization.")
    consent_record = await require_active_consent_async(
        session,
        organization_id=org_id,
        patient_id=patient["id"],
        scope="pgx_analysis",
        missing_status_code=403,
    )
    if (
        patient.get("consent_status") != "Granted"
        or not (patient.get("consent_version") or consent_record.get("consent_version"))
    ):
        raise HTTPException(
            status_code=403,
            detail="Current, versioned genetic-data consent is required to save this report.",
        )

    if len(analysis_payload.encode("utf-8")) > MAX_ANALYSIS_PAYLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Analysis payload is too large to save.")
    try:
        analysis = PgxAnalysisResponse.model_validate_json(analysis_payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="The submitted PGx analysis payload is invalid.") from exc

    filename, _extension = _validate_genotype_filename(source_file.filename or "genotype-upload")

    source_bytes = await source_file.read()
    if not source_bytes:
        raise HTTPException(status_code=400, detail="The source genotype file is empty.")
    if len(source_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    encryptor = _configured_pgx_cipher()
    source_sha256 = hashlib.sha256(source_bytes).hexdigest()
    encrypted_source = encryptor.encrypt(source_bytes)
    safe_filename = re.sub(r"[\x00-\x1f\x7f]", "", re.split(r"[\\/]", filename)[-1]).strip()[:255]
    safe_filename = safe_filename or "genotype-upload"
    report_id = f"PGX-{uuid.uuid4().hex[:16].upper()}"
    serialized_analysis = analysis.model_dump(mode="json")
    report_payload = {
        "analysis": serialized_analysis,
        "knowledge_provenance": analysis.knowledge_provenance,
        "validation_errors": analysis.validation_errors,
        "source": {
            "file_name": safe_filename,
            "sha256": source_sha256,
            "encryption_algorithm": "Fernet",
            "sample_column": analysis.sample_column,
        },
        "consent": {
            "status": patient["consent_status"],
            "version": patient.get("consent_version"),
            "obtained_at": str(patient["consent_obtained_at"]),
        },
        "patient_identity_confirmed": True,
    }

    try:
        active_release = await get_active_release_async(session)
    except Exception:
        active_release = None
    if not isinstance(active_release, dict):
        active_release = None
    gate_meta = assert_release_usable("pgx_report_save", active_release)
    try:
        evidence_snapshot = await build_evidence_snapshot_async(session, gate_meta.get("release_id"))
    except Exception:
        evidence_snapshot = {"release_id": gate_meta.get("release_id"), "counts": {}}
    report_payload["evidence_snapshot"] = evidence_snapshot

    encrypted_report_payload = encryptor.encrypt(json.dumps(report_payload).encode("utf-8"))
    searchable_payload = {
        "knowledge_provenance": {
            **(analysis.knowledge_provenance or {}),
            "release_id": gate_meta["release_id"],
            "release_code": gate_meta["release_code"],
            "is_validated": gate_meta["is_validated"],
            "provisional": gate_meta["provisional"],
            "provisional_banner": gate_meta["banner"],
        },
        "validation_error_count": len(analysis.validation_errors),
        "encrypted_report_payload": True,
        "source_encryption_algorithm": "Fernet",
    }
    content_sha = compute_content_sha256(searchable_payload)
    key_id = current_key_id()

    await session.execute(
        text(
            "INSERT INTO clinical_reports "
            "(id, report_type, title, organization_id, patient_id, patient_name, patient_mrn, "
            "status, version, is_demo, release_id, source_file_name, source_file_sha256, "
            "source_input_encrypted, report_payload_encrypted, source_encryption_algorithm, "
            "content_sha256, encryption_key_id, payload, created_by) "
            "VALUES (:id, 'pgx_analysis', :title, :org_id, :patient_id, :patient_name, :patient_mrn, "
            "'Draft', 'v1.0', FALSE, :release_id, :file_name, :file_sha256, :encrypted_source, "
            ":encrypted_report_payload, 'Fernet', :content_sha256, :encryption_key_id, CAST(:payload AS JSONB), :created_by)"
        ),
        {
            "id": report_id,
            "title": f"PGx Analysis Report ({report_id})",
            "org_id": org_id,
            "patient_id": patient["id"],
            "patient_name": patient["name"],
            "patient_mrn": patient["mrn"],
            "release_id": gate_meta["release_id"],
            "file_name": safe_filename,
            "file_sha256": source_sha256,
            "encrypted_source": encrypted_source,
            "encrypted_report_payload": encrypted_report_payload,
            "content_sha256": content_sha,
            "encryption_key_id": key_id,
            "payload": json.dumps(searchable_payload),
            "created_by": str(claims.get("sub", "")),
        },
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs "
            "(organization_id, patient_id, action, details, user_identity) "
            "VALUES (:org_id, :patient_id, 'PGX_REPORT_SAVED', :details, :user_identity)"
        ),
        {
            "org_id": org_id,
            "patient_id": patient["id"],
            "details": f"Saved encrypted PGx report {report_id}; source SHA-256 {source_sha256}.",
            "user_identity": str(claims.get("sub", "")),
        },
    )
    await session.commit()

    return {
        "id": report_id,
        "status": "Draft",
        "source_sha256": source_sha256,
        "signoff_enabled": False,
        "message": "Report saved with the encrypted source file. Clinical sign-off remains disabled until a validated knowledge release is active.",
    }


@router.get("/reports")
async def list_saved_pgx_reports(
    patient_id: Optional[str] = None,
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims["organization_id"]
    params: dict[str, object] = {"org_id": org_id}
    patient_clause = ""
    if patient_id and patient_id.strip():
        patient_clause = " AND patient_id = :patient_id"
        params["patient_id"] = patient_id.strip()
    rows = (
        await session.execute(
            text(
                "SELECT id, title, patient_id, patient_name, patient_mrn, status, version, "
                "source_file_name, source_file_sha256, created_at, updated_at "
                "FROM clinical_reports "
                "WHERE organization_id = :org_id AND report_type = 'pgx_analysis' "
                "  AND COALESCE(is_demo, FALSE) = FALSE "
                "  AND EXISTS (SELECT 1 FROM organizations o WHERE o.id = clinical_reports.organization_id AND COALESCE(o.is_demo, FALSE) = FALSE) "
                "  AND (patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM clinical_patients p WHERE p.id = clinical_reports.patient_id AND COALESCE(p.is_demo, FALSE) = TRUE)) "
                f"{patient_clause} "
                "ORDER BY created_at DESC LIMIT 100"
            ),
            params,
        )
    ).mappings().all()
    return {
        "success": True,
        "reports": [
            {
                **dict(r),
                "created_at": str(r["created_at"]) if r.get("created_at") else None,
                "updated_at": str(r["updated_at"]) if r.get("updated_at") else None,
            }
            for r in rows
        ],
    }


@router.post("/patients/{patient_id}/consent")
async def grant_pgx_patient_consent(
    patient_id: str,
    consent_version: str = Form("v1.0"),
    reason: str = Form("Confirmed by user prior to PGx report archiving."),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=403, detail="Authenticated user has no assigned organization.")
    pt = (
        await session.execute(
            text("SELECT id FROM clinical_patients WHERE id = :pid AND organization_id = :org_id LIMIT 1"),
            {"pid": patient_id, "org_id": org_id},
        )
    ).mappings().first()
    if not pt:
        raise HTTPException(status_code=404, detail="Clinical patient record not found in your organization.")
    rec = await record_consent_async(
        session,
        organization_id=org_id,
        patient_id=patient_id,
        scope="pgx_analysis",
        action="granted",
        consent_version=consent_version or "v1.0",
        actor_user_id=int(claims["sub"]) if claims.get("sub") else None,
        actor_identity=str(claims.get("email") or claims.get("sub") or ""),
        reason=reason,
    )
    await session.commit()
    return {"success": True, "patient_id": patient_id, "consent_status": "Granted", "consent": dict(rec)}


@router.get("/reports/{report_id}")
async def get_saved_pgx_report(
    report_id: str,
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims["organization_id"]
    result = await session.execute(
        text(
            "SELECT id, patient_id, patient_name, patient_mrn, status, version, "
            "source_file_name, source_file_sha256, source_encryption_algorithm, "
            "report_payload_encrypted FROM clinical_reports "
            "WHERE id = :report_id AND organization_id = :org_id AND report_type = 'pgx_analysis'"
        ),
        {"report_id": report_id, "org_id": org_id},
    )
    report = result.mappings().first()
    if not report:
        raise HTTPException(status_code=404, detail="Saved PGx report not found in your organization.")
    if report.get("source_encryption_algorithm") != "Fernet" or not report.get("report_payload_encrypted"):
        raise HTTPException(status_code=409, detail="The saved PGx report is missing encrypted report data.")

    cipher = _configured_pgx_cipher()
    try:
        payload = json.loads(cipher.decrypt(bytes(report["report_payload_encrypted"])))
    except (InvalidToken, json.JSONDecodeError, UnicodeDecodeError) as exc:
        logger.error("Saved PGx report integrity check failed for report %s", report_id)
        raise HTTPException(status_code=500, detail="The saved PGx report could not be verified or decrypted.") from exc

    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs "
            "(organization_id, patient_id, action, details, user_identity) "
            "VALUES (:org_id, :patient_id, 'PGX_REPORT_ACCESSED', :details, :user_identity)"
        ),
        {
            "org_id": org_id,
            "patient_id": report["patient_id"],
            "details": f"Accessed saved PGx report {report_id}.",
            "user_identity": str(claims.get("sub", "")),
        },
    )
    await session.commit()
    return {
        "id": report["id"],
        "status": report["status"],
        "version": report["version"],
        "patient": {"id": report["patient_id"], "name": report["patient_name"], "mrn": report["patient_mrn"]},
        "source": {"file_name": report["source_file_name"], "sha256": report["source_file_sha256"]},
        "report": payload,
    }


@router.get("/reports/{report_id}/source")
async def download_saved_pgx_source(
    report_id: str,
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims["organization_id"]
    result = await session.execute(
        text(
            "SELECT patient_id, source_file_name, source_file_sha256, source_encryption_algorithm, "
            "source_input_encrypted FROM clinical_reports "
            "WHERE id = :report_id AND organization_id = :org_id AND report_type = 'pgx_analysis'"
        ),
        {"report_id": report_id, "org_id": org_id},
    )
    report = result.mappings().first()
    if not report:
        raise HTTPException(status_code=404, detail="Saved PGx report not found in your organization.")
    if report.get("source_encryption_algorithm") != "Fernet" or not report.get("source_input_encrypted"):
        raise HTTPException(status_code=409, detail="The saved PGx source file is missing encrypted data.")

    cipher = _configured_pgx_cipher()
    try:
        source_bytes = cipher.decrypt(bytes(report["source_input_encrypted"]))
    except InvalidToken as exc:
        logger.error("Saved PGx source integrity check failed for report %s", report_id)
        raise HTTPException(status_code=500, detail="The saved PGx source file could not be verified or decrypted.") from exc
    if hashlib.sha256(source_bytes).hexdigest() != report["source_file_sha256"]:
        logger.error("Saved PGx source digest mismatch for report %s", report_id)
        raise HTTPException(status_code=500, detail="The saved PGx source file failed its integrity check.")

    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs "
            "(organization_id, patient_id, action, details, user_identity) "
            "VALUES (:org_id, :patient_id, 'PGX_SOURCE_ACCESSED', :details, :user_identity)"
        ),
        {
            "org_id": org_id,
            "patient_id": report["patient_id"],
            "details": f"Downloaded encrypted-archive source for PGx report {report_id}.",
            "user_identity": str(claims.get("sub", "")),
        },
    )
    await session.commit()
    filename = quote(report["source_file_name"] or "genotype-upload")
    return StreamingResponse(
        BytesIO(source_bytes),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


@router.get("/reference")
async def get_reference_panel(
    _: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
):
    genes = []
    for gene, meta in GENE_META.items():
        snp_count = sum(1 for s in SNP_PANEL.values() if s.gene == gene)
        genes.append({
            "gene": gene,
            "phenotype_system": meta.phenotype_system,
            "drugs": list(meta.drugs),
            "snp_count": snp_count,
        })
    return {
        "genes": genes,
        "total_snps": len(SNP_PANEL),
        "evidence_levels": EVIDENCE_LEVELS,
        "recommendation_types": RECOMMENDATION_TYPES,
    }


class DrugScreenRequest(BaseModel):
    medications: list[str] = Field(default_factory=list, max_length=MAX_MEDICATIONS)
    gene: Optional[str] = Field(default=None, max_length=64)
    phenotype: Optional[str] = Field(default=None, max_length=128)


def _norm_med_token(value: str) -> str:
    from app.services.drug_name_normalizer import normalize_drug_name

    raw = str(value or "").strip()
    if not raw:
        return ""
    norm = normalize_drug_name(raw, strip_salts=True)
    if norm:
        return norm
    cleaned = re.sub(r"\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b.*$", "", raw, flags=re.IGNORECASE)
    return " ".join(cleaned.lower().split())


def _severity_priority(sev: Optional[str]) -> int:
    order = {"Critical": 5, "Major": 4, "Moderate": 3, "Minor": 2, "Minimal": 1}
    return order.get(str(sev or ""), 0)


def _phenotype_matches_rule(requested_phenotype: str, rule_row: dict) -> bool:
    req = " ".join(str(requested_phenotype or "").strip().lower().replace("-", " ").split())
    if not req:
        return False
    # Check normalized_phenotypes array/string first
    raw_norm = rule_row.get("normalized_phenotypes")
    norm_candidates: list[str] = []
    if isinstance(raw_norm, (list, tuple)):
        norm_candidates.extend(str(x).strip().lower().replace("-", " ") for x in raw_norm if x)
    elif isinstance(raw_norm, str) and raw_norm.strip():
        try:
            parsed = json.loads(raw_norm)
            if isinstance(parsed, list):
                norm_candidates.extend(str(x).strip().lower().replace("-", " ") for x in parsed if x)
            else:
                norm_candidates.append(raw_norm.strip().lower().replace("-", " "))
        except Exception:
            norm_candidates.extend(p.strip().lower().replace("-", " ") for p in re.split(r"[,;/|]+", raw_norm) if p.strip())

    aop = str(rule_row.get("allele_or_phenotype") or "").strip().lower().replace("-", " ")
    if aop:
        norm_candidates.extend(p.strip() for p in re.split(r"[,;/|]+", aop) if p.strip())
        norm_candidates.append(aop)

    # Canonical phenotype abbreviation / synonym expansion
    aliases: set[str] = {req}
    if "poor metabolizer" in req or req == "pm":
        aliases.update({"poor metabolizer", "pm", "deficient"})
    elif "intermediate metabolizer" in req or req == "im":
        aliases.update({"intermediate metabolizer", "im"})
    elif "ultrarapid metabolizer" in req or "ultra rapid" in req or req == "um":
        aliases.update({"ultrarapid metabolizer", "ultra rapid metabolizer", "um"})
    elif "rapid metabolizer" in req or req == "rm":
        aliases.update({"rapid metabolizer", "rm"})
    elif "normal metabolizer" in req or "extensive metabolizer" in req or req in ("nm", "em"):
        aliases.update({"normal metabolizer", "extensive metabolizer", "nm", "em"})
    elif "poor function" in req:
        aliases.update({"poor function", "low function"})
    elif "decreased function" in req or "decreased transporter" in req:
        aliases.update({"decreased function", "decreased transporter function"})
    elif "increased function" in req:
        aliases.update({"increased function"})
    elif "normal function" in req:
        aliases.update({"normal function"})
    elif "non expresser" in req:
        aliases.update({"non expresser", "nonexpresser"})
    elif "expresser" in req:
        aliases.update({"expresser"})
    elif "positive" in req or "carrier" in req:
        aliases.update({"positive", "carrier"})
    elif "negative" in req or "non carrier" in req:
        aliases.update({"negative", "non carrier"})
    elif "deficient" in req:
        aliases.update({"deficient", "high risk"})

    for cand in norm_candidates:
        if not cand:
            continue
        if cand in aliases:
            return True
        for al in aliases:
            if len(al) >= 4 and (al in cand or cand in al):
                # Prevent "normal" matching "abnormal", or "rapid" matching "ultrarapid"
                if al == "rapid metabolizer" and "ultrarapid" in cand:
                    continue
                if al == "expresser" and "non expresser" in cand:
                    continue
                if al == "positive" and "negative" in cand:
                    continue
                return True
    return False


def _rule_recommendation_display(rr: dict) -> str:
    rk = str(rr.get("recommendation_key") or "").strip().upper()
    if rk == "TOXICITY":
        return "Toxicity Risk"
    if rk == "LACK OF EFFICACY":
        return "Lack of Efficacy"
    if rk == "REDUCE":
        return "Decreased Dose"
    if rk == "INCREASE":
        return "Increased Dose"
    if rk == "STANDARD":
        return "Standard"
    return "Informational"


def _extract_rule_phenotypes(rules: list[dict]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for rr in rules:
        vals: list[str] = []
        raw_np = rr.get("normalized_phenotypes")
        if isinstance(raw_np, (list, tuple)):
            vals.extend(str(x).strip() for x in raw_np if x)
        aop = str(rr.get("allele_or_phenotype") or "").strip()
        if aop and not any(ch in aop for ch in (";", ":")):
            vals.extend(p.strip() for p in re.split(r",\s*", aop) if p.strip())
        for v in vals:
            low = v.lower()
            if low and low not in seen and low not in ("indeterminate", "unknown"):
                seen.add(low)
                out.append(v)
    return out[:24]


def _serialize_screen_rule(rr: dict, phenotype_matched: bool = False) -> dict:
    alts = rr.get("alternatives_json")
    if isinstance(alts, str):
        try:
            alts = json.loads(alts)
        except Exception:
            alts = []
    imps = rr.get("implications")
    if isinstance(imps, str):
        try:
            imps = json.loads(imps)
        except Exception:
            imps = None
    return {
        "id": rr["id"],
        "gene_symbol": rr["gene_symbol"],
        "gene_full_name": rr.get("gene_full_name"),
        "drug_name": rr.get("canonical_drug_name") or rr["drug_name"],
        "canonical_drug_class": rr.get("canonical_drug_class"),
        "atc_code": rr.get("atc_code"),
        "allele_or_phenotype": rr["allele_or_phenotype"],
        "recommendation_key": rr["recommendation_key"],
        "recommendation_label": _rule_recommendation_display(rr),
        "severity": rr["severity"],
        "classification": rr.get("classification") or rr.get("cpic_classification"),
        "action": rr["action"],
        "dose_directive": rr.get("dose_directive"),
        "rationale": rr["rationale"],
        "monitoring": rr.get("monitoring"),
        "alternatives": alts if isinstance(alts, list) else [],
        "patient_message": rr.get("patient_message_template"),
        "implications": imps if isinstance(imps, dict) else None,
        "indication": rr.get("indication"),
        "population": rr.get("population"),
        "cpic_level": rr["cpic_level"],
        "dpwg_level": rr["dpwg_level"],
        "evidence_level": rr["evidence_level"],
        "evidence_url": rr.get("evidence_url") or rr.get("cpic_guideline_url"),
        "source_authority": rr["source_authority"],
        "source_version": rr["source_version"],
        "approval_status": rr["approval_status"],
        "fda_label": rr["fda_label"],
        "fda_label_flag": rr["fda_label_flag"],
        "phenotype_matched": phenotype_matched,
    }


@router.get("/platform-stats")
async def get_pgx_platform_stats(
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds", "dashboard")),
    session: AsyncSession = Depends(get_db),
):
    """Live non-PHI knowledge base counts and gene coverage summary for dashboards."""
    org_id = _claims_org_id(claims)
    active_release = await get_active_release_async(session)

    counts = (
        await session.execute(
            text(
                """
                SELECT
                    (SELECT COUNT(*) FROM canonical_drugs) AS canonical_drugs,
                    (SELECT COUNT(*) FROM master_genes) AS master_genes,
                    (SELECT COUNT(*) FROM drug_aliases WHERE COALESCE(is_ambiguous, FALSE) = FALSE) AS drug_aliases,
                    (SELECT COUNT(*) FROM master_pgx_rules WHERE COALESCE(approval_status, 'draft') <> 'superseded') AS total_rules,
                    (SELECT COUNT(*) FROM master_pgx_rules WHERE approval_status = 'approved') AS approved_rules,
                    (SELECT COUNT(*) FROM master_pgx_rules WHERE COALESCE(approval_status, 'draft') = 'draft') AS draft_rules,
                    (SELECT COUNT(*) FROM clinical_reports WHERE organization_id = :org_id AND COALESCE(is_demo, FALSE) = FALSE) AS org_reports,
                    (SELECT COUNT(*) FROM clinical_patients WHERE organization_id = :org_id AND COALESCE(is_demo, FALSE) = FALSE) AS org_patients
                """
            ),
            {"org_id": org_id},
        )
    ).mappings().first()

    top_genes_rows = (
        await session.execute(
            text(
                """
                SELECT
                    r.gene_symbol,
                    COALESCE(g.full_name, r.gene_symbol) AS full_name,
                    COUNT(*) AS rule_count,
                    COUNT(*) FILTER (WHERE r.approval_status = 'approved') AS approved_count,
                    COUNT(DISTINCT COALESCE(r.canonical_drug_id::text, LOWER(r.drug_name))) AS drug_count
                FROM master_pgx_rules r
                LEFT JOIN master_genes g ON UPPER(g.symbol) = UPPER(r.gene_symbol)
                WHERE COALESCE(r.approval_status, 'draft') <> 'superseded'
                GROUP BY r.gene_symbol, g.full_name
                ORDER BY approved_count DESC, rule_count DESC, r.gene_symbol ASC
                LIMIT 14
                """
            )
        )
    ).mappings().all()

    return {
        "counts": {k: int(v or 0) for k, v in dict(counts or {}).items()},
        "active_release": {
            "id": active_release.get("id") if active_release else None,
            "release_code": active_release.get("release_code") if active_release else None,
            "clinical_validation_status": active_release.get("clinical_validation_status") if active_release else "unvalidated_provisional",
            "is_validated": bool(active_release and str(active_release.get("clinical_validation_status") or "").lower() == "validated"),
        },
        "top_genes": [dict(r) for r in top_genes_rows],
    }


@router.get("/gene/{gene_symbol}/drugs")
async def get_drugs_for_gene(
    gene_symbol: str,
    approved_only: bool = False,
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    """Bidirectional Gene-to-Drug lookup backed directly by master_pgx_rules and canonical_drugs."""
    org_id = _claims_org_id(claims)
    org_cfg = await _load_org_pgx_settings_async(session, org_id)
    clinpgx_enabled = bool(org_cfg["clinpgx_content_enabled"])

    gsym = " ".join(str(gene_symbol or "").strip().split()).upper()
    if not gsym:
        raise HTTPException(status_code=400, detail="gene_symbol is required.")

    clauses = [
        "UPPER(r.gene_symbol) = :gsym",
        "COALESCE(r.approval_status, 'draft') <> 'superseded'",
    ]
    if approved_only:
        clauses.append("r.approval_status = 'approved'")
    if not clinpgx_enabled:
        clauses.append(
            "COALESCE(r.source_authority, '') NOT ILIKE '%ClinPGx%' "
            "AND COALESCE(r.source_authority, '') NOT ILIKE '%DPWG%' "
            "AND COALESCE(r.source, '') NOT ILIKE '%ClinPGx%' "
            "AND COALESCE(r.source, '') NOT ILIKE '%PharmGKB%'"
        )
    where_sql = " AND ".join(clauses)

    rows = (
        await session.execute(
            text(
                f"""
                SELECT
                    r.id, r.gene_symbol, r.drug_name, r.allele_or_phenotype,
                    r.normalized_phenotypes, r.recommendation_key, r.severity,
                    r.classification, r.cpic_classification, r.action, r.dose_directive,
                    r.rationale, r.monitoring, r.alternatives_json, r.patient_message_template,
                    r.implications, r.indication, r.population,
                    r.cpic_level, r.dpwg_level, r.evidence_level, r.evidence_url, r.cpic_guideline_url,
                    r.source_authority, r.source_version, r.approval_status,
                    (COALESCE(r.fda_label_flag, 'none') <> 'none') AS fda_label, r.fda_label_flag,
                    cd.canonical_name AS canonical_drug_name, cd.drug_class AS canonical_drug_class,
                    cd.atc_code, g.full_name AS gene_full_name
                FROM master_pgx_rules r
                LEFT JOIN master_genes g ON UPPER(g.symbol) = UPPER(r.gene_symbol)
                LEFT JOIN canonical_drugs cd ON cd.id = r.canonical_drug_id
                WHERE {where_sql}
                ORDER BY
                    CASE WHEN r.approval_status = 'approved' THEN 0 ELSE 1 END,
                    CASE r.severity WHEN 'Critical' THEN 1 WHEN 'Major' THEN 2 WHEN 'Moderate' THEN 3 WHEN 'Minor' THEN 4 ELSE 5 END,
                    COALESCE(cd.canonical_name, r.drug_name) ASC,
                    r.id ASC
                LIMIT 300
                """
            ),
            {"gsym": gsym},
        )
    ).mappings().all()

    gene_row = (
        await session.execute(
            text("SELECT symbol, full_name, pharmacogene_class, chromosome FROM master_genes WHERE UPPER(symbol) = :gsym LIMIT 1"),
            {"gsym": gsym},
        )
    ).mappings().first()

    drugs_grouped: dict[str, dict] = {}
    for row in rows:
        rr = dict(row)
        dname = str(rr.get("canonical_drug_name") or rr.get("drug_name") or "").strip()
        dkey = dname.lower()
        if not dkey:
            continue
        grp = drugs_grouped.get(dkey)
        if not grp:
            grp = {
                "drug_name": dname,
                "drug_class": rr.get("canonical_drug_class"),
                "atc_code": rr.get("atc_code"),
                "highest_severity": rr.get("severity"),
                "cpic_level": rr.get("cpic_level") or rr.get("dpwg_level") or rr.get("evidence_level"),
                "fda_label": bool(rr.get("fda_label")),
                "approved_count": 0,
                "draft_count": 0,
                "rules": [],
            }
            drugs_grouped[dkey] = grp
        if _severity_priority(rr.get("severity")) > _severity_priority(grp.get("highest_severity")):
            grp["highest_severity"] = rr.get("severity")
        if rr.get("fda_label"):
            grp["fda_label"] = True
        if rr.get("approval_status") == "approved":
            grp["approved_count"] += 1
        else:
            grp["draft_count"] += 1
        grp["rules"].append(_serialize_screen_rule(rr))

    return {
        "gene": dict(gene_row) if gene_row else {"symbol": gsym, "full_name": gsym},
        "clinpgx_content_enabled": clinpgx_enabled,
        "drug_count": len(drugs_grouped),
        "rule_count": len(rows),
        "drugs": sorted(
            drugs_grouped.values(),
            key=lambda d: (-d["approved_count"], -_severity_priority(d["highest_severity"]), d["drug_name"].lower()),
        ),
    }


@router.post("/screen-drugs")
async def screen_drugs_against_pgx_db(
    payload: DrugScreenRequest,
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    raw_meds = [" ".join(str(m or "").strip().split()) for m in (payload.medications or []) if str(m or "").strip()]
    if not raw_meds:
        return {
            "source": "postgresql",
            "screening_status": "no_medications_supplied",
            "resolved_ingredients": [],
            "decomposed_combinations": [],
            "unscreened_medications": [],
            "medications": [],
        }

    org_id = _claims_org_id(claims)
    org_cfg = await _load_org_pgx_settings_async(session, org_id)
    clinpgx_enabled = bool(org_cfg["clinpgx_content_enabled"])

    from app.services.drug_name_normalizer import is_combination_name, parse_combination_components

    # Resolve every input medication (including single-ingredient brand names, salts,
    # dosage forms, INN/USAN synonyms, AND multi-ingredient combinations) via PostgreSQL.
    med_resolution: list[dict[str, Any]] = []
    all_canonical_ids: set[int] = set()
    all_search_tokens: set[str] = set()
    resolved_global: list[str] = []
    resolved_global_seen: set[str] = set()
    decomposed_global: list[dict[str, Any]] = []
    unscreened_global: list[str] = []

    def _add_global_resolved(name: str) -> None:
        key = name.strip().lower()
        if key and key not in resolved_global_seen:
            resolved_global_seen.add(key)
            resolved_global.append(name.strip())

    for med in raw_meds:
        probe_norm = _norm_med_token(med)
        probe_raw_low = med.lower()
        stripped_strength = re.sub(
            r"\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b.*$", "", med, flags=re.IGNORECASE
        ).strip().lower()
        candidate_probes = []
        for p in (probe_norm, stripped_strength, probe_raw_low):
            if p and p not in candidate_probes:
                candidate_probes.append(p)

        split_parts = (
            [comp for comp, _strength in parse_combination_components(med) if comp]
            if is_combination_name(med)
            else []
        )

        # Look up canonical drug directly or via drug_aliases (unambiguous)
        canonical_ids: set[int] = set()
        resolved_names: list[str] = []
        match_tokens: set[str] = set(candidate_probes)
        resolved_via = "unmatched"
        is_combo = False
        components: list[str] = []

        probe_placeholders = ", ".join(f":p_{i}" for i in range(len(candidate_probes)))
        probe_params = {f"p_{i}": v for i, v in enumerate(candidate_probes)}
        direct_rows = (
            await session.execute(
                text(
                    f"""
                    SELECT DISTINCT cd.id, cd.canonical_name, cd.is_combination, 'canonical' AS via
                    FROM canonical_drugs cd
                    WHERE LOWER(BTRIM(cd.canonical_name)) IN ({probe_placeholders})
                    UNION
                    SELECT DISTINCT cd.id, cd.canonical_name, cd.is_combination, 'alias' AS via
                    FROM drug_aliases da
                    JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                    WHERE LOWER(BTRIM(da.alias_text)) IN ({probe_placeholders})
                      AND COALESCE(da.is_ambiguous, FALSE) = FALSE
                    LIMIT 10
                    """
                ),
                probe_params,
            )
        ).mappings().all()

        if direct_rows:
            for dr in direct_rows:
                cid = int(dr["id"])
                cname = str(dr["canonical_name"]).strip()
                if resolved_via == "unmatched":
                    resolved_via = str(dr["via"])
                comp_rows = (
                    await session.execute(
                        text(
                            """
                            SELECT c.id, c.canonical_name
                            FROM drug_components dc
                            JOIN canonical_drugs c ON c.id = dc.component_drug_id
                            WHERE dc.parent_drug_id = :pid
                            ORDER BY c.canonical_name ASC
                            """
                        ),
                        {"pid": cid},
                    )
                ).mappings().all()
                if comp_rows:
                    is_combo = True
                    resolved_via = "combination"
                    for cr in comp_rows:
                        canonical_ids.add(int(cr["id"]))
                        cn = str(cr["canonical_name"]).strip()
                        components.append(cn)
                        resolved_names.append(cn)
                        match_tokens.add(cn.lower())
                        match_tokens.add(_norm_med_token(cn))
                        _add_global_resolved(cn)
                    decomposed_global.append({"medication": med, "canonical": cname, "components": list(components)})
                else:
                    canonical_ids.add(cid)
                    resolved_names.append(cname)
                    match_tokens.add(cname.lower())
                    match_tokens.add(_norm_med_token(cname))
                    _add_global_resolved(cname)
        elif split_parts:
            sub_resolved = []
            sub_unresolved = []
            for part in split_parts:
                p_norm = _norm_med_token(part)
                p_low = part.strip().lower()
                sub_row = (
                    await session.execute(
                        text(
                            """
                            SELECT cd.id, cd.canonical_name
                            FROM canonical_drugs cd
                            WHERE LOWER(BTRIM(cd.canonical_name)) IN (:p1, :p2)
                            UNION
                            SELECT cd.id, cd.canonical_name
                            FROM drug_aliases da
                            JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                            WHERE LOWER(BTRIM(da.alias_text)) IN (:p1, :p2)
                              AND COALESCE(da.is_ambiguous, FALSE) = FALSE
                            LIMIT 1
                            """
                        ),
                        {"p1": p_norm, "p2": p_low},
                    )
                ).mappings().first()
                if sub_row:
                    canonical_ids.add(int(sub_row["id"]))
                    cn = str(sub_row["canonical_name"]).strip()
                    sub_resolved.append(cn)
                    resolved_names.append(cn)
                    match_tokens.add(cn.lower())
                    match_tokens.add(_norm_med_token(cn))
                    _add_global_resolved(cn)
                else:
                    sub_unresolved.append(part)
                    match_tokens.add(p_norm)
                    match_tokens.add(p_low)
            if sub_resolved:
                is_combo = True
                resolved_via = "combination"
                components = sub_resolved
                decomposed_global.append({"medication": med, "canonical": probe_norm, "components": sub_resolved})
            if sub_unresolved:
                unscreened_global.append(f"{med} (unresolved: {', '.join(sub_unresolved)})")
        else:
            unscreened_global.append(med)

        all_canonical_ids.update(canonical_ids)
        all_search_tokens.update(t for t in match_tokens if t)
        med_resolution.append({
            "input_name": med,
            "normalized_name": probe_norm,
            "canonical_ids": canonical_ids,
            "resolved_names": list(dict.fromkeys(resolved_names)),
            "resolved_via": resolved_via,
            "is_combination": is_combo,
            "components": list(dict.fromkeys(components)),
            "match_tokens": {t for t in match_tokens if t},
        })

    rule_rows: list[dict] = []
    where_parts = ["COALESCE(r.approval_status, 'draft') <> 'superseded'"]
    if not clinpgx_enabled:
        where_parts.append(
            "COALESCE(r.source_authority, '') NOT ILIKE '%ClinPGx%' "
            "AND COALESCE(r.source_authority, '') NOT ILIKE '%DPWG%' "
            "AND COALESCE(r.source, '') NOT ILIKE '%ClinPGx%' "
            "AND COALESCE(r.source, '') NOT ILIKE '%PharmGKB%'"
        )

    match_clauses: list[str] = []
    query_params: dict[str, Any] = {}
    if all_canonical_ids:
        id_list = sorted(all_canonical_ids)
        id_ph = ", ".join(f":cid_{i}" for i in range(len(id_list)))
        for i, cid in enumerate(id_list):
            query_params[f"cid_{i}"] = cid
        match_clauses.append(f"r.canonical_drug_id IN ({id_ph})")
    if all_search_tokens:
        t_list = sorted(all_search_tokens)
        t_ph = ", ".join(f":term_{i}" for i in range(len(t_list)))
        for i, val in enumerate(t_list):
            query_params[f"term_{i}"] = val
        match_clauses.append(f"LOWER(BTRIM(r.drug_name)) IN ({t_ph})")
        match_clauses.append(f"LOWER(BTRIM(COALESCE(cd.canonical_name, ''))) IN ({t_ph})")

    if match_clauses:
        where_parts.append("(" + " OR ".join(match_clauses) + ")")
        stmt = f"""
            SELECT
                r.id,
                r.canonical_drug_id,
                r.gene_symbol,
                r.drug_name,
                r.drug_aliases,
                r.allele_or_phenotype,
                r.normalized_phenotypes,
                r.recommendation_key,
                r.severity,
                r.classification,
                r.cpic_classification,
                r.action,
                r.dose_directive,
                r.rationale,
                r.monitoring,
                r.alternatives_json,
                r.patient_message_template,
                r.implications,
                r.indication,
                r.population,
                r.cpic_level,
                r.dpwg_level,
                r.evidence_level,
                r.evidence_url,
                r.cpic_guideline_url,
                r.source_authority,
                r.source_version,
                r.approval_status,
                (COALESCE(r.fda_label_flag, 'none') <> 'none') AS fda_label,
                r.fda_label_flag,
                r.rule_class,
                cd.canonical_name AS canonical_drug_name,
                cd.drug_class AS canonical_drug_class,
                cd.atc_code,
                g.full_name AS gene_full_name
            FROM master_pgx_rules r
            LEFT JOIN master_genes g ON UPPER(g.symbol) = UPPER(r.gene_symbol)
            LEFT JOIN canonical_drugs cd ON cd.id = r.canonical_drug_id
            WHERE {' AND '.join(where_parts)}
            ORDER BY
                CASE WHEN r.approval_status = 'approved' THEN 0 ELSE 1 END,
                CASE r.severity
                    WHEN 'Critical' THEN 1
                    WHEN 'Major' THEN 2
                    WHEN 'Moderate' THEN 3
                    WHEN 'Minor' THEN 4
                    ELSE 5
                END,
                r.id ASC
        """
        res = await session.execute(text(stmt), query_params)
        rule_rows = [dict(r) for r in res.mappings().all()]

    req_gene = payload.gene.strip().upper() if payload.gene and payload.gene.strip() else ""
    req_pheno = payload.phenotype.strip() if payload.phenotype and payload.phenotype.strip() else ""

    med_results = []
    for mres in med_resolution:
        token_set = mres["match_tokens"]
        cid_set = mres["canonical_ids"]
        matched_raw: list[dict] = []
        seen_rule_sig: set[tuple] = set()
        for rr in rule_rows:
            rcid = rr.get("canonical_drug_id")
            dn = str(rr.get("drug_name") or "").strip().lower()
            cn = str(rr.get("canonical_drug_name") or "").strip().lower()
            if (rcid is not None and int(rcid) in cid_set) or (dn in token_set) or (cn and cn in token_set):
                sig = (
                    str(rr.get("gene_symbol") or "").upper(),
                    str(rr.get("allele_or_phenotype") or "").strip().lower(),
                    str(rr.get("recommendation_key") or "").strip().upper(),
                    str(rr.get("approval_status") or "").strip().lower(),
                    str(rr.get("source_authority") or "").strip().lower(),
                )
                if sig in seen_rule_sig:
                    continue
                seen_rule_sig.add(sig)
                matched_raw.append(rr)

        # Compute available genes & phenotypes before filtering/sorting
        matched_genes: list[str] = []
        seen_genes: set[str] = set()
        for rr in matched_raw:
            gs = str(rr.get("gene_symbol") or "").upper()
            if gs and gs not in seen_genes:
                seen_genes.add(gs)
                matched_genes.append(gs)

        pheno_scope_rules = [
            rr for rr in matched_raw
            if not req_gene or str(rr.get("gene_symbol") or "").upper() == req_gene
        ]
        available_phenotypes = _extract_rule_phenotypes(pheno_scope_rules or matched_raw)

        # Rank rules: exact phenotype match > requested gene > approved > severity > actionable key
        scored_rules: list[tuple[tuple, dict, bool]] = []
        for rr in matched_raw:
            g_match = 0 if (req_gene and str(rr.get("gene_symbol") or "").upper() == req_gene) else 1
            p_bool = _phenotype_matches_rule(req_pheno, rr) if req_pheno else False
            p_match = 0 if (req_pheno and p_bool) else 1
            ap_rank = 0 if rr.get("approval_status") == "approved" else 1
            rk_rank = 0 if rr.get("recommendation_key") else 1
            sev_rank = -_severity_priority(rr.get("severity"))
            score = (p_match if req_pheno else 0, g_match if req_gene else 0, ap_rank, rk_rank, sev_rank, rr["id"])
            scored_rules.append((score, rr, p_bool))
        scored_rules.sort(key=lambda item: item[0])

        ordered_rules = [item[1] for item in scored_rules]
        exact_pheno_rules = [item[1] for item in scored_rules if item[2]]
        best = exact_pheno_rules[0] if (req_pheno and exact_pheno_rules) else (ordered_rules[0] if ordered_rules else None)

        highest_sev = None
        for rr in ordered_rules:
            if _severity_priority(rr.get("severity")) > _severity_priority(highest_sev):
                highest_sev = rr.get("severity")

        canon_name = mres["resolved_names"][0] if mres["resolved_names"] else (best.get("canonical_drug_name") if best else None)
        if not ordered_rules:
            screening_note = (
                "No curated pharmacogenomic guideline found in the active knowledge base for this medication. "
                "Absence of a curated association does not guarantee freedom from genetic effects."
            )
        elif req_pheno and not exact_pheno_rules:
            screening_note = (
                f"Found {len(ordered_rules)} curated association(s), but none specifically matched phenotype '{req_pheno}'. "
                "Review available curated phenotypes before applying a dose recommendation."
            )
        else:
            screening_note = None

        med_results.append({
            "input_name": mres["input_name"],
            "normalized_name": mres["normalized_name"],
            "canonical_name": canon_name,
            "canonical_drug_class": best.get("canonical_drug_class") if best else None,
            "atc_code": best.get("atc_code") if best else None,
            "resolved_via": mres["resolved_via"],
            "is_combination": mres["is_combination"],
            "components": mres["components"],
            "pgx_actionable": len(ordered_rules) > 0,
            "approved_rules_count": sum(1 for r in ordered_rules if r.get("approval_status") == "approved"),
            "draft_rules_count": sum(1 for r in ordered_rules if r.get("approval_status") != "approved"),
            "matched_genes": matched_genes,
            "available_phenotypes": available_phenotypes,
            "phenotype_matched": bool(req_pheno and exact_pheno_rules),
            "primary_gene": best.get("gene_symbol") if best else None,
            "primary_gene_full_name": best.get("gene_full_name") if best else None,
            "cpic_level": (best.get("cpic_level") or best.get("dpwg_level") or best.get("evidence_level")) if best else None,
            "evidence_level": best.get("evidence_level") if best else None,
            "fda_label": any(bool(r.get("fda_label")) for r in ordered_rules),
            "highest_severity": highest_sev,
            "recommendation_key": best.get("recommendation_key") if best else None,
            "recommendation_label": _rule_recommendation_display(best) if best else None,
            "approval_status": best.get("approval_status") if best else None,
            "source_authority": best.get("source_authority") if best else None,
            "source_version": best.get("source_version") if best else None,
            "screening_note": screening_note,
            "best_matching_rule": _serialize_screen_rule(best, bool(req_pheno and exact_pheno_rules)) if best else None,
            "rules": [_serialize_screen_rule(rr, p_bool) for _, rr, p_bool in scored_rules[:30]],
            "source": "postgresql",
        })

    if unscreened_global and resolved_global:
        screen_status = "partial_not_screened"
    elif unscreened_global:
        screen_status = "not_screened"
    else:
        screen_status = "complete"

    return {
        "source": "postgresql",
        "clinpgx_content_enabled": clinpgx_enabled,
        "screening_status": screen_status,
        "resolved_ingredients": resolved_global,
        "decomposed_combinations": decomposed_global,
        "unscreened_medications": unscreened_global,
        "medications": med_results,
    }


@router.get("/samples/{sample_code}/typed-genotypes")
async def get_sample_typed_genotypes(
    sample_code: str,
    limit: int = 100,
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    """Typed/quarantined genotype history for one sample (normalized layer).

    Reads unified sample_genotype_records (created by migration 024),
    containing accepted and quarantined calls and plus/minus records.
    Returns breakdowns plus a bounded row sample.
    """
    org_id = _claims_org_id(claims)
    limit = min(max(1, limit), 1000)
    sample = (
        await session.execute(
            text(
                """
                SELECT sample_code, source_format, genome_build, dosage_encoding,
                       dosage_counted_allele, strand_convention, convention_verified
                FROM public.samples
                WHERE sample_code = :scode AND organization_id = :org
                """
            ),
            {"scode": sample_code, "org": org_id},
        )
    ).mappings().first()
    if sample is None:
        raise HTTPException(status_code=404, detail="Sample not found for this organization.")

    async def _rows(sql: str, params: dict) -> list[dict]:
        result = await session.execute(text(sql), params)
        return [dict(row) for row in result.mappings().all()]

    has_records = bool(
        (await session.execute(text("SELECT to_regclass('public.sample_genotype_records')"))).scalar()
    )
    payload: dict[str, Any] = {
        "sample_code": sample_code,
        "sample": dict(sample),
        "typed_available": has_records,
        "typed_calls": {"total": 0, "encoding_breakdown": {}, "rows": []},
        "typed_plus_minus": {"total": 0, "class_breakdown": {}, "rows": []},
        "quarantine": {"calls": 0, "plus_minus": 0},
        "raw_counts": {"calls": 0, "plus_minus": 0},
    }
    params = {"scode": sample_code, "org": org_id, "lim": limit}

    if not has_records:
        return payload

    raw_counts = (
        await session.execute(
            text(
                """
                SELECT
                    count(*) FILTER (WHERE record_kind = 'call' AND status = 'accepted') AS calls,
                    count(*) FILTER (WHERE record_kind = 'plus_minus' AND status = 'accepted') AS plus_minus,
                    count(*) FILTER (WHERE record_kind = 'call' AND status = 'quarantined') AS q_calls,
                    count(*) FILTER (WHERE record_kind = 'plus_minus' AND status = 'quarantined') AS q_pm,
                    count(*) FILTER (WHERE record_kind = 'call') AS total_calls,
                    count(*) FILTER (WHERE record_kind = 'plus_minus') AS total_pm
                FROM public.sample_genotype_records
                WHERE sample_id = :scode
                """
            ),
            params,
        )
    ).mappings().first()
    if raw_counts:
        payload["raw_counts"] = {
            "calls": int(raw_counts["calls"]),
            "plus_minus": int(raw_counts["plus_minus"]),
        }
        payload["quarantine"] = {
            "calls": int(raw_counts["q_calls"]),
            "plus_minus": int(raw_counts["q_pm"]),
        }
        total_calls = int(raw_counts["total_calls"])
        total_pm = int(raw_counts["total_pm"])
    else:
        total_calls = 0
        total_pm = 0

    if total_calls > 0:
        breakdown_rows = await _rows(
            "SELECT genotype_encoding AS k, count(*) AS n FROM public.sample_genotype_records "
            "WHERE sample_id = :scode AND record_kind = 'call' GROUP BY 1 ORDER BY 2 DESC",
            params,
        )
        call_rows = await _rows(
            """
            SELECT id, marker_id AS variant_id, rsid, genotype_encoding, alt_dosage, raw_value AS genotype_raw
            FROM public.sample_genotype_records
            WHERE sample_id = :scode AND record_kind = 'call' ORDER BY id LIMIT :lim
            """,
            params,
        )
        payload["typed_calls"] = {
            "total": total_calls,
            "encoding_breakdown": {r["k"]: int(r["n"]) for r in breakdown_rows},
            "rows": call_rows,
        }
    if total_pm > 0:
        breakdown_rows = await _rows(
            "SELECT allele_class AS k, count(*) AS n FROM public.sample_genotype_records "
            "WHERE sample_id = :scode AND record_kind = 'plus_minus' GROUP BY 1 ORDER BY 2 DESC",
            params,
        )
        pm_rows = await _rows(
            """
            SELECT id, marker_id AS marker_name, raw_value AS alleles_raw, allele_class, allele_1, allele_2
            FROM public.sample_genotype_records
            WHERE sample_id = :scode AND record_kind = 'plus_minus' ORDER BY id LIMIT :lim
            """,
            params,
        )
        payload["typed_plus_minus"] = {
            "total": total_pm,
            "class_breakdown": {r["k"]: int(r["n"]) for r in breakdown_rows},
            "rows": pm_rows,
        }
    return payload


@router.get("/monographs")
async def get_pgx_monographs(
    q: str = "",
    gene: str = "",
    cpic_level: str = "",
    specialization: str = "",
    indication: str = "",
    evidence: str = "",
    guideline: str = "",
    page: int = 1,
    page_size: int = 25,
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select, func, or_
    from app.models import PgxDrugMonograph

    org_id = _claims_org_id(claims)
    org_cfg = await _load_org_pgx_settings_async(session, org_id)
    clinpgx_enabled = bool(org_cfg["clinpgx_content_enabled"])

    page = max(1, page)
    page_size = min(max(1, page_size), 100)
    offset = (page - 1) * page_size

    mono_table_total = (await session.execute(select(func.count()).select_from(PgxDrugMonograph))).scalar() or 0
    if mono_table_total == 0:
        clauses = ["COALESCE(r.approval_status, 'draft') <> 'superseded'"]
        if not clinpgx_enabled:
            clauses.append(
                "COALESCE(r.source_authority, '') NOT ILIKE '%ClinPGx%' "
                "AND COALESCE(r.source_authority, '') NOT ILIKE '%DPWG%' "
                "AND COALESCE(r.source, '') NOT ILIKE '%ClinPGx%' "
                "AND COALESCE(r.source, '') NOT ILIKE '%PharmGKB%'"
            )
        params: dict[str, object] = {}

        if q and q.strip():
            params["q"] = f"%{q.strip().lower()}%"
            clauses.append(
                "("
                "LOWER(r.drug_name) LIKE :q "
                "OR LOWER(COALESCE(r.drug_aliases, '')) LIKE :q "
                "OR LOWER(r.gene_symbol) LIKE :q "
                "OR LOWER(COALESCE(r.rationale, '')) LIKE :q "
                "OR LOWER(COALESCE(r.action, '')) LIKE :q "
                "OR LOWER(COALESCE(cd.canonical_name, '')) LIKE :q "
                "OR LOWER(COALESCE(cd.drug_class, '')) LIKE :q"
                ")"
            )
        if gene and gene.strip() and gene.upper() != "ALL":
            params["gene"] = gene.strip().upper()
            clauses.append("UPPER(r.gene_symbol) = :gene")
        if cpic_level and cpic_level.strip() and cpic_level.upper() != "ALL":
            level_term = cpic_level.strip().lower()
            if level_term.startswith("level "):
                level_term = level_term[6:].strip()
            params["cpic_level"] = f"%{level_term}%"
            clauses.append("LOWER(COALESCE(r.cpic_level, r.dpwg_level, r.evidence_level, '')) LIKE :cpic_level")
        if evidence and evidence.strip() and evidence.upper() != "ALL":
            params["evidence"] = f"%{evidence.strip().lower()}%"
            clauses.append("LOWER(COALESCE(r.evidence_level, r.cpic_level, r.dpwg_level, '')) LIKE :evidence")
        if guideline and guideline.strip() and guideline.upper() != "ALL":
            params["guideline"] = f"%{guideline.strip().lower()}%"
            clauses.append("LOWER(COALESCE(r.source_authority, r.source, '')) LIKE :guideline")
        if specialization and specialization.strip() and specialization.upper() != "ALL":
            specs = [s.strip().lower() for s in specialization.split(",") if s.strip() and s.strip().lower() != "all"]
            if specs:
                spec_ors = []
                for idx, sp in enumerate(specs):
                    key = f"spec_{idx}"
                    params[key] = f"%{sp}%"
                    spec_ors.append(
                        f"(LOWER(COALESCE(cd.drug_class, '')) LIKE :{key} "
                        f"OR LOWER(COALESCE(r.rationale, '')) LIKE :{key} "
                        f"OR LOWER(COALESCE(g.pharmacogene_class, '')) LIKE :{key})"
                    )
                clauses.append("(" + " OR ".join(spec_ors) + ")")
        if indication and indication.strip() and indication.upper() != "ALL":
            params["indication"] = f"%{indication.strip().lower()}%"
            clauses.append(
                "(LOWER(COALESCE(r.rationale, '')) LIKE :indication "
                "OR LOWER(COALESCE(r.action, '')) LIKE :indication "
                "OR LOWER(COALESCE(cd.drug_class, '')) LIKE :indication)"
            )

        where_sql = " AND ".join(clauses)
        base_from = (
            "FROM master_pgx_rules r "
            "LEFT JOIN master_genes g ON UPPER(g.symbol) = UPPER(r.gene_symbol) "
            "LEFT JOIN canonical_drugs cd ON cd.id = r.canonical_drug_id "
            f"WHERE {where_sql}"
        )
        total = (await session.execute(text(f"SELECT COUNT(*) {base_from}"), params)).scalar() or 0
        query_params = dict(params)
        query_params["limit"] = page_size
        query_params["offset"] = offset
        rows = (
            await session.execute(
                text(
                    "SELECT "
                    "r.id, r.gene_symbol, r.allele_or_phenotype, r.drug_name, r.drug_aliases, "
                    "r.severity, r.action, r.rationale, r.cpic_level, r.dpwg_level, "
                    "r.evidence_level, r.source, r.source_authority, r.source_version, "
                    "r.recommendation_key, r.approval_status, (COALESCE(r.fda_label_flag, 'none') <> 'none') AS fda_label, r.fda_label_flag, "
                    "r.rule_class, r.canonical_drug_id, "
                    "cd.canonical_name, cd.drug_class, cd.atc_code, "
                    "g.full_name AS gene_full_name, g.pharmacogene_class "
                    f"{base_from} "
                    "ORDER BY CASE WHEN r.approval_status = 'approved' THEN 0 ELSE 1 END, "
                    "r.drug_name ASC, r.gene_symbol ASC, r.id ASC "
                    "LIMIT :limit OFFSET :offset"
                ),
                query_params,
            )
        ).mappings().all()

        empty_reason_code = (
            "CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else "DATA_NOT_LOADED"
        ) if total == 0 else ("CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else None)
        empty_reason_text = get_reason_text(empty_reason_code) if empty_reason_code else None
        return {
            "source_mode": "master_pgx_rules",
            "clinpgx_content_enabled": clinpgx_enabled,
            "reason_code": empty_reason_code,
            "reason_text": empty_reason_text,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size if total > 0 else 1,
            "results": [
                {
                    "id": r["id"],
                    "drug_id": str(r["canonical_drug_id"] or r["id"]),
                    "drug_name": r["canonical_name"] or r["drug_name"],
                    "drug_class": r["drug_class"] or r["pharmacogene_class"] or r["rule_class"],
                    "primary_target": r["gene_full_name"] or r["gene_symbol"],
                    "target_gene": r["gene_symbol"],
                    "primary_cyp": r["gene_symbol"],
                    "transporter": None,
                    "pgx_gene": r["gene_symbol"],
                    "variant": r["allele_or_phenotype"],
                    "rsid": None,
                    "metabolizer_phenotype": r["recommendation_key"] or r["allele_or_phenotype"],
                    "mechanism_of_action": r["rationale"] or r["source"] or "",
                    "half_life": None,
                    "bioavailability": None,
                    "protein_value": None,
                    "vd_l_percent": None,
                    "clearance": None,
                    "route": None,
                    "renal_ex": None,
                    "therapeutic_range": None,
                    "common_adr": None,
                    "dose_adjustment": r["action"],
                    "cpic_level": r["cpic_level"] or (None if not clinpgx_enabled else r["dpwg_level"]) or r["evidence_level"],
                    "pharmgkb_id": None,
                    "approval_status": r["approval_status"],
                    "source_authority": r["source_authority"] or r["source"],
                    "source_version": r["source_version"],
                    "severity": r["severity"],
                    "recommendation_key": r["recommendation_key"],
                    "evidence_level": r["evidence_level"] or r["cpic_level"] or (None if not clinpgx_enabled else r["dpwg_level"]),
                    "fda_label_flag": r["fda_label_flag"],
                }
                for r in rows
            ],
        }

    stmt = select(PgxDrugMonograph)
    if not clinpgx_enabled:
        stmt = stmt.where(or_(PgxDrugMonograph.pharmgkb_id.is_(None), PgxDrugMonograph.pharmgkb_id == ""))
    if q and q.strip():
        term = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(PgxDrugMonograph.drug_name).like(term),
                func.lower(PgxDrugMonograph.drug_class).like(term),
                func.lower(PgxDrugMonograph.primary_target).like(term),
                func.lower(PgxDrugMonograph.mechanism_of_action).like(term),
            )
        )
    if gene and gene.strip() and gene.upper() != "ALL":
        stmt = stmt.where(
            or_(
                func.lower(PgxDrugMonograph.pgx_gene) == gene.strip().lower(),
                func.lower(PgxDrugMonograph.target_gene) == gene.strip().lower(),
            )
        )
    if cpic_level and cpic_level.strip() and cpic_level.upper() != "ALL":
        level_term = cpic_level.strip().lower()
        if level_term.startswith("level "):
            level_term = level_term[6:].strip()
        stmt = stmt.where(func.lower(PgxDrugMonograph.cpic_level).like(f"%{level_term}%"))

    if specialization and specialization.strip() and specialization.upper() != "ALL":
        specs = [s.strip().lower() for s in specialization.split(",") if s.strip() and s.strip().lower() != "all"]
        if specs:
            spec_filters = []
            for sp in specs:
                term_sp = f"%{sp}%"
                spec_filters.extend([
                    func.lower(PgxDrugMonograph.drug_class).like(term_sp),
                    func.lower(PgxDrugMonograph.mechanism_of_action).like(term_sp),
                    func.lower(PgxDrugMonograph.primary_target).like(term_sp),
                ])
            stmt = stmt.where(or_(*spec_filters))

    if indication and indication.strip() and indication.upper() != "ALL":
        ind_term = f"%{indication.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(PgxDrugMonograph.mechanism_of_action).like(ind_term),
                func.lower(PgxDrugMonograph.drug_class).like(ind_term),
                func.lower(PgxDrugMonograph.dose_adjustment).like(ind_term),
            )
        )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total_res = await session.execute(count_stmt)
    total = total_res.scalar() or 0

    stmt = stmt.order_by(PgxDrugMonograph.id.asc()).offset(offset).limit(page_size)
    result = await session.execute(stmt)
    rows = result.scalars().all()

    empty_reason_code = (
        "CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else "DATA_NOT_LOADED"
    ) if total == 0 else ("CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else None)
    empty_reason_text = get_reason_text(empty_reason_code) if empty_reason_code else None
    return {
        "source_mode": "pgx_drug_monographs",
        "clinpgx_content_enabled": clinpgx_enabled,
        "reason_code": empty_reason_code,
        "reason_text": empty_reason_text,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size if total > 0 else 1,
        "results": [
            {
                "id": r.id,
                "drug_id": r.drug_id,
                "drug_name": r.drug_name,
                "drug_class": r.drug_class,
                "primary_target": r.primary_target,
                "target_gene": r.target_gene,
                "primary_cyp": r.primary_cyp,
                "transporter": r.transporter,
                "pgx_gene": r.pgx_gene,
                "variant": r.variant,
                "rsid": r.rsid,
                "metabolizer_phenotype": r.metabolizer_phenotype,
                "mechanism_of_action": r.mechanism_of_action,
                "half_life": r.half_life,
                "bioavailability": r.bioavailability,
                "protein_value": r.protein_value,
                "vd_l_percent": r.vd_l_percent,
                "clearance": r.clearance,
                "route": r.route,
                "renal_ex": r.renal_ex,
                "therapeutic_range": r.therapeutic_range,
                "common_adr": r.common_adr,
                "dose_adjustment": r.dose_adjustment,
                "cpic_level": r.cpic_level,
                "pharmgkb_id": r.pharmgkb_id,
            }
            for r in rows
        ],
    }


class UniversalConfirmMappingRequest(BaseModel):
    request_id: str = Field(..., min_length=4, max_length=120)
    column_roles: dict[str, str]


async def _load_org_pgx_settings_async(session: AsyncSession, org_id: str) -> dict:
    row = (
        await session.execute(
            text(
                "SELECT id, COALESCE(report_rule_mode, 'approved_only') AS report_rule_mode, "
                "COALESCE(ai_fallback_enabled, FALSE) AS ai_fallback_enabled, "
                "COALESCE(ai_free_recall_enabled, FALSE) AS ai_free_recall_enabled, "
                "COALESCE(clinpgx_content_enabled, TRUE) AS clinpgx_content_enabled, "
                "COALESCE(ai_max_items_per_report, 25) AS ai_max_items_per_report, "
                "COALESCE(ai_enabled, FALSE) AS ai_enabled, "
                "COALESCE(ai_input_resolution_enabled, FALSE) AS ai_input_resolution_enabled "
                "FROM organizations WHERE id = :oid LIMIT 1"
            ),
            {"oid": org_id},
        )
    ).mappings().first()
    if not row:
        return {
            "id": org_id,
            "report_rule_mode": "approved_only",
            "ai_fallback_enabled": False,
            "ai_free_recall_enabled": False,
            "clinpgx_content_enabled": True,
            "ai_max_items_per_report": 25,
            "ai_enabled": False,
            "ai_input_resolution_enabled": False,
        }
    return dict(row)


def _validate_universal_filename(filename: str) -> str:
    safe_name, _ext = _validate_genotype_filename(filename)
    return safe_name


def _resolve_confirmed_mapping_sync(conn, *, org_id: str, request_id: Optional[str]) -> tuple[Optional[dict], Optional[int]]:
    if not request_id or not request_id.strip():
        return None, None
    row = conn.execute(
        text(
            "SELECT id, confirmed_mapping, confirmed_at FROM pgx_file_mappings "
            "WHERE organization_id = :oid AND request_id = :rid LIMIT 1"
        ),
        {"oid": org_id, "rid": request_id.strip()},
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Column mapping '{request_id}' not found.")
    cmap = row["confirmed_mapping"]
    if isinstance(cmap, str):
        cmap = json.loads(cmap)
    if not row["confirmed_at"] or not (isinstance(cmap, dict) and cmap.get("confirmed") is True):
        raise HTTPException(status_code=409, detail="Column mapping has not been confirmed by a user yet.")
    return cmap, int(row["id"])


@router.get("/org-capabilities")
async def get_pgx_org_capabilities(
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = _claims_org_id(claims)
    org_cfg = await _load_org_pgx_settings_async(session, org_id)
    rel = await get_active_release_async(session)
    return {
        "organization_id": org_id,
        "report_rule_mode": org_cfg["report_rule_mode"],
        "ai_fallback_enabled": bool(org_cfg["ai_fallback_enabled"]),
        "ai_free_recall_enabled": bool(org_cfg["ai_free_recall_enabled"]),
        "clinpgx_content_enabled": bool(org_cfg["clinpgx_content_enabled"]),
        "ai_max_items_per_report": int(org_cfg["ai_max_items_per_report"]),
        "ai_disclosure_summary": (
            "If enabled and consented, ONLY gene symbol, diplotype/phenotype, drug name, and public database citations "
            "are sent to Gemini for 'Evidence only' drugs. Never patient name, MRN, DOB, filename, or rsIDs."
        ),
        "clinpgx_disabled_notice": (
            None
            if org_cfg["clinpgx_content_enabled"]
            else "ClinPGx-derived content disabled by organization policy; DPWG and ClinPGx annotations will be excluded."
        ),
        "active_release": {
            "id": rel["id"] if rel else None,
            "release_code": rel.get("release_code") if rel else None,
            "clinical_validation_status": rel.get("clinical_validation_status") if rel else "unvalidated_provisional",
            "is_validated": bool(rel and str(rel.get("clinical_validation_status") or "").lower() == "validated"),
        },
    }


@router.post("/universal/preview")
async def universal_preview_upload(
    file: UploadFile = File(...),
    companion_file: Optional[UploadFile] = File(None),
    companion_map_file: Optional[UploadFile] = File(None),
    dosage_counted_allele: Optional[str] = Form(None),
    genome_build: Optional[str] = Form(None),
    strand: Optional[str] = Form(None),
    vcf_sample: Optional[str] = Form(None),
    mapping_request_id: Optional[str] = Form(None),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    from app.services.pgx_coverage_service import (
        compute_sample_coverage,
        load_coverage_catalog_sync,
        propose_and_store_ai_column_mapping_sync,
        propose_columns_with_gemini_sync,
    )
    from app.services.universal_parser import (
        ALLOWED_AI_COLUMN_ROLES,
        ColumnMappingRequiredError,
        EncodingUnknownError,
        GenomeBuildAmbiguousError,
        MultiSampleSelectionRequiredError,
        UniversalParseError,
        convert_genotype_upload,
        load_variant_catalog_sync,
    )

    org_id = _claims_org_id(claims)
    uid = int(claims["sub"]) if str(claims.get("sub") or "").isdigit() else None
    user_row = None
    current_count = 0
    analysis_limit = REPORT_LIMIT
    if uid is not None:
        user_row = (
            await session.execute(
                text("SELECT id, role, analysis_count, analysis_limit, is_active FROM users WHERE id = :uid LIMIT 1"),
                {"uid": uid},
            )
        ).mappings().first()
        if user_row:
            if user_row.get("is_active") is False:
                raise HTTPException(status_code=403, detail="This account is deactivated.")
            current_count = int(user_row.get("analysis_count") or 0)
            analysis_limit = int(user_row.get("analysis_limit") or REPORT_LIMIT)
            user_role = user_row.get("role") or "user"
            if user_role != "admin" and current_count >= analysis_limit:
                raise _quota_reached_exception(current_count, analysis_limit)

    safe_name = _validate_universal_filename(file.filename or "upload.csv")
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail={"error_code": "EMPTY_FILE", "detail": "Uploaded genotype file is empty."})
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail={"error_code": "FILE_TOO_LARGE", "detail": "File too large (max 50 MB)."})

    comp_bytes = await companion_file.read() if companion_file is not None else None
    comp_name = (companion_file.filename or "companion.csv") if companion_file is not None else ""
    map_bytes = await companion_map_file.read() if companion_map_file is not None else None
    org_cfg = await _load_org_pgx_settings_async(session, org_id)

    def _run_preview(sc):
        vidx = load_variant_catalog_sync(sc)
        cmap, map_id = _resolve_confirmed_mapping_sync(sc, org_id=org_id, request_id=mapping_request_id)
        effective_counted = (
            None
            if dosage_counted_allele in (None, "", "unspecified", "unknown")
            else dosage_counted_allele
        )
        effective_build = (
            genome_build.strip()
            if genome_build and genome_build.strip()
            else "GRCh38"
        )
        if effective_build.lower() in ("grch37", "37", "hg19"):
            raise GenomeBuildAmbiguousError(
                "GRCh37 (hg19) is not supported in Gene-to-Drug; only GRCh38 (hg38) is supported.",
                details={
                    "genome_build": effective_build,
                    "accepted": ["GRCh38"],
                    "action": "Upload a GRCh38 (hg38) file.",
                },
            )
        try:
            conversions = convert_genotype_upload(
                raw_bytes,
                vidx,
                filename=safe_name,
                confirmed_mapping=cmap,
                dosage_counted_allele=effective_counted,
                companion_bytes=comp_bytes,
                companion_filename=comp_name,
                companion_map_bytes=map_bytes,
                sample_selector=vcf_sample,
                multi_sample_mode="ask",
                mapping_id=map_id,
                genome_build_override=effective_build,
                strand_override=strand,
            )
        except ColumnMappingRequiredError as map_exc:
            ai_fn = None
            ai_allowed = bool(org_cfg.get("ai_enabled") and org_cfg.get("ai_input_resolution_enabled"))
            if ai_allowed:
                def _propose_cols(masked_payload):
                    return propose_columns_with_gemini_sync(masked_payload)
                ai_fn = _propose_cols
            proposal = propose_and_store_ai_column_mapping_sync(
                sc,
                organization_id=org_id,
                user_id=uid,
                raw_bytes=raw_bytes,
                headers=map_exc.headers,
                sample_rows=map_exc.masked_rows,
                ai_mapper_fn=ai_fn,
                ai_enabled=ai_allowed,
            )
            return {
                "status": "mapping_required",
                "mapping_id": proposal["mapping_id"],
                "request_id": proposal["request_id"],
                "confirmed": False,
                "provider": proposal["provider"],
                "model_id": proposal["model_id"],
                "headers": map_exc.headers,
                "shape_rows": proposal["outbound_masked_payload"].get("rows", []),
                "allowed_roles": sorted(ALLOWED_AI_COLUMN_ROLES),
                "proposed_columns": proposal["proposed_mapping"]["columns"],
                "detail": str(map_exc),
            }
        cov_cat = load_coverage_catalog_sync(sc)
        conv = conversions[0]
        cov = compute_sample_coverage(conv, cov_cat)
        upload_summary = _build_upload_summary(conv, cov)
        return {
            "status": "coverage_ready",
            "source_filename": safe_name,
            "mapping_request_id": mapping_request_id,
            "conversion": conv.to_audit_dict(),
            "coverage": cov,
            "upload_summary": upload_summary,
            **upload_summary,
            "low_coverage": conv.match_rate < 0.50,
            "encoding_declared_unverified": not conv.convention_verified,
            "warnings": list(conv.warnings),
        }

    try:
        out = await session.run_sync(_run_preview)
        await session.commit()
        return out
    except EncodingUnknownError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": exc.error_code,
                "detail": str(exc),
                "needs_encoding_declaration": True,
                "instructions": "Declare whether 0/1/2 counts the alternate allele ('alt') or reference allele ('ref'), or upload a companion letters file.",
            },
        ) from exc
    except GenomeBuildAmbiguousError as exc:
        raise HTTPException(
            status_code=422,
            detail={"error_code": exc.error_code, "detail": str(exc), "needs_build_or_strand": True},
        ) from exc
    except MultiSampleSelectionRequiredError as exc:
        raise HTTPException(
            status_code=422,
            detail={"error_code": exc.error_code, "detail": str(exc), "samples": exc.samples},
        ) from exc
    except UniversalParseError as exc:
        raise HTTPException(status_code=422, detail={"error_code": exc.error_code, "detail": str(exc)}) from exc


@router.post("/universal/confirm-mapping")
async def universal_confirm_mapping(
    body: UniversalConfirmMappingRequest,
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    from app.services.pgx_coverage_service import confirm_file_mapping_sync
    from app.services.universal_parser import InvalidMappingError

    org_id = _claims_org_id(claims)
    uid = int(claims["sub"]) if str(claims.get("sub") or "").isdigit() else 0
    try:
        res = await session.run_sync(
            lambda sc: confirm_file_mapping_sync(
                sc,
                organization_id=org_id,
                request_id=body.request_id,
                confirmed_by_user_id=uid,
                column_roles=body.column_roles,
            )
        )
        await session.commit()
        return {"status": "confirmed", **res}
    except InvalidMappingError as exc:
        raise HTTPException(status_code=422, detail={"error_code": "INVALID_MAPPING", "detail": str(exc)}) from exc


@router.post("/universal/generate-report", status_code=status.HTTP_201_CREATED)
async def universal_generate_report(
    file: UploadFile = File(...),
    companion_file: Optional[UploadFile] = File(None),
    companion_map_file: Optional[UploadFile] = File(None),
    dosage_counted_allele: Optional[str] = Form(None),
    genome_build: Optional[str] = Form(None),
    strand: Optional[str] = Form(None),
    vcf_sample: Optional[str] = Form(None),
    mapping_request_id: Optional[str] = Form(None),
    clinical_patient_id: Optional[str] = Form(None),
    patient_name: Optional[str] = Form(None),
    patient_mrn: Optional[str] = Form(None),
    patient_dob: Optional[str] = Form(None),
    patient_age: Optional[str] = Form(None),
    patient_age_unit: Optional[str] = Form("years"),
    patient_sex: Optional[str] = Form(None),
    physician: Optional[str] = Form(None),
    specimen_type: Optional[str] = Form(None),
    indication: Optional[str] = Form(None),
    egfr: Optional[str] = Form(None),
    hepatic_status: Optional[str] = Form(None),
    smoking_status: Optional[str] = Form(None),
    ancestry: Optional[str] = Form(None),
    report_date: Optional[str] = Form(None),
    medications: Optional[str] = Form(None),
    medications_json: Optional[str] = Form(None),
    ai_fallback_consent: bool = Form(False),
    include_unreviewed_drafts: bool = Form(False),
    complementary_keys_policy: bool = Form(False),
    specificity_precedence_policy: bool = Form(False),
    unverified_encoding_policy: str = Form("declared_with_warning"),
    external_assays_json: Optional[str] = Form(None),
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    from pydantic import ValidationError
    from app.schemas import ActiveMedicationItemDTO, PatientClinicalContextDTO, _convert_age_to_years
    from app.services.pgx_ai_fallback_service import generate_ai_fallback_for_report_sync
    from app.services.pgx_coverage_service import persist_converted_sample_sync
    from app.services.pgx_report_engine import (
        evaluate_sample_pgx,
        load_phase2_reference_catalog_sync,
        persist_evaluation_and_report_sync,
    )
    from app.services.pgx_report_validator import ReportConsistencyError
    from app.services.universal_parser import (
        ColumnMappingRequiredError,
        EncodingUnknownError,
        GenomeBuildAmbiguousError,
        MultiSampleSelectionRequiredError,
        UniversalParseError,
        convert_genotype_upload,
        load_variant_catalog_sync,
    )

    org_id = _claims_org_id(claims)
    uid = int(claims["sub"]) if str(claims.get("sub") or "").isdigit() else None
    user_row = None
    current_count = 0
    analysis_limit = REPORT_LIMIT
    if uid is not None:
        user_row = (
            await session.execute(
                text("SELECT id, role, analysis_count, analysis_limit, is_active FROM users WHERE id = :uid LIMIT 1"),
                {"uid": uid},
            )
        ).mappings().first()
        if user_row:
            if user_row.get("is_active") is False:
                raise HTTPException(status_code=403, detail="This account is deactivated.")
            current_count = int(user_row.get("analysis_count") or 0)
            analysis_limit = int(user_row.get("analysis_limit") or REPORT_LIMIT)
            user_role = user_row.get("role") or "user"
            if user_role != "admin" and current_count >= analysis_limit:
                raise _quota_reached_exception(current_count, analysis_limit)

    # Phase 5: preview of unreviewed drafts is developer/admin only.
    _requester_role = str(
        (user_row.get("role") if user_row else None) or claims.get("role") or "user"
    ).strip().lower()
    if include_unreviewed_drafts and _requester_role not in ("admin", "developer"):
        raise HTTPException(
            status_code=403,
            detail={
                "error_code": "PREVIEW_REQUIRES_ADMIN",
                "detail": "include_unreviewed_drafts is restricted to developer/admin accounts.",
            },
        )
    if str(unverified_encoding_policy or "").strip().lower() not in (
        "declared_with_warning",
        "provisional_only",
    ):
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "INVALID_ENCODING_POLICY",
                "detail": "unverified_encoding_policy must be declared_with_warning or provisional_only.",
            },
        )

    safe_name = _validate_universal_filename(file.filename or "upload.csv")
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail={"error_code": "EMPTY_FILE", "detail": "Uploaded genotype file is empty."})
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail={"error_code": "FILE_TOO_LARGE", "detail": "File too large (max 50 MB)."})

    comp_bytes = await companion_file.read() if companion_file is not None else None
    comp_name = (companion_file.filename or "companion.csv") if companion_file is not None else ""
    map_bytes = await companion_map_file.read() if companion_map_file is not None else None
    org_cfg = await _load_org_pgx_settings_async(session, org_id)

    med_list: list[Any] = []
    if medications_json and medications_json.strip():
        try:
            raw_mj = json.loads(medications_json)
            if not isinstance(raw_mj, list):
                raise ValueError("medications_json must be a JSON array")
            for item in raw_mj:
                dto_m = ActiveMedicationItemDTO.model_validate(item if isinstance(item, dict) else {"drug_name": str(item)})
                med_list.append(dto_m.model_dump())
        except (ValueError, ValidationError) as exc:
            raise HTTPException(status_code=422, detail={"error_code": "INVALID_MEDICATIONS", "detail": str(exc)}) from exc
    if medications and medications.strip():
        med_list.extend(
            {"drug_name": m.strip(), "is_prn": False}
            for m in re.split(r"[\n,;]+", medications)
            if m.strip()
        )

    age_val: Optional[float] = None
    age_years: Optional[int] = None
    if patient_age and patient_age.strip():
        parsed_age = parse_locale_decimal(patient_age.strip())
        if parsed_age is None:
            raise HTTPException(status_code=422, detail={"error_code": "INVALID_AGE", "detail": "Patient age must be numeric."})
        age_val = parsed_age
        age_unit = (patient_age_unit or "years").strip().lower()
        try:
            age_years = _convert_age_to_years(age_val, age_unit)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"error_code": "INVALID_AGE", "detail": str(exc)}) from exc
    else:
        age_unit = (patient_age_unit or "years").strip().lower()
    egfr_val: Optional[float] = None
    if egfr and egfr.strip():
        egfr_val = parse_locale_decimal(egfr.strip())
        if egfr_val is None:
            raise HTTPException(status_code=422, detail={"error_code": "INVALID_EGFR", "detail": "eGFR must be numeric."})

    try:
        pt_dto = PatientClinicalContextDTO(
            name=(patient_name or "").strip() or None,
            mrn=(patient_mrn or "").strip() or None,
            dob=(patient_dob or "").strip() or None,
            age_years=age_years,
            age_value=age_val,
            age_unit=age_unit,
            sex=(patient_sex or "").strip() or None,
            physician=(physician or "").strip() or None,
            specimen_type=(specimen_type or "").strip() or None,
            indication=(indication or "").strip() or None,
            egfr=egfr_val,
            hepatic_status=(hepatic_status or "").strip() or None,
            smoking_status=(smoking_status or "").strip() or None,
            ancestry=(ancestry or "").strip() or None,
            report_date=(report_date or "").strip() or None,
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail={"error_code": "INVALID_CLINICAL_CONTEXT", "detail": str(exc)}) from exc

    patient_fields = {k: v for k, v in pt_dto.model_dump().items() if v is not None}

    # DB-backed patient context: when a registered clinical patient is linked,
    # fill any blank form fields from clinical_patients (org-scoped) and, if no
    # medication list was supplied on the form, from the active rows of
    # clinical_medication_list. Form values always win over DB values.
    if clinical_patient_id:
        prow = (
            await session.execute(
                text(
                    "SELECT name, mrn, gender, sex_at_birth, attending_physician, "
                    "specimen_type, ancestry, indication, egfr_value, hepatic_status, "
                    "smoking_status, date_of_birth_date, age_value, age_unit "
                    "FROM clinical_patients WHERE id = :pid AND organization_id = :oid LIMIT 1"
                ),
                {"pid": clinical_patient_id, "oid": org_id},
            )
        ).mappings().first()
        if not prow:
            raise HTTPException(status_code=404, detail="Linked clinical patient not found.")
        _sex_raw = str(prow.get("sex_at_birth") or prow.get("gender") or "").strip()
        _sex_norm = (
            "Male" if _sex_raw.lower().startswith("m")
            else "Female" if _sex_raw.lower().startswith("f")
            else "Other" if _sex_raw else None
        )
        _defaults = {
            "name": prow.get("name"),
            "mrn": prow.get("mrn"),
            "dob": prow["date_of_birth_date"].isoformat() if prow.get("date_of_birth_date") else None,
            "sex": _sex_norm,
            "physician": prow.get("attending_physician"),
            "specimen_type": prow.get("specimen_type"),
            "ancestry": prow.get("ancestry"),
            "indication": prow.get("indication"),
            "egfr": float(prow["egfr_value"]) if prow.get("egfr_value") is not None else None,
            "hepatic_status": prow.get("hepatic_status"),
            "smoking_status": prow.get("smoking_status"),
            "age_value": float(prow["age_value"]) if prow.get("age_value") is not None else None,
            "age_unit": prow.get("age_unit"),
        }
        for _k, _v in _defaults.items():
            if _k not in patient_fields and _v not in (None, ""):
                patient_fields[_k] = _v

        if not med_list:
            med_rows = (
                await session.execute(
                    text(
                        "SELECT drug_name, dose, frequency, route, indication, is_prn "
                        "FROM clinical_medication_list "
                        "WHERE patient_id = :pid AND organization_id = :oid "
                        "AND COALESCE(is_active, TRUE) = TRUE ORDER BY drug_name"
                    ),
                    {"pid": clinical_patient_id, "oid": org_id},
                )
            ).mappings().all()
            for mr in med_rows:
                if mr.get("drug_name"):
                    med_list.append(
                        {
                            "drug_name": str(mr["drug_name"]).strip(),
                            "dose": str(mr["dose"]).strip() if mr.get("dose") else None,
                            "frequency": str(mr["frequency"]).strip() if mr.get("frequency") else None,
                            "route": str(mr["route"]).strip() if mr.get("route") else None,
                            "indication": str(mr["indication"]).strip() if mr.get("indication") else None,
                            "is_prn": bool(mr.get("is_prn")),
                        }
                    )

    def _run_generate(sc):
        vidx = load_variant_catalog_sync(sc)
        cmap, map_id = _resolve_confirmed_mapping_sync(sc, org_id=org_id, request_id=mapping_request_id)
        effective_counted = (
            None
            if dosage_counted_allele in (None, "", "unspecified", "unknown")
            else dosage_counted_allele
        )
        conversions = convert_genotype_upload(
            raw_bytes,
            vidx,
            filename=safe_name,
            confirmed_mapping=cmap,
            dosage_counted_allele=effective_counted,
            companion_bytes=comp_bytes,
            companion_filename=comp_name,
            companion_map_bytes=map_bytes,
            sample_selector=vcf_sample,
            multi_sample_mode="ask",
            mapping_id=map_id,
            genome_build_override=(
                genome_build.strip()
                if genome_build and genome_build.strip()
                else "GRCh38"
            ),
            strand_override=strand,
        )
        conv = conversions[0]
        if genome_build and str(genome_build).strip().lower() in ("grch37", "37", "hg19"):
            raise GenomeBuildAmbiguousError(
                "GRCh37 (hg19) is not supported in Gene-to-Drug; only GRCh38 (hg38) is supported.",
                details={
                    "genome_build": str(genome_build).strip(),
                    "accepted": ["GRCh38"],
                    "action": "Upload a GRCh38 (hg38) file.",
                },
            )
        if conv.genome_build != "GRCh38":
            raise GenomeBuildAmbiguousError(
                "Only GRCh38 (hg38) files are supported for Gene-to-Drug reports "
                f"(detected: {conv.genome_build or 'unknown'}).",
                details={
                    "genome_build": conv.genome_build,
                    "accepted": ["GRCh38"],
                    "action": "Upload a GRCh38 (hg38) file and try again.",
                },
            )
        persisted_conv = persist_converted_sample_sync(
            sc,
            organization_id=org_id,
            uploaded_by_user_id=uid,
            patient_id=clinical_patient_id or None,
            filename=safe_name,
            conversion=conv,
        )
        catalog = load_phase2_reference_catalog_sync(
            sc,
            rule_mode=org_cfg["report_rule_mode"],
            clinpgx_content_enabled=bool(org_cfg["clinpgx_content_enabled"]),
            organization_id=org_id,
            use_cache=False,
            include_unreviewed_drafts=bool(include_unreviewed_drafts),
            complementary_keys_policy=bool(complementary_keys_policy),
            specificity_precedence_policy=bool(specificity_precedence_policy),
        )
        _ext_assays = None
        if external_assays_json and str(external_assays_json).strip():
            try:
                _parsed_ea = json.loads(external_assays_json)
                if isinstance(_parsed_ea, dict):
                    _ext_assays = _parsed_ea
            except (TypeError, ValueError):
                _ext_assays = None
        payload = evaluate_sample_pgx(
            conv,
            catalog,
            medications=med_list,
            patient_fields=patient_fields,
            include_unreviewed_drafts=bool(include_unreviewed_drafts),
            unverified_encoding_policy=str(unverified_encoding_policy or "declared_with_warning"),
            complementary_keys_policy=bool(complementary_keys_policy),
            specificity_precedence_policy=bool(specificity_precedence_policy),
            external_assays=_ext_assays,
        )
        # Round 6 Part A: backfill sample_variant_calls row ids into the
        # stored trace (same run, before the report payload is persisted).
        from app.services.pgx_source_trace import backfill_variant_call_ids

        backfill_variant_call_ids(payload, sc, persisted_conv["db_sample_id"])
        forbidden_tokens = [
            tok
            for tok in (
                patient_fields.get("name"),
                patient_fields.get("mrn"),
                patient_fields.get("dob"),
                safe_name,
            )
            if tok and len(str(tok).strip()) >= 3
        ]
        effective_consent = bool(ai_fallback_consent and org_cfg["ai_fallback_enabled"])
        persisted = persist_evaluation_and_report_sync(
            sc,
            organization_id=org_id,
            report_payload=payload,
            patient_id=clinical_patient_id or None,
            created_by=str(claims.get("email") or uid or ""),
            source_filename=safe_name,
            source_bytes=raw_bytes,
        )
        generate_ai_fallback_for_report_sync(
            sc,
            organization_id=org_id,
            report_payload=payload,
            consent_given=effective_consent,
            forbidden_phi_tokens=forbidden_tokens,
        )
        # Round 6 Part A: reflect any AI attach in the stored trace before
        # the final payload UPDATE below persists it.
        from app.services.pgx_source_trace import apply_ai_to_source_trace

        apply_ai_to_source_trace(payload, sc)
        _enc_key = (get_settings().PGX_INPUT_ENCRYPTION_KEY or "").strip()
        _enc_payload = None
        if _enc_key and _enc_key != "generate-a-fernet-key-and-keep-it-secret":
            from app.services.crypto_service import encrypt_bytes as _encrypt_bytes

            _enc_payload = _encrypt_bytes(json.dumps(payload).encode("utf-8"))
        sc.execute(
            text(
                "UPDATE clinical_reports SET payload = CAST(:p AS jsonb), ai_fallback_consent = :cons, "
                "report_payload_encrypted = COALESCE(:enc, report_payload_encrypted) "
                "WHERE id = :rid AND organization_id = :oid AND status = 'Draft'"
            ),
            {"p": json.dumps(payload), "cons": effective_consent, "enc": _enc_payload, "rid": persisted["report_id"], "oid": org_id},
        )
        return {
            "report_id": persisted["report_id"],
            "evaluation_id": persisted["evaluation_id"],
            "status": "Draft",
            "content_sha256": payload["content_sha256"],
            "payload": payload,
        }

    try:
        result = await session.run_sync(_run_generate)
        if uid is not None and user_row:
            inc_res = await session.execute(
                text(
                    "UPDATE users SET analysis_count = analysis_count + 1 "
                    "WHERE id = :uid AND (role = 'admin' OR analysis_count < analysis_limit) "
                    "RETURNING analysis_count"
                ),
                {"uid": uid},
            )
            if not inc_res.mappings().first():
                await session.rollback()
                raise _quota_reached_exception(current_count, analysis_limit)
        await session.commit()
        return result
    except ReportConsistencyError as exc:
        raise HTTPException(status_code=500, detail={"error_code": "REPORT_CONSISTENCY_ERROR", "detail": str(exc)}) from exc
    except (EncodingUnknownError, GenomeBuildAmbiguousError, MultiSampleSelectionRequiredError, ColumnMappingRequiredError, UniversalParseError) as exc:
        detail_payload = {"error_code": exc.error_code, "detail": str(exc), **exc.details}
        if isinstance(exc, GenomeBuildAmbiguousError):
            detail_payload.setdefault(
                "action",
                "Upload a GRCh38 (hg38) file and try again.",
            )
        raise HTTPException(status_code=422, detail=detail_payload) from exc
    except ValueError as exc:
        if "genome_build must be declared" in str(exc):
            raise HTTPException(
                status_code=422,
                detail={
                    "error_code": "BUILD_AMBIGUOUS",
                    "detail": "Only GRCh38 (hg38) is supported for Gene-to-Drug reports.",
                    "accepted": ["GRCh38"],
                    "action": "Upload a GRCh38 (hg38) file and try again.",
                },
            ) from exc
        raise


@router.get("/lab-config")
async def get_clinical_lab_config(
    claims: dict = Depends(require_module("gene_to_drug")),
    session: AsyncSession = Depends(get_db),
):
    org_id = _claims_org_id(claims)
    row = (
        await session.execute(
            text(
                "SELECT organization_id, laboratory_name, accreditation_line, "
                "medical_director_name, medical_director_credentials, signature_label "
                "FROM clinical_lab_config WHERE organization_id = :oid LIMIT 1"
            ),
            {"oid": org_id},
        )
    ).mappings().first()
    return dict(row) if row else {
        "organization_id": org_id,
        "laboratory_name": None,
        "accreditation_line": None,
        "medical_director_name": None,
        "medical_director_credentials": None,
        "signature_label": None,
    }


@router.put("/lab-config")
async def upsert_clinical_lab_config(
    body: dict,
    claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    from app.schemas import ClinicalLabConfigDTO

    dto = ClinicalLabConfigDTO.model_validate(body or {})
    org_id = _claims_org_id(claims)
    await session.execute(
        text(
            """
            INSERT INTO clinical_lab_config (
                organization_id, laboratory_name, accreditation_line,
                medical_director_name, medical_director_credentials, signature_label, updated_at
            )
            VALUES (:oid, :lname, :acc, :mdname, :mdcred, :sig, NOW())
            ON CONFLICT (organization_id) DO UPDATE
            SET laboratory_name = EXCLUDED.laboratory_name,
                accreditation_line = EXCLUDED.accreditation_line,
                medical_director_name = EXCLUDED.medical_director_name,
                medical_director_credentials = EXCLUDED.medical_director_credentials,
                signature_label = EXCLUDED.signature_label,
                updated_at = NOW()
            """
        ),
        {
            "oid": org_id,
            "lname": dto.laboratory_name,
            "acc": dto.accreditation_line,
            "mdname": dto.medical_director_name,
            "mdcred": dto.medical_director_credentials,
            "sig": dto.signature_label,
        },
    )
    await session.commit()
    return {"status": "saved", "organization_id": org_id, **dto.model_dump()}


_ALLOWED_CATALOG_KEYS = frozenset({
    "clinical_specializations",
    "evidence_levels",
    "guideline_organizations",
    "known_drug_gene_lookup",
    "allowed_alleles_by_gene",
    "metabolizer_phenotypes",
    "drug_to_gene_presets",
    "translational_default_dossier",
    "translational_modules_metadata",
    "translational_specialties",
    "translational_action_guide_items",
    "untested_high_impact_genes",
})

_ALLOWED_ASSET_KEYS = frozenset({
    "report-reference-page-1.jpg",
    "report-reference-page-2.jpg",
})


@router.get("/catalog-metadata")
async def get_catalog_metadata(
    keys: Optional[str] = Query(default=None, description="Comma-separated metadata keys"),
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    await set_session_org_id(session, _claims_org_id(claims))
    requested = [k.strip() for k in (keys or "").split(",") if k.strip()]
    if requested:
        invalid = [k for k in requested if k not in _ALLOWED_CATALOG_KEYS]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Unknown catalog metadata keys: {invalid}")
        target_keys = requested
    else:
        target_keys = sorted(_ALLOWED_CATALOG_KEYS)
    rows = (
        await session.execute(
            text("SELECT key, payload FROM public.pgx_catalog_metadata WHERE key = ANY(:keys)"),
            {"keys": target_keys},
        )
    ).mappings().all()
    found = {r["key"]: r["payload"] for r in rows}
    missing = [k for k in target_keys if k not in found]
    if missing:
        raise HTTPException(
            status_code=503,
            detail=f"Required catalog metadata missing from database: {missing}. Run the data importer.",
        )
    return found


@router.get("/reference-assets/{asset_key}")
async def get_reference_asset(
    asset_key: str,
    claims: dict = Depends(require_module("gene_to_drug", "drug_to_gene", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    from fastapi.responses import Response

    if asset_key not in _ALLOWED_ASSET_KEYS:
        raise HTTPException(status_code=404, detail="Reference asset not found")
    await set_session_org_id(session, _claims_org_id(claims))
    row = (
        await session.execute(
            text("SELECT content_type, content FROM public.pgx_reference_assets WHERE asset_key = :k"),
            {"k": asset_key},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Reference asset not loaded in database")
    return Response(content=bytes(row["content"]), media_type=str(row["content_type"]))

