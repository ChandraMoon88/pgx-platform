"""Per-sample panel coverage evaluator, persistence, and privacy-safe column mapping."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, Optional, Sequence

from sqlalchemy import text

from app.services.universal_parser import (
    ALLOWED_AI_COLUMN_ROLES,
    CanonicalRecord,
    InvalidMappingError,
    SampleConversionResult,
    build_redacted_mapping_prompt_payload,
    validate_column_role_mapping,
)

logger = logging.getLogger(__name__)

_NON_SNV_TYPES: frozenset[str] = frozenset({"deletion", "insertion", "indel", "repeat", "cnv", "structural"})


@dataclass(frozen=True)
class PanelVariantDef:
    variant_id: int
    gene_symbol: str
    rsid: str
    variant_type: str
    is_structural_or_cnv: bool
    is_panel_required: bool
    allele_equivalence_verified: bool
    allele_roles: tuple[tuple[str, str], ...] = ()  # ((allele_name, role), ...)


@dataclass(frozen=True)
class GeneStructuralMeta:
    gene_symbol: str
    structural_alleles: tuple[str, ...] = ()
    not_assayable_alleles: tuple[str, ...] = ()


@dataclass
class CoverageCatalog:
    release_id: int
    panel_id: Optional[int]
    panel_code: Optional[str]
    panel_name: Optional[str]
    panel_covers_cnv: bool
    genes: list[str]
    variants_by_gene: dict[str, list[PanelVariantDef]]
    structural_by_gene: dict[str, GeneStructuralMeta]
    callable_by_gene: dict[str, bool] = field(default_factory=dict)


def load_coverage_catalog_sync(conn, release_id: Optional[int] = None) -> CoverageCatalog:
    """Load active panel, master_genes, master_variants, and allele_variant_map roles."""
    if release_id is None:
        rel = conn.execute(
            text("SELECT id FROM knowledge_releases WHERE is_active = TRUE ORDER BY id DESC LIMIT 1")
        ).mappings().first()
        if not rel:
            raise ValueError("No active knowledge release found.")
        release_id = int(rel["id"])

    panel = conn.execute(
        text(
            "SELECT id, panel_code, panel_name, COALESCE(covers_cnv, FALSE) AS covers_cnv "
            "FROM assay_panels WHERE release_id = :rid ORDER BY id DESC LIMIT 1"
        ),
        {"rid": release_id},
    ).mappings().first()

    panel_id = int(panel["id"]) if panel else None
    panel_code = str(panel["panel_code"]) if panel else None
    panel_name = str(panel["panel_name"]) if panel else None
    covers_cnv = bool(panel["covers_cnv"]) if panel else False

    gene_rows = conn.execute(
        text("SELECT gene_symbol AS symbol FROM knowledge_release_genes WHERE release_id = :rid ORDER BY gene_symbol"),
        {"rid": release_id},
    ).mappings().all()
    genes = [str(r["symbol"]) for r in gene_rows]

    ret_unverified = {
        str(r["canonical_rsid"]).strip().lower()
        for r in conn.execute(
            text("SELECT LOWER(canonical_rsid) AS canonical_rsid FROM retired_rsid_mappings WHERE allele_equivalence_verified = FALSE")
        ).mappings().all()
        if r.get("canonical_rsid")
    }

    role_rows = conn.execute(
        text(
            """
            SELECT avm.variant_id, ma.gene_symbol, ma.allele_name, avm.role,
                   COALESCE(ma.requires_cnv_or_structural_assay, FALSE) AS requires_cnv
            FROM allele_variant_map avm
            JOIN master_alleles ma ON ma.id = avm.allele_id
            WHERE ma.release_id = :rid
            ORDER BY ma.gene_symbol, ma.allele_name
            """
        ),
        {"rid": release_id},
    ).mappings().all()

    roles_by_var: dict[int, list[tuple[str, str]]] = {}
    not_assayable_by_gene: dict[str, set[str]] = {}
    for rr in role_rows:
        vid = int(rr["variant_id"])
        gsym = str(rr["gene_symbol"])
        aname = str(rr["allele_name"])
        role = str(rr["role"] or "required")
        roles_by_var.setdefault(vid, []).append((aname, role))
        if role == "not_assayable":
            not_assayable_by_gene.setdefault(gsym, set()).add(aname)

    cnv_rows = conn.execute(
        text(
            """
            SELECT gene_symbol, allele_name
            FROM master_alleles
            WHERE release_id = :rid
              AND COALESCE(requires_cnv_or_structural_assay, FALSE) = TRUE
            ORDER BY gene_symbol, allele_name
            """
        ),
        {"rid": release_id},
    ).mappings().all()
    cnv_by_gene: dict[str, set[str]] = {}
    for cr in cnv_rows:
        cnv_by_gene.setdefault(str(cr["gene_symbol"]), set()).add(str(cr["allele_name"]))

    var_rows = conn.execute(
        text(
            """
            SELECT mv.id AS variant_id, mv.gene_symbol, LOWER(mv.rsid) AS rsid,
                   LOWER(COALESCE(mv.variant_type, 'snv')) AS variant_type,
                   COALESCE(mv.is_structural_or_cnv, FALSE) AS is_structural_or_cnv,
                   COALESCE(apv.is_required, FALSE) AS is_panel_required
            FROM master_variants mv
            LEFT JOIN assay_panel_variants apv
              ON apv.variant_id = mv.id
             AND (CAST(:pid AS BIGINT) IS NULL OR apv.panel_id = CAST(:pid AS BIGINT))
            WHERE mv.release_id = :rid
            ORDER BY mv.gene_symbol, mv.rsid
            """
        ),
        {"rid": release_id, "pid": panel_id},
    ).mappings().all()

    variants_by_gene: dict[str, list[PanelVariantDef]] = {g: [] for g in genes}
    for vr in var_rows:
        gsym = str(vr["gene_symbol"])
        vid = int(vr["variant_id"])
        rsid = str(vr["rsid"]).strip().lower()
        vdef = PanelVariantDef(
            variant_id=vid,
            gene_symbol=gsym,
            rsid=rsid,
            variant_type=str(vr["variant_type"]),
            is_structural_or_cnv=bool(vr["is_structural_or_cnv"]),
            is_panel_required=bool(vr["is_panel_required"]),
            allele_equivalence_verified=rsid not in ret_unverified,
            allele_roles=tuple(roles_by_var.get(vid, [])),
        )
        variants_by_gene.setdefault(gsym, []).append(vdef)
        if gsym not in genes:
            genes.append(gsym)

    structural_by_gene: dict[str, GeneStructuralMeta] = {}
    for gsym in genes:
        structural_by_gene[gsym] = GeneStructuralMeta(
            gene_symbol=gsym,
            structural_alleles=tuple(sorted(cnv_by_gene.get(gsym, set()))),
            not_assayable_alleles=tuple(sorted(not_assayable_by_gene.get(gsym, set()))),
        )

    callable_by_gene: dict[str, bool] = {}
    # Guard with information_schema first: a failed SELECT would abort the caller's transaction.
    _has_callable_col = bool(conn.execute(text(
        "SELECT 1 FROM information_schema.columns WHERE table_name='master_genes' AND column_name='callable_from_snv' LIMIT 1"
    )).first())
    if _has_callable_col:
        for _r in conn.execute(text("SELECT symbol, callable_from_snv FROM master_genes")).mappings().all():
            _v = _r.get("callable_from_snv")
            callable_by_gene[str(_r["symbol"])] = True if _v is None else bool(_v)

    return CoverageCatalog(
        release_id=release_id,
        panel_id=panel_id,
        panel_code=panel_code,
        panel_name=panel_name,
        panel_covers_cnv=covers_cnv,
        genes=genes,
        variants_by_gene=variants_by_gene,
        structural_by_gene=structural_by_gene,
        callable_by_gene=callable_by_gene,
    )


def compute_sample_coverage(
    conversion: SampleConversionResult,
    catalog: CoverageCatalog,
) -> dict[str, Any]:
    """Classify every gene and panel variant for one converted sample."""
    by_rsid = conversion.matched_by_rsid
    gene_entries: list[dict[str, Any]] = []
    policy_item1_genes: list[str] = []

    counts = {
        "total_master_genes": len(catalog.genes),
        "genes_called_ready": 0,
        "genes_called_with_snv_caveats": 0,
        "genes_indeterminate": 0,
        "genes_not_tested": 0,
        "genes_not_covered": 0,
    }

    for gsym in catalog.genes:
        pvars = catalog.variants_by_gene.get(gsym, [])
        smeta = catalog.structural_by_gene.get(gsym, GeneStructuralMeta(gene_symbol=gsym))

        variant_details: list[dict[str, Any]] = []
        called_req: list[str] = []
        nocall_req: list[str] = []
        missing_req: list[str] = []
        informational_vars: list[str] = []
        not_assayable_vars: list[str] = []
        present_in_file_count = 0

        for pv in pvars:
            rec: Optional[CanonicalRecord] = by_rsid.get(pv.rsid)
            roles = {r for _a, r in pv.allele_roles}
            is_non_snv_or_unverified = (
                pv.is_structural_or_cnv
                or pv.variant_type in _NON_SNV_TYPES
                or not pv.allele_equivalence_verified
            )
            is_not_assayable = is_non_snv_or_unverified or (roles and roles == {"not_assayable"})
            is_info_only = bool(roles and roles == {"informational"})
            is_req_snv = (not is_not_assayable) and (not is_info_only) and (
                "required" in roles or pv.is_panel_required
            )

            if rec is None:
                v_class = "not_present_in_file"
                alleles_str = None
                qc_flags: list[str] = []
            elif is_non_snv_or_unverified or rec.call_status != "called":
                v_class = "no_call"
                alleles_str = None
                qc_flags = list(rec.qc_flags)
                if is_non_snv_or_unverified and "not_assayable_from_snv" not in qc_flags:
                    qc_flags.append("not_assayable_from_snv")
                present_in_file_count += 1
            else:
                v_class = "called"
                alleles_str = f"{rec.allele1}/{rec.allele2}"
                qc_flags = list(rec.qc_flags)
                present_in_file_count += 1

            if is_not_assayable:
                not_assayable_vars.append(pv.rsid)
            elif is_info_only:
                informational_vars.append(pv.rsid)
            elif is_req_snv:
                if v_class == "called":
                    called_req.append(pv.rsid)
                elif v_class == "no_call":
                    nocall_req.append(pv.rsid)
                else:
                    missing_req.append(pv.rsid)

            variant_details.append(
                {
                    "variant_id": pv.variant_id,
                    "rsid": pv.rsid,
                    "classification": v_class,
                    "is_panel_required": pv.is_panel_required,
                    "is_required_snv_for_calling": is_req_snv,
                    "allele_roles": [{"allele": a, "role": r} for a, r in pv.allele_roles],
                    "variant_type": pv.variant_type,
                    "is_structural_or_cnv": pv.is_structural_or_cnv,
                    "allele_equivalence_verified": pv.allele_equivalence_verified,
                    "not_assayable_from_snv": is_not_assayable,
                    "alleles": alleles_str,
                    "qc_flags": qc_flags,
                }
            )

        has_not_assayable_alleles = bool(smeta.not_assayable_alleles)
        has_structural_alleles = bool(smeta.structural_alleles) and not catalog.panel_covers_cnv
        policy_item1_dep = has_not_assayable_alleles
        if policy_item1_dep:
            policy_item1_genes.append(gsym)

        # Determine gene coverage status
        if catalog.callable_by_gene.get(gsym) is False or not pvars:
            cov_status = "not_covered"
            callable_snv = False
            counts["genes_not_covered"] += 1
        elif present_in_file_count == 0:
            cov_status = "not_tested"
            callable_snv = False
            counts["genes_not_tested"] += 1
        elif missing_req or nocall_req or not called_req:
            cov_status = "indeterminate"
            callable_snv = False
            counts["genes_indeterminate"] += 1
        elif policy_item1_dep or has_structural_alleles:
            cov_status = "called_with_snv_caveats"
            callable_snv = True
            counts["genes_called_with_snv_caveats"] += 1
        else:
            cov_status = "called_ready"
            callable_snv = True
            counts["genes_called_ready"] += 1

        unassessed_items = sorted(set(smeta.not_assayable_alleles) | (set(smeta.structural_alleles) if not catalog.panel_covers_cnv else set()))
        caveat = None
        if unassessed_items and cov_status in ("called_with_snv_caveats", "called_ready", "indeterminate"):
            caveat = (
                f"Alleles {', '.join(unassessed_items)} and copy number not assessed by SNV data; "
                "phenotype labelled provisional."
            )

        gene_entries.append(
            {
                "gene_symbol": gsym,
                "coverage_status": cov_status,
                "callable_from_snv": callable_snv,
                "is_panel_restricted": True,
                "policy_item1_dependent": policy_item1_dep,
                "policy_confirmation_status": "pending pharmacologist confirmation" if policy_item1_dep else None,
                "not_assayable_alleles": list(smeta.not_assayable_alleles),
                "structural_cnv_alleles": list(smeta.structural_alleles),
                "caveat": caveat,
                "required_snv_total": len(called_req) + len(nocall_req) + len(missing_req),
                "called_required_variants": called_req,
                "nocall_required_variants": nocall_req,
                "missing_required_variants": missing_req,
                "informational_variants": informational_vars,
                "not_assayable_variants": not_assayable_vars,
                "variants": variant_details,
            }
        )

    return {
        "release_id": catalog.release_id,
        "panel_id": catalog.panel_id,
        "panel_code": catalog.panel_code,
        "panel_name": catalog.panel_name,
        "panel_covers_cnv": catalog.panel_covers_cnv,
        "summary": {
            **counts,
            "policy_item1_affected_genes": sorted(set(policy_item1_genes)),
            "policy_item1_status": "pending pharmacologist confirmation",
        },
        "conversion_audit": conversion.to_audit_dict(),
        "genes": gene_entries,
    }


def persist_converted_sample_sync(
    conn,
    *,
    organization_id: str,
    uploaded_by_user_id: Optional[int],
    patient_id: Optional[str],
    filename: str,
    conversion: SampleConversionResult,
    batch_size: int = 500,
) -> dict[str, Any]:
    """Persist upload metadata, sample record, and canonical variant calls in batched SQL."""
    if conversion.genome_build not in ("GRCh37", "GRCh38"):
        raise ValueError(
            "genome_build must be declared as GRCh37 or GRCh38 before a sample can be "
            f"persisted (got {conversion.genome_build!r}); positions are uninterpretable without it"
        )
    upload_id = str(uuid.uuid4())
    total_rows = conversion.total_data_rows
    inserted_rows = conversion.called_count + conversion.no_call_count
    skipped_rows = conversion.unmatched_count

    conn.execute(
        text(
            """
            INSERT INTO file_uploads (
                id, filename, file_type, detected_target, detection_confidence,
                status, total_rows, inserted_rows, skipped_rows,
                organization_id, uploaded_by, file_sha256, scan_status, committed_at
            )
            VALUES (
                CAST(:uid AS uuid), :fname, :ftype, 'genotype_sample', 1.0,
                'committed', :tot, :ins, :skp,
                :oid, :uby, :sha, 'clean', NOW()
            )
            """
        ),
        {
            "uid": upload_id,
            "fname": (filename or "uploaded_genotype")[:255],
            "ftype": conversion.source_format,
            "tot": total_rows,
            "ins": inserted_rows,
            "skp": skipped_rows,
            "oid": organization_id,
            "uby": uploaded_by_user_id,
            "sha": conversion.file_sha256,
        },
    )

    db_dosage_encoding_map = {
        "dosage_012": "numeric_dosage_012",
        "vcf_gt": "vcf_gt",
        "illumina_plus_minus_letters": "plus_minus_strand",
        "dtc_forward_letters": "diploid_letters",
        "illumina_forward_letters": "diploid_letters",
        "illumina_top_letters": "diploid_letters",
        "plink_tped_letters": "diploid_letters",
        "plink_ped_letters": "diploid_letters",
        "letter_alleles": "diploid_letters",
    }
    db_dosage_enc = db_dosage_encoding_map.get(conversion.source_encoding, "unknown")
    db_counted_allele = (
        conversion.dosage_counted_allele
        if conversion.dosage_counted_allele in ("alt", "ref", "effect")
        else "unknown"
    )

    sample_row = conn.execute(
        text(
            """
            INSERT INTO samples (
                organization_id, patient_id, sample_code, source_format,
                genome_build, dosage_encoding, dosage_counted_allele,
                strand_convention, convention_verified, file_sha256, uploaded_by_user_id
            )
            VALUES (
                :oid, :pid, :scode, :sfmt,
                :gbuild, :denc, :dcounted,
                :sconv, :cver, :sha, :uby
            )
            RETURNING id
            """
        ),
        {
            "oid": organization_id,
            "pid": patient_id,
            "scode": conversion.sample_id,
            "sfmt": conversion.source_format,
            "gbuild": conversion.genome_build,
            "denc": db_dosage_enc,
            "dcounted": db_counted_allele,
            "sconv": conversion.strand_convention,
            "cver": conversion.convention_verified,
            "sha": conversion.file_sha256,
            "uby": uploaded_by_user_id,
        },
    ).mappings().first()
    db_sample_id = int(sample_row["id"])

    # Persist deduplicated canonical panel records in sample_variant_calls + sample_genotype_calls
    svc_rows: list[dict[str, Any]] = []
    sgc_rows: list[dict[str, Any]] = []
    for rsid, rec in conversion.matched_by_rsid.items():
        alleles_txt = f"{rec.allele1}/{rec.allele2}" if (rec.allele1 and rec.allele2 and rec.call_status == "called") else None
        db_call_status = "called" if rec.call_status == "called" else "no_call"
        svc_rows.append(
            {
                "sample_id": db_sample_id,
                "raw_variant_id": rec.raw_variant_id or rsid,
                "rsid_normalized": rsid,
                "master_variant_id": rec.master_variant_id,
                "chrom": rec.chrom,
                "pos": rec.pos,
                "raw_genotype": rec.raw_genotype,
                "alt_allele_count": rec.alt_allele_count,
                "alleles": alleles_txt,
                "call_status": db_call_status,
            }
        )
        sgc_rows.append(
            {
                "sample_id": conversion.sample_id,
                "variant_id": rsid,
                "genotype": alleles_txt or "no-call",
            }
        )

    for start in range(0, len(svc_rows), batch_size):
        chunk = svc_rows[start : start + batch_size]
        conn.execute(
            text(
                """
                INSERT INTO sample_variant_calls (
                    sample_id, raw_variant_id, rsid_normalized, master_variant_id,
                    chrom, pos, raw_genotype, alt_allele_count, alleles, call_status
                )
                VALUES (
                    :sample_id, :raw_variant_id, :rsid_normalized, :master_variant_id,
                    :chrom, :pos, :raw_genotype, :alt_allele_count, :alleles, :call_status
                )
                """
            ),
            chunk,
        )

    for start in range(0, len(sgc_rows), batch_size):
        chunk = sgc_rows[start : start + batch_size]
        conn.execute(
            text(
                """
                INSERT INTO sample_genotype_calls (sample_id, variant_id, genotype)
                VALUES (:sample_id, :variant_id, :genotype)
                """
            ),
            chunk,
        )

    # Mirror into the typed genotype table (created by scripts/normalize_data.py)
    # so normalized analytics views stay in sync with newly persisted samples.
    has_typed = conn.execute(text("SELECT to_regclass('public.sample_genotype_calls_typed') AS t")).mappings().first()
    if has_typed and has_typed["t"]:
        conn.execute(
            text(
                """
                INSERT INTO public.sample_genotype_calls_typed
                    (id, sample_id, variant_id, rsid, genotype_encoding, alt_dosage, genotype_raw)
                SELECT c.id, c.sample_id, c.variant_id,
                       substring(c.variant_id from '(rs[0-9]+)'),
                       CASE
                           WHEN c.genotype IS NULL OR btrim(c.genotype) = '' THEN 'missing'
                           WHEN btrim(c.genotype) IN ('0','1','2') THEN 'dosage_012'
                           WHEN btrim(c.genotype) ~ '^[ACGT]/[ACGT]$' THEN 'allele_letters'
                           WHEN lower(btrim(c.genotype)) IN ('no-call','no_call','nocall','--','./.','.','na','n/a') THEN 'no_call'
                           ELSE 'unrecognized'
                       END,
                       CASE WHEN btrim(c.genotype) IN ('0','1','2') THEN btrim(c.genotype)::smallint END,
                       c.genotype
                FROM public.sample_genotype_calls c
                WHERE c.sample_id = :scode
                  AND NOT EXISTS (SELECT 1 FROM public.sample_genotype_calls_typed t WHERE t.id = c.id)
                """
            ),
            {"scode": conversion.sample_id},
        )

    return {
        "file_upload_id": upload_id,
        "db_sample_id": db_sample_id,
        "sample_code": conversion.sample_id,
        "variant_calls_inserted": len(svc_rows),
    }


def _assert_no_phi_or_rsid_leak(payload_text: str, raw_sample_rows: Sequence[Sequence[str]]) -> None:
    """Defense-in-depth check ensuring no real cell token or rsID leaks to AI."""
    if re.search(r"\brs\d+\b", payload_text, re.IGNORECASE):
        raise ValueError("Outbound AI mapping payload leaked an rsID token.")
    forbidden_vals = {
        str(cell).strip()
        for row in raw_sample_rows[:5]
        for cell in row
        if str(cell).strip() and len(str(cell).strip()) >= 2
    }
    for val in forbidden_vals:
        if val in payload_text and val not in ("ID", "rs"):
            raise ValueError(f"Outbound AI mapping payload leaked a raw sample cell token: {val!r}")


def propose_and_store_ai_column_mapping_sync(
    conn,
    *,
    organization_id: str,
    user_id: Optional[int],
    raw_bytes: bytes,
    headers: Sequence[str],
    sample_rows: Sequence[Sequence[str]],
    ai_mapper_fn: Optional[Callable[[dict[str, Any]], dict[str, Any]]] = None,
    ai_enabled: bool = False,
    model_id: str = "gemini-2.5-flash",
) -> dict[str, Any]:
    """Propose an unconfirmed column mapping (via masked AI if enabled, else manual template).

    The stored mapping always starts unconfirmed (confirmed=False, confirmed_at=NULL) and
    cannot be used by the parser until explicitly confirmed by a user.
    """
    request_id = f"map-{uuid.uuid4().hex[:16]}"
    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    redacted_payload = build_redacted_mapping_prompt_payload(headers, sample_rows, max_rows=5)
    serialized_prompt = json.dumps(redacted_payload, sort_keys=True)
    _assert_no_phi_or_rsid_leak(serialized_prompt, sample_rows)
    input_hash = hashlib.sha256(serialized_prompt.encode("utf-8")).hexdigest()

    provider = "manual"
    used_model = "manual-template"
    outcome = "manual_mapping_required"
    proposed_roles: dict[str, str] = {h: "ignore" for h in redacted_payload["headers"]}

    if ai_enabled and ai_mapper_fn is not None:
        raw_resp = ai_mapper_fn(redacted_payload)
        if isinstance(raw_resp, dict):
            # Validate every returned role strictly against ALLOWED_AI_COLUMN_ROLES
            validated: dict[str, str] = {}
            bad_role = None
            for col_name, role in raw_resp.items():
                r_norm = str(role or "").strip().lower()
                if r_norm not in ALLOWED_AI_COLUMN_ROLES:
                    bad_role = r_norm
                    break
                if col_name in headers or col_name in redacted_payload["headers"]:
                    validated[col_name] = r_norm
            if bad_role is not None:
                raise InvalidMappingError(f"AI returned disallowed role '{bad_role}'.")
            if validated:
                proposed_roles.update(validated)
                provider = "gemini"
                used_model = model_id
                outcome = "ai_mapping_proposed_unconfirmed"

    stored_payload = {
        "request_id": request_id,
        "confirmed": False,
        "columns": proposed_roles,
    }

    conn.execute(
        text(
            """
            INSERT INTO ai_resolution_audit (
                request_id, organization_id, user_id, kind, source, input_hash,
                item_count, prompt_version, model_id, provider, outcome
            )
            VALUES (
                :rid, :oid, :uid, 'genotype_file', 'file_inspect', :ihash,
                :cnt, 'pgx-colmap-v2', :mid, :prov, :out
            )
            """
        ),
        {
            "rid": request_id,
            "oid": organization_id,
            "uid": user_id,
            "ihash": input_hash,
            "cnt": len(headers),
            "mid": used_model,
            "prov": provider,
            "out": outcome,
        },
    )

    row = conn.execute(
        text(
            """
            INSERT INTO pgx_file_mappings (
                request_id, organization_id, user_id, file_hash, file_format,
                confirmed_mapping, provider, model_id, confirmed_by_user_id, confirmed_at
            )
            VALUES (
                :rid, :oid, :uid, :fhash, 'delimited',
                CAST(:cmap AS jsonb), :prov, :mid, NULL, NULL
            )
            RETURNING id
            """
        ),
        {
            "rid": request_id,
            "oid": organization_id,
            "uid": user_id,
            "fhash": file_hash,
            "cmap": json.dumps(stored_payload),
            "prov": provider,
            "mid": used_model,
        },
    ).mappings().first()

    return {
        "mapping_id": int(row["id"]),
        "request_id": request_id,
        "confirmed": False,
        "provider": provider,
        "model_id": used_model,
        "outcome": outcome,
        "proposed_mapping": stored_payload,
        "outbound_masked_payload": redacted_payload,
    }


def confirm_file_mapping_sync(
    conn,
    *,
    organization_id: str,
    request_id: str,
    confirmed_by_user_id: int,
    column_roles: dict[str, str],
) -> dict[str, Any]:
    """Validate and confirm a stored column mapping so deterministic parsing can proceed."""
    payload = {"request_id": request_id, "confirmed": True, "columns": column_roles}
    validated = validate_column_role_mapping(payload, require_confirmed=True)
    stored = {"request_id": request_id, "confirmed": True, "columns": validated}
    row = conn.execute(
        text(
            """
            UPDATE pgx_file_mappings
            SET confirmed_mapping = CAST(:cmap AS jsonb),
                confirmed_by_user_id = :uid,
                confirmed_at = NOW()
            WHERE organization_id = :oid AND request_id = :rid
            RETURNING id, confirmed_at
            """
        ),
        {
            "cmap": json.dumps(stored),
            "uid": confirmed_by_user_id,
            "oid": organization_id,
            "rid": request_id,
        },
    ).mappings().first()
    if not row:
        raise InvalidMappingError(f"Column mapping request '{request_id}' not found for organization.")
    return {
        "mapping_id": int(row["id"]),
        "request_id": request_id,
        "confirmed": True,
        "confirmed_at": str(row["confirmed_at"]),
        "columns": validated,
    }


def propose_columns_with_gemini_sync(
    redacted_payload: dict[str, Any],
    *,
    model_id: str = "gemini-2.5-flash",
) -> dict[str, str]:
    """Call Gemini (if configured) strictly on masked column shape payload to propose fixed column roles."""
    from google.genai import types
    from app.services.gemini_service import _get_client

    client = _get_client()
    if client is None:
        return {}
    allowed_list = sorted(ALLOWED_AI_COLUMN_ROLES)
    prompt = (
        "Map each header in `headers` to exactly one allowed role from "
        f"{allowed_list} using only the redacted shape tokens in `rows`. "
        "Return strict JSON mapping {column_name: role}. Never invent roles or identifiers.\n\n"
        f"INPUT:\n{json.dumps(redacted_payload, sort_keys=True)}"
    )
    try:
        resp = client.models.generate_content(
            model=model_id,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.0,
                response_mime_type="application/json",
            ),
        )
        raw_txt = getattr(resp, "text", None) or ""
        parsed = json.loads(raw_txt)
        if isinstance(parsed, dict):
            return {
                str(k): str(v).strip().lower()
                for k, v in parsed.items()
                if str(v).strip().lower() in ALLOWED_AI_COLUMN_ROLES
            }
    except Exception:
        logger.warning("Gemini column mapping fallback to manual template due to error.")
    return {}
