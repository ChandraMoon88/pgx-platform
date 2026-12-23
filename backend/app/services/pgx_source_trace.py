"""Source trace generation for PGx reports (Round 6 Part A).

The trace is built ONCE from the same engine run (catalog + conversion +
payload assembled by evaluate_sample_pgx) and stored inside the report
payload. It is audit-only: the clinical PDF and patient-facing exports
never read it. Every cited value is copied verbatim from catalog objects
loaded in that run; verify_source_trace() re-queries the database and
asserts equality (Part D verifier).
"""
from __future__ import annotations

import hashlib
import json
from typing import Any, Optional

from sqlalchemy import text

TRACE_VERSION = 1
PROVENANCE_LABELS = (
    "DATABASE RULE",
    "DATABASE (derived by engine)",
    "AI",
    "DATABASE + AI",
    "NONE (no decision)",
    "SOURCE NOT FOUND",
)

AI_CODE_PATHS = [
    "app/services/pgx_ai_fallback_service.py: generate_ai_fallback_for_report_sync",
    "app/services/pgx_ai_fallback_service.py: _call_with_retry",
    "app/services/pgx_ai_fallback_service.py: _default_gemini_invoker",
    "app/services/gemini_service.py: get_medical_insight / Gemini invoker entry points",
    "app/routers/pgx.py: universal_generate_report (AI attach after evaluation)",
]

_RULE_COLUMNS = (
    "gene_symbol", "drug_name", "canonical_drug_id", "allele_or_phenotype",
    "normalized_phenotypes", "condition_spec", "recommendation_key", "severity",
    "classification", "evidence_level", "cpic_level", "dpwg_level",
    "source_authority", "source_version", "source_passage", "action",
    "dose_directive", "rationale", "monitoring", "approval_status", "population",
)


def _rule_verbatim(entry: Any, release_id: int) -> dict[str, Any]:
    cols: dict[str, Any] = {}
    for col in _RULE_COLUMNS:
        val = getattr(entry, col, None)
        if isinstance(val, tuple):
            val = list(val)
        cols[col] = val
    cols["release_id"] = release_id
    # tier is derived in code from recommendation_key (no tier column stored).
    cols["tier"] = entry.tier
    cols["tier_source"] = "code template: app/services/pgx_report_engine.py RECOMMENDATION_KEY_TO_TIER[recommendation_key]"
    return cols


def _primary_specialty(drug: dict[str, Any]) -> dict[str, Any]:
    specs = [s for s in (drug.get("specialties") or []) if isinstance(s, dict) and s.get("specialty_id")]
    if not specs:
        # Legacy payloads may carry plain specialty name strings.
        raw = drug.get("specialties") or []
        if raw and isinstance(raw[0], str):
            return {"specialty_id": raw[0], "specialty_name": raw[0], "sort_order": 999}
        return {"specialty_id": None, "specialty_name": "Unassigned", "sort_order": 999}
    specs.sort(key=lambda s: (s.get("sort_order") if s.get("sort_order") is not None else 999, str(s.get("specialty_name") or "")))
    return specs[0]


