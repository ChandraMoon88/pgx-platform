"""Synthetic patient helpers for Phase 5/6 tests (generic, DB-catalog driven)."""

from __future__ import annotations

from itertools import combinations_with_replacement

from app.services.pgx_allele_caller import (
    CanonicalVariantCall,
    is_assayable_allele,
    resolve_phenotype,
)
from app.services.universal_parser import CanonicalRecord, SampleConversionResult


def find_pair_for_phenotype(catalog, gene: str, phenotype: str, index=None):
    alleles = [a for a in catalog.alleles_by_gene.get(gene, []) if is_assayable_allele(a)]
    for a1, a2 in combinations_with_replacement(alleles, 2):
        observed = calls_for_pair(catalog, index, gene, (a1, a2)) if index is not None else {}
        pheno, _score, _method = resolve_phenotype(
            gene, (a1, a2), catalog.phenotype_rules, observed
        )
        if pheno == phenotype:
            return (a1, a2)
    return None


def find_pair_for_score(catalog, gene: str, lo, hi):
    alleles = [a for a in catalog.alleles_by_gene.get(gene, []) if is_assayable_allele(a)]
    for a1, a2 in combinations_with_replacement(alleles, 2):
        if a1.activity_score is None or a2.activity_score is None:
            continue
        total = round(float(a1.activity_score) + float(a2.activity_score), 4)
        if lo is not None and total < float(lo):
            continue
        if hi is not None and total > float(hi):
            continue
        return (a1, a2)
    return None


def calls_for_pair(catalog, index, gene: str, pair) -> dict[str, CanonicalVariantCall]:
    """Panel-wide calls for `gene`: pair's defining bases, reference elsewhere."""
    ref_by_rsid: dict[str, str] = {}
    for v in index.variants:
        if v.gene_symbol.upper() == gene.upper() and v.ref_allele:
            ref_by_rsid[v.rsid.lower()] = v.ref_allele.upper()
    defining: dict[str, set[str]] = {}
    for a in pair:
        for rsid, base in a.required_variants:
            defining.setdefault(str(rsid).lower(), set()).add(str(base).upper())
    # Bases defined by ANY allele of this gene at each rsid (for the
    # non-defining default base: e.g. CYP3A5 *1 carries the panel ALT base
    # at rs776746 because the panel REF base is the *3-defining base).
    all_defining: dict[str, set[str]] = {}
    for a in catalog.alleles_by_gene.get(gene, []):
        for rsid, base in a.required_variants:
            all_defining.setdefault(str(rsid).lower(), set()).add(str(base).upper())

    def default_base(rsid: str) -> str:
        spec = index.by_rsid.get(rsid) if index is not None else None
        if spec is not None and spec.ref_allele and spec.alt_allele:
            defined = all_defining.get(rsid, set())
            if spec.ref_allele.upper() in defined and spec.alt_allele.upper() not in defined:
                return spec.alt_allele.upper()
            return spec.ref_allele.upper()
        return ref_by_rsid.get(rsid, "")

    rsids = sorted(set(ref_by_rsid) | set(defining))
    calls: dict[str, CanonicalVariantCall] = {}
    for rsid in rsids:
        bases: list[str] = []
        for a in pair:
            d = {str(r).lower(): str(b).upper() for r, b in a.required_variants}
            bases.append(d.get(rsid, default_base(rsid)))
        if not all(bases) or any(b not in "ACGT" for b in bases):
            continue
        # Synthetic calls are phased by construction: allele1/allele2 follow
        # the diplotype pair order (haplotypes), which the caller may use.
        calls[rsid] = CanonicalVariantCall(
            rsid=rsid, allele1=bases[0], allele2=bases[1], call_status="called", phased=True
        )
    return calls


def calls_for_phenotype(catalog, index, gene: str, phenotype: str):
    pair = find_pair_for_phenotype(catalog, gene, phenotype, index=index)
    if pair is None:
        return None
    return calls_for_pair(catalog, index, gene, pair)


