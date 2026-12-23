import logging
import re
from typing import Any, Dict, List, Optional

from app.services.canonical_pgx_loader import resolve_phenoconversion_rules
from app.services.pgx_severity_config import (
    SEVERITY_LEVELS,
    SEVERITY_RANK,
    derive_rule_severity,
)
from app.services.release_gate import assert_release_usable

logger = logging.getLogger(__name__)

_NOT_TESTED_TOKENS = ("not tested", "indeterminate", "unavailable", "incomplete", "unknown")
_PHENO_STRENGTH_RANK = {"strong_inhibitor": 3, "inducer": 2, "moderate_inhibitor": 1}


def _infer_patient_tier(gene: str, variant: str, genotype: str, phenotype: str) -> Optional[int]:
    pheno_l = (phenotype or "").strip().lower()
    allele_l = f"{variant or ''} {genotype or ''}".strip().lower()
    combined = f"{pheno_l} {allele_l}".strip()
    if not combined or _has_variant_token(combined, _NOT_TESTED_TOKENS):
        return None
    if "ultrarapid" in pheno_l or "*1xn" in allele_l or "*2xn" in allele_l:
        return 4
    if "rapid" in pheno_l or "*17" in allele_l:
        return 3
    if "poor" in pheno_l or "deficient" in pheno_l or "positive" in pheno_l:
        return 0
    if "intermediate" in pheno_l or "decreased" in pheno_l or "reduced" in pheno_l:
        return 1
    if "normal" in pheno_l or "extensive" in pheno_l or "negative" in pheno_l:
        return 2
    # Check well-known reduced/no-function star alleles
    if _has_variant_token(allele_l, ("*2a", "*13", "c.2846", "57:01", "15:02", "58:01", "*4/*4", "*5/*5", "*2/*2", "*3/*3")):
        return 0
    if _has_variant_token(allele_l, ("*1/*2", "*1/*3", "*1/*4", "*2", "*3", "*4", "rs622342")):
        return 1
    return None