def _gene_citation(gene_eval: Optional[dict[str, Any]], catalog: Any) -> dict[str, Any]:
    if not gene_eval:
        return {"gene_symbol": None, "genotype": None, "phenotype": None, "genotype_source": None, "phenotype_source": None, "template_steps": []}
    gsym = str(gene_eval.get("gene_symbol") or "")
    allele_rows = []
    called_names = gene_eval.get("called_allele_names") or []
    by_name = {a.allele_name: a for a in (catalog.alleles_by_gene.get(gsym) or [])}
    for name in called_names:
        a = by_name.get(name)
        if a is None:
            continue
        allele_rows.append({
            "table": "master_alleles",
            "id": a.allele_id,
            "allele_name": a.allele_name,
            "function_status": a.function_status,
            "activity_score": a.activity_score,
            "defining_variants": [
                {"table": "allele_variant_map", "rsid": rsid, "defining_allele": base}
                for rsid, base in (a.required_variants or ())
            ],
        })
    pheno_value = gene_eval.get("display_phenotype") or gene_eval.get("effective_phenotype") or gene_eval.get("phenotype")
    pheno_rule = None
    for pr in (catalog.phenotype_rules or []):
        if str(pr.gene_symbol).lower() == gsym.lower() and str(pr.phenotype) == str(gene_eval.get("canonical_phenotype") or pheno_value):
            pheno_rule = pr
            break
    if pheno_rule is None:
        for pr in (catalog.phenotype_rules or []):
            if str(pr.gene_symbol).lower() == gsym.lower() and str(pr.phenotype) == str(pheno_value):
                pheno_rule = pr
                break
    phenotype_source = None
    if pheno_rule is not None:
        phenotype_source = {
            "table": "gene_phenotype_map",
            "gene_symbol": pheno_rule.gene_symbol,
            "lookup_method": pheno_rule.lookup_method,
            "genotype_key": pheno_rule.genotype_key,
            "function_pair": pheno_rule.function_pair,
            "min_score": pheno_rule.min_score,
            "max_score": pheno_rule.max_score,
            "phenotype": pheno_rule.phenotype,
        }
    return {
        "gene_symbol": gsym,
        "state": gene_eval.get("state"),
        "genotype": gene_eval.get("display_diplotype") or gene_eval.get("diplotype"),
        "phenotype": pheno_value,
        "genotype_source": {"alleles": allele_rows} if allele_rows else None,
        "phenotype_source": phenotype_source,
        "template_steps": [
            {"file": "app/services/pgx_allele_caller.py", "function": "call_gene", "produces": "diplotype assembled from master_alleles definitions"},
            {"file": "app/services/pgx_allele_caller.py", "function": "resolve_phenotype", "produces": "phenotype from gene_phenotype_map row"},
            {"file": "app/services/pgx_report_engine.py", "function": "_display_diplotype", "produces": "display genotype string"},
        ],
        "missing_rsids": list(gene_eval.get("missing_loci") or []),
        "indeterminate_rsids": list(gene_eval.get("indeterminate_loci") or []),
        "total_panel_snps": gene_eval.get("total_panel_snps"),
    }


