"""Phase 1 blocker classification: exactly one root cause per blocked gene/drug.

Generic and data-driven: every input is a fact supplied by the caller (DB
catalogs, conversion provenance, rule indexes). No gene, rsID, drug, or
sample-specific logic lives here, and no genotype values are ever emitted
in the detail strings (rsIDs, counts and category names only).
"""

from __future__ import annotations

from typing import Any, Iterable, Mapping

DATA_MISSING_IN_FILE = "DATA_MISSING_IN_FILE"
ID_MISMATCH = "ID_MISMATCH"
ENCODING_UNVERIFIED = "ENCODING_UNVERIFIED"
GENE_DEFINITION_MISSING = "GENE_DEFINITION_MISSING"
PHENOTYPE_MAP_MISSING = "PHENOTYPE_MAP_MISSING"
RULE_MISSING_IN_KB = "RULE_MISSING_IN_KB"
RULE_NOT_APPROVED = "RULE_NOT_APPROVED"
RULE_KEY_INCOMPLETE = "RULE_KEY_INCOMPLETE"
ENGINE_GUARD = "ENGINE_GUARD"
POPULATION_MISMATCH = "POPULATION_MISMATCH"
STRICT_REQUIRED_SET = "STRICT_REQUIRED_SET"

ALL_ROOT_CAUSES: tuple[str, ...] = (
    DATA_MISSING_IN_FILE,
    ID_MISMATCH,
    ENCODING_UNVERIFIED,
    GENE_DEFINITION_MISSING,
    PHENOTYPE_MAP_MISSING,
    RULE_MISSING_IN_KB,
    RULE_NOT_APPROVED,
    RULE_KEY_INCOMPLETE,
    ENGINE_GUARD,
    POPULATION_MISMATCH,
    STRICT_REQUIRED_SET,
)

# Drug-level reason codes that map to an engine guard (not a data defect).
_GUARD_REASON_CODES = frozenset(
    {
        "DIRECT_HLA_TYPING_REQUIRED",
        "SEX_REQUIRED_X_LINKED",
        "AGE_REQUIRED_PEDIATRIC_GUARD",
    }
)


def _rsid_list(rsids: Iterable[Any]) -> list[str]:
    out: list[str] = []
    for r in rsids or ():
        s = str(r or "").strip().lower()
        if s and s not in out:
            out.append(s)
    return sorted(out)


def derive_rare_missing(
    missing_rsids: Iterable[Any],
    required_rsids: Iterable[Any],
    optional_rsids: Iterable[Any],
    freq_by_rsid: Mapping[str, Iterable[Any]],
) -> list[str]:
    """Missing rsIDs that are optional/rare under the proposed-or-approved set.

    A missing rsID is optional/rare when it is not in the required set AND
    (it is listed optional in the set, OR no defining allele at that rsID
    has a known frequency >= 1%). Derived from set + frequency data only —
    never from a hardcoded rsID label.
    """
    required = {str(r).strip().lower() for r in required_rsids or () if str(r).strip()}
    optional = {str(r).strip().lower() for r in optional_rsids or () if str(r).strip()}
    freq_norm = {
        str(k).strip().lower(): list(v or ())
        for k, v in (freq_by_rsid or {}).items()
    }
    out: list[str] = []
    for r in missing_rsids or ():
        rs = str(r or "").strip().lower()
        if not rs or rs in required or rs in out:
            continue
        freqs = freq_norm.get(rs, [])
        has_common = any(f is not None and float(f) >= 0.01 for f in freqs)
        if rs in optional or not has_common:
            out.append(rs)
    return sorted(out)


