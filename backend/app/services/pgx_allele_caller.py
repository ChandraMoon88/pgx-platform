"""Generic database-driven allele enumerator and CPIC phenotype resolver.

Every allele is modeled as an exact set of required (rsid, defining_base) pairs.
The reference allele (*1 / wildtype) is the empty set. No gene-, rsID-, or
diplotype-specific logic exists in this module.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable, Optional

from sqlalchemy import text

ACTIVITY_SCORE_GENES: frozenset[str] = frozenset({"CYP2C9", "CYP2D6", "DPYD"})
FUNCTION_PAIR_GENES: frozenset[str] = frozenset(
    {"ABCG2", "CYP2B6", "CYP2C19", "CYP3A5", "NAT2", "NUDT15", "SLCO1B1", "TPMT", "UGT1A1"}
)
GENOTYPE_ONLY_GENES: frozenset[str] = frozenset({"VKORC1", "CYP4F2"})
NON_CALLABLE_VARIANT_TYPES: frozenset[str] = frozenset({"deletion", "insertion", "indel", "repeat", "cnv"})


@dataclass(frozen=True)
class DefiningVariant:
    rsid: str
    defining_base: str
    role: str = "required"


@dataclass(frozen=True)
class AlleleDefinition:
    allele_id: int
    gene_symbol: str
    allele_name: str
    function_status: Optional[str]
    activity_score: Optional[float]
    is_reference_wildtype: bool
    requires_cnv_or_structural_assay: bool
    required_variants: tuple[tuple[str, str], ...] = ()
    informational_variants: tuple[tuple[str, str], ...] = ()
    not_assayable_variants: tuple[tuple[str, str], ...] = ()
    frequency_global: Optional[float] = None


@dataclass(frozen=True)
class MinCallableSet:
    """Approved (or proposed) minimum-callable rsID set for one gene (Phase 3).

    `approved` must only be True for reviewer-approved rows; proposed sets
    are always approved=False and may only drive ASSESSED calls in preview.
    Empty required sets are rejected: they can never drive an ASSESSED call.
    G6PD (validated biological sex required) and HLA genes (direct HLA
    typing only, never tag-SNP inference) can never reach ASSESSED.
    """

    gene_symbol: str
    required_rsids: tuple[str, ...] = ()
    optional_rsids: tuple[str, ...] = ()
    approved: bool = False
    approved_by: Optional[str] = None
    notes: str = ""
    assessed_allowed: bool = True

    def validate(self) -> None:
        """Reject structurally invalid sets (engine-level mirror of the DB CHECK)."""
        if self.approved and not self.required_rsids:
            raise ValueError(
                f"gene_min_callable_set for {self.gene_symbol}: approved set with empty "
                "required_rsids is invalid (empty required sets are rejected)"
            )
        if self.approved and not self.assessed_allowed:
            raise ValueError(
                f"gene_min_callable_set for {self.gene_symbol}: approved set with "
                "assessed_allowed=false is contradictory"
            )

    def usable_for_assessed(self) -> bool:
        if not self.required_rsids:
            return False
        if not self.assessed_allowed:
            return False
        g = str(self.gene_symbol or "").strip().upper()
        # HLA: direct typing only. G6PD: validated sex + phenotype map.
        # UGT1A1: never ASSESSED (Task A/B: *28 repeat not in definitions).
        if g in ("G6PD", "UGT1A1") or g.startswith("HLA-"):
            return False
        return True


@dataclass(frozen=True)
class PhenotypeRule:
    gene_symbol: str
    lookup_method: str
    phenotype: str
    min_score: Optional[float] = None
    max_score: Optional[float] = None
    function_pair: Optional[str] = None
    genotype_key: Optional[str] = None


@dataclass(frozen=True)
class CanonicalVariantCall:
    rsid: str
    allele1: Optional[str]
    allele2: Optional[str]
    call_status: str  # called | no_call | not_present
    variant_type: str = "snv"
    is_structural_or_cnv: bool = False
    allele_equivalence_verified: bool = True
    qc_flags: tuple[str, ...] = ()
    phased: bool = False  # Round 13 (e): allele1/allele2 order is haplotype order when True


@dataclass
class GeneCallResult:
    gene_symbol: str
    status: str  # called | indeterminate | not_tested
    diplotype: str
    phenotype: str
    possible_diplotypes: list[str] = field(default_factory=list)
    activity_score: Optional[float] = None
    lookup_method: Optional[str] = None
    provisional: bool = False
    caveats: list[str] = field(default_factory=list)
    unassayable_alleles: list[str] = field(default_factory=list)
    policy_note: Optional[str] = None
    contributing_rsids: dict[str, str] = field(default_factory=dict)
    missing_required_rsids: list[str] = field(default_factory=list)
    no_call_required_rsids: list[str] = field(default_factory=list)
    evidence_note: str = ""
    call_tier: str = ""  # FULL | ASSESSED | CARRIER_ONLY | NOT_CALLABLE
    assessed_alleles: list[str] = field(default_factory=list)
    unassessed_alleles: list[str] = field(default_factory=list)
    unassessed_frequency_notes: list[str] = field(default_factory=list)


def _sort_pair_names(a: str, b: str, *, ref_name: Optional[str] = None) -> tuple[str, str]:
    def _key(name: str) -> tuple[int, str]:
        if ref_name and name == ref_name:
            return (0, name)
        stripped = name.lstrip("*")
        if stripped.isdigit():
            return (1, f"{int(stripped):05d}")
        return (2, name)

    return (a, b) if _key(a) <= _key(b) else (b, a)


def is_variant_callable_from_snv(call: CanonicalVariantCall) -> bool:
    if call.call_status != "called":
        return False
    if call.is_structural_or_cnv:
        return False
    if (call.variant_type or "snv").strip().lower() in NON_CALLABLE_VARIANT_TYPES:
        return False
    if not call.allele_equivalence_verified:
        return False
    if not call.allele1 or not call.allele2:
        return False
    return True


def is_assayable_allele(allele: AlleleDefinition) -> bool:
    """Return True if an allele can be evaluated from SNV-assayable defining variants."""
    if allele.requires_cnv_or_structural_assay:
        return False
    if allele.not_assayable_variants:
        return False
    if allele.is_reference_wildtype:
        return True
    return len(allele.required_variants) > 0


def enumerate_diplotypes(
    alleles: Iterable[AlleleDefinition],
    observed_calls: dict[str, CanonicalVariantCall],
    required_panel_rsids: Iterable[str] = (),
) -> tuple[str, list[tuple[AlleleDefinition, AlleleDefinition]], list[str], list[str]]:
    """Enumerate all unordered assayable allele pairs consistent with observed canonical base copies.

    Returns (status, matching_pairs, missing_required_rsids, no_call_required_rsids)
    where status is one of: 'called', 'indeterminate', 'not_tested'.
    """
    allele_list = list(alleles)
    callable_alleles = [a for a in allele_list if is_assayable_allele(a)]

    not_assayable_rsids: set[str] = {
        r.strip().lower()
        for a in allele_list
        for r, _ in a.not_assayable_variants
        if r
    }
    required_rsids: set[str] = {
        str(r).strip().lower()
        for r in required_panel_rsids
        if r and str(r).strip().lower() not in not_assayable_rsids
    }
    required_pairs: set[tuple[str, str]] = set()
    for a in callable_alleles:
        for rsid, base in a.required_variants:
            r_low = rsid.strip().lower()
            b_up = base.strip().upper()
            required_rsids.add(r_low)
            required_pairs.add((r_low, b_up))

    missing_rsids: list[str] = []
    no_call_rsids: list[str] = []
    called_bases: dict[str, tuple[str, str]] = {}

    for rsid in sorted(required_rsids):
        call = observed_calls.get(rsid)
        if call is None or call.call_status == "not_present":
            missing_rsids.append(rsid)
        elif not is_variant_callable_from_snv(call):
            no_call_rsids.append(rsid)
        else:
            called_bases[rsid] = (call.allele1.upper(), call.allele2.upper())

    if not called_bases:
        return "not_tested", [], missing_rsids, no_call_rsids

    if missing_rsids or no_call_rsids:
        return "indeterminate", [], missing_rsids, no_call_rsids

    # Count observed copies of each defining (rsid, base)
    observed_counts: dict[tuple[str, str], int] = {}
    for rsid, base in sorted(required_pairs):
        a1, a2 = called_bases[rsid]
        observed_counts[(rsid, base)] = (1 if a1 == base else 0) + (1 if a2 == base else 0)

    # Deduplicate identical defining sets only if same allele_id; distinct alleles with same set stay distinct
    # so any ambiguous overlap produces multiple solutions -> Indeterminate.
    matches: list[tuple[AlleleDefinition, AlleleDefinition]] = []
    n = len(callable_alleles)
    for i in range(n):
        ai = callable_alleles[i]
        set_i = set(ai.required_variants)
        for j in range(i, n):
            aj = callable_alleles[j]
            set_j = set(aj.required_variants)
            consistent = True
            for pair_key, obs_cnt in observed_counts.items():
                expected_cnt = (1 if pair_key in set_i else 0) + (1 if pair_key in set_j else 0)
                if expected_cnt != obs_cnt:
                    consistent = False
                    break
            if consistent:
                matches.append((ai, aj))

    if len(matches) == 1:
        return "called", matches, [], []

    # Round 13 (e): phased genotypes can resolve count-ambiguous diplotypes
    # (e.g. CYP2B6 *1/*6 vs *4/*9, TPMT *1/*3A vs *3B/*3C). Filter matches to
    # those phase-consistent with the ordered alleles, when every required
    # locus carries phased calls.
    _involved_rsids = {
        r for _a1, _a2 in matches for _a in (_a1, _a2) for r, _b in _a.required_variants
    }
    if matches and _involved_rsids and all(
        (c := observed_calls.get(rsid)) is not None and c.phased and c.allele1 and c.allele2
        for rsid in _involved_rsids
    ):
        bases_by_rsid: dict[str, set[str]] = {}
        for rsid, base in required_pairs:
            bases_by_rsid.setdefault(rsid, set()).add(base)

        def _phase_consistent(pair: tuple[AlleleDefinition, AlleleDefinition]) -> bool:
            for hap1, _hap2 in (pair, (pair[1], pair[0])):
                hap1_set = set(hap1.required_variants)
                ok = True
                for rsid, bases in bases_by_rsid.items():
                    if len(bases) != 1:
                        continue
                    defbase = next(iter(bases))
                    o1 = observed_calls[rsid].allele1.upper()  # type: ignore[union-attr]
                    if ((rsid, defbase) in hap1_set) != (o1 == defbase):
                        ok = False
                        break
                if ok:
                    return True
            return False

        consistent = [m for m in matches if _phase_consistent(m)]
        if len(consistent) == 1:
            return "called", consistent, [], []
        if consistent:
            return "indeterminate", consistent, [], []
    return "indeterminate", matches, [], []


def resolve_phenotype(
    gene_symbol: str,
    pair: tuple[AlleleDefinition, AlleleDefinition],
    phenotype_rules: list[PhenotypeRule],
    observed_calls: dict[str, CanonicalVariantCall],
    gene_rsids: Optional[Iterable[str]] = None,
) -> tuple[str, Optional[float], Optional[str]]:
    """Translate a uniquely called allele pair to phenotype using gene_phenotype_map rules."""
    gene_rules = [r for r in phenotype_rules if r.gene_symbol.upper() == gene_symbol.upper()]
    if not gene_rules:
        return "Indeterminate", None, None

    method = gene_rules[0].lookup_method
    a1, a2 = pair

    if method == "activity_score":
        if a1.activity_score is None or a2.activity_score is None:
            return "Indeterminate", None, method
        total = round(float(a1.activity_score) + float(a2.activity_score), 4)
        for rule in gene_rules:
            if rule.min_score is None:
                continue
            lo = float(rule.min_score)
            hi = float(rule.max_score) if rule.max_score is not None else None
            if total >= lo - 1e-9 and (hi is None or total <= hi + 1e-9):
                return rule.phenotype, total, method
        return "Indeterminate", total, method

    if method == "function_pair":
        # Never use activity_score for function-pair genes
        if not a1.function_status or not a2.function_status:
            return "Indeterminate", None, method
        pair_key = "+".join(sorted((a1.function_status.strip(), a2.function_status.strip())))
        for rule in gene_rules:
            if (rule.function_pair or "").strip().lower() == pair_key.lower():
                return rule.phenotype, None, method
        return "Indeterminate", None, method

    if method == "genotype":
        # Genotype-only lookup using the gene's primary called SNV alleles
        req_rsids = sorted({r for a in (a1, a2) for r, _ in a.required_variants})
        if not req_rsids and gene_rsids:
            # Homozygous-reference pair: defining rsIDs come from the gene's panel
            # loci, not from every observed variant in the upload.
            panel_rsids = {str(r).strip().lower() for r in gene_rsids if r}
            req_rsids = sorted(
                r for r in panel_rsids
                if r in observed_calls and is_variant_callable_from_snv(observed_calls[r])
            )
        if len(req_rsids) == 1:
            call = observed_calls.get(req_rsids[0])
            if call and is_variant_callable_from_snv(call):
                b1, b2 = sorted((call.allele1.upper(), call.allele2.upper()))
                # Check both sorted and reverse order against genotype_key (e.g. G/A vs A/G)
                candidates = {f"{b1}/{b2}", f"{b2}/{b1}"}
                for rule in gene_rules:
                    if (rule.genotype_key or "").strip().upper() in candidates:
                        return rule.phenotype, None, method
        return "Indeterminate", None, method

    return "Indeterminate", None, method


def _allele_freq_note(allele: AlleleDefinition) -> str:
    if allele.frequency_global is None:
        return f"{allele.allele_name} (freq unknown)"
    return f"{allele.allele_name} (freq={float(allele.frequency_global):g})"


def _phenotypes_for_matches(
    gene_symbol: str,
    matches: list[tuple[AlleleDefinition, AlleleDefinition]],
    phenotype_rules: list[PhenotypeRule],
    observed_calls: dict[str, CanonicalVariantCall],
    gene_rsids: Iterable[str],
) -> list[tuple[str, Optional[float], Optional[str]]]:
    return [
        resolve_phenotype(gene_symbol, pair, phenotype_rules, observed_calls, gene_rsids=gene_rsids)
        for pair in matches
    ]


def call_gene(
    gene_symbol: str,
    alleles: list[AlleleDefinition],
    observed_calls: dict[str, CanonicalVariantCall],
    phenotype_rules: list[PhenotypeRule],
    *,
    required_panel_rsids: Iterable[str] = (),
    panel_covers_cnv: bool = False,
    min_callable_set: Optional[MinCallableSet] = None,
    allow_unapproved_assessed: bool = False,
    definitions_complete: bool = True,
) -> GeneCallResult:
    """Call diplotype and phenotype for a single gene from canonical SNV calls.

    Call tiers (Phase 3): FULL (all defining positions present), ASSESSED
    (approved minimum-callable set present; unapproved sets only in preview
    via allow_unapproved_assessed), CARRIER_ONLY (variants detected but no
    phenotype call), NOT_CALLABLE (exactly which positions are missing).
    Unphased ambiguity resolves to a phenotype call when every candidate
    diplotype maps to the same phenotype; differing phenotypes stay
    ambiguous with the options listed.
    """
    panel_rsid_set = {str(r).strip().lower() for r in required_panel_rsids if r}
    observed_rsid_set = {str(r).strip().lower() for r in observed_calls.keys() if r}
    if panel_rsid_set:
        # For genes backed by an explicit curated panel, only evaluate alleles defined by
        # panel SNPs or variants actually present in the sample so expanded CPIC alleles
        # (and rare/CNV reference aliases like CYP2C19*38 or CYP2D6*1x2) stored in the
        # unified release never turn a standard SNV array indeterminate.
        allowed_rsids = panel_rsid_set | observed_rsid_set
        effective_alleles = []
        ref_candidates = [a for a in alleles if a.is_reference_wildtype]
        for a in alleles:
            if a.is_reference_wildtype:
                if a.requires_cnv_or_structural_assay:
                    continue
                if not a.required_variants or all(str(r).strip().lower() in allowed_rsids for r, _ in a.required_variants):
                    effective_alleles.append(a)
                continue
            if not a.required_variants or all(str(r).strip().lower() in allowed_rsids for r, _ in a.required_variants):
                effective_alleles.append(a)
        if not any(a.is_reference_wildtype for a in effective_alleles) and ref_candidates:
            # Keep the primary canonical reference allele (prefer *1, then shortest non-CNV name),
            # projecting its defining variants to the assayed/panel set.
            non_cnv_refs = [a for a in ref_candidates if not a.requires_cnv_or_structural_assay] or ref_candidates
            primary_ref = min(
                non_cnv_refs,
                key=lambda a: (0 if a.allele_name == "*1" else 1, len(a.allele_name), a.allele_id),
            )
            effective_alleles.append(
                AlleleDefinition(
                    allele_id=primary_ref.allele_id,
                    gene_symbol=primary_ref.gene_symbol,
                    allele_name=primary_ref.allele_name,
                    function_status=primary_ref.function_status,
                    activity_score=primary_ref.activity_score,
                    is_reference_wildtype=True,
                    requires_cnv_or_structural_assay=primary_ref.requires_cnv_or_structural_assay,
                    required_variants=tuple(
                        rv for rv in primary_ref.required_variants if str(rv[0]).strip().lower() in allowed_rsids
                    ),
                    informational_variants=primary_ref.informational_variants,
                    not_assayable_variants=primary_ref.not_assayable_variants,
                    frequency_global=primary_ref.frequency_global,
                )
            )
    else:
        effective_alleles = list(alleles)

    unassayable_alleles = sorted(
        {
            a.allele_name
            for a in effective_alleles
            if (a.requires_cnv_or_structural_assay or bool(a.not_assayable_variants))
            and not a.is_reference_wildtype
        }
    )
    has_cnv_allele = any(a.requires_cnv_or_structural_assay and not a.is_reference_wildtype for a in effective_alleles)
    caveats: list[str] = ["Panel-restricted result"]
    provisional = False
    policy_note: Optional[str] = None
    if unassayable_alleles or (has_cnv_allele and not panel_covers_cnv):
        provisional = True
        policy_note = "pending pharmacologist confirmation"
        allele_txt = ", ".join(unassayable_alleles) if unassayable_alleles else "structural variants"
        if has_cnv_allele and not panel_covers_cnv:
            caveats.append(
                f"unassessed alleles (not assayable by SNV): {allele_txt}; "
                "copy number and deletions not assessed by SNV data"
            )
        else:
            caveats.append(
                f"unassessed alleles (not assayable by SNV): {allele_txt} not assessed by SNV data"
            )

    ref_allele = next((a.allele_name for a in effective_alleles if a.is_reference_wildtype), None)
    status, matches, missing_rsids, no_call_rsids = enumerate_diplotypes(
        effective_alleles,
        observed_calls,
        required_panel_rsids=required_panel_rsids,
    )

    contrib: dict[str, str] = {}
    all_gene_rsids = {str(r).strip().lower() for r in required_panel_rsids if r}
    for a in effective_alleles:
        for r, _ in a.required_variants:
            all_gene_rsids.add(r.strip().lower())
    for rsid in sorted(all_gene_rsids):
        call = observed_calls.get(rsid)
        if call and call.call_status == "called" and call.allele1 and call.allele2:
            contrib[rsid] = f"{call.allele1}/{call.allele2}"
        elif call:
            contrib[rsid] = call.call_status
        else:
            contrib[rsid] = "not_present"

    callable_positions = {
        rsid for rsid, call in observed_calls.items() if is_variant_callable_from_snv(call)
    }
    defining_positions = {
        str(r).strip().lower() for a in alleles for r, _b in a.required_variants
    } | {str(r).strip().lower() for r in required_panel_rsids if r}
    detected_positions = sorted(callable_positions & defining_positions)

    # Task A tier cap: incomplete definitions or any non-assayable allele
    # caps the tier at ASSESSED (eligible only with an approved min set, or
    # an unapproved set in preview); otherwise CARRIER_ONLY.
    _cap_needed = (not definitions_complete) or bool(unassayable_alleles)
    _cap_eligible = bool(
        min_callable_set is not None
        and min_callable_set.usable_for_assessed()
        and (min_callable_set.approved or allow_unapproved_assessed)
    )
    _cap_assessed_names = sorted(
        {
            a.allele_name
            for a in alleles
            if is_assayable_allele(a)
            and all(str(r).strip().lower() in callable_positions for r, _b in a.required_variants)
        }
    )
    _cap_unassessed_notes = [
        _allele_freq_note(a) for a in alleles if a.allele_name in set(unassayable_alleles)
    ]
    _cap_caveat = (
        "definitions incomplete or non-assayable alleles present: "
        "tier capped at ASSESSED (for assessed alleles); "
        f"unassessed alleles (not assayable by SNV): {', '.join(unassayable_alleles) or 'CPIC alleles absent from definitions'}"
    )

    if status == "not_tested":
        if str(gene_symbol).upper().startswith("HLA-"):
            caveats.append("direct HLA typing required; tag SNPs are not used to infer HLA alleles")
        return GeneCallResult(
            gene_symbol=gene_symbol,
            status="not_tested",
            diplotype="Not tested",
            phenotype="Not tested",
            provisional=provisional,
            caveats=caveats,
            unassayable_alleles=unassayable_alleles,
            policy_note=policy_note,
            contributing_rsids=contrib,
            missing_required_rsids=missing_rsids,
            no_call_required_rsids=no_call_rsids,
            evidence_note="Zero required variants covered in input.",
            call_tier="NOT_CALLABLE",
            assessed_alleles=[],
            unassessed_alleles=sorted({a.allele_name for a in alleles if not a.is_reference_wildtype}),
            unassessed_frequency_notes=[_allele_freq_note(a) for a in alleles if not a.is_reference_wildtype],
        )

    if status == "indeterminate":
        # Phase 3: unphased candidates that all map to ONE phenotype are called.
        if matches and not missing_rsids and not no_call_rsids:
            _match_pheno = _phenotypes_for_matches(
                gene_symbol, matches, phenotype_rules, observed_calls, all_gene_rsids
            )
            _pheno_set = {p for p, _s, _m in _match_pheno if p and p != "Indeterminate"}
            if len(_pheno_set) == 1 and len(_pheno_set) == len({p for p, _s, _m in _match_pheno}):
                _pheno, _score, _method = _match_pheno[0]
                _possible = sorted(
                    {
                        "/".join(_sort_pair_names(a1.allele_name, a2.allele_name, ref_name=ref_allele))
                        for a1, a2 in matches
                    }
                )
                if not _cap_needed or _cap_eligible:
                    return GeneCallResult(
                        gene_symbol=gene_symbol,
                        status="called",
                        diplotype="Indeterminate (unphased)",
                        phenotype=_pheno,
                        possible_diplotypes=_possible,
                        activity_score=_score,
                        lookup_method=_method,
                        provisional=provisional,
                        caveats=caveats
                        + [
                            "multiple unphased diplotypes map to the same phenotype: " + ", ".join(_possible)
                        ]
                        + ([_cap_caveat] if _cap_needed else []),
                        unassayable_alleles=unassayable_alleles,
                        policy_note=(
                            policy_note
                            if not _cap_needed or (min_callable_set and min_callable_set.approved)
                            else "UNAPPROVED ASSESSED SET"
                        ),
                        contributing_rsids=contrib,
                        evidence_note=(
                            "Unphased ambiguity resolved at phenotype level; all candidate "
                            f"diplotypes map to {_pheno}."
                            + (" Tier capped at ASSESSED (for assessed alleles)." if _cap_needed else "")
                        ),
                        call_tier="ASSESSED" if _cap_needed else "FULL",
                        assessed_alleles=_cap_assessed_names if _cap_needed else sorted({a.allele_name for pair in matches for a in pair}),
                        unassessed_alleles=unassayable_alleles if _cap_needed else [],
                        unassessed_frequency_notes=_cap_unassessed_notes if _cap_needed else [],
                    )
                # Cap without eligibility: fall through to CARRIER_ONLY below.

        # Phase 3: ASSESSED tier via a minimum-callable set.
        assessed_names: list[str] = []
        unassessed_names: list[str] = []
        unassessed_notes: list[str] = []
        if missing_rsids or no_call_rsids:
            if min_callable_set is not None and min_callable_set.usable_for_assessed():
                _req = {str(r).strip().lower() for r in min_callable_set.required_rsids if r}
                # Task B: DPYD/TPMT/NUDT15 keep every assayable REQUIRED
                # position mandatory (proposal-level tiering keeps them fully
                # required; the _req subset check below enforces presence).
                _assessed_alleles = [
                    a
                    for a in alleles
                    if is_assayable_allele(a)
                    and all(str(r).strip().lower() in callable_positions for r, _b in a.required_variants)
                ]
                _unassessed_alleles = [
                    a for a in alleles if a not in _assessed_alleles and not a.is_reference_wildtype
                ]
                assessed_names = sorted({a.allele_name for a in _assessed_alleles})
                unassessed_names = sorted({a.allele_name for a in _unassessed_alleles})
                unassessed_notes = [_allele_freq_note(a) for a in _unassessed_alleles]
                if _req and _req <= callable_positions and _assessed_alleles:
                    _a_status, _a_matches, _am, _anc = enumerate_diplotypes(
                        _assessed_alleles, observed_calls, required_panel_rsids=()
                    )
                    if _a_matches:
                        _a_pheno = _phenotypes_for_matches(
                            gene_symbol, _a_matches, phenotype_rules, observed_calls, all_gene_rsids
                        )
                        _a_set = {p for p, _s, _m in _a_pheno}
                        if len(_a_set) == 1 and "Indeterminate" not in _a_set:
                            _approved = bool(min_callable_set.approved)
                            if _approved or allow_unapproved_assessed:
                                _pheno2, _score2, _method2 = _a_pheno[0]
                                _possible2 = sorted(
                                    {
                                        "/".join(
                                            _sort_pair_names(
                                                a1.allele_name, a2.allele_name, ref_name=ref_allele
                                            )
                                        )
                                        for a1, a2 in _a_matches
                                    }
                                )
                                _dip2 = (
                                    _possible2[0]
                                    if len(_possible2) == 1
                                    else "Indeterminate (unphased)"
                                )
                                _notes2 = (
                                    "for assessed alleles"
                                    + (
                                        ""
                                        if _approved
                                        else " (UNAPPROVED ASSESSED SET - preview only)"
                                    )
                                )
                                return GeneCallResult(
                                    gene_symbol=gene_symbol,
                                    status="called",
                                    diplotype=_dip2,
                                    phenotype=_pheno2,
                                    possible_diplotypes=_possible2,
                                    activity_score=_score2,
                                    lookup_method=_method2,
                                    provisional=provisional,
                                    caveats=caveats + [_notes2],
                                    unassayable_alleles=unassayable_alleles,
                                    policy_note=(
                                        policy_note
                                        if _approved
                                        else "UNAPPROVED ASSESSED SET"
                                    ),
                                    contributing_rsids=contrib,
                                    missing_required_rsids=missing_rsids,
                                    no_call_required_rsids=no_call_rsids,
                                    evidence_note=(
                                        "Minimum-callable set present; phenotype called "
                                        f"for assessed alleles only ({_pheno2})."
                                    ),
                                    call_tier="ASSESSED",
                                    assessed_alleles=assessed_names,
                                    unassessed_alleles=unassessed_names,
                                    unassessed_frequency_notes=unassessed_notes,
                                )
            if missing_rsids or no_call_rsids:
                dip_label = "Indeterminate (Incomplete coverage)"
                note = (
                    f"Missing required rsIDs: {missing_rsids}; no-call required rsIDs: {no_call_rsids}."
                )
                possible = []
            else:
                dip_label = "Indeterminate (Unrepresented genotype pattern)"
                note = "Zero panel diplotypes match the observed genotypes."
                possible = []
        elif len(matches) == 0:
            dip_label = "Indeterminate (Unrepresented genotype pattern)"
            note = "Zero panel diplotypes match the observed genotypes."
            possible = []
        else:
            dip_label = "Indeterminate (unphased)"
            possible = sorted(
                {
                    "/".join(_sort_pair_names(a1.allele_name, a2.allele_name, ref_name=ref_allele))
                    for a1, a2 in matches
                }
            )
            note = f"Multiple unphased diplotypes are consistent with observed genotypes: {', '.join(possible)}."

        _tier = "CARRIER_ONLY" if detected_positions else "NOT_CALLABLE"
        if _cap_needed:
            caveats = caveats + [_cap_caveat]
        if (
            min_callable_set is not None
            and min_callable_set.usable_for_assessed()
            and not min_callable_set.approved
            and (missing_rsids or no_call_rsids)
        ):
            caveats = caveats + [
                "minimum-callable set present but not approved; ASSESSED tier requires approval or preview mode"
            ] if (
                {str(r).strip().lower() for r in min_callable_set.required_rsids if r}
                and {str(r).strip().lower() for r in min_callable_set.required_rsids if r} <= callable_positions
            ) else caveats
        return GeneCallResult(
            gene_symbol=gene_symbol,
            status="indeterminate",
            diplotype=dip_label,
            phenotype="Indeterminate",
            possible_diplotypes=possible,
            provisional=provisional,
            caveats=caveats,
            unassayable_alleles=unassayable_alleles,
            policy_note=policy_note,
            contributing_rsids=contrib,
            missing_required_rsids=missing_rsids,
            no_call_required_rsids=no_call_rsids,
            evidence_note=note,
            call_tier=_tier,
            assessed_alleles=assessed_names,
            unassessed_alleles=unassessed_names,
            unassessed_frequency_notes=unassessed_notes,
        )

    a1, a2 = matches[0]
    p1, p2 = _sort_pair_names(a1.allele_name, a2.allele_name, ref_name=ref_allele)
    diplotype = f"{p1}/{p2}"
    phenotype, score, method = resolve_phenotype(
        gene_symbol, (a1, a2), phenotype_rules, observed_calls, gene_rsids=all_gene_rsids
    )
    if phenotype == "Indeterminate" and (
        a1.function_status is None or a2.function_status is None
        or a1.activity_score is None or a2.activity_score is None
    ):
        caveats.append(
            "allele function unknown in source (function_status/activity_score NULL); phenotype Indeterminate"
        )
    if _cap_needed and not _cap_eligible:
        # Task A: capped without an approved/preview min set -> CARRIER_ONLY
        # (findings shown via possible_diplotypes/detected variants, no dosing).
        return GeneCallResult(
            gene_symbol=gene_symbol,
            status="indeterminate",
            diplotype="Indeterminate (definitions incomplete)",
            phenotype="Indeterminate",
            possible_diplotypes=[diplotype],
            provisional=provisional,
            caveats=caveats + [_cap_caveat],
            unassayable_alleles=unassayable_alleles,
            policy_note=policy_note,
            contributing_rsids=contrib,
            evidence_note=(
                f"Diplotype {diplotype} uniquely matches SNV-assayable alleles, but "
                "definitions are incomplete/non-assayable alleles exist; ASSESSED "
                "requires an approved minimum set (or preview mode)."
            ),
            call_tier="CARRIER_ONLY",
            assessed_alleles=_cap_assessed_names,
            unassessed_alleles=unassayable_alleles,
            unassessed_frequency_notes=_cap_unassessed_notes,
        )
    return GeneCallResult(
        gene_symbol=gene_symbol,
        status="called",
        diplotype=diplotype,
        phenotype=phenotype,
        possible_diplotypes=[diplotype],
        activity_score=score,
        lookup_method=method,
        provisional=provisional,
        caveats=caveats + ([_cap_caveat] if _cap_needed else []),
        unassayable_alleles=unassayable_alleles,
        policy_note=(
            policy_note
            if not _cap_needed or (min_callable_set and min_callable_set.approved)
            else "UNAPPROVED ASSESSED SET"
        ),
        contributing_rsids=contrib,
        evidence_note=(
            f"Uniquely called via {len(contrib)} covered variant(s)."
            + (" Tier capped at ASSESSED (for assessed alleles)." if _cap_needed else "")
        ),
        call_tier="ASSESSED" if _cap_needed else "FULL",
        assessed_alleles=(
            _cap_assessed_names if _cap_needed
            else sorted({a.allele_name for a in alleles if is_assayable_allele(a)})
        ),
        unassessed_alleles=unassayable_alleles,
        unassessed_frequency_notes=[
            _allele_freq_note(a)
            for a in alleles
            if (a.requires_cnv_or_structural_assay or a.not_assayable_variants)
            and not a.is_reference_wildtype
        ],
    )


def _fetch_rows_for_release(conn: Any, sql_sa: str, release_id: int) -> list[tuple[Any, ...]]:
    if hasattr(conn, "cursor"):
        cur = conn.cursor()
        raw_sql = sql_sa.replace(":rid", "%s")
        cur.execute(raw_sql, (release_id,))
        return list(cur.fetchall())

    return [tuple(r) for r in conn.execute(text(sql_sa), {"rid": release_id}).fetchall()]


def load_reference_catalog_sync(
    conn: Any,
    release_id: int,
    *,
    include_staged_verified_alleles: bool = False,
) -> dict[str, Any]:
    """Load alleles, panel variants, gene_phenotype_map, and phenotype_aliases from PostgreSQL.

    By default this is strictly scoped to ``release_id`` so signed clinical reports remain
    deterministic and release-isolated. When ``include_staged_verified_alleles=True`` (for
    non-signed preview/review runs), forward-strand-verified alleles and variants from other
    releases are additionally merged for genes/alleles not already defined in ``release_id``,
    and tracked in ``expanded_coverage_summary`` so reviewers can see exactly what is staged.
    """
    rows_alleles = _fetch_rows_for_release(
        conn,
        """
        SELECT ma.id, ma.gene_symbol, ma.allele_name, ma.function_status, ma.activity_score,
               ma.is_reference_wildtype, ma.requires_cnv_or_structural_assay,
               LOWER(BTRIM(mv.rsid)) AS rsid, UPPER(BTRIM(avm.defining_allele)) AS defining_base,
               avm.role, ma.frequency_global
        FROM master_alleles ma
        LEFT JOIN allele_variant_map avm ON avm.allele_id = ma.id
        LEFT JOIN master_variants mv ON mv.id = avm.variant_id
        WHERE ma.release_id = :rid
        ORDER BY ma.gene_symbol, ma.id, mv.rsid
        """,
        release_id,
    )
    existing_genes = {str(r[1]) for r in rows_alleles}
    existing_allele_keys = {(str(r[1]), str(r[2])) for r in rows_alleles}
    staged_added_count = 0
    staged_genes: set[str] = set()
    if include_staged_verified_alleles:
        staged_rows = _fetch_rows_for_release(
            conn,
            """
            SELECT ma.id, ma.gene_symbol, ma.allele_name, ma.function_status, ma.activity_score,
                   ma.is_reference_wildtype, ma.requires_cnv_or_structural_assay,
                   LOWER(BTRIM(mv.rsid)) AS rsid, UPPER(BTRIM(avm.defining_allele)) AS defining_base,
                   avm.role, ma.frequency_global, ma.release_id
            FROM master_alleles ma
            JOIN allele_variant_map avm ON avm.allele_id = ma.id
            JOIN master_variants mv ON mv.id = avm.variant_id
            WHERE ma.release_id <> :rid
              AND mv.forward_strand_verified = TRUE
              AND mv.rsid IS NOT NULL
            ORDER BY ma.gene_symbol, ma.release_id DESC, ma.id, mv.rsid
            """,
            release_id,
        )
        chosen_release_for_key: dict[tuple[str, str], int] = {}
        for r in staged_rows:
            gene_sym = str(r[1])
            # Never inject dozens of rare staged alleles onto genes already defined on the
            # active release, or required-variant checks will turn callable panel genes indeterminate.
            if gene_sym in existing_genes:
                continue
            k = (gene_sym, str(r[2]))
            rel_id = int(r[11])
            if k in existing_allele_keys:
                continue
            if k in chosen_release_for_key and chosen_release_for_key[k] != rel_id:
                continue
            if k not in chosen_release_for_key:
                chosen_release_for_key[k] = rel_id
                staged_added_count += 1
                staged_genes.add(k[0])
            rows_alleles.append(r[:11])
    alleles_raw: dict[int, dict[str, Any]] = {}
    for row in rows_alleles:
        aid, gene, aname, fn, act, is_wt, req_cnv, rsid, def_base, role, freq_global = row
        entry = alleles_raw.setdefault(
            int(aid),
            {
                "allele_id": int(aid),
                "gene_symbol": gene,
                "allele_name": aname,
                "function_status": fn,
                "activity_score": float(act) if act is not None else None,
                "is_reference_wildtype": bool(is_wt),
                "requires_cnv_or_structural_assay": bool(req_cnv),
                "required": [],
                "informational": [],
                "not_assayable": [],
                "frequency_global": float(freq_global) if freq_global is not None else None,
            },
        )
        if rsid and def_base:
            if role == "informational":
                entry["informational"].append((rsid, def_base))
            elif role == "not_assayable":
                entry["not_assayable"].append((rsid, def_base))
            else:
                entry["required"].append((rsid, def_base))

    alleles_by_gene: dict[str, list[AlleleDefinition]] = {}
    for item in alleles_raw.values():
        alleles_by_gene.setdefault(item["gene_symbol"], []).append(
            AlleleDefinition(
                allele_id=item["allele_id"],
                gene_symbol=item["gene_symbol"],
                allele_name=item["allele_name"],
                function_status=item["function_status"],
                activity_score=item["activity_score"],
                is_reference_wildtype=item["is_reference_wildtype"],
                requires_cnv_or_structural_assay=item["requires_cnv_or_structural_assay"],
                required_variants=tuple(sorted(set(item["required"]))),
                informational_variants=tuple(sorted(set(item["informational"]))),
                not_assayable_variants=tuple(sorted(set(item["not_assayable"]))),
                frequency_global=item.get("frequency_global"),
            )
        )

    rows_req = _fetch_rows_for_release(
        conn,
        """
        SELECT mv.gene_symbol, LOWER(BTRIM(mv.rsid))
        FROM assay_panel_variants apv
        JOIN assay_panels ap ON ap.id = apv.panel_id
        JOIN master_variants mv ON mv.id = apv.variant_id
        WHERE ap.release_id = :rid
          AND apv.is_required = TRUE
          AND mv.rsid IS NOT NULL
          AND LOWER(COALESCE(mv.variant_type, 'snv')) = 'snv'
          AND mv.is_structural_or_cnv = FALSE
        ORDER BY mv.gene_symbol, mv.rsid
        """,
        release_id,
    )
    required_panel_by_gene: dict[str, list[str]] = {}
    for gene, rsid in rows_req:
        required_panel_by_gene.setdefault(gene, []).append(rsid)

    rows_pheno = _fetch_rows_for_release(
        conn,
        """
        SELECT gene_symbol, lookup_method, min_score, max_score, function_pair, genotype_key, phenotype
        FROM gene_phenotype_map
        WHERE release_id = :rid
        ORDER BY gene_symbol, id
        """,
        release_id,
    )
    phenotype_rules: list[PhenotypeRule] = []
    for gene, method, mn, mx, fp, gk, pheno in rows_pheno:
        phenotype_rules.append(
            PhenotypeRule(
                gene_symbol=gene,
                lookup_method=method,
                min_score=float(mn) if mn is not None else None,
                max_score=float(mx) if mx is not None else None,
                function_pair=fp,
                genotype_key=gk,
                phenotype=pheno,
            )
        )

    rows_aliases = _fetch_rows_for_release(
        conn,
        """
        SELECT gene_symbol, canonical_phenotype, rule_phenotype, needs_verification
        FROM phenotype_aliases
        WHERE release_id = :rid
        ORDER BY gene_symbol, id
        """,
        release_id,
    )
    aliases = [
        {
            "gene_symbol": g,
            "canonical_phenotype": cp,
            "rule_phenotype": rp,
            "needs_verification": bool(nv),
        }
        for g, cp, rp, nv in rows_aliases
    ]

    return {
        "alleles_by_gene": alleles_by_gene,
        "required_panel_by_gene": required_panel_by_gene,
        "phenotype_rules": phenotype_rules,
        "phenotype_aliases": aliases,
        "expanded_coverage_summary": {
            "include_staged_verified_alleles": include_staged_verified_alleles,
            "staged_alleles_added": staged_added_count,
            "staged_genes": sorted(staged_genes),
        },
    }


def load_min_callable_sets_from_csv(path: Any) -> dict[str, MinCallableSet]:
    """Load proposed/approved minimum-callable sets from a CSV (Phase 3/5).

    Expected columns: gene, required_rsids, optional_rsids, approved,
    approved_by, notes (rsID lists separated by ';' or '|'). Rows are only
    ever marked approved when the CSV says so; the generator that writes
    this file always writes approved=false.
    """
    import csv as _csv
    from pathlib import Path as _Path

    p = _Path(path)
    if not p.exists():
        return {}
    out: dict[str, MinCallableSet] = {}
    with p.open(newline="", encoding="utf-8") as fh:
        for row in _csv.DictReader(fh):
            gene = str(row.get("gene") or "").strip()
            if not gene:
                continue

            def _parse(v: Any) -> tuple[str, ...]:
                raw = str(v or "").strip()
                if not raw:
                    return ()
                parts = [x.strip().lower() for x in raw.replace("|", ";").split(";") if x.strip()]
                return tuple(sorted(set(parts)))

            approved = str(row.get("approved") or "").strip().lower() in ("true", "1", "yes")
            _assessed_allowed_raw = str(row.get("assessed_allowed") or "true").strip().lower()
            assessed_allowed = _assessed_allowed_raw not in ("false", "0", "no", "never")
            mcs = MinCallableSet(
                gene_symbol=gene,
                required_rsids=_parse(row.get("required_rsids")),
                optional_rsids=_parse(row.get("optional_rsids")),
                approved=approved,
                approved_by=(str(row.get("approved_by")).strip() or None) if approved else None,
                notes=str(row.get("notes") or "").strip(),
                assessed_allowed=assessed_allowed,
            )
            # Empty required sets are rejected: approved rows raise; unapproved
            # proposal-only rows (e.g. G6PD/HLA documentation rows) are excluded
            # from usable sets and can never drive an ASSESSED call.
            mcs.validate()
            if not mcs.required_rsids:
                continue
            out[gene] = mcs
    return out