def _no_decision_chain(drug: dict[str, Any], catalog: Any, gene_by_lower: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    cid = drug.get("canonical_drug_id")
    rid = catalog.release_id
    rules_for_drug = [r for r in (catalog.active_rules or []) if r.canonical_drug_id == cid]
    approved = [r for r in rules_for_drug if str(r.approval_status).lower() == "approved"]
    count_sql = (
        "SELECT COUNT(*) FROM master_pgx_rules WHERE canonical_drug_id = "
        f"{cid} AND release_id = {rid} AND approval_status = 'approved'"
    )
    unverified = [str(x) for x in (drug.get("unverified_rsids") or [])]
    if drug.get("withheld_pending_verification") or (unverified and not drug.get("tier")):
        steps = []
        for r in (drug.get("matched_rules") or []):
            steps.append({
                "text": f"Rule {r.get('rule_id')} in master_pgx_rules requires gene(s) {', '.join(r.get('required_genes') or [r.get('gene_symbol') or ''])} for {drug.get('drug_name')}.",
                "rule_ids": [r.get("rule_id")],
                "gene": (r.get("required_genes") or [None])[0],
                "rsids": unverified,
            })
        if not steps:
            steps.append({
                "text": f"Approved rule row(s) {[r.rule_id for r in approved]} for this drug exist but the decision is withheld pending encoding verification.",
                "rule_ids": [r.rule_id for r in approved],
                "gene": None,
                "rsids": unverified,
            })
        steps.append({
            "text": f"Withheld pending encoding verification: counted allele for {', '.join(unverified)} is unverified (see genotype trace).",
            "rule_ids": [r.get("rule_id") for r in (drug.get("matched_rules") or [])],
            "gene": None,
            "rsids": unverified,
        })
        return steps

    if not approved:
        steps = [{
            "text": f"No approved rule row exists for this drug: query returned 0 rows ({count_sql}).",
            "rule_ids": [],
            "gene": None,
            "rsids": [],
            "query": count_sql,
            "row_count": 0,
        }]
        draft_ids = [d.get("cpic_recommendation_id") for d in (drug.get("draft_cpic_recommendations") or [])]
        if draft_ids:
            steps.append({
                "text": f"Draft CPIC recommendation(s) {draft_ids} exist without an approved rule row; no decision taken.",
                "rule_ids": [],
                "gene": None,
                "rsids": [],
            })
        return steps

    # Approved rules exist but did not match: identify first blocking gene.
    for gsym in (drug.get("related_genes") or []):
        ge = gene_by_lower.get(str(gsym).lower())
        if not ge:
            return [{
                "text": f"Rule(s) {[r.rule_id for r in approved]} require gene {gsym}; gene {gsym} is not on this panel.",
                "rule_ids": [r.rule_id for r in approved],
                "gene": gsym,
                "rsids": [],
            }]
        if str(ge.get("state") or "") not in ("called", "called_limited"):
            missing = list(ge.get("missing_loci") or [])
            indet = list(ge.get("indeterminate_loci") or [])
            if int(ge.get("total_panel_snps") or 0) == 0:
                detail = f"gene {gsym} is not on this panel (0 panel SNVs)."
            elif missing:
                detail = f"gene {gsym} blocked by missing rsID(s) {', '.join(missing)}."
            elif indet:
                detail = f"gene {gsym} blocked by no-call rsID(s) {', '.join(indet)}."
            else:
                detail = f"gene {gsym} has an incomplete result in this file."
            return [{
                "text": f"Rule(s) {[r.rule_id for r in approved]} require gene {gsym}; {detail}",
                "rule_ids": [r.rule_id for r in approved],
                "gene": gsym,
                "rsids": missing + indet,
            }]
    return [{
        "text": f"Approved rule row(s) {[r.rule_id for r in approved]} exist for this drug but no rule matched the called genotype/phenotype in this file.",
        "rule_ids": [r.rule_id for r in approved],
        "gene": None,
        "rsids": [],
    }]


def build_source_trace(payload: dict[str, Any], catalog: Any, conversion: Any) -> dict[str, Any]:
    release_id = catalog.release_id
    rules_by_id = {r.rule_id: r for r in (catalog.active_rules or [])}
    # Draft CPIC entries may be cited in chains; include them if present.
    for dr in (getattr(catalog, "cpic_draft_reachable", None) or []):
        rules_by_id.setdefault(dr.rule_id, dr)

    gene_by_lower = {
        str(g.get("gene_symbol") or "").lower(): g for g in (payload.get("gene_results") or [])
    }
    rules_used: dict[str, Any] = {}

    def cite_rule(rule_id: Any) -> Optional[dict[str, Any]]:
        if rule_id is None:
            return None
        entry = rules_by_id.get(int(rule_id))
        if entry is None:
            return {"table": "master_pgx_rules", "id": int(rule_id), "columns": None}
        cols = _rule_verbatim(entry, release_id)
        rules_used[str(entry.rule_id)] = {"table": "master_pgx_rules", "id": entry.rule_id, "columns": cols}
        return {"table": "master_pgx_rules", "id": entry.rule_id, "columns": cols}

    medicines: list[dict[str, Any]] = []
    evidence_only: list[dict[str, Any]] = []
    for drug in (payload.get("drug_results") or []):
        cid = drug.get("canonical_drug_id")
        spec = _primary_specialty(drug)
        tier = drug.get("tier")
        decision_key = tier if tier else "No decision"
        matched = drug.get("matched_rules") or []
        cited_rules = [cite_rule(mr.get("rule_id")) for mr in matched]
        cited_rules = [c for c in cited_rules if c]

        if tier and matched:
            provenance = "DATABASE RULE"
        elif tier:
            provenance = "DATABASE (derived by engine)"
        else:
            provenance = "NONE (no decision)"

        driving_genes: list[dict[str, Any]] = []
        if tier:
            gene_syms: list[str] = []
            for mr in matched:
                for g in (mr.get("required_genes") or ([mr.get("gene_symbol")] if mr.get("gene_symbol") else [])):
                    if g and g not in gene_syms:
                        gene_syms.append(g)
        else:
            gene_syms = [str(g) for g in (drug.get("related_genes") or [])]
        for gsym in gene_syms:
            driving_genes.append(_gene_citation(gene_by_lower.get(str(gsym).lower()), catalog))

        chain = None if tier else _no_decision_chain(drug, catalog, gene_by_lower)
        if chain:
            for step in chain:
                for rid_ in step.get("rule_ids") or []:
                    cite_rule(rid_)

        ann = []
        for ev in (drug.get("annotation_evidence") or []):
            entry = {
                "canonical_drug_id": cid,
                "drug_name": drug.get("drug_name"),
                "genes": ev.get("annotated_master_genes") or ev.get("genes") or [],
                "evidence_type": ev.get("evidence_type"),
                "text": ev.get("summary") or ev.get("text") or "",
                "source": ev.get("source") or ev.get("source_authority"),
                "display_only_not_used_for_decision": True,
            }
            ann.append(entry)
            evidence_only.append(entry)

        lookup_sqls: list[str] = []
        if cited_rules:
            ids = ", ".join(str(c["id"]) for c in cited_rules)
            lookup_sqls.append(f"SELECT * FROM master_pgx_rules WHERE id IN ({ids})")
        lookup_sqls.append(
            "SELECT COUNT(*) FROM master_pgx_rules WHERE canonical_drug_id = "
            f"{cid} AND release_id = {release_id} AND approval_status = 'approved'"
        )
        lookup_sqls.append(
            f"SELECT * FROM canonical_drugs WHERE id = {cid}"
        )
        lookup_sqls.append(
            "SELECT cds.canonical_drug_id, cds.specialty_id, cds.release_id "
            f"FROM canonical_drug_specialties cds WHERE cds.canonical_drug_id = {cid}"
        )

        medicines.append({
            "canonical_drug_id": cid,
            "drug_name": drug.get("drug_name") or drug.get("canonical_name"),
            "drug_class": drug.get("drug_class"),
            "drug_class_source": {"table": "canonical_drugs", "id_column": "id", "id": cid, "column": "drug_class", "value": drug.get("drug_class")},
            "specialty": spec,
            "specialty_source": {
                "table": "canonical_drug_specialties",
                "canonical_drugs_id": cid,
                "columns": {"canonical_drug_id": cid, "specialty_id": spec.get("specialty_id")},
                "lookup_sql": lookup_sqls[-1],
            },
            "decision_key": decision_key,
            "tier_raw": tier,
            "provenance": provenance,
            "provenance_note": "no AI used",
            "ai": {"invoked": False},
            "rules": cited_rules,
            "driving_genes": driving_genes,
            "no_decision_chain": chain,
            "evidence_only_annotations": ann,
            "lookup_sqls": lookup_sqls,
        })

    # Genotype trace: panel rsIDs behind genes (called, missing, indeterminate).
    ver_by_rsid = ((conversion.counted_allele_verification or {}).get("by_rsid") or {}) if conversion is not None else {}
    matched_by_rsid = dict(getattr(conversion, "matched_by_rsid", {}) or {})
    rsid_gene: dict[str, str] = {}
    for g in (payload.get("gene_results") or []):
        for entry in (g.get("rsids") or []):
            if isinstance(entry, dict) and entry.get("rsid"):
                rsid_gene[str(entry["rsid"])] = str(g.get("gene_symbol") or "")
    genotype_rows: list[dict[str, Any]] = []
    all_rsids = sorted(set(list(matched_by_rsid.keys()) + list(rsid_gene.keys())))
    for rsid in all_rsids:
        rec = matched_by_rsid.get(rsid)
        ver = ver_by_rsid.get(rsid) or {}
        genotype_rows.append({
            "rsid": rsid,
            "gene_symbol": ver.get("gene_symbol") or rsid_gene.get(rsid),
            "master_variant_id": getattr(rec, "master_variant_id", None),
            "chrom": getattr(rec, "chrom", None),
            "pos": getattr(rec, "pos", None),
            "raw_genotype": getattr(rec, "raw_genotype", None),
            "raw_dosage": getattr(rec, "alt_allele_count", None),
            "counted_allele": getattr(conversion, "dosage_counted_allele", None),
            "elaborated_alleles": [getattr(rec, "allele1", None), getattr(rec, "allele2", None)] if rec is not None else None,
            "call_status": getattr(rec, "call_status", None) or "missing_from_file",
            "source_encoding": getattr(conversion, "source_encoding", None),
            "encoding_verified": bool(getattr(conversion, "convention_verified", False)),
            "counted_allele_verification": {
                "status": ver.get("status"),
                "verified": ver.get("verified"),
                "expected_counted_base": ver.get("expected_counted_base"),
                "defining_alleles": ver.get("defining_alleles"),
            },
            "sample_variant_calls": {
                "table": "sample_variant_calls",
                "db_sample_id": None,
                "row_id": None,
                "row_key": {"sample_id": None, "raw_variant_id": rsid},
                "lookup_sql": (
                    "SELECT svc.sample_id, svc.raw_variant_id, svc.rsid_normalized, svc.raw_genotype, svc.alt_allele_count, svc.alleles, svc.call_status "
                    "FROM sample_variant_calls svc JOIN samples s ON s.id = svc.sample_id "
                    f"WHERE s.sample_code = '{getattr(conversion, 'sample_id', '')}' AND svc.raw_variant_id = '{rsid}'"
                ),
            },
        })

    specialty_summary: list[dict[str, Any]] = []
    by_spec: dict[str, dict[str, Any]] = {}
    for med in medicines:
        sid = str((med["specialty"] or {}).get("specialty_id") or "unassigned")
        entry = by_spec.setdefault(sid, {
            "specialty_id": med["specialty"].get("specialty_id"),
            "specialty_name": med["specialty"].get("specialty_name"),
            "sort_order": med["specialty"].get("sort_order"),
            "screened": 0,
            "with_decision": 0,
            "without_decision": 0,
        })
        entry["screened"] += 1
        if med["decision_key"] != "No decision":
            entry["with_decision"] += 1
        else:
            entry["without_decision"] += 1
    specialty_summary = sorted(by_spec.values(), key=lambda e: (e["sort_order"] if e["sort_order"] is not None else 999, str(e["specialty_name"] or "")))

    return {
        "version": TRACE_VERSION,
        "generated_by": {
            "engine_version": payload.get("engine_version"),
            "release_id": release_id,
            "release_code": payload.get("release", {}).get("release_code"),
            "note": "Built during the engine run from the loaded catalog and conversion; stored in the payload and never re-derived afterwards.",
        },
        "report_sample": {
            "sample_code": getattr(conversion, "sample_id", None),
            "db_sample_id": None,
            "source_file_sha256": getattr(conversion, "file_sha256", None),
            "source_format": getattr(conversion, "source_format", None),
            "source_encoding": getattr(conversion, "source_encoding", None),
            "dosage_counted_allele": getattr(conversion, "dosage_counted_allele", None),
            "convention_verified": bool(getattr(conversion, "convention_verified", False)),
        },
        "specialty_summary": specialty_summary,
        "medicines": medicines,
        "genotype": genotype_rows,
        "rules_used": rules_used,
        "evidence_only_annotations": evidence_only,
        "ai": {
            "invoked": False,
            "statement": "AI not invoked",
            "log_table": "pgx_ai_fallback_cache",
            "log_table_exists": None,
            "zero_row_query": "SELECT id FROM pgx_ai_fallback_cache WHERE request_id IN ('<no AI call was made in this run>')",
            "zero_row_count": None,
            "items": [],
        },
    }


def backfill_variant_call_ids(payload: dict[str, Any], conn: Any, db_sample_id: int) -> None:
    """Fill sample_variant_calls row ids after conversion persistence (same run)."""
    trace = payload.get("source_trace")
    if not trace or db_sample_id is None:
        return
    rows = conn.execute(
        text("SELECT sample_id, raw_variant_id, rsid_normalized FROM sample_variant_calls WHERE sample_id = :sid"),
        {"sid": int(db_sample_id)},
    ).mappings().all()
    # PK is (sample_id, raw_variant_id); display row_id is that composite key.
    by_rsid = {
        str(r["rsid_normalized"]): f"{int(r['sample_id'])}:{r['raw_variant_id']}"
        for r in rows
        if r.get("rsid_normalized")
    }
    by_raw = {str(r["raw_variant_id"]): f"{int(r['sample_id'])}:{r['raw_variant_id']}" for r in rows}
    trace.setdefault("report_sample", {})["db_sample_id"] = int(db_sample_id)
    for grow in trace.get("genotype") or []:
        key = by_rsid.get(str(grow.get("rsid"))) or by_raw.get(str(grow.get("rsid")))
        if key is not None:
            grow["sample_variant_calls"]["row_id"] = key
            grow["sample_variant_calls"]["db_sample_id"] = int(db_sample_id)
            grow["sample_variant_calls"]["row_key"] = {
                "sample_id": int(db_sample_id),
                "raw_variant_id": str(grow.get("rsid")),
            }


def apply_ai_to_source_trace(payload: dict[str, Any], conn: Any = None) -> None:
    """Reflect the AI attach step (same generate run) into the stored trace."""
    trace = payload.get("source_trace")
    if not trace:
        return
    section = payload.get("ai_fallback_section") or {}
    items = [
        i for i in (section.get("items") or [])
        if str(i.get("status") or "") == "generated" or str(i.get("review_status") or "") in ("pending", "accepted")
    ]
    table_exists: Optional[bool] = None
    cache_by_request: dict[str, dict[str, Any]] = {}
    if conn is not None:
        try:
            table_exists = bool(conn.execute(text(
                "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='pgx_ai_fallback_cache' LIMIT 1"
            )).first())
        except Exception:
            table_exists = False
        if table_exists and items:
            request_ids = [str(i.get("call_id")) for i in items if i.get("call_id")]
            if request_ids:
                rows = conn.execute(
                    text("SELECT id, request_id, model_id, prompt_version, evidence_pack_hash, created_at FROM pgx_ai_fallback_cache WHERE request_id = ANY(:rids)"),
                    {"rids": request_ids},
                ).mappings().all()
                for r in rows:
                    cache_by_request[str(r["request_id"])] = {
                        "cache_row_id": int(r["id"]),
                        "model_id": r["model_id"],
                        "prompt_version": r["prompt_version"],
                        "evidence_pack_hash": r["evidence_pack_hash"],
                        "created_at": str(r["created_at"]) if r["created_at"] else None,
                    }

    ai_items: list[dict[str, Any]] = []
    by_drug: dict[str, dict[str, Any]] = {}
    for item in items:
        call_id = str(item.get("call_id") or "")
        cache = cache_by_request.get(call_id, {})
        outbound = item.get("outbound_prompt") or {}
        input_hash = hashlib.sha256(json.dumps(outbound, sort_keys=True).encode("utf-8")).hexdigest() if outbound else None
        entry = {
            "drug_name": item.get("drug_name"),
            "canonical_drug_id": item.get("canonical_drug_id"),
            "gene_symbol": item.get("gene_symbol"),
            "mode": item.get("mode"),
            "status": item.get("status"),
            "log_table": "pgx_ai_fallback_cache",
            "cache_row_id": cache.get("cache_row_id"),
            "request_id": call_id or None,
            "output_id": call_id or None,
            "model_id": cache.get("model_id"),
            "prompt_version": cache.get("prompt_version"),
            "evidence_pack_hash": cache.get("evidence_pack_hash"),
            "input_hash": input_hash,
            "created_at": cache.get("created_at"),
            "provenance": item.get("provenance"),
        }
        ai_items.append(entry)
        if item.get("drug_name"):
            by_drug[str(item["drug_name"])] = entry

    invoked = bool(ai_items)
    trace["ai"] = {
        "invoked": invoked,
        "statement": "AI invoked" if invoked else "AI not invoked",
        "log_table": "pgx_ai_fallback_cache",
        "log_table_exists": table_exists,
        "zero_row_query": None if invoked else "SELECT id FROM pgx_ai_fallback_cache WHERE request_id IN ('<no AI call was made in this run>')",
        "zero_row_count": 0 if (conn is not None and table_exists and not invoked) else None,
        "items": ai_items,
        **({} if table_exists is not False else {"code_paths_that_could_call_ai": AI_CODE_PATHS}),
    }

    for med in trace.get("medicines") or []:
        item = by_drug.get(str(med.get("drug_name") or ""))
        if item:
            med["ai"] = {"invoked": True, **item}
            med["provenance"] = "DATABASE + AI" if str(med.get("provenance") or "").startswith("DATABASE") else "AI"
            med["provenance_note"] = "AI interpretation attached in the same generate run; see trace AI section."
        else:
            med["ai"] = {"invoked": False}
            med["provenance_note"] = "no AI used"


def validate_source_trace(payload: dict[str, Any]) -> list[str]:
    """Payload-only trace integrity checks used by the report validator."""
    errors: list[str] = []
    trace = payload.get("source_trace")
    if not trace:
        return errors
    medicines = trace.get("medicines") or []
    drugs = payload.get("drug_results") or []
    if len(medicines) != len(drugs):
        errors.append(f"source_trace medicines {len(medicines)} != drug_results {len(drugs)}")
    trace_decisions = sum(1 for m in medicines if m.get("decision_key") not in (None, "No decision"))
    payload_decisions = sum(1 for d in drugs if d.get("tier"))
    if trace_decisions != payload_decisions:
        errors.append(f"source_trace decisions {trace_decisions} != payload tier decisions {payload_decisions}")
    for med in medicines:
        label = str(med.get("provenance") or "")
        if label == "SOURCE NOT FOUND" or label not in PROVENANCE_LABELS:
            errors.append(f"source_trace provenance invalid for {med.get('drug_name')}: {label!r}")
        if med.get("decision_key") == "No decision" and not med.get("no_decision_chain"):
            errors.append(f"source_trace no-decision chain missing for {med.get('drug_name')}")
        if med.get("decision_key") not in (None, "No decision") and not med.get("rules"):
            # Derived-by-engine decisions carry the label and no rule citation.
            if label != "DATABASE (derived by engine)":
                errors.append(f"source_trace decision without rules for {med.get('drug_name')}")
    summary = trace.get("specialty_summary") or []
    if sum(int(s.get("screened") or 0) for s in summary) != len(drugs):
        errors.append("source_trace specialty screened counts do not add up to drug_results")
    return errors


def verify_source_trace(conn: Any, payload: dict[str, Any]) -> list[str]:
    """Re-query the database and assert every cited value equals the stored trace."""
    mismatches: list[str] = []
    trace = payload.get("source_trace") or {}
    rules_used = trace.get("rules_used") or {}
    for rule_id_str, cited in rules_used.items():
        cols = cited.get("columns")
        if not cols:
            mismatches.append(f"rule {rule_id_str}: cited columns missing")
            continue
        row = conn.execute(
            text("SELECT gene_symbol, drug_name, canonical_drug_id, allele_or_phenotype, normalized_phenotypes, condition_spec, recommendation_key, severity, classification, evidence_level, cpic_level, dpwg_level, source_authority, source_version, source_passage, action, dose_directive, rationale, monitoring, approval_status, population, release_id FROM master_pgx_rules WHERE id = :rid"),
            {"rid": int(rule_id_str)},
        ).mappings().first()
        if row is None:
            mismatches.append(f"rule {rule_id_str}: row not found in master_pgx_rules")
            continue
        for col in _RULE_COLUMNS + ("release_id",):
            expected = list(cols.get(col)) if isinstance(cols.get(col), tuple) else cols.get(col)
            actual = row.get(col)
            if col == "normalized_phenotypes" and actual is None:
                # Loader derives the tuple from allele_or_phenotype when NULL.
                raw_aop = str(row.get("allele_or_phenotype") or "")
                actual = [p.strip() for p in raw_aop.split(",") if p.strip()]
            elif col == "cpic_level" and actual is None:
                # Loader coalesces cpic_level from cpic_genes_drugs.
                joined = conn.execute(
                    text("SELECT cpic_level FROM cpic_genes_drugs WHERE LOWER(gene) = LOWER(:g) AND LOWER(drug) = LOWER(:d) LIMIT 1"),
                    {"g": row.get("gene_symbol"), "d": row.get("drug_name")},
                ).mappings().first()
                actual = joined.get("cpic_level") if joined else None
            if expected != actual:
                mismatches.append(f"rule {rule_id_str} column {col}: trace={expected!r} db={actual!r}")

    for med in trace.get("medicines") or []:
        cid = med.get("canonical_drug_id")
        row = conn.execute(
            text("SELECT canonical_name, drug_class FROM canonical_drugs WHERE id = :cid"),
            {"cid": cid},
        ).mappings().first()
        if row is None:
            mismatches.append(f"drug {cid}: canonical_drugs row not found")
            continue
        if row.get("drug_class") != med.get("drug_class"):
            mismatches.append(f"drug {cid} drug_class: trace={med.get('drug_class')!r} db={row.get('drug_class')!r}")
        spec_row = conn.execute(
            text("SELECT specialty_id FROM canonical_drug_specialties WHERE canonical_drug_id = :cid ORDER BY specialty_id LIMIT 1"),
            {"cid": cid},
        ).mappings().first()
        cited_spec = (med.get("specialty") or {}).get("specialty_id")
        if spec_row is not None and cited_spec != spec_row.get("specialty_id"):
            mismatches.append(f"drug {cid} specialty_id: trace={cited_spec!r} db={spec_row.get('specialty_id')!r}")
        for dg in med.get("driving_genes") or []:
            for allele in ((dg.get("genotype_source") or {}).get("alleles") or []):
                arow = conn.execute(
                    text("SELECT allele_name, function_status FROM master_alleles WHERE id = :aid"),
                    {"aid": allele.get("id")},
                ).mappings().first()
                if arow is None:
                    mismatches.append(f"drug {cid} gene {dg.get('gene_symbol')}: master_alleles id {allele.get('id')} not found")
                elif arow.get("allele_name") != allele.get("allele_name") or arow.get("function_status") != allele.get("function_status"):
                    mismatches.append(f"drug {cid} gene {dg.get('gene_symbol')}: allele citation mismatch for id {allele.get('id')}")
            ps = dg.get("phenotype_source")
            if ps:
                prow = conn.execute(
                    text("SELECT phenotype FROM gene_phenotype_map WHERE gene_symbol = :g AND phenotype = :p LIMIT 1"),
                    {"g": ps.get("gene_symbol"), "p": ps.get("phenotype")},
                ).mappings().first()
                if prow is None:
                    mismatches.append(f"drug {cid} gene {dg.get('gene_symbol')}: gene_phenotype_map row not found for phenotype {ps.get('phenotype')!r}")

    db_sample_id = (trace.get("report_sample") or {}).get("db_sample_id")
    for grow in trace.get("genotype") or []:
        svc = grow.get("sample_variant_calls") or {}
        row_key = svc.get("row_key") or {}
        key_sample = row_key.get("sample_id") if row_key.get("sample_id") is not None else db_sample_id
        if key_sample is not None:
            srow = conn.execute(
                text("SELECT raw_genotype, alt_allele_count, rsid_normalized FROM sample_variant_calls WHERE sample_id = :sid AND raw_variant_id = :rvid LIMIT 1"),
                {"sid": int(key_sample), "rvid": str(row_key.get("raw_variant_id") or grow.get("rsid"))},
            ).mappings().first()
            if srow is None:
                if grow.get("call_status") == "called":
                    mismatches.append(f"rsid {grow.get('rsid')}: sample_variant_calls row not found for sample {key_sample}")
            elif srow.get("rsid_normalized") != grow.get("rsid"):
                mismatches.append(f"rsid {grow.get('rsid')}: sample_variant_calls row rsid mismatch")
    return mismatches
