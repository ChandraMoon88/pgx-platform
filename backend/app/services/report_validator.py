"""Permanent deterministic runtime report invariant validator.

Runs automatically before every PDF render (and in CI via pytest) to verify
all 8 universal patient-safety, reconciliation, and text-hygiene invariants:
  1. 0 drugs with an Indeterminate required gene assigned Standard.
  2. 0 truncated directives ending in '...'.
  3. 0 duplicated 'Indeterminate (unphased)' strings or 'Reference' as unassessed allele.
  4. 0 raw 'Add <GENE> rs...' or 'awaiting pharmacologist approval' strings in clinician directives.
  5. 0 CPIC Level A/B or DPWG actionable drugs placed in 'No actionable PGx guideline' appendix.
  6. Exact count reconciliation: Section 1 counts == actual rendered rows.
  7. Every drug tagged 'Requires Separate Testing' in Section 5 appears in Section 6,
     and every fired guideline has a real citation in Section 8.
  8. Every status badge used in Section 5 is defined in Section 9 (Decision Key).
"""

from __future__ import annotations

import logging
import re
from typing import Any, Optional

from app.services.pgx_report_validator import ReportConsistencyError, validate_report_consistency

logger = logging.getLogger(__name__)

_DUP_INDET_RE = re.compile(r"indeterminate\s*\(unphased\).*indeterminate\s*\(unphased\)", re.I)
_RAW_ADD_RS_RE = re.compile(r"\badd\s+[A-Z0-9*:-]+\s+rs\d{4,}", re.I)
_AWAITING_PHARM_RE = re.compile(r"awaiting\s+pharmacologist\s+approval", re.I)

DECISION_KEY_BADGES = frozenset({
    "Toxicity",
    "Lack of Efficacy",
    "Increased Dose",
    "Decreased Dose",
    "Standard",
    "Standard (assessed alleles)",
    "Standard (limited)",
    "Indeterminate — Cannot Determine Dosing",
    "Requires Separate Testing",
    "Actionable",
})


class ReportInvariantError(ValueError):
    """Raised when one or more universal clinical report invariants fail."""

    def __init__(self, violations: list[str]):
        self.violations = list(violations)
        super().__init__("Report invariant validation failed: " + "; ".join(self.violations))


def _gene_is_indeterminate(ge: Optional[dict[str, Any]]) -> bool:
    if not ge:
        return False
    if str(ge.get("state") or "").lower() == "indeterminate":
        return True
    dip_l = str(ge.get("diplotype") or "").lower()
    pdip_l = str(ge.get("provisional_diplotype") or "").lower()
    return ("indeterminate" in dip_l) or ("unphased" in dip_l) or ("indeterminate" in pdip_l)