def _load_active_release_cds_data(db_conn: Any) -> Dict[str, Any]:
    """Load PGx rules, deduplicated phenoconversion rules, DDIs, genes, and alleles from PostgreSQL."""
    data: Dict[str, Any] = {
        "release": None,
        "pgx_rules": [],
        "phenoconversion_rules": [],
        "drug_interactions": [],
        "genes": set(),
        "alleles": {},
    }
    if db_conn is None:
        return data

    cur = db_conn.cursor()
    release_id = None
    try:
        rel_row = cur.execute(
            "SELECT id, release_code, cpic_version, dpwg_version, pharmvar_version, "
            "clinical_validation_status, is_active FROM knowledge_releases "
            "WHERE is_active = TRUE ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if rel_row:
            data["release"] = dict(rel_row)
            release_id = rel_row["id"]
    except Exception as exc:
        logger.debug("CDS release load skipped: %s", exc)

    try:
        from app.config import get_settings
        enforce_approved = bool(get_settings().PGX_ENFORCE_APPROVED_ONLY)
    except Exception:
        enforce_approved = False

    try:
        cols = (
            "id, rule_class, gene_symbol, allele_or_phenotype, drug_name, drug_aliases, "
            "severity, action, rationale, cpic_level, "
            "(COALESCE(fda_label_flag, 'none') <> 'none') AS fda_label, "
            "dpwg_level, source, "
            "recommendation_key, normalized_phenotypes, condition_spec, "
            "source_authority, source_version, classification, evidence_level, "
            "fda_label_flag, valid_from_partial, approval_status"
        )
        approved_clause = "AND approval_status = 'approved' " if enforce_approved else ""
        try:
            if release_id is not None:
                pgx_rows = cur.execute(
                    f"SELECT {cols} "
                    "FROM master_pgx_rules "
                    f"WHERE (release_id = ? OR release_id IS NULL) AND approval_status <> 'superseded' {approved_clause}"
                    "ORDER BY id ASC",
                    (release_id,),
                ).fetchall()
            else:
                pgx_rows = cur.execute(
                    f"SELECT {cols} "
                    "FROM master_pgx_rules "
                    f"WHERE approval_status <> 'superseded' {approved_clause}"
                    "ORDER BY id ASC"
                ).fetchall()
        except Exception:
            if release_id is not None:
                pgx_rows = cur.execute(
                    "SELECT id, rule_class, gene_symbol, allele_or_phenotype, drug_name, drug_aliases, "
                    "severity, action, rationale, cpic_level, "
                    "(COALESCE(fda_label_flag, 'none') <> 'none') AS fda_label, dpwg_level, source "
                    "FROM master_pgx_rules WHERE release_id = ? OR release_id IS NULL ORDER BY id ASC",
                    (release_id,),
                ).fetchall()
            else:
                pgx_rows = cur.execute(
                    "SELECT id, rule_class, gene_symbol, allele_or_phenotype, drug_name, drug_aliases, "
                    "severity, action, rationale, cpic_level, "
                    "(COALESCE(fda_label_flag, 'none') <> 'none') AS fda_label, dpwg_level, source "
                    "FROM master_pgx_rules ORDER BY id ASC"
                ).fetchall()
        data["pgx_rules"] = [dict(r) for r in pgx_rows]
    except Exception as exc:
        logger.debug("master_pgx_rules CDS load skipped: %s", exc)

    try:
        if release_id is not None:
            pheno_rows = cur.execute(
                "SELECT id, release_id, perpetrator_drug, target_enzyme, effect, phenotype_shift, "
                "activity_score_adjustment, clinical_note, source "
                "FROM master_phenoconversion_rules "
                "WHERE release_id = ? OR release_id IS NULL ORDER BY id ASC",
                (release_id,),
            ).fetchall()
        else:
            pheno_rows = cur.execute(
                "SELECT id, release_id, perpetrator_drug, target_enzyme, effect, phenotype_shift, "
                "activity_score_adjustment, clinical_note, source "
                "FROM master_phenoconversion_rules ORDER BY id ASC"
            ).fetchall()

        data["phenoconversion_rules"] = resolve_phenoconversion_rules(pheno_rows)
    except Exception as exc:
        logger.debug("master_phenoconversion_rules CDS load skipped: %s", exc)

    try:
        if release_id is not None:
            ddi_rows = cur.execute(
                "SELECT id, drug_a, drug_b, severity, mechanism, clinical_effect, recommendation, evidence_level, source "
                "FROM master_drug_interactions WHERE release_id = ? OR release_id IS NULL ORDER BY id ASC",
                (release_id,),
            ).fetchall()
        else:
            ddi_rows = cur.execute(
                "SELECT id, drug_a, drug_b, severity, mechanism, clinical_effect, recommendation, evidence_level, source "
                "FROM master_drug_interactions ORDER BY id ASC"
            ).fetchall()
        data["drug_interactions"] = [dict(r) for r in ddi_rows]
    except Exception as exc:
        logger.debug("master_drug_interactions CDS load skipped: %s", exc)

    try:
        gene_rows = cur.execute("SELECT symbol FROM master_genes").fetchall()
        data["genes"] = {str(r["symbol"]).upper() for r in gene_rows if r["symbol"]}
        allele_rows = cur.execute(
            "SELECT gene_symbol, allele_name, rsid, function_status, activity_score FROM master_alleles"
        ).fetchall()
        for ar in allele_rows:
            d = dict(ar)
            data["alleles"][(str(d.get("gene_symbol") or "").upper(), str(d.get("allele_name") or "").lower())] = d
    except Exception as exc:
        logger.debug("master_genes/alleles CDS load skipped: %s", exc)

    return data


def _rule_matches_drug(rule: Dict[str, Any], drug_text: str) -> bool:
    dl = (drug_text or "").strip().lower()
    if not dl:
        return False
    r_drug = str(rule.get("drug_name") or "").strip().lower()
    if r_drug and (r_drug in dl or dl in r_drug):
        return True
    aliases = str(rule.get("drug_aliases") or "").strip()
    if aliases:
        for alias in re.split(r"[,;/|]+", aliases):
            a = alias.strip().lower()
            if a and (a in dl or dl in a):
                return True
    return False


def _match_db_pgx_rules(patient: Dict[str, Any], db_rules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Find matching master_pgx_rules rows for documented patient drug, gene, allele, and phenotype."""
    drug = (patient.get("current_drug") or "").strip()
    gene = (patient.get("gene") or "").strip().upper()
    variant = (patient.get("variant") or "").strip()
    genotype = (patient.get("genotype") or "").strip()
    phenotype = (patient.get("phenotype") or "").strip()
    pheno_l = phenotype.lower()
    combined_bio = f"{variant} {genotype} {phenotype}".lower()

    if not drug or _has_variant_token(combined_bio, _NOT_TESTED_TOKENS):
        return []
    if not (gene or variant or genotype or phenotype):
        return []

    tier = _infer_patient_tier(gene, variant, genotype, phenotype)
    matched: List[Dict[str, Any]] = []
    for r in db_rules:
        if str(r.get("approval_status") or "").strip().lower() == "superseded":
            continue
        if not _rule_matches_drug(r, drug):
            continue
        r_gene = str(r.get("gene_symbol") or "").strip().upper()
        # Match gene cleanly (handles HLA-B*57:01 vs gene=HLA-B, variant=*57:01)
        gene_ok = (not gene) or (r_gene == gene) or (gene in r_gene) or (r_gene in gene)
        if not gene_ok:
            continue

        cond = r.get("condition_spec")
        legacy_tiers = cond.get("legacy_tiers") if isinstance(cond, dict) else None
        norm_phenos = r.get("normalized_phenotypes") or []
        if legacy_tiers:
            if tier is None:
                continue
            if int(tier) in {int(t) for t in legacy_tiers}:
                matched.append(r)
        elif isinstance(norm_phenos, list) and norm_phenos:
            if any(str(p).strip().lower() in pheno_l for p in norm_phenos) or (
                tier in (0, 1) and any("poor" in str(p).lower() or "intermediate" in str(p).lower() or "decreased" in str(p).lower() or "slow" in str(p).lower() for p in norm_phenos)
            ):
                matched.append(r)
        else:
            expr = str(r.get("allele_or_phenotype") or "").strip()
            expr_l = expr.lower()
            if expr_l.startswith("tiers:"):
                if tier is None:
                    continue
                tier_nums = {
                    int(t.strip()) for t in expr_l.split(":", 1)[1].split(",") if t.strip().isdigit()
                }
                if tier in tier_nums:
                    matched.append(r)
            else:
                tokens = [tok.strip().lower() for tok in re.split(r"[,/|]+", expr) if tok.strip()]
                token_match = any(tok in combined_bio for tok in tokens)
                pheno_match = tier in (0, 1) and ("deficient" in expr_l or "positive" in expr_l or "*" in expr_l or "rs" in expr_l)
                if token_match or pheno_match:
                    matched.append(r)

    matched.sort(
        key=lambda r: (
            0 if str(r.get("approval_status") or "").strip().lower() == "approved" else 1,
            SEVERITY_RANK.get(str(r.get("severity") or ""), 99),
            int(r.get("id") or 0),
        )
    )
    return matched


def _ddi_drug_matches(term: str, active_drugs_lower: List[str]) -> bool:
    tl = (term or "").strip().lower()
    if not tl:
        return False
    # Handle grouped labels like "NSAIDs (Ibuprofen / Naproxen)"
    candidates = [p.strip() for p in re.split(r"[/(),]+", tl) if len(p.strip()) >= 4]
    if tl not in candidates:
        candidates.insert(0, tl)
    return any(cand in d or d in cand for cand in candidates for d in active_drugs_lower if d)


def _parse_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    if val is None:
        return default
    try:
        cleaned = str(val).replace(",", "").strip()
        m = re.search(r"[-+]?\d*\.?\d+", cleaned)
        if m:
            return float(m.group(0))
        return default
    except Exception:
        return default


def _first_lab(labs: Dict[str, Any], *keys: str) -> Optional[float]:
    for key in keys:
        entry = labs.get(key)
        if isinstance(entry, dict) and entry.get("value") is not None:
            parsed = _parse_float(entry.get("value"))
            if parsed is not None:
                return parsed
    return None


def _has_variant_token(text: str, tokens: tuple[str, ...]) -> bool:
    low = (text or "").lower()
    return any(tok in low for tok in tokens)


def evaluate_patient_cds(
    patient: Dict[str, Any],
    specialty_id: str,
    labs: Dict[str, Any],
    db_conn: Any = None,
    active_drugs: Optional[List[str]] = None,
) -> Dict[str, Any]:
    from fastapi import HTTPException
    from app.services.release_gate import allow_static_knowledge_fallback

    spec = (specialty_id or patient.get("specialty_id") or "").lower()
    db_data = _load_active_release_cds_data(db_conn) if db_conn is not None else None
    if db_conn is not None and not db_data and not allow_static_knowledge_fallback():
        raise HTTPException(
            status_code=503,
            detail="Clinical CDS knowledge base is unavailable; static fallback is disabled in production.",
        )
    if db_conn is None and not allow_static_knowledge_fallback():
        raise HTTPException(
            status_code=503,
            detail="Clinical CDS database connection is required; static fallback is disabled in production.",
        )
    matched_pgx_rules = _match_db_pgx_rules(patient, db_data["pgx_rules"]) if db_data else []

    global_class_a_b = _check_class_a_and_b(patient, labs, matched_pgx_rules=matched_pgx_rules)
    if global_class_a_b:
        res = global_class_a_b
    elif matched_pgx_rules and any(
        str(r.get("severity") or "").lower() in ("contraindicated", "critical", "major")
        or str(r.get("recommendation_key") or "").upper() in ("TOXICITY", "LACK OF EFFICACY")
        or str(r.get("rule_class") or "").lower() == "class a"
        for r in matched_pgx_rules
    ):
        top_rule = next(
            (
                r
                for r in matched_pgx_rules
                if str(r.get("severity") or "").lower() in ("contraindicated", "critical", "major")
                or str(r.get("recommendation_key") or "").upper() in ("TOXICITY", "LACK OF EFFICACY")
                or str(r.get("rule_class") or "").lower() == "class a"
            ),
            matched_pgx_rules[0],
        )
        res = _result_from_db_pgx_rule(patient, top_rule)
    elif "diabetes" in spec or "metabolic" in spec or "endocrin" in spec:
        res = _evaluate_diabetes(patient, labs, matched_pgx_rules=matched_pgx_rules)
    elif "cardio" in spec or "heart" in spec or "vascular" in spec:
        res = _evaluate_cardiovascular(patient, labs, matched_pgx_rules=matched_pgx_rules)
    elif "oncol" in spec or "cancer" in spec:
        res = _evaluate_oncology(patient, labs, matched_pgx_rules=matched_pgx_rules)
    elif "nephro" in spec or "renal" in spec:
        res = _evaluate_nephrology(patient, labs)
    elif "psych" in spec or "neuro" in spec:
        res = _evaluate_neuro_psych(patient, labs, spec, matched_pgx_rules=matched_pgx_rules)
    else:
        res = _evaluate_general_pgx(patient, labs, spec, matched_pgx_rules=matched_pgx_rules)

    med_list: List[str] = [str(m).strip() for m in (active_drugs or []) if str(m).strip()]
    cur_drug = str(patient.get("current_drug") or "").strip()
    if cur_drug and all(cur_drug.lower() != m.lower() for m in med_list):
        med_list.append(cur_drug)
    meds_lower = [m.lower() for m in med_list]

    pheno_alerts: List[Dict[str, Any]] = []
    ddi_alerts: List[Dict[str, Any]] = []

    if db_data:
        patient_gene = str(patient.get("gene") or "").strip().upper()
        for rule in db_data["phenoconversion_rules"]:
            perp = str(rule.get("perpetrator_drug") or "").strip()
            if perp and any(perp.lower() in m for m in meds_lower):
                eff = rule["effect"]
                needs_review = bool(rule.get("requires_pharmacist_review"))
                review_note = rule.get("pharmacist_review_note") or ""
                pheno_alerts.append({
                    "ruleId": rule.get("id"),
                    "releaseId": rule.get("release_id"),
                    "perpetrator": perp,
                    "targetEnzyme": rule["target_enzyme"],
                    "effect": eff,
                    "shift": rule.get("phenotype_shift") or "",
                    "clinicalNote": rule.get("clinical_note") or "",
                    "source": rule.get("source") or "PostgreSQL master_phenoconversion_rules",
                    "requiresPharmacistReview": needs_review,
                    "pharmacistReviewNote": review_note or None,
                    "conflictingRuleIds": rule.get("conflicting_rule_ids") or [],
                })
                enzyme_note = ""
                if patient_gene and rule["target_enzyme"] in patient_gene:
                    enzyme_note = f" Directly affects patient's target PGx enzyme ({patient_gene})."
                review_prefix = f"[PHARMACIST REVIEW REQUIRED] {review_note} " if needs_review and review_note else ""
                res["contributingFactors"].append({
                    "title": f"Phenoconversion: {perp} ({rule['target_enzyme']})",
                    "description": f"{review_prefix}{rule.get('clinical_note') or ''} Metabolic shift: {rule.get('phenotype_shift') or ''}.{enzyme_note}".strip(),
                    "badge": (
                        f"{eff.replace('_', ' ').title()} Alert (Pharmacist Review)"
                        if needs_review
                        else f"{eff.replace('_', ' ').title()} Alert"
                    ),
                    "type": "adverse",
                })

        for ddi in db_data["drug_interactions"]:
            if _ddi_drug_matches(ddi.get("drug_a") or "", meds_lower) and _ddi_drug_matches(ddi.get("drug_b") or "", meds_lower):
                sev = str(ddi.get("severity") or "Major")
                ddi_alerts.append({
                    "id": ddi.get("id"),
                    "drugA": ddi.get("drug_a"),
                    "drugB": ddi.get("drug_b"),
                    "severity": sev,
                    "mechanism": ddi.get("mechanism") or "",
                    "clinicalEffect": ddi.get("clinical_effect") or "",
                    "recommendation": ddi.get("recommendation") or "",
                    "source": ddi.get("source") or "PostgreSQL master_drug_interactions",
                })
                res["contributingFactors"].append({
                    "title": f"Drug-Drug Interaction: {ddi['drug_a']} + {ddi['drug_b']} ({sev})",
                    "description": f"{ddi.get('clinical_effect') or ddi.get('mechanism')}. {ddi.get('recommendation') or ''}".strip(),
                    "badge": f"DDI {sev} Alert",
                    "type": "adverse",
                })
                if sev.lower() == "contraindicated" and "CONTRAINDICATED" not in str(res.get("currentDrugStatus") or "").upper():
                    res["currentDrugStatus"] = f"CONTRAINDICATED (DDI) — {res.get('currentDrugStatus') or 'REVIEW REQUIRED'}"

    if matched_pgx_rules:
        res["dbRuleIdsMatched"] = [r["id"] for r in matched_pgx_rules if r.get("id") is not None]
        if db_data and db_data.get("release"):
            rel_code = db_data["release"].get("release_code") or "DB"
            rel_stat = db_data["release"].get("clinical_validation_status") or "provisional"
            res["evidenceLevel"] = f"{res.get('evidenceLevel', 'CPIC / FDA')} | Release: {rel_code} ({rel_stat})"

    res["phenoconversionAlerts"] = pheno_alerts
    res["drugInteractionAlerts"] = ddi_alerts

    for alt in res.get("alternatives", []):
        if "drugClass" in alt and "drug" not in alt:
            alt["drug"] = alt["drugClass"]
        elif "drug" in alt and "drugClass" not in alt:
            alt["drugClass"] = alt["drug"]

    gate_meta = assert_release_usable(
        "cds_evaluate",
        (db_data or {}).get("release"),
        require_validated=False,
    )
    res["provisional"] = gate_meta["provisional"]
    res["provisionalBanner"] = gate_meta["banner"]

    return res


def _result_from_db_pgx_rule(patient: Dict[str, Any], rule: Dict[str, Any]) -> Dict[str, Any]:
    drug = patient.get("current_drug") or rule.get("drug_name") or "Target Drug"
    gene = rule.get("gene_symbol") or patient.get("gene") or "PGx"
    bio = patient.get("variant") or patient.get("genotype") or patient.get("phenotype") or rule.get("allele_or_phenotype") or ""
    raw_sev = str(rule.get("severity") or "").strip()
    derived_sev = raw_sev if raw_sev in SEVERITY_LEVELS else derive_rule_severity(
        recommendation_key=str(rule.get("recommendation_key") or "REDUCE"),
        classification=rule.get("classification") or rule.get("rule_class"),
        fda_label_flag=str(rule.get("fda_label_flag") or ("boxed_warning" if rule.get("fda_label") else "none")),
        action_text=str(rule.get("action") or ""),
    )
    fda_boxed = bool(rule.get("fda_label")) or str(rule.get("fda_label_flag") or "") in ("boxed_warning", "contraindication")
    prefix = "CLASS A BLACK BOX WARNING" if fda_boxed else f"{str(rule.get('rule_class') or 'PGx').upper()} ALERT"
    rec_key = str(rule.get("recommendation_key") or "").upper()
    is_high_sev = derived_sev == "Critical" or rec_key in ("TOXICITY", "LACK OF EFFICACY")
    source_label = rule.get("source_authority") or rule.get("source") or "PostgreSQL master_pgx_rules"
    if rule.get("source_version") and rule.get("source_authority"):
        source_label = f"{rule['source_authority']} {rule['source_version']}"
    return {
        "primaryReason": f"{prefix}: {gene} ({bio}) with {drug}",
        "currentDrugStatus": "ACTIONABLE / Contraindicated — Clinical Review Required" if is_high_sev else "ACTIONABLE — Dose Adjustment Review Required",
        "currentDrugAction": rule.get("action") or f"Review {drug} dosing for {gene} {bio}.",
        "currentDrugRationale": rule.get("rationale") or f"Matched database PGx rule for {gene} and {drug}.",
        "recommendationKey": rec_key or None,
        "severity": derived_sev,
        "approvalStatus": rule.get("approval_status") or "draft",
        "sourceAuthority": rule.get("source_authority") or rule.get("source"),
        "sourceVersion": rule.get("source_version"),
        "contributingFactors": [
            {
                "title": f"{gene} Biomarker ({bio})",
                "description": rule.get("rationale") or "",
                "badge": source_label,
                "type": "genomic",
            }
        ],
        "alternatives": [],
        "evidenceLevel": source_label,
    }


def _check_class_a_and_b(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Dict[str, Any]]:
    drug = (patient.get("current_drug") or "").lower()
    gene = (patient.get("gene") or "").upper()
    variant = (patient.get("variant") or "").upper()
    genotype = (patient.get("genotype") or "").upper()
    phenotype = (patient.get("phenotype") or "").lower()
    allele_text = f"{variant} {genotype}".upper()
    db_rule = matched_pgx_rules[0] if matched_pgx_rules else None

    if any(d in drug for d in ("capecitabine", "fluorouracil", "5-fu", "xeloda")):
        if _has_variant_token(phenotype, ("not tested", "indeterminate", "unavailable")) or not (allele_text.strip() or phenotype.strip()):
            return None
        is_dpyd_variant = _has_variant_token(allele_text, ("*2A", "*13", "C.1905", "C.2846", "C.1129"))
        is_dpyd_pheno = ("DPYD" in gene or is_dpyd_variant) and _has_variant_token(phenotype, ("poor", "intermediate", "deficient"))
        if is_dpyd_variant or is_dpyd_pheno:
            is_complete = "poor" in phenotype or "*2A/*2A" in allele_text
            db_boxed = bool(db_rule and db_rule.get("fda_label"))
            reason_prefix = "CLASS A BLACK BOX WARNING" if db_boxed else "CLASS A SAFETY ALERT"
            return {
                "primaryReason": f"{reason_prefix}: DPYD Reduced/No Function Variant (Fluoropyrimidine Toxicity Risk)",
                "currentDrugStatus": "Contraindicated — Consult Oncology" if is_complete else "ACTIONABLE: Dose Reduction Review Required",
                "currentDrugAction": (
                    (db_rule.get("action") if db_rule and db_rule.get("action") else None)
                    or (
                        "Avoid standard-dose fluoropyrimidines and review non-DPYD alternatives with oncology."
                        if is_complete
                        else "Evaluate starting dose reduction per provisional CPIC/FDA guidance with hematologic monitoring."
                    )
                ),
                "currentDrugRationale": (
                    (db_rule.get("rationale") if db_rule and db_rule.get("rationale") else None)
                    or (
                        f"Documented DPYD variant/phenotype ({variant or genotype or phenotype}) reduces dihydropyrimidine "
                        "dehydrogenase clearance of 5-FU/capecitabine."
                    )
                ),
                "contributingFactors": [
                    {
                        "title": f"DPYD Reduced/Deficient Biomarker ({variant or genotype or phenotype})",
                        "description": "Impaired DPD clearance increases risk of severe neutropenia, mucositis, and neurotoxicity.",
                        "badge": (db_rule.get("source") if db_rule and db_rule.get("source") else "Class A Safety Alert (CPIC/FDA)"),
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Non-fluoropyrimidine or reduced-dose regimen per oncology protocol",
                        "dosing": "Per treating oncologist and CPIC DPYD activity score",
                        "clinicalAdvantage": "Avoids full-dose fluoropyrimidine accumulation in DPD deficiency.",
                        "renalImpact": "Evaluate baseline renal/hepatic function",
                        "guidelineTier": "Provisional CPIC / FDA Label Alert",
                    }
                ],
                "evidenceLevel": (db_rule.get("source") if db_rule and db_rule.get("source") else "Provisional FDA Boxed Warning / CPIC Reference Rule"),
            }

    if any(d in drug for d in ("abacavir", "ziagen", "triumeq", "epzicom")):
        is_pos = "57:01" in allele_text or ("HLA-B" in gene and "positive" in phenotype and "negative" not in phenotype)
        if is_pos:
            return {
                "primaryReason": "CLASS A HARD STOP: HLA-B*57:01 Positive (Hypersensitivity Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "Avoid or discontinue Abacavir and consult prescriber for alternative NRTI backbone.",
                "currentDrugRationale": "Documented HLA-B*57:01 positive status carries a high risk of severe systemic abacavir hypersensitivity.",
                "contributingFactors": [
                    {
                        "title": "HLA-B*57:01 Positive Carrier Status",
                        "description": "Associated with severe immune-mediated abacavir hypersensitivity reaction.",
                        "badge": "Class A Hard Stop (FDA/CPIC)",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Non-abacavir NRTI backbone (e.g., Tenofovir-based regimen)",
                        "dosing": "Per HIV specialist protocol",
                        "clinicalAdvantage": "Avoids HLA-B*57:01 hypersensitivity hazard.",
                        "renalImpact": "Monitor renal function prior to initiation",
                        "guidelineTier": "Provisional CPIC Level A Alert",
                    }
                ],
                "evidenceLevel": "Provisional FDA Boxed Warning / CPIC Reference Rule",
            }

    if "carbamazepine" in drug or "tegretol" in drug:
        is_pos = "15:02" in allele_text or ("HLA-B" in gene and "positive" in phenotype and "negative" not in phenotype)
        if is_pos:
            return {
                "primaryReason": "CLASS A HARD STOP: HLA-B*15:02 Positive (SJS/TEN Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / REVIEW ALTERNATIVE",
                "currentDrugAction": "Avoid Carbamazepine/Oxcarbazepine unless clinically cleared; consult neurology.",
                "currentDrugRationale": "Documented HLA-B*15:02 carrier status confers elevated SJS/TEN risk.",
                "contributingFactors": [
                    {
                        "title": "HLA-B*15:02 Positive Allele",
                        "description": "Associated with Stevens-Johnson syndrome and toxic epidermal necrolysis.",
                        "badge": "Class A Hard Stop (FDA/CPIC)",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Non-aromatic anticonvulsant alternative (e.g., Levetiracetam)",
                        "dosing": "Per neurology specialist",
                        "clinicalAdvantage": "Does not share HLA-B*15:02 SJS/TEN association.",
                        "renalImpact": "Adjust for renal clearance as needed",
                        "guidelineTier": "Provisional CPIC Level A Alert",
                    }
                ],
                "evidenceLevel": "Provisional FDA Boxed Warning / CPIC Reference Rule",
            }

    if any(d in drug for d in ("codeine", "tramadol", "ultram")):
        if ("CYP2D6" in gene or gene == "") and ("ultrarapid" in phenotype or "*1/*1XN" in allele_text or "*2/*2XN" in allele_text):
            return {
                "primaryReason": "CLASS B CONTRAINDICATION: CYP2D6 Ultrarapid Metabolizer (Opioid Toxicity Risk)",
                "currentDrugStatus": "CONTRAINDICATED / AVOID",
                "currentDrugAction": "Avoid Codeine/Tramadol and select a non-CYP2D6 analgesic.",
                "currentDrugRationale": "CYP2D6 ultrarapid metabolism increases conversion to active morphine/M1 metabolites.",
                "contributingFactors": [
                    {
                        "title": "CYP2D6 Ultrarapid Metabolizer Phenotype",
                        "description": "Accelerated pro-drug bioactivation increases respiratory depression hazard.",
                        "badge": "Class B FDA/CPIC Alert",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Non-CYP2D6 Analgesic",
                        "dosing": "Per treating clinician pain protocol",
                        "clinicalAdvantage": "Avoids CYP2D6 ultrarapid conversion.",
                        "renalImpact": "Standard clinical monitoring",
                        "guidelineTier": "Provisional CPIC Level A Alert",
                    }
                ],
                "evidenceLevel": "Provisional FDA Boxed Warning / CPIC Reference Rule",
            }
        if ("CYP2D6" in gene or gene == "") and _has_variant_token(phenotype + " " + allele_text, ("poor", "*4/*4", "*5/*5", "phenoconvert")):
            return {
                "primaryReason": "CLASS B / PHENOCONVERSION WARNING: CYP2D6 Poor Metabolizer (Reduced Analgesic Activation)",
                "currentDrugStatus": "INEFFECTIVE / ALTERNATIVE ADVISED",
                "currentDrugAction": "Review non-CYP2D6 analgesic options with treating clinician.",
                "currentDrugRationale": "Reduced CYP2D6 activity impairs pro-drug bioactivation of codeine/tramadol.",
                "contributingFactors": [
                    {
                        "title": "CYP2D6 Poor Metabolizer / Phenoconversion",
                        "description": "Diminished conversion to active opioid metabolite.",
                        "badge": "CPIC/FDA Reference Alert",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Non-CYP2D6 Analgesic",
                        "dosing": "Per clinical pain protocol",
                        "clinicalAdvantage": "Independent of CYP2D6 bioactivation.",
                        "renalImpact": "Standard monitoring",
                        "guidelineTier": "Provisional CPIC Reference",
                    }
                ],
                "evidenceLevel": "Provisional CPIC/FDA Reference Rule",
            }

    if any(d in drug for d in ("clopidogrel", "plavix")):
        is_cyp2c19_allele = _has_variant_token(allele_text, ("*2", "*3"))
        is_cyp2c19_pheno = ("CYP2C19" in gene or is_cyp2c19_allele) and _has_variant_token(phenotype, ("poor", "intermediate"))
        if is_cyp2c19_allele or is_cyp2c19_pheno:
            return {
                "primaryReason": "CLASS A SAFETY ALERT: CYP2C19 Reduced Function (Reduced Clopidogrel Activation)",
                "currentDrugStatus": "ACTIONABLE — REVIEW ALTERNATIVE ANTIPLATELET",
                "currentDrugAction": "Review non-CYP2C19 P2Y12 inhibitor (e.g., Ticagrelor or Prasugrel if not contraindicated) with cardiology.",
                "currentDrugRationale": (
                    f"Patient carries documented CYP2C19 reduced-function evidence ({variant or genotype or phenotype}), "
                    "which can diminish clopidogrel active metabolite formation."
                ),
                "contributingFactors": [
                    {
                        "title": f"CYP2C19 Reduced Function ({variant or genotype or phenotype})",
                        "description": "Impaired CYP2C19 bioactivation may reduce antiplatelet effect.",
                        "badge": "Provisional FDA/CPIC Alert",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Alternative P2Y12 Inhibitor (e.g., Ticagrelor or Prasugrel)",
                        "dosing": "Per cardiology evaluation and bleeding risk assessment",
                        "clinicalAdvantage": "Not dependent on CYP2C19 bioactivation.",
                        "renalImpact": "Monitor renal function per label",
                        "guidelineTier": "Provisional CPIC Antiplatelet Alert",
                    }
                ],
                "evidenceLevel": "Provisional FDA Boxed Warning / CPIC Reference Rule",
            }

    if "allopurinol" in drug or "zyloprim" in drug:
        if "58:01" in allele_text or ("HLA-B" in gene and "positive" in phenotype and "negative" not in phenotype):
            return {
                "primaryReason": "CLASS A SAFETY ALERT: HLA-B*58:01 Positive (Severe Cutaneous Adverse Reaction Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "Avoid Allopurinol and consult clinician for alternative urate-lowering therapy.",
                "currentDrugRationale": "Documented HLA-B*58:01 carrier status elevates SJS/TEN/DRESS risk.",
                "contributingFactors": [
                    {
                        "title": "HLA-B*58:01 Positive Allele",
                        "description": "Associated with severe hypersensitivity reactions to allopurinol.",
                        "badge": "Provisional CPIC/FDA Alert",
                        "type": "genomic",
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Alternative urate-lowering agent (e.g., Febuxostat if clinically appropriate)",
                        "dosing": "Per rheumatology/prescriber review",
                        "clinicalAdvantage": "Avoids HLA-B*58:01 allopurinol hypersensitivity risk.",
                        "renalImpact": "Assess renal/cardiovascular comorbidities",
                        "guidelineTier": "Provisional CPIC Alert",
                    }
                ],
                "evidenceLevel": "Provisional CPIC / ACR Reference Rule",
            }

    if any(d in drug for d in ("rasburicase", "pegloticase", "elitek", "krystexxa")):
        is_g6pd_def = ("G6PD" in gene or "G6PD" in allele_text) and _has_variant_token(phenotype + " " + allele_text, ("deficient", "positive")) and "negative" not in phenotype and "normal" not in phenotype
        if is_g6pd_def:
            return {
                "primaryReason": "CLASS A SAFETY ALERT: G6PD Deficiency (Acute Hemolysis Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "Avoid urate oxidase therapy and review alternatives immediately.",
                "currentDrugRationale": "Documented G6PD deficiency poses acute hemolytic risk with recombinant urate oxidases.",
                "contributingFactors": [
                    {
                        "title": "G6PD Deficiency Status",
                        "description": "High susceptibility to oxidative hemolysis and methemoglobinemia.",
                        "badge": "Provisional FDA Boxed Warning",
                        "type": "genomic",
                    }
                ],
                "alternatives": [],
                "evidenceLevel": "Provisional FDA Label Reference Rule",
            }

    return None


def _insufficient_data_result(reason: str, missing_items: List[str], evidence_level: str) -> Dict[str, Any]:
    return {
        "primaryReason": reason,
        "currentDrugStatus": "INSUFFICIENT DATA — VERIFICATION REQUIRED",
        "currentDrugAction": f"Record required data ({', '.join(missing_items)}) and perform clinician review before acting.",
        "currentDrugRationale": (
            f"Automated CDS evaluation cannot confirm dosing appropriateness or organ-function thresholds because "
            f"required input data are missing: {', '.join(missing_items)}."
        ),
        "contributingFactors": [
            {
                "title": "Missing Clinical / Laboratory Inputs",
                "description": f"Missing: {', '.join(missing_items)}. No synthetic defaults are substituted.",
                "badge": "Data Unavailable",
                "type": "data_gap",
            }
        ],
        "alternatives": [],
        "evidenceLevel": evidence_level,
    }


def _evaluate_diabetes(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    current_drug = patient.get("current_drug") or "Unspecified Diabetes Regimen"
    current_dose = patient.get("current_dose") or ""

    hba1c = _first_lab(labs, "db-hba1c", "dm-hba1c", "hba1c")
    egfr = _first_lab(labs, "db-egfr", "dm-egfr", "egfr")
    b12 = _first_lab(labs, "db-b12", "b12")
    acr = _first_lab(labs, "db-acr", "acr")

    missing = []
    if egfr is None:
        missing.append("eGFR")
    if hba1c is None:
        missing.append("HbA1c")
    if egfr is None:
        return _insufficient_data_result(
            "Diabetes CDS Incomplete — Missing Renal Function (eGFR)",
            missing,
            "ADA / KDIGO Reference Rules (Provisional)",
        )

    factors: List[Dict[str, Any]] = []
    is_metformin = "metformin" in current_drug.lower()

    if is_metformin and egfr < 30:
        current_status = "CONTRAINDICATED — DISCONTINUE REVIEW"
        action = "Review immediate Metformin discontinuation for eGFR < 30 mL/min."
        rationale = f"Recorded eGFR is {egfr} mL/min/1.73 m² (< 30), where Metformin carries lactic acidosis risk."
    elif is_metformin and egfr < 45:
        current_status = "DOSE ADJUSTMENT REVIEW REQUIRED"
        action = "Evaluate Metformin dose reduction/cap and monitor renal function."
        rationale = f"Recorded eGFR is {egfr} mL/min/1.73 m² (30-44 mL/min)."
    else:
        current_status = "CLINICAL REVIEW REQUIRED" if hba1c is None else "EVALUATED ON RECORDED LABS"
        dose_note = f" ({current_dose})" if current_dose else ""
        hba1c_note = f"HbA1c {hba1c}% recorded." if hba1c is not None else "HbA1c not recorded."
        action = f"Review {current_drug}{dose_note} with recorded eGFR ({egfr} mL/min)."
        rationale = f"Recorded eGFR is {egfr} mL/min/1.73 m². {hba1c_note}"

    gene = (patient.get("gene") or "").upper()
    genotype = (patient.get("genotype") or "").upper()
    alternatives: List[Dict[str, Any]] = []
    db_oct1_rule = next(
        (r for r in (matched_pgx_rules or []) if "slc22a1" in str(r.get("gene_symbol") or "").lower()),
        None,
    )
    if "SLC22A1" in gene or "OCT1" in gene or "RS622342" in genotype or db_oct1_rule is not None:
        factors.append({
            "title": "SLC22A1 (OCT1) Transporter Marker Recorded",
            "description": (
                f"Recorded genomic context: {gene} {genotype}. "
                + (
                    db_oct1_rule.get("rationale")
                    if db_oct1_rule and db_oct1_rule.get("rationale")
                    else "Verify clinical significance."
                )
            ),
            "badge": (db_oct1_rule.get("source") if db_oct1_rule and db_oct1_rule.get("source") else "Pharmacogenomic Note"),
            "type": "genomic",
        })
        if db_oct1_rule is not None and egfr >= 30:
            if egfr >= 45:
                current_status = "Continue (Evaluate Adjunct Therapy)"
            else:
                current_status = "Modify / Dose Adjustment Review Required"
            action = db_oct1_rule.get("action") or action
            alternatives = [
                {
                    "rank": 1,
                    "drugClass": "Empagliflozin (SGLT2i Adjunct)",
                    "dosing": "Per ADA/KDIGO renal criteria (check eGFR >= 20)",
                    "clinicalAdvantage": "Cardioprotective and renoprotective glycemic adjunct independent of OCT1 hepatic uptake.",
                    "renalImpact": f"Recorded eGFR: {egfr} mL/min/1.73 m²",
                    "guidelineTier": db_oct1_rule.get("source") or "ADA / EASD Reference",
                },
                {
                    "rank": 2,
                    "drugClass": "Semaglutide (GLP-1RA Adjunct)",
                    "dosing": "Per ADA/EASD glycemic/cardiovascular protocol",
                    "clinicalAdvantage": "OCT1-independent incretin efficacy with cardiovascular benefit.",
                    "renalImpact": f"Recorded eGFR: {egfr} mL/min/1.73 m²",
                    "guidelineTier": db_oct1_rule.get("source") or "ADA / EASD Reference",
                },
            ]
    if b12 is not None and b12 < 200:
        factors.append({
            "title": f"Low Recorded Vitamin B12 ({b12} pg/mL)",
            "description": "Recorded B12 below 200 pg/mL threshold.",
            "badge": "Lab Flag",
            "type": "adverse",
        })
    if acr is not None and acr >= 30:
        factors.append({
            "title": f"Elevated Recorded Urine ACR ({acr} mg/g)",
            "description": "Recorded ACR >= 30 mg/g threshold.",
            "badge": "Organ Safety Flag",
            "type": "organ",
        })

    return {
        "primaryReason": f"Diabetes Regimen Review (Recorded eGFR {egfr} mL/min)",
        "currentDrugStatus": current_status,
        "currentDrugAction": action,
        "currentDrugRationale": rationale,
        "contributingFactors": factors,
        "alternatives": alternatives,
        "evidenceLevel": (db_oct1_rule.get("source") if db_oct1_rule and db_oct1_rule.get("source") else "Provisional ADA / KDIGO Reference Rules"),
    }


def _evaluate_cardiovascular(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    drug = (patient.get("current_drug") or "Unspecified Cardiovascular Regimen")
    drug_l = drug.lower()
    gene = (patient.get("gene") or "").upper()
    variant = (patient.get("variant") or "").upper()
    genotype = (patient.get("genotype") or "").upper()
    phenotype = (patient.get("phenotype") or "").lower()

    inr = _first_lab(labs, "cv-inr", "card-inr", "inr")
    egfr = _first_lab(labs, "cv-egfr", "egfr")
    factors: List[Dict[str, Any]] = []

    is_vka = any(k in drug_l for k in ("warfarin", "acenocoumarol", "coumadin"))
    has_warfarin_pgx = (
        any(g in gene for g in ("CYP2C9", "VKORC1"))
        and _has_variant_token(f"{phenotype} {variant} {genotype}".lower(), ("poor", "intermediate", "sensitive", "*2", "*3", "a/a", "g/a"))
    )

    if is_vka and inr is None and not has_warfarin_pgx:
        return _insufficient_data_result(
            f"Cardiovascular CDS Incomplete for {drug}",
            ["INR", "Verified CYP2C9/VKORC1 Genotype"],
            "Provisional CPIC / ACC Reference Rules",
        )

    if has_warfarin_pgx:
        factors.append({
            "title": f"Recorded Sensitivity Variant ({gene} {variant or genotype})",
            "description": "Decreased S-warfarin clearance / increased VKOR sensitivity recorded.",
            "badge": "Provisional CPIC Rule",
            "type": "genomic",
        })
    if inr is not None and inr < 2.0:
        factors.append({
            "title": f"Recorded Low INR ({inr})",
            "description": "INR below standard 2.0-3.0 reference target; correlate clinically.",
            "badge": "Coagulation Lab Flag",
            "type": "organ",
        })
    elif inr is not None and inr > 3.5:
        factors.append({
            "title": f"Recorded Elevated INR ({inr})",
            "description": "Elevated INR above 3.5; correlate bleeding risk.",
            "badge": "Coagulation Safety Flag",
            "type": "adverse",
        })

    if matched_pgx_rules:
        for r in matched_pgx_rules[:2]:
            factors.append({
                "title": f"DB PGx Rule: {r.get('gene_symbol')} ({r.get('allele_or_phenotype')})",
                "description": r.get("action") or r.get("rationale") or "",
                "badge": r.get("source") or "PostgreSQL master_pgx_rules",
                "type": "genomic",
            })

    if not factors:
        return _insufficient_data_result(
            f"No Verified PGx or Threshold Alert Computed for {drug}",
            ["Verified CYP/VKORC1 genotype or targeted lab values"],
            "Provisional ACC / CPIC Reference Rules",
        )

    return {
        "primaryReason": f"Cardiovascular Evaluation for {drug}",
        "currentDrugStatus": "CLINICAL REVIEW ADVISED",
        "currentDrugAction": f"Correlate recorded biomarkers for {drug} (eGFR: {egfr if egfr is not None else 'Not recorded'}).",
        "currentDrugRationale": "Findings are derived strictly from recorded laboratory and genetic fields.",
        "contributingFactors": factors,
        "alternatives": [],
        "evidenceLevel": "Provisional AHA/ACC & CPIC Reference Rules",
    }


def _evaluate_nephrology(patient: Dict[str, Any], labs: Dict[str, Any]) -> Dict[str, Any]:
    egfr = _first_lab(labs, "ne-egfr", "egfr")
    k = _first_lab(labs, "ne-k", "k")
    creat = _first_lab(labs, "ne-creat", "creat")

    if egfr is None and k is None and creat is None:
        return _insufficient_data_result(
            "Nephrology CDS Incomplete — Renal Labs Missing",
            ["eGFR", "Serum Potassium", "Creatinine"],
            "Provisional KDIGO Reference Rules",
        )

    factors: List[Dict[str, Any]] = []
    if egfr is not None and egfr < 30:
        factors.append({
            "title": f"Recorded Reduced eGFR ({egfr} mL/min/1.73 m²)",
            "description": "eGFR below 30 mL/min/1.73 m² threshold.",
            "badge": "Renal Function Alert",
            "type": "organ",
        })
    if k is not None and k > 5.0:
        factors.append({
            "title": f"Recorded Elevated Potassium ({k} mEq/L)",
            "description": "Serum potassium exceeds 5.0 mEq/L.",
            "badge": "Electrolyte Alert",
            "type": "adverse",
        })

    if not factors:
        return {
            "primaryReason": "Nephrology Lab Check Complete (No Threshold Breach on Recorded Labs)",
            "currentDrugStatus": "RECORDED LABS WITHIN THRESHOLD",
            "currentDrugAction": "Review medication renal dosing requirements with treating clinician.",
            "currentDrugRationale": f"Recorded labs reviewed (eGFR={egfr}, K+={k}, Cr={creat}).",
            "contributingFactors": [],
            "alternatives": [],
            "evidenceLevel": "Provisional KDIGO Reference Rules",
        }

    return {
        "primaryReason": "Nephrology Threshold Alert on Recorded Labs",
        "currentDrugStatus": "DOSE ADJUSTMENT / MONITORING REVIEW REQUIRED",
        "currentDrugAction": "Review renally cleared agents and RAAS inhibitors against recorded renal labs.",
        "currentDrugRationale": f"Alert triggered from recorded lab observations (eGFR={egfr}, K+={k}).",
        "contributingFactors": factors,
        "alternatives": [],
        "evidenceLevel": "Provisional KDIGO Reference Rules",
    }


def _evaluate_oncology(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    dpyd = (patient.get("phenotype") or "").strip()
    anc = _first_lab(labs, "on-anc", "anc")
    if not dpyd and anc is None:
        return _insufficient_data_result(
            "Oncology CDS Incomplete — Required Genotype/CBC Missing",
            ["DPYD/UGT1A1 Genotype", "ANC/CBC"],
            "Provisional Oncology Reference Rules",
        )
    factors = [
        {
            "title": f"DB PGx Rule: {r.get('gene_symbol')} ({r.get('allele_or_phenotype')})",
            "description": r.get("action") or r.get("rationale") or "",
            "badge": r.get("source") or "PostgreSQL master_pgx_rules",
            "type": "genomic",
        }
        for r in (matched_pgx_rules or [])[:2]
    ]
    return {
        "primaryReason": "Oncology Pharmacotherapy Review Required",
        "currentDrugStatus": "ONCOLOGY CLINICIAN REVIEW REQUIRED",
        "currentDrugAction": "Correlate DPYD/UGT1A1 phenotype and ANC prior to systemic dosing.",
        "currentDrugRationale": "Automated rule engine does not authorize oncology cycle dosing autonomously.",
        "contributingFactors": factors,
        "alternatives": [],
        "evidenceLevel": "Provisional NCCN / CPIC Reference Rules",
    }


def _evaluate_neuro_psych(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    spec: str,
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    drug = patient.get("current_drug") or "Psychotropic Regimen"
    gene = (patient.get("gene") or "").upper()
    phenotype = (patient.get("phenotype") or "").strip()
    pheno_l = phenotype.lower()

    if not phenotype or _has_variant_token(pheno_l, ("not tested", "indeterminate", "unavailable", "incomplete")):
        return _insufficient_data_result(
            f"Neurology/Psychiatry PGx Status Unavailable for {drug}",
            [f"{gene or 'CYP2C19/CYP2D6'} Verified Phenotype"],
            "Provisional CPIC Psychotropic Reference Rules",
        )

    if "poor" in pheno_l:
        return {
            "primaryReason": f"Documented {gene or 'CYP'} Poor Metabolizer Phenotype with {drug}",
            "currentDrugStatus": "DOSE ADJUSTMENT / SWITCH REVIEW RECOMMENDED",
            "currentDrugAction": f"Review {drug} dose reduction or alternative with prescribing clinician.",
            "currentDrugRationale": f"Documented phenotype '{phenotype}' may increase systemic exposure.",
            "contributingFactors": [
                {
                    "title": f"{gene or 'PGx'} Poor Metabolizer Phenotype",
                    "description": f"Recorded phenotype: {phenotype}.",
                    "badge": "Provisional CPIC Rule",
                    "type": "genomic",
                }
            ],
            "alternatives": [],
            "evidenceLevel": "Provisional CPIC Reference Rules",
        }

    if "ultrarapid" in pheno_l or "rapid" in pheno_l:
        return {
            "primaryReason": f"Documented {gene or 'CYP'} Rapid/Ultrarapid Metabolizer Phenotype with {drug}",
            "currentDrugStatus": "MONITOR EFFICACY / CONSIDER ALTERNATIVE",
            "currentDrugAction": f"Evaluate increased clearance risk for {drug}.",
            "currentDrugRationale": f"Recorded phenotype '{phenotype}' may reduce drug exposure.",
            "contributingFactors": [
                {
                    "title": f"{gene or 'PGx'} Rapid/Ultrarapid Phenotype",
                    "description": f"Recorded phenotype: {phenotype}.",
                    "badge": "Provisional CPIC Rule",
                    "type": "genomic",
                }
            ],
            "alternatives": [],
            "evidenceLevel": "Provisional CPIC Reference Rules",
        }

    return {
        "primaryReason": f"Documented {gene or 'PGx'} Phenotype ({phenotype}) Reviewed with {drug}",
        "currentDrugStatus": "STANDARD MONITORING (CLINICIAN CORRELATION REQUIRED)",
        "currentDrugAction": f"No poor/ultrarapid alert recorded for {phenotype}; verify co-medications (phenoconversion).",
        "currentDrugRationale": f"Recorded phenotype '{phenotype}' reviewed for {drug}.",
        "contributingFactors": [],
        "alternatives": [],
        "evidenceLevel": "Provisional CPIC Reference Rules",
    }


def _evaluate_general_pgx(
    patient: Dict[str, Any],
    labs: Dict[str, Any],
    spec: str,
    matched_pgx_rules: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    if matched_pgx_rules:
        return _result_from_db_pgx_rule(patient, matched_pgx_rules[0])
    phenotype = (patient.get("phenotype") or "").strip()
    if not phenotype and not labs:
        return _insufficient_data_result(
            f"Specialty Evaluation ({spec.title() or 'General'}) — Insufficient Data",
            ["Verified Genotype/Phenotype", "Relevant Organ Labs"],
            "Provisional Clinical Decision Support",
        )
    return {
        "primaryReason": f"Specialty Pharmacotherapy Evaluation ({spec.title() or 'General'}) — Review Required",
        "currentDrugStatus": "CLINICIAN VERIFICATION REQUIRED",
        "currentDrugAction": "Correlate recorded PGx and clinical data; absence of an automated alert does not exclude risk.",
        "currentDrugRationale": f"Specialty '{spec or 'general'}' lacks specific automated dosing rules in CDS engine.",
        "contributingFactors": [],
        "alternatives": [],
        "evidenceLevel": "Provisional Clinical Decision Support (Ungoverned Specialty)",
    }