def conversion_for_calls(calls: dict[str, CanonicalVariantCall], index) -> SampleConversionResult:
    records: list[CanonicalRecord] = []
    by_rsid: dict[str, CanonicalRecord] = {}
    for rsid, c in calls.items():
        spec = index.by_rsid.get(rsid)
        rec = CanonicalRecord(
            sample_id="synthetic",
            rsid=rsid,
            chrom=spec.chrom if spec else None,
            pos=(spec.pos_grch38 if spec else None),
            genome_build="GRCh38",
            allele1=c.allele1,
            allele2=c.allele2,
            phased=bool(getattr(c, "phased", False)),
            source_format="synthetic",
            source_encoding="letter_alleles",
            qc_flags=(),
            raw_variant_id=rsid,
            raw_genotype=f"{c.allele1}{c.allele2}" if c.allele1 and c.allele2 else None,
            master_variant_id=spec.variant_id if spec else None,
            matched_by="rsid_exact",
            call_status=c.call_status,
            alt_allele_count=(
                (1 if spec and c.allele1 == spec.alt_allele else 0)
                + (1 if spec and c.allele2 == spec.alt_allele else 0)
            )
            if spec
            else None,
        )
        records.append(rec)
        by_rsid[rsid] = rec
    return SampleConversionResult(
        sample_id="synthetic",
        sample_label="synthetic",
        file_sha256="0" * 64,
        source_format="synthetic",
        source_encoding="letter_alleles",
        genome_build="GRCh38",
        strand_convention="synthetic",
        strand_spec_url="",
        convention_verified=True,
        dosage_counted_allele=None,
        mapping_id=None,
        records=records,
        matched_by_rsid=by_rsid,
        total_data_rows=len(records),
        rows_parsed=len(records),
        matched_count=len(by_rsid),
        unmatched_count=0,
        called_count=sum(1 for r in records if r.call_status == "called"),
        no_call_count=sum(1 for r in records if r.call_status != "called"),
        non_rs_rows=0,
        blank_lines_skipped=0,
        duplicate_identical_count=0,
        discordant_duplicates=[],
        match_by_method={"rsid_exact": len(by_rsid)},
        call_rate=1.0,
        match_rate=0.0,
        low_coverage_banner=False,
        warnings=[],
        counted_allele_verification={},
    )


def rule_conditions(rule) -> list[tuple[str, str, str, object]]:
    """Extract [(gene, kind, value, extra)] synthesis conditions from a rule.

    kind is 'phenotype' (value=phenotype) or 'activity_score' (value=float).
    Raises ValueError with a reason when the rule shape is unsupported.
    """
    cond = rule.condition_spec if isinstance(rule.condition_spec, dict) else {}
    ctype = cond.get("type")
    out: list[tuple[str, str, str, object]] = []
    if ctype == "phenotype_in":
        gene = str(cond.get("gene") or rule.gene_symbol)
        phenos = [str(p) for p in (cond.get("phenotypes") or rule.normalized_phenotypes or ()) if str(p).strip()]
        if not phenos:
            raise ValueError("phenotype_in without phenotypes")
        return [(gene, "phenotype", phenos[0], None)]
    if ctype == "all":
        conditions = cond.get("conditions")
        if isinstance(conditions, list) and conditions:
            for item in conditions:
                if not isinstance(item, dict):
                    continue
                gene = str(item.get("gene") or "")
                phenos = [str(p) for p in (item.get("phenotypes") or ()) if str(p).strip()]
                if gene and phenos:
                    out.append((gene, "phenotype", phenos[0], None))
                elif gene and ("min_score" in item or "activity_score" in item or "min_activity_score" in item):
                    lo = item.get("min_score", item.get("min_activity_score", item.get("activity_score")))
                    hi = item.get("max_score", item.get("max_activity_score"))
                    out.append((gene, "activity_score", lo, hi))
            if out:
                return out
        phenos = cond.get("phenotypes")
        if isinstance(phenos, dict):
            for gene, pheno in phenos.items():
                if gene and str(pheno).strip():
                    out.append((str(gene), "phenotype", str(pheno), None))
        lookup = cond.get("lookupkey")
        if isinstance(lookup, dict):
            have = {g for g, _k, _v, _e in out}
            for gene, val in lookup.items():
                if str(gene) in have:
                    continue
                try:
                    score = float(val)
                except (TypeError, ValueError):
                    continue
                out.append((str(gene), "activity_score", score, score))
        if out:
            return out
        raise ValueError("all-condition without extractable conditions")
    # No condition_spec: allele-based or normalized-phenotype matching.
    candidates = [str(p) for p in (rule.normalized_phenotypes or ()) if str(p).strip()]
    if rule.allele_or_phenotype:
        candidates += [s.strip() for s in str(rule.allele_or_phenotype).split(",") if s.strip()]
    if not candidates:
        raise ValueError("no normalized phenotypes or allele_or_phenotype")
    return [(str(rule.gene_symbol), "phenotype_or_allele", candidates[0], tuple(candidates))]