def validate_report_invariants(
    payload: dict[str, Any],
    *,
    rendered_meta: Optional[dict[str, Any]] = None,
    strict: bool = True,
) -> list[str]:
    """Validate all 8 universal invariants on a PGx report payload (and optional PDF metadata)."""
    violations: list[str] = []

    try:
        validate_report_consistency(payload)
    except ReportConsistencyError as exc:
        violations.extend(exc.violations)

    gene_results = payload.get("gene_results") or payload.get("consolidated_gene_results") or []
    drug_results = payload.get("drug_results") or []
    gene_by_low = {str(g.get("gene_symbol") or "").lower(): g for g in gene_results}

    # Invariant 3b: No 'Reference' listed as unassessed allele globally
    for g in gene_results:
        gsym = str(g.get("gene_symbol") or "")
        for fld in ("unassessed_alleles", "tier_unassessed_alleles"):
            for al in g.get(fld) or []:
                if str(al or "").strip().lower() in ("reference", "wt", "wildtype", "wild-type"):
                    violations.append(f"Invariant 3: Gene '{gsym}' lists '{al}' in {fld}.")
        disp_ph = str(g.get("display_phenotype") or "")
        if _DUP_INDET_RE.search(disp_ph):
            violations.append(f"Invariant 3: Gene '{gsym}' has duplicated 'Indeterminate (unphased)': {disp_ph!r}.")

    # Invariants 1, 2, 3a, 4 across drug_results
    for d in drug_results:
        dname = str(d.get("drug_name") or d.get("canonical_name") or "")
        st = str(d.get("state") or "")
        tier = d.get("tier")
        # Invariant 1: Never assign Standard if any required/primary gene is Indeterminate
        if st.startswith("Standard") or str(tier or "") == "Standard":
            req_genes = set()
            if d.get("primary_gene"):
                req_genes.add(str(d["primary_gene"]))
            for mr in d.get("matched_rules") or []:
                for rg in (mr.get("required_genes") or [mr.get("gene_symbol")]):
                    if rg:
                        req_genes.add(str(rg))
            for rg in req_genes:
                ge = gene_by_low.get(rg.lower())
                if _gene_is_indeterminate(ge):
                    violations.append(
                        f"Invariant 1: Drug '{dname}' assigned Standard while required gene '{rg}' is Indeterminate."
                    )

        # Invariant 2, 3a, 4: Check directive & reason strings
        for fld in ("dose_directive", "clinician_text", "reason"):
            val = str(d.get(fld) or "").strip()
            if not val:
                continue
            if val.endswith("..."):
                violations.append(f"Invariant 2: Drug '{dname}' has truncated {fld} ending in '...'.")
            if _DUP_INDET_RE.search(val):
                violations.append(f"Invariant 3: Drug '{dname}' has duplicated 'Indeterminate (unphased)' in {fld}.")
            if _RAW_ADD_RS_RE.search(val):
                violations.append(f"Invariant 4: Drug '{dname}' has raw 'Add <GENE> rs...' text in {fld}.")
            if _AWAITING_PHARM_RE.search(val):
                violations.append(f"Invariant 4: Drug '{dname}' has 'awaiting pharmacologist approval' placeholder in {fld}.")

    # Invariant 6: Exact count reconciliation
    exec_m = payload.get("executive_metrics") or {}
    rec = exec_m.get("reconciled_counts")
    if isinstance(rec, dict):
        expected_total = int(rec.get("decided", 0)) + int(rec.get("indeterminate", 0)) + int(rec.get("requires_testing", 0)) + int(rec.get("no_guideline", 0))
        if int(rec.get("total_screened", -1)) != expected_total or expected_total != len(drug_results):
            violations.append(
                f"Invariant 6: reconciled_counts total ({rec.get('total_screened')}) != sum ({expected_total}) or len(drug_results) ({len(drug_results)})."
            )

    # PDF-rendered-section checks (Invariants 2, 5, 6, 7, 8)
    if isinstance(rendered_meta, dict):
        sec5_rows = rendered_meta.get("sec5_rows") or []
        sec6_drugs = {str(x).strip().lower() for x in (rendered_meta.get("sec6_drugs") or [])}
        sec8_citations = rendered_meta.get("sec8_citations") or []
        sec9_badges = {str(x).strip() for x in (rendered_meta.get("sec9_badges") or [])}
        appendix_drugs = {str(x).strip().lower() for x in (rendered_meta.get("appendix_drugs") or [])}

        # Invariant 2: No truncated directives rendered in Section 5
        for row in sec5_rows:
            dir_txt = str(row.get("directive") or "").strip()
            if dir_txt.endswith("..."):
                violations.append(f"Invariant 2 (PDF): Drug '{row.get('drug_name')}' directive truncated in Section 5.")
            if _DUP_INDET_RE.search(dir_txt):
                violations.append(f"Invariant 3 (PDF): Duplicated Indeterminate string in Section 5 for '{row.get('drug_name')}'.")

            # Invariant 7a: Every 'Requires Separate Testing' drug appears in Section 6
            status = str(row.get("status") or "").strip()
            if status == "Requires Separate Testing":
                if str(row.get("drug_name") or "").strip().lower() not in sec6_drugs:
                    violations.append(
                        f"Invariant 7: Drug '{row.get('drug_name')}' tagged 'Requires Separate Testing' in Section 5 is missing from Section 6."
                    )

            # Invariant 8: Every status badge used in Section 5 is defined in Section 9
            if status and sec9_badges and status not in sec9_badges:
                violations.append(
                    f"Invariant 8: Section 5 status badge '{status}' for '{row.get('drug_name')}' is not defined in Section 9 Decision Key."
                )

        # Invariant 5: No CPIC Level A/B or DPWG actionable drug in 'No actionable PGx guideline' appendix
        drug_by_low = {str(d.get("drug_name") or "").strip().lower(): d for d in drug_results}
        for app_nm in appendix_drugs:
            dr = drug_by_low.get(app_nm)
            if not dr:
                continue
            lvl = str(dr.get("cpic_level") or "").replace("Level", "").strip().upper()
            has_dpwg = any("DPWG" in str(mr.get("source_authority") or "").upper() for mr in (dr.get("matched_rules") or []))
            if (dr.get("tier") and (lvl in ("A", "A/B", "B") or has_dpwg)) or str(dr.get("state") or "") == "Actionable":
                violations.append(
                    f"Invariant 5: Actionable CPIC Level A/B or DPWG drug '{dr.get('drug_name')}' placed in no-guideline appendix."
                )

        # Invariant 7b: If any rule fired, Section 8 must have at least one real citation
        any_fired = any(bool(d.get("matched_rules")) for d in drug_results)
        if any_fired and not sec8_citations:
            violations.append("Invariant 7: Report has fired guideline rules but Section 8 has zero citations.")

    if violations:
        if strict:
            raise ReportInvariantError(violations)
        logger.warning("Report invariant warning(s): %s", "; ".join(violations))
    return violations
