"""Pre-render PGx Clinical Report Consistency Validator (Hard Safety Rule 6).

Runs before PDF rendering (and on report assembly verification) to fail closed
on any internal contradiction between executive metrics, gene calls, priority
cards, plain-language summary rows, or specialty directory rows.
"""

from __future__ import annotations

from typing import Any

from app.services.pgx_source_trace import validate_source_trace


class ReportConsistencyError(ValueError):
    """Raised when a report payload violates internal clinical consistency invariants."""

    def __init__(self, violations: list[str]):
        self.violations = list(violations)
        msg = "Report consistency validation failed: " + "; ".join(self.violations)
        super().__init__(msg)


def validate_report_consistency(payload: dict[str, Any]) -> None:
    """Validate structural, mathematical, and safety invariants across the full report payload."""
    if not isinstance(payload, dict):
        raise ReportConsistencyError(["Payload must be a dictionary."])

    violations: list[str] = []

    exec_m = payload.get("executive_metrics") or {}
    state_counts = exec_m.get("state_counts") or {}
    tier_counts = exec_m.get("tier_counts") or {}
    inferred_counts = exec_m.get("inferred_absence_tier_counts") or {}

    gene_results = payload.get("gene_results") or []
    consolidated_genes = payload.get("consolidated_gene_results") or []
    drug_results = payload.get("drug_results") or []
    actionable_drugs = payload.get("actionable_drugs") or []
    inferred_drugs = payload.get("actionable_inferred_absence_drugs") or []
    specialty_dir = payload.get("specialty_directory") or []
    action_plan = payload.get("immediate_action_plan") or {}
    plain_summary = payload.get("plain_language_summary") or {}

    # 1. Track per-gene state and diplotypes consistently across ALL sections
    gene_state_by_sym: dict[str, str] = {}
    gene_diplotype_by_sym: dict[str, str] = {}

    def _record_gene(gsym: Any, dip: Any, st: Any, src_label: str) -> None:
        if not gsym:
            return
        g = str(gsym)
        dip_norm = str(dip or "").strip()
        if st is not None:
            st_norm = str(st).strip()
            prev_st = gene_state_by_sym.get(g)
            if prev_st is None:
                gene_state_by_sym[g] = st_norm
            elif prev_st != st_norm:
                violations.append(
                    f"Gene '{g}' has conflicting state '{dip_norm}/{st_norm}' in {src_label} vs '{prev_st}'."
                )
        if dip is not None or g in gene_diplotype_by_sym:
            prev_dip = gene_diplotype_by_sym.get(g)
            if prev_dip is None:
                gene_diplotype_by_sym[g] = dip_norm
            elif prev_dip != dip_norm:
                violations.append(
                    f"Gene '{g}' shows different diplotype '{dip_norm or 'None'}' in {src_label} vs '{prev_dip or 'None'}'."
                )

    for g in gene_results:
        _record_gene(g.get("gene_symbol"), g.get("diplotype"), g.get("state"), "gene_results")
    for g in consolidated_genes:
        _record_gene(g.get("gene_symbol"), g.get("diplotype"), g.get("state"), "consolidated_gene_results")

    # 2. Summary counts equal sum of rows
    drugs_evaluated = exec_m.get("drugs_evaluated")
    if drugs_evaluated != len(drug_results):
        violations.append(
            f"executive_metrics.drugs_evaluated ({drugs_evaluated}) != len(drug_results) ({len(drug_results)})."
        )
    if sum(int(v) for v in state_counts.values()) != len(drug_results):
        violations.append(
            f"Sum of state_counts ({sum(int(v) for v in state_counts.values())}) != len(drug_results) ({len(drug_results)})."
        )
    # Item 1a: tier_counts must equal the ONE decisions list (every drug with a
    # tier: Actionable + inferred-from-absence + Standard states).
    _exp_tier_counts = {"Toxicity": 0, "Inefficacy": 0, "Reduced Dose": 0, "Increased Dose": 0, "Standard": 0}
    for _d in drug_results:
        # Phase 5: preview results are excluded from headline decision counts.
        if _d.get("is_preview_result"):
            continue
        if _d.get("tier") in _exp_tier_counts:
            _exp_tier_counts[_d["tier"]] += 1
    _given_tier_counts = {k: int(tier_counts.get(k, 0)) for k in _exp_tier_counts}
    if _given_tier_counts != _exp_tier_counts:
        violations.append(
            f"tier_counts {_given_tier_counts} != recomputed decisions-list counts {_exp_tier_counts}."
        )
    _exp_standard_states = sum(
        1
        for _d in drug_results
        if not _d.get("is_preview_result")
        and str(_d.get("state") or "") in ("Standard (assessed alleles)", "Standard (limited)")
    )
    if int(tier_counts.get("Standard", 0)) != _exp_standard_states:
        violations.append(
            f"tier_counts['Standard'] ({tier_counts.get('Standard', 0)}) != Standard state counts "
            f"({_exp_standard_states})."
        )
    if int(state_counts.get("Actionable", 0)) != len(actionable_drugs):
        violations.append(
            f"state_counts['Actionable'] ({state_counts.get('Actionable', 0)}) != len(actionable_drugs) ({len(actionable_drugs)})."
        )
    inf_state_cnt = int(state_counts.get("Actionable (inferred from absence of assessed variants)", 0))
    if sum(int(v) for v in inferred_counts.values()) != inf_state_cnt or inf_state_cnt != len(inferred_drugs):
        violations.append("Inferred-from-absence count mismatch across executive_metrics and rows.")

    for spec in specialty_dir:
        sp_drugs = spec.get("drugs") or spec.get("items") or []
        if spec.get("count") is not None and int(spec["count"]) != len(sp_drugs):
            violations.append(
                f"Specialty '{spec.get('specialty_name')}' count ({spec['count']}) != row count ({len(sp_drugs)})."
            )

    # 2b. Recompute executive gene/specialty/list totals from rows (Item 6).
    _exp_gene_counts = {"called": 0, "called_limited": 0, "indeterminate": 0, "not tested": 0}
    for g in gene_results:
        _st = str(g.get("state") or "")
        if _st == "called":
            if g.get("is_limited_normal") or g.get("limitations"):
                _exp_gene_counts["called_limited"] += 1
            else:
                _exp_gene_counts["called"] += 1
        elif _st == "indeterminate":
            _exp_gene_counts["indeterminate"] += 1
        elif _st == "not tested":
            _exp_gene_counts["not tested"] += 1
    _given_gene_counts = {
        k: int((exec_m.get("gene_counts") or {}).get(k, 0))
        for k in ("called", "called_limited", "indeterminate", "not tested")
    }
    if _given_gene_counts != _exp_gene_counts:
        violations.append(
            f"executive_metrics.gene_counts {_given_gene_counts} != recomputed {_exp_gene_counts}."
        )
    # ONE missing-positions definition: gene called/total sums must equal the
    # per-gene coverage audit totals (Step 2 reconciliation).
    _cov_entries = (payload.get("audit") or {}).get("per_gene_coverage") or []
    if _cov_entries:
        _cov_called = sum(len(c.get("called_required_variants") or []) for c in _cov_entries)
        _cov_total = sum(int(c.get("required_snv_total") or 0) for c in _cov_entries)
        _rows_called = sum(int(g.get("called_snps") or 0) for g in gene_results)
        _rows_total = sum(int(g.get("total_panel_snps") or 0) for g in gene_results)
        if _rows_called != _cov_called or _rows_total != _cov_total:
            violations.append(
                f"Panel SNV totals mismatch: gene rows called/total ({_rows_called}/{_rows_total}) "
                f"!= coverage audit ({_cov_called}/{_cov_total})."
            )
    if exec_m.get("genes_total") is not None and int(exec_m["genes_total"]) != len(gene_results):
        violations.append(
            f"executive_metrics.genes_total ({exec_m['genes_total']}) != len(gene_results) ({len(gene_results)})."
        )
    if exec_m.get("specialties_count") is not None and int(exec_m["specialties_count"]) != len(specialty_dir):
        violations.append(
            f"executive_metrics.specialties_count ({exec_m['specialties_count']}) != len(specialty_directory) ({len(specialty_dir)})."
        )
    _dir_ids: list[Any] = []
    for _spec in specialty_dir:
        for _it in (_spec.get("drugs") or _spec.get("items") or []):
            _dir_ids.append(_it.get("canonical_drug_id"))
    if specialty_dir:
        if len(_dir_ids) != len(set(_dir_ids)):
            violations.append("Duplicate canonical_drug_id across specialty_directory buckets.")
        if len(_dir_ids) != len(drug_results):
            violations.append(
                f"Specialty directory total ({len(_dir_ids)}) != len(drug_results) ({len(drug_results)})."
            )
    for _field, _state in (
        ("standard_assessed_drugs", "Standard (assessed alleles)"),
        ("standard_limited_drugs", "Standard (limited)"),
        ("evidence_only_drugs", "Evidence only (no dosing rule)"),
        ("no_relationship_drugs", "No dosing rule in this knowledge base"),
        ("draft_cpic_drugs", "Draft CPIC recommendation available (untiered)"),
    ):
        _lst = payload.get(_field)
        # Back-compat: pre-rename payloads used the old state label.
        _exp_n = int(state_counts.get(_state, 0)) or int(
            state_counts.get("No relationship in this knowledge base for the panel genes", 0)
        ) if _state == "No dosing rule in this knowledge base" else int(state_counts.get(_state, 0))
        if _lst is not None and len(_lst) != _exp_n:
            violations.append(
                f"payload.{_field} length ({len(_lst)}) != state_counts['{_state}'] ({_exp_n})."
            )

    # 2c. Reason tallies: separate gene/drug primary tallies (Item C).
    # Every drug and gene must carry exactly one primary reason_code; the
    # report-level NO_MEDICATION_LIST code is excluded from both tallies.
    _exp_gene_tally: dict[str, int] = {}
    for g in gene_results:
        _rc = g.get("reason_code")
        if not _rc:
            violations.append(f"Gene '{g.get('gene_symbol')}' missing primary reason_code.")
        else:
            _exp_gene_tally[_rc] = _exp_gene_tally.get(_rc, 0) + 1
        # Task B: REQUIRED_VARIANT_MISSING must never accompany empty lists.
        if _rc == "REQUIRED_VARIANT_MISSING" and not (g.get("missing_loci") or g.get("indeterminate_loci")):
            violations.append(
                f"Gene '{g.get('gene_symbol')}' has REQUIRED_VARIANT_MISSING with empty "
                "missing/indeterminate loci (contradictory reason code)."
            )
    _exp_drug_tally: dict[str, int] = {}
    _exp_pop_tally: dict[str, int] = {}
    for d in drug_results:
        _rc = d.get("reason_code")
        if not _rc:
            violations.append(f"Drug '{d.get('drug_name')}' missing primary reason_code.")
        else:
            _exp_drug_tally[_rc] = _exp_drug_tally.get(_rc, 0) + 1
        _prc = d.get("population_reason_code")
        if _prc:
            _exp_pop_tally[_prc] = _exp_pop_tally.get(_prc, 0) + 1
    _given_gene_tally = payload.get("gene_reason_code_counts") or exec_m.get("gene_reason_code_counts")
    if _given_gene_tally is not None and {k: int(v) for k, v in _given_gene_tally.items()} != _exp_gene_tally:
        violations.append(
            f"gene_reason_code_counts {dict(_given_gene_tally)} != recomputed {_exp_gene_tally}."
        )
    _given_drug_tally = payload.get("drug_reason_code_counts") or exec_m.get("drug_reason_code_counts")
    if _given_drug_tally is not None and {k: int(v) for k, v in _given_drug_tally.items()} != _exp_drug_tally:
        violations.append(
            f"drug_reason_code_counts {dict(_given_drug_tally)} != recomputed {_exp_drug_tally}."
        )
    _given_pop_tally = payload.get("population_reason_code_counts") or exec_m.get("population_reason_code_counts")
    if _given_pop_tally is not None and {k: int(v) for k, v in _given_pop_tally.items()} != _exp_pop_tally:
        violations.append(
            f"population_reason_code_counts {dict(_given_pop_tally)} != recomputed {_exp_pop_tally}."
        )
    _legacy_tally = payload.get("reason_code_counts") or exec_m.get("reason_code_counts")
    if _legacy_tally is not None:
        # Back-compat: payloads generated before the split tallies had
        # report-level codes (AI_NOT_ELIGIBLE / NO_MEDICATION_LIST /
        # CLINPGX_CONTENT_DISABLED) folded into the legacy tally by the AI
        # attach step. Exclude them before comparing to the drug tally.
        _legacy_filtered = {
            k: int(v)
            for k, v in _legacy_tally.items()
            if k not in ("AI_NOT_ELIGIBLE", "NO_MEDICATION_LIST", "CLINPGX_CONTENT_DISABLED")
        }
        if _legacy_filtered != _exp_drug_tally:
            violations.append(
                f"reason_code_counts (legacy drug tally) {dict(_legacy_tally)} != recomputed drug tally {_exp_drug_tally}."
            )

    # Burden score gating invariant (Section 2)
    burden = exec_m.get("regimen_burden_score")
    if not payload.get("medications_supplied") and burden is not None:
        violations.append("regimen_burden_score must not be present when medications_supplied is False.")
    elif isinstance(burden, dict) and burden.get("total_score") is not None:
        comp_sum = (
            int(burden.get("genomic_collisions", 0))
            + int(burden.get("phenoconversion_contributions", 0))
            + int(burden.get("antithrombotic_bleeding_index", 0))
        )
        if int(burden["total_score"]) != min(100, comp_sum):
            violations.append("regimen_burden_score.total_score does not equal sum of its components.")

    # 3. Track per-drug state & tier consistently across ALL sections + never dose/alt/Standard/Avoid on uncalled genes
    drug_state_by_id: dict[Any, str] = {}
    drug_tier_by_id: dict[Any, Any] = {}
    drug_state_by_name: dict[str, str] = {}
    drug_tier_by_name: dict[str, Any] = {}
    drug_peds_contra_by_id: dict[Any, bool] = {}
    drug_peds_contra_by_name: dict[str, bool] = {}

    for d in drug_results:
        cid = d.get("canonical_drug_id")
        dname = str(d.get("drug_name") or d.get("canonical_name") or "").strip()
        dkey = dname.lower()
        st = str(d.get("state") or "")
        tier = d.get("tier")
        if cid is not None:
            if cid in drug_state_by_id and drug_state_by_id[cid] != st:
                violations.append(f"Drug '{dname}' appears with duplicate conflicting states in drug_results.")
            drug_state_by_id[cid] = st
            drug_tier_by_id[cid] = tier
            drug_peds_contra_by_id[cid] = bool(d.get("pediatric_contraindication"))
        if dkey:
            drug_state_by_name[dkey] = st
            drug_tier_by_name[dkey] = tier
            drug_peds_contra_by_name[dkey] = bool(d.get("pediatric_contraindication"))

        # Collect driving genes for this drug (Item 5: rule condition genes only;
        # annotation genes never count as driving genes).
        _matched = d.get("matched_rules") or []
        driver_genes = set(d.get("related_genes") or []) | {
            mr.get("gene_symbol") for mr in _matched if mr.get("gene_symbol")
        }
        _required_genes: set[str] = set()
        for mr in _matched:
            _req = mr.get("required_genes") or ([mr.get("gene_symbol")] if mr.get("gene_symbol") else [])
            _required_genes.update(str(x) for x in _req if x)
        if not _required_genes:
            _required_genes = set(driver_genes)

        # Guard: Not tested / Indeterminate drugs cannot carry tier, dose, or alternatives
        if st in ("Not tested/Reflex", "Indeterminate"):
            if tier is not None:
                violations.append(f"Drug '{dname}' in state '{st}' must not have tier '{tier}'.")
            if d.get("dose_directive") or (d.get("alternatives") or []):
                violations.append(
                    f"Drug '{dname}' in state '{st}' must not expose dose_directive or alternatives."
                )

        # Guard (Items 2/A): ANY tiered or Standard decision requires ALL of its
        # rule-required driving genes to be called. Modifiers are excluded via
        # required_genes on matched rules when present.
        # Task A2 exception: an under-12 pediatric contraindication (engine
        # guard sets pediatric_contraindication=true) applies regardless of
        # genotype availability — the decision is "do not use in under-12s",
        # not a genotype-driven dose. The guard itself is unchanged.
        _peds_contra = bool(d.get("pediatric_contraindication"))
        if tier is not None or st.startswith("Actionable") or st.startswith("Standard"):
            _decision_label = tier or st
            if not _required_genes and not _peds_contra:
                violations.append(f"Drug '{dname}' decision '{_decision_label}' has no driving gene.")
            _partial_indet_set = {
                str(x).lower() for x in (d.get("partial_indeterminate_genes") or [])
            }
            for dg in _required_genes:
                if _peds_contra:
                    continue
                if (
                    str(d.get("state") or "") == "Actionable"
                    and str(d.get("tier") or "") != "Standard"
                    and str(dg).lower() in _partial_indet_set
                ):
                    continue
                gst = gene_state_by_sym.get(str(dg))
                if gst not in ("called", "called_limited"):
                    violations.append(
                        f"Drug '{dname}' decision '{_decision_label}' while driving gene '{dg}' is '{gst or 'missing'}'."
                    )
            # Item 1b: no decision may depend on an unverified counted allele.
            _cov_by_gene_v = {
                str(c.get("gene_symbol") or "").lower(): c
                for c in ((payload.get("audit") or {}).get("per_gene_coverage") or [])
            }
            _ver_by_rsid_v = (
                (((payload.get("audit") or {}).get("conversion") or {}).get("counted_allele_verification") or {}).get("by_rsid") or {}
            )
            _dep_rsids_v = {
                rs
                for _dg in _required_genes
                for rs in ((_cov_by_gene_v.get(str(_dg).lower()) or {}).get("called_required_variants") or [])
            }
            _unverified_v = sorted(
                rs for rs in _dep_rsids_v if rs in _ver_by_rsid_v and not _ver_by_rsid_v[rs].get("verified")
            )
            # Phase 5 declared_with_warning: labelled decisions may stand.
            if _unverified_v and not d.get("encoding_notice"):
                violations.append(
                    f"Drug '{dname}' decision depends on unverified rsID(s) {', '.join(_unverified_v)}."
                )

    for ad in actionable_drugs:
        cid = ad.get("canonical_drug_id")
        if cid in drug_state_by_id and (drug_state_by_id[cid] != ad.get("state") or drug_tier_by_id[cid] != ad.get("tier")):
            violations.append(f"Drug '{ad.get('drug_name')}' tier/state in actionable_drugs differs from drug_results.")

    for spec in specialty_dir:
        for it in (spec.get("drugs") or spec.get("items") or []):
            cid = it.get("canonical_drug_id")
            if cid in drug_state_by_id and (
                drug_state_by_id[cid] != it.get("state") or drug_tier_by_id[cid] != it.get("tier")
            ):
                violations.append(
                    f"Drug '{it.get('drug_name')}' in specialty '{spec.get('specialty_name')}' has tier/state mismatch vs drug_results."
                )

    # 4. Priority action cards (Section 4) must trace strictly to called genes and consistent tiers/diplotypes
    if isinstance(action_plan, dict) and action_plan:
        cards = action_plan.get("cards") or []
        if action_plan.get("actionable_cards_count") is not None and int(action_plan["actionable_cards_count"]) != len(cards):
            violations.append(
                f"immediate_action_plan.actionable_cards_count ({action_plan['actionable_cards_count']}) != len(cards) ({len(cards)})."
            )
        card_priorities = set()
        for card in cards:
            card_priorities.add(card.get("priority"))
            dname = str(card.get("drug_name") or "").strip()
            cid = card.get("canonical_drug_id")
            ctier = card.get("tier")
            if cid in drug_tier_by_id and drug_tier_by_id[cid] != ctier:
                violations.append(f"Priority card '{dname}' tier '{ctier}' mismatches drug_results tier '{drug_tier_by_id[cid]}'.")
            elif dname.lower() in drug_tier_by_name and drug_tier_by_name[dname.lower()] != ctier:
                violations.append(f"Priority card '{dname}' tier '{ctier}' mismatches drug_results.")

            c_genes = card.get("driving_genes") or []
            if not c_genes:
                violations.append(f"Priority card for '{dname}' is missing driving_genes / gene call.")
            for cg in c_genes:
                gs = cg.get("gene_symbol")
                gst = gene_state_by_sym.get(str(gs))
                if gst not in ("called", "called_limited"):
                    violations.append(
                        f"Priority card for '{dname}' depends on uncalled gene '{gs}' (state='{gst}')."
                    )
                _record_gene(gs, cg.get("diplotype"), None, f"immediate_action_plan card '{dname}'")

        for step in (action_plan.get("transition_pathway") or []):
            if step.get("card_priority") not in card_priorities:
                violations.append(
                    f"Transition pathway step references unknown card_priority {step.get('card_priority')}."
                )

    # 5. Plain-language drug summary table checks (Section 5)
    for cat_key, rows in (plain_summary.get("categories") or {}).items():
        for row in rows or []:
            cid = row.get("canonical_drug_id")
            dname = str(row.get("drug_name") or "").strip()
            rtier = row.get("tier")
            rst = row.get("state")
            if cid in drug_state_by_id:
                if rst and rst != drug_state_by_id[cid]:
                    violations.append(f"Plain-language summary row '{dname}' state mismatches drug_results.")
                if rtier != drug_tier_by_id[cid]:
                    violations.append(f"Plain-language summary row '{dname}' tier mismatches drug_results.")
            if cat_key == "Avoid":
                _row_peds_contra = bool(
                    drug_peds_contra_by_id.get(cid)
                    or drug_peds_contra_by_name.get(dname.lower())
                    or row.get("pediatric_contraindication")
                )
                for g_entry in row.get("gene_calls") or []:
                    gs = g_entry.get("gene_symbol")
                    if not _row_peds_contra and gene_state_by_sym.get(str(gs)) not in ("called", "called_limited"):
                        violations.append(f"Plain-language Avoid row '{dname}' has uncalled gene '{gs}'.")
                    _record_gene(gs, g_entry.get("diplotype"), None, f"plain_language_summary '{dname}'")
            if cat_key == "Tested normal":
                for g_entry in row.get("gene_calls") or []:
                    gs = g_entry.get("gene_symbol")
                    if gene_state_by_sym.get(str(gs)) not in ("called", "called_limited"):
                        violations.append(f"Plain-language Tested normal row '{dname}' has uncalled gene '{gs}'.")
            if cat_key == "Not tested (reflex advised)":
                if row.get("dose_directive") or (row.get("safer_options") or []):
                    violations.append(f"Not-tested plain-language row '{dname}' must not list dose_directive or safer_options.")

    # 6. Specialty grouping invariants (Round 6 Part B): every medicine in
    # exactly one specialty; per-specialty counts add to drug_results.
    _spec_screened: dict[str, int] = {}
    _spec_decisions: dict[str, int] = {}
    for _d in drug_results:
        _specs = _d.get("specialties") or []
        _spec_ids = {
            str(s.get("specialty_id"))
            for s in _specs
            if isinstance(s, dict) and s.get("specialty_id")
        }
        if len(_spec_ids) != 1:
            violations.append(
                f"Drug '{_d.get('drug_name')}' must appear in exactly one specialty (found {sorted(_spec_ids)})."
            )
            continue
        _sid = next(iter(_spec_ids))
        _spec_screened[_sid] = _spec_screened.get(_sid, 0) + 1
        if _d.get("tier") and not _d.get("is_preview_result"):
            _spec_decisions[_sid] = _spec_decisions.get(_sid, 0) + 1
    if sum(_spec_screened.values()) != len(drug_results):
        violations.append(
            f"Per-specialty screened counts ({sum(_spec_screened.values())}) != len(drug_results) ({len(drug_results)})."
        )
    _tier_total = sum(int(v or 0) for v in tier_counts.values() if str(v).isdigit())
    if sum(_spec_decisions.values()) != _tier_total:
        violations.append(
            f"Per-specialty decision counts ({sum(_spec_decisions.values())}) != tier_counts total ({_tier_total})."
        )

    # 7. Source-trace integrity (Round 6 Part A/D), when the trace is present.
    violations.extend(validate_source_trace(payload))

    if violations:
        raise ReportConsistencyError(violations)