def synthesize_rule_calls(catalog, index, rule):
    """Return (calls, reason). reason is None on success."""
    try:
        conditions = rule_conditions(rule)
    except ValueError as exc:
        return None, f"unsupported_rule_shape:{exc}"
    call_dicts = []
    for gene, kind, value, extra in conditions:
        gene_up = str(gene).upper()
        if kind == "phenotype":
            calls = calls_for_phenotype(catalog, index, gene_up, str(value))
            if calls is None:
                return None, f"no_allele_pair_for_phenotype:{gene_up}:{value}"
            call_dicts.append(calls)
        elif kind == "activity_score":
            pair = find_pair_for_score(catalog, gene_up, value, extra)
            if pair is None:
                return None, f"no_allele_pair_for_activity_score:{gene_up}:{value}"
            call_dicts.append(calls_for_pair(catalog, index, gene_up, pair))
        elif kind == "phenotype_or_allele":
            # Try as phenotype first, then as an allele name in this gene.
            calls = calls_for_phenotype(catalog, index, gene_up, str(value))
            if calls is None:
                alleles = catalog.alleles_by_gene.get(gene_up, []) or catalog.alleles_by_gene.get(gene, [])
                by_name = {a.allele_name: a for a in alleles}
                wt = next((a for a in alleles if a.is_reference_wildtype), None)
                hit = None
                for cand in extra or (value,):
                    if cand in by_name:
                        hit = by_name[cand]
                        break
                if hit is None:
                    return None, f"no_allele_or_phenotype_match:{gene_up}:{value}"
                pair = (wt, hit) if wt is not None and wt is not hit else (hit, hit)
                calls = calls_for_pair(catalog, index, gene_up, pair)
            call_dicts.append(calls)
    merged = merge_calls(*call_dicts)
    if merged is None:
        return None, "conflicting_synthesis_same_locus"
    return merged, None


def approved_proposal_sets() -> dict:
    """Fixture-approved min sets loaded from PostgreSQL `public.gene_min_callable_set`.

    Lets pre-existing calling/rule tests keep their original intent under
    Task A tier semantics: ASSESSED requires an approved set in default mode.
    """
    import os as _os
    import psycopg2 as _psycopg2

    from app.config import get_settings
    from app.services.pgx_allele_caller import MinCallableSet

    raw_dsn = (
        _os.environ.get("PGX_REF_DATABASE_URL")
        or _os.environ.get("PGX_TEST_DB_URL")
        or _os.environ.get("DATABASE_URL_APP_SYNC")
        or _os.environ.get("DATABASE_URL_SYNC")
        or get_settings().DATABASE_URL_APP_SYNC
        or get_settings().DATABASE_URL_SYNC
    )
    if not raw_dsn:
        raise RuntimeError(
            "No database DSN configured to load public.gene_min_callable_set "
            "(set DATABASE_URL_APP_SYNC or PGX_REF_DATABASE_URL)."
        )
    dsn = (
        raw_dsn.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )
    out: dict[str, MinCallableSet] = {}
    conn = _psycopg2.connect(dsn, connect_timeout=5)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT gene, required_rsids, optional_rsids, assessed_allowed "
                "FROM public.gene_min_callable_set ORDER BY gene"
            )
            for gene, req, opt, assessed_allowed in cur.fetchall():
                gene_s = str(gene or "").strip()
                req_t = tuple(str(x).strip().lower() for x in (req or ()) if str(x).strip())
                if not gene_s or not req_t:
                    continue
                opt_t = tuple(str(x).strip().lower() for x in (opt or ()) if str(x).strip())
                out[gene_s] = MinCallableSet(
                    gene_symbol=gene_s,
                    required_rsids=req_t,
                    optional_rsids=opt_t,
                    approved=True,
                    assessed_allowed=bool(True if assessed_allowed is None else assessed_allowed),
                )
    finally:
        conn.close()
    return out


def merge_calls(*call_dicts: dict[str, CanonicalVariantCall]):
    merged: dict[str, CanonicalVariantCall] = {}
    for d in call_dicts:
        if not d:
            continue
        for rsid, c in d.items():
            if rsid in merged:
                prev = merged[rsid]
                if sorted([prev.allele1 or "", prev.allele2 or ""]) != sorted(
                    [c.allele1 or "", c.allele2 or ""]
                ):
                    return None  # conflicting synthesis for same locus
            else:
                merged[rsid] = c
    return merged