def classify_gene_blocker(facts: Mapping[str, Any]) -> tuple[str, str]:
    """Classify one gene that lacks a called phenotype. Returns (cause, details).

    Recognised facts (all optional except where noted):
      has_allele_definitions, has_phenotype_map,
      defining_rsids, present_rsids, missing_rsids, no_call_rsids,
      rare_missing_rsids (missing rsids no defining allele of which has a
        known frequency >= 1%), min_required_rsids (proposed/approved
        minimum set; missing outside it never blocks alone),
      encoding_unverified_rsids, strand_ambiguous_rsids,
      id_mismatch_details (list of strings, e.g. retired-alias rows),
      guard (e.g. "sex_required" / "direct_hla_typing_required"),
      ambiguous_phenotypes (phenotypes of possible diplotypes, unphased),
      gene_symbol.
    Priority is upstream-first so each blocked gene lands in exactly one
    category: identifier mismatch, encoding, missing definitions/maps,
    engine guard, strict required set, then missing file data.
    """
    gene = str(facts.get("gene_symbol") or "?")
    missing = _rsid_list(facts.get("missing_rsids"))
    present = _rsid_list(facts.get("present_rsids"))
    no_call = _rsid_list(facts.get("no_call_rsids"))

    id_details = [str(d) for d in (facts.get("id_mismatch_details") or ()) if str(d).strip()]
    if id_details:
        return ID_MISMATCH, "gene=%s; %s" % (gene, "; ".join(id_details[:4]))

    enc_unverified = _rsid_list(facts.get("encoding_unverified_rsids"))
    strand_amb = _rsid_list(facts.get("strand_ambiguous_rsids"))
    if enc_unverified or strand_amb:
        parts = []
        if enc_unverified:
            parts.append("dosage counted-allele unverified for: " + ",".join(enc_unverified[:8]))
        if strand_amb:
            parts.append("palindromic strand-ambiguous loci: " + ",".join(strand_amb[:8]))
        return ENCODING_UNVERIFIED, "gene=%s; %s" % (gene, "; ".join(parts))

    guard_early = str(facts.get("guard") or "").strip()
    if guard_early.startswith("direct_hla"):
        return ENGINE_GUARD, "gene=%s; engine guard: %s" % (gene, guard_early)

    if not facts.get("has_allele_definitions", True):
        return GENE_DEFINITION_MISSING, "gene=%s; no allele definitions in active release" % gene

    if not facts.get("has_phenotype_map", True):
        return PHENOTYPE_MAP_MISSING, "gene=%s; no diplotype-to-phenotype map in active release" % gene

    guard = str(facts.get("guard") or "").strip()
    if guard:
        return ENGINE_GUARD, "gene=%s; engine guard: %s" % (gene, guard)

    ambiguous = [str(p) for p in (facts.get("ambiguous_phenotypes") or ()) if str(p).strip()]
    if ambiguous and len(set(ambiguous)) > 1 and not missing and not no_call:
        return (
            DATA_MISSING_IN_FILE,
            "gene=%s; unphased input and phase information absent; candidate phenotypes differ: %s"
            % (gene, ", ".join(sorted(set(ambiguous))[:6])),
        )

    if missing or no_call:
        rare_missing = set(_rsid_list(facts.get("rare_missing_rsids")))
        min_required = set(_rsid_list(facts.get("min_required_rsids")))
        blocking = [r for r in missing if r not in rare_missing]
        if min_required:
            blocking = [r for r in blocking if r in min_required]
        if present and not blocking and (rare_missing or min_required):
            return (
                STRICT_REQUIRED_SET,
                "gene=%s; only rare/optional positions missing (%s) per approved/proposed "
                "minimum-callable set and frequency data; no approved minimum set yet, so "
                "the full required set blocks the call"
                % (gene, ",".join(missing[:8])),
            )
        return (
            DATA_MISSING_IN_FILE,
            "gene=%s; present defining positions=%d; missing=%s; no-call=%s"
            % (gene, len(present), ",".join(missing[:12]) or "none", ",".join(no_call[:8]) or "none"),
        )

    return (
        DATA_MISSING_IN_FILE,
        "gene=%s; no defining variant data usable from file (present=%d)"
        % (gene, len(present)),
    )


