"""
Pharmacogenomics (PGx) star-allele report endpoints.

  POST /api/pgx/analyze    multipart/form-data, field name "file" -- upload a
                            raw genotype export (any of the 3 supported
                            formats; auto-detected). Returns the full
                            diplotype/phenotype/summary-grid analysis.
  GET  /api/pgx/reference   the built-in gene/SNP/drug panel, for a
                            "what does this tool check?" info panel.

This endpoint is intentionally stateless: the uploaded file is parsed and
analyzed in memory and never written to disk or persisted to the database.
Only the (already-existing) `pgx_annotations` literature table is read, to
surface supplementary evidence for whichever variants were detected.
"""
import logging
import re

from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas import (
    PgxAnalysisResponse, PgxDetectedVariant, PgxGeneResult, PgxLiteratureHit,
    PgxPhenoconversionAlert, PgxRecommendationNote, PgxRecommendationRow,
)
from app.services import pgx_engine_service
from app.services.pgx_parser_service import GenomeFileParseError, parse_genome_file
from app.services.pgx_reference_data import (
    EVIDENCE_LEVELS, GENE_META, RECOMMENDATION_TYPES, SNP_PANEL,
)
from app.security import require_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/pgx", tags=["pgx"])

MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB -- raw 23andMe-style exports can run 15-30 MB
ALLOWED_EXTENSIONS = {".txt", ".csv", ".tsv"}
MAX_MEDICATIONS = 50
MAX_MEDICATION_NAME_LENGTH = 200
REPORT_LIMIT = 5


def _parse_current_medications(raw: str) -> list[str]:
    """Splits a free-text textarea value (one medication per line, or
    comma-separated) into a clean, bounded list. Never raises - malformed
    input just yields fewer/no entries rather than failing the whole
    analysis, since this is supplementary context, not the core result."""
    if not raw:
        return []
    parts = [p.strip() for p in re.split(r"[\n,]+", raw) if p.strip()]
    return [p[:MAX_MEDICATION_NAME_LENGTH] for p in parts[:MAX_MEDICATIONS]]


def _parse_patient_age(raw: str):
    if not raw or not raw.strip():
        return None
    try:
        age = float(raw.strip())
    except ValueError:
        return None
    if age < 0 or age > 130:
        return None
    return age


def _variant_to_schema(dv) -> PgxDetectedVariant:
    return PgxDetectedVariant(
        rsid=dv.rsid, star_allele=dv.star_allele, hgvs=dv.hgvs, zygosity=dv.zygosity,
        function=dv.function, genotype_observed=dv.genotype_observed,
    )


def _gene_result_to_schema(gr) -> PgxGeneResult:
    return PgxGeneResult(
        gene=gr.gene, display_name=gr.display_name, phenotype_system=gr.phenotype_system,
        diplotype=gr.diplotype, phenotype=gr.phenotype, activity_score=gr.activity_score,
        tier=gr.tier, data_available=gr.data_available,
        detected_variants=[_variant_to_schema(v) for v in gr.detected_variants],
        extra_findings=[_variant_to_schema(v) for v in gr.extra_findings],
        drugs=list(gr.drugs), note=gr.note, tested_alleles=list(gr.tested_alleles),
    )