def classify_drug_blocker(
    facts: Mapping[str, Any],
    gene_causes: Mapping[str, str],
) -> tuple[str, str]:
    """Classify one drug that lacks a decision. Returns (cause, details).

    Facts: drug_name, related_genes (ordered), gene_phenotype (called
    phenotype of the primary gene, if any), reason_code (engine row),
    rule_facts = {any_rule, approved_with_key, draft_with_key,
    key_incomplete, population_mismatch} for (gene, phenotype, drug)
    across releases 2/7/8/9, patient_context_supplied (bool).
    A blocked related gene propagates its own root cause first; only when
    every related gene is called do rule-level causes apply.
    """
    drug = str(facts.get("drug_name") or "?")
    related = [str(g) for g in (facts.get("related_genes") or ()) if str(g).strip()]

    for g in related:
        cause = gene_causes.get(g)
        if cause:
            return cause, "drug=%s; blocked by gene %s (see gene row)" % (drug, g)

    reason_code = str(facts.get("reason_code") or "").strip().upper()
    if reason_code in _GUARD_REASON_CODES:
        return ENGINE_GUARD, "drug=%s; engine guard reason_code=%s" % (drug, reason_code)

    rf = facts.get("rule_facts") or {}
    phenotype = str(facts.get("gene_phenotype") or "").strip()
    if rf.get("population_mismatch"):
        return (
            POPULATION_MISMATCH,
            "drug=%s; approved rule(s) exist for phenotype '%s' but population/indication does not match patient context"
            % (drug, phenotype or "?"),
        )
    if rf.get("key_incomplete") and not rf.get("approved_with_key") and not rf.get("draft_with_key"):
        return (
            RULE_KEY_INCOMPLETE,
            "drug=%s; rule(s) exist for phenotype '%s' but recommendation_key/tier review incomplete"
            % (drug, phenotype or "?"),
        )
    if rf.get("draft_with_key") and not rf.get("approved_with_key"):
        if reason_code == "RULES_WITHHELD_NO_TIER" or rf.get("key_incomplete"):
            return (
                RULE_KEY_INCOMPLETE,
                "drug=%s; only untiered draft rule(s) exist for phenotype '%s'" % (drug, phenotype or "?"),
            )
        return (
            RULE_NOT_APPROVED,
            "drug=%s; rule(s) exist for phenotype '%s' but none approved in active release" % (drug, phenotype or "?"),
        )
    if rf.get("approved_with_key"):
        # Approved, keyed rule exists yet no decision was produced: the
        # deciding context (indication/population) did not match.
        return (
            POPULATION_MISMATCH,
            "drug=%s; approved keyed rule exists for phenotype '%s' but patient context did not select it"
            % (drug, phenotype or "?"),
        )
    return (
        RULE_MISSING_IN_KB,
        "drug=%s; no rule for gene(s) %s phenotype '%s' in releases 2/7/8/9"
        % (drug, ";".join(related) or "?", phenotype or "?"),
    )


def summarize_blockers(rows: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """Counts per category and distinct drugs blocked per category."""
    per_cause: dict[str, dict[str, Any]] = {}
    for row in rows:
        cause = str(row.get("root_cause") or "")
        slot = per_cause.setdefault(
            cause, {"rows": 0, "gene_rows": 0, "drug_rows": 0, "drugs": set()}
        )
        slot["rows"] += 1
        drug = str(row.get("drug") or "").strip()
        if drug:
            slot["drug_rows"] += 1
            slot["drugs"].add(drug.lower())
        else:
            slot["gene_rows"] += 1
    return {
        cause: {
            "rows": v["rows"],
            "gene_rows": v["gene_rows"],
            "drug_rows": v["drug_rows"],
            "distinct_drugs_blocked": len(v["drugs"]),
        }
        for cause, v in sorted(per_cause.items())
    }