@router.post("/analyze", response_model=PgxAnalysisResponse)
async def analyze_genome_file(
    file: UploadFile = File(...),
    current_medications: str = Form(""),
    patient_age: str = Form(""),
    user_id: Optional[int] = Form(None),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    # ── Report quota enforcement (maximum five reports per non-admin user). ──
    user_row = None
    user_analysis_count = 0
    token_user_id = int(claims["sub"])
    if user_id is not None and user_id != token_user_id and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You may only create reports for your own account.")
    user_id = token_user_id if user_id is None else user_id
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
                raise HTTPException(
                    status_code=429,
                    detail=f"Report limit reached: You have completed {current_count} of {analysis_limit} allowed pharmacogenomic reports. Please contact your administrator to reset or upgrade your quota.",
                )

    filename = file.filename or ""
    if filename and "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=415,
                detail=f"Unsupported file extension '{ext}'. Upload a .txt or .csv genotype export.",
            )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty file upload.")
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    meds = _parse_current_medications(current_medications)
    age = _parse_patient_age(patient_age)

    try:
        parse_result = parse_genome_file(raw_bytes, filename)
    except GenomeFileParseError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:  # pragma: no cover - defensive catch-all
        logger.exception("Unexpected error parsing PGx genome file")
        raise HTTPException(status_code=500, detail="Failed to parse the uploaded file.") from e

    try:
        analysis = pgx_engine_service.analyze(parse_result, current_medications=meds, patient_age=age)
    except Exception as e:  # pragma: no cover - defensive catch-all
        logger.exception("Unexpected error running PGx analysis engine")
        raise HTTPException(status_code=500, detail="Failed to analyze the parsed genotype data.") from e

    # Increment upload counter for this user upon successful analysis
    if user_id is not None and user_row:
        new_count = (user_row.get("analysis_count") or 0) + 1
        await session.execute(
            text("UPDATE users SET analysis_count = :cnt WHERE id = :uid"),
            {"cnt": new_count, "uid": user_id},
        )
        await session.commit()
        user_analysis_count = new_count

    gene_results_by_gene = {gr.gene: gr for gr in analysis.gene_results}
    notes = pgx_engine_service.gene_recommendation_notes(gene_results_by_gene)

    detected_rsids = {
        dv.rsid for gr in analysis.gene_results for dv in gr.detected_variants
    }
    literature_hits = []
    try:
        literature_hits = await pgx_engine_service.fetch_literature_hits(session, detected_rsids)
    except Exception as e:  # pragma: no cover - literature lookup is best-effort
        logger.warning("PGx literature cross-reference unavailable: %s", e)

    return PgxAnalysisResponse(
        format_id=analysis.format_id,
        format_label=analysis.format_label,
        panel_size=analysis.panel_size,
        variants_detected=analysis.variants_detected,
        gene_results=[_gene_result_to_schema(gr) for gr in analysis.gene_results],
        summary_grid=analysis.summary_grid,
        recommendation_notes=[PgxRecommendationNote(**n) for n in notes],
        literature_hits=[
            PgxLiteratureHit(rsid=h.rsid, gene=h.gene, drug=h.drug, annotation=h.annotation, pmid=h.pmid)
            for h in literature_hits
        ],
        warnings=analysis.warnings,
        evidence_levels=EVIDENCE_LEVELS,
        recommendation_types=RECOMMENDATION_TYPES,
        phenoconversion_alerts=[
            PgxPhenoconversionAlert(
                gene=a.gene, medication=a.medication, effect=a.effect,
                genetic_phenotype=a.genetic_phenotype, note=a.note,
            )
            for a in analysis.phenoconversion_alerts
        ],
        pediatric_notice=analysis.pediatric_notice,
        current_medications=meds,
        full_recommendation_table=[
            PgxRecommendationRow(
                specialty=r.specialty, drug_class=r.drug_class, medicine=r.medicine,
                recommendation=r.recommendation, evidence=r.evidence,
                severity=getattr(r, "severity", "Minimal"),
                tier=getattr(r, "tier", "Preferred"),
            )
            for r in analysis.full_recommendation_table
        ],
        analysis_count=user_analysis_count,
        analysis_limit=(user_row.get("analysis_limit") or REPORT_LIMIT) if user_row else REPORT_LIMIT,
    )


@router.get("/reference")
async def get_reference_panel():
    """Returns the built-in gene/SNP/drug panel this tool checks -- used by
    the frontend to show an informational 'what does this test cover?' panel
    before the user uploads anything."""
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
    session: AsyncSession = Depends(get_db),
):
    """Searches and paginates through clinical pharmacogenomic drug monographs with multi-specialty filters."""
    from sqlalchemy import select, func, or_
    from app.models import PgxDrugMonograph

    stmt = select(PgxDrugMonograph)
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
        stmt = stmt.where(func.lower(PgxDrugMonograph.cpic_level).like(f"%{cpic_level.strip().lower()}%"))

    # Multi-specialization filter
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

    page = max(1, page)
    page_size = min(max(1, page_size), 100)
    offset = (page - 1) * page_size
    stmt = stmt.order_by(PgxDrugMonograph.id.asc()).offset(offset).limit(page_size)
    result = await session.execute(stmt)
    rows = result.scalars().all()

    return {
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
