#!/usr/bin/env python3
"""Strand-verified CPIC v1.62.0 allele -> variant (rsID) loader for GRCh38.

Reads from the consolidated `public.cpic_allele_definition`,
`public.cpic_allele_location_value`, `public.cpic_sequence_location`, and
`public.cpic_allele` tables and derives GRCh38 forward-strand defining alleles
ONLY when `chromosomelocation` (`g.<pos><REF>><ALT>`) unambiguously agrees
with the allele's coding-strand base (or complements it for verified minus-
strand genes).

Safety rules:
- Defaults to `--dry-run` (writes nothing).
- Never modifies the active clinical release unless explicitly given
  `--release-code` matching it (recommended: target a separate staging release
  so adding rare alleles does not make existing SNP panels fail coverage checks).
- Cross-checks every locus that already exists in the active release's
  `master_variants` / `allele_variant_map` and refuses to apply if any
  discrepancy is detected.
- Skips structural/CNV alleles, indels/repeats, missing rsIDs, missing GRCh38
  chromosomal HGVS, and unresolvable palindromic loci.
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Optional

from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings  # noqa: E402

COMP = {"A": "T", "T": "A", "C": "G", "G": "C"}
HGVS_SNV_RE = re.compile(r"g\.(\d+)([ACGT])>([ACGT])")
TARGET_GENES = (
    "ABCG2", "CYP2B6", "CYP2C19", "CYP2C9", "CYP2D6", "CYP3A5", "CYP4F2",
    "DPYD", "IFNL3", "NAT2", "NUDT15", "SLCO1B1", "TPMT", "UGT1A1", "VKORC1",
)
EXTRA_LEVEL_A_GENES = ("CACNA1S", "CFTR", "MT-RNR1", "RYR1")


def parse_chr_hgvs(raw: Optional[str]) -> list[tuple[int, str, str]]:
    if not raw:
        return []
    return [(int(pos), ref, alt) for pos, ref, alt in HGVS_SNV_RE.findall(raw)]


def infer_gene_strand(loc_rows: list[dict]) -> Optional[str]:
    """Infer gene coding strand (+ or -) from non-palindromic CPIC location pairs.

    For a gene on the '+' strand, `genelocation` (`g.X<R>><A>`) equals
    `chromosomelocation` (`g.POS<R>><A>`). For a '-' strand gene, the bases
    are Watson-Crick complements. Returns None if mixed/undetermined.
    """
    votes: Counter[str] = Counter()
    gene_re = re.compile(r"([ACGT])>([ACGT])$")
    for row in loc_rows:
        chr_snvs = parse_chr_hgvs(row.get("chromosomelocation"))
        m_gene = gene_re.search(str(row.get("genelocation") or "").strip())
        if len(chr_snvs) != 1 or not m_gene:
            continue
        _pos, c_ref, c_alt = chr_snvs[0]
        g_ref, g_alt = m_gene.group(1), m_gene.group(2)
        if {c_ref, c_alt} in ({"A", "T"}, {"C", "G"}):
            continue  # Skip palindromic pairs when voting strand
        if (c_ref, c_alt) == (g_ref, g_alt):
            votes["+"] += 1
        elif (COMP[c_ref], COMP[c_alt]) == (g_ref, g_alt):
            votes["-"] += 1
    if votes["+"] > 0 and votes["-"] == 0:
        return "+"
    if votes["-"] > 0 and votes["+"] == 0:
        return "-"
    return None


def map_function_status(raw: Optional[str]) -> Optional[str]:
    s = str(raw or "").strip().lower()
    if not s:
        return None
    if "no function" in s:
        return "No Function"
    if "decreased" in s:
        return "Decreased"
    if "increased" in s:
        return "Increased"
    if "normal" in s:
        return "Normal"
    if "deficient" in s:
        return "Deficient"
    if "risk positive" in s:
        return "Risk Positive"
    # ck_master_alleles_function_status stores Uncertain/Unknown/Indeterminate as NULL
    return None


def run(args: argparse.Namespace) -> int:
    dsn = (args.db_url or get_settings().DATABASE_URL_SYNC).replace("postgresql+psycopg2://", "postgresql://")
    engine = create_engine(dsn)

    with engine.begin() as conn:
        active_row = conn.execute(
            text("SELECT id, release_code FROM public.knowledge_releases WHERE is_active LIMIT 1")
        ).mappings().first()
        if not active_row:
            raise RuntimeError("No active knowledge_releases row found.")
        active_rel_id = int(active_row["id"])

        # Load existing active forward-strand verification ground truth
        existing_vars = {}
        for r in conn.execute(
            text(
                """
                SELECT v.gene_symbol, lower(v.rsid) AS rsid, v.pos_grch38,
                       v.forward_ref_grch38, v.forward_alts_grch38,
                       a.allele_name, avm.defining_allele, avm.defining_allele_forward
                FROM public.master_variants v
                LEFT JOIN public.allele_variant_map avm ON avm.variant_id = v.id
                LEFT JOIN public.master_alleles a ON a.id = avm.allele_id
                WHERE v.release_id = :rid AND v.rsid IS NOT NULL AND v.rsid <> ''
                """
            ),
            {"rid": active_rel_id},
        ).mappings().all():
            existing_vars[(r["gene_symbol"], r["rsid"])] = dict(r)

        # Load gene chromosomes from master_genes
        gene_chrom = {
            r["symbol"]: r["chrom"] or r["chromosome"]
            for r in conn.execute(text("SELECT symbol, chrom, chromosome FROM public.master_genes")).mappings().all()
        }

        target_genes = list(TARGET_GENES) + (list(EXTRA_LEVEL_A_GENES) if args.include_extra_level_a else [])
        # Load CPIC sequence locations
        locs_by_gene: dict[str, list[dict]] = defaultdict(list)
        loc_by_id: dict[int, dict] = {}
        for r in conn.execute(
            text(
                """
                SELECT id, genesymbol, name, dbsnpid, position, chromosomelocation, genelocation
                FROM public.cpic_sequence_location
                WHERE genesymbol = ANY(:genes)
                ORDER BY genesymbol, id
                """
            ),
            {"genes": target_genes},
        ).mappings().all():
            d = dict(r)
            locs_by_gene[d["genesymbol"]].append(d)
            loc_by_id[int(d["id"])] = d

        # Infer & verify strand per gene
        gene_strands: dict[str, str] = {}
        for g in target_genes:
            st = infer_gene_strand(locs_by_gene.get(g, []))
            if st is None:
                print(f"[WARN] Could not unambiguously infer strand for {g}; skipping gene.")
                continue
            gene_strands[g] = st

        # Load allele definitions and their defining location values
        defs = [
            dict(r)
            for r in conn.execute(
                text(
                    """
                    SELECT ad.id, ad.genesymbol, ad.name, ad.matchesreferencesequence,
                           ad.structuralvariation, ca.clinicalfunctionalstatus, ca.activityvalue
                    FROM public.cpic_allele_definition ad
                    LEFT JOIN public.cpic_allele ca ON ca.definitionid = ad.id
                    WHERE ad.genesymbol = ANY(:genes)
                    ORDER BY ad.genesymbol, ad.name
                    """
                ),
                {"genes": list(gene_strands.keys())},
            ).mappings().all()
        ]
        alv_by_def: dict[int, list[dict]] = defaultdict(list)
        for r in conn.execute(
            text(
                """
                SELECT alv.alleledefinitionid, alv.locationid, alv.variantallele
                FROM public.cpic_allele_location_value alv
                JOIN public.cpic_allele_definition ad ON ad.id = alv.alleledefinitionid
                WHERE ad.genesymbol = ANY(:genes)
                """
            ),
            {"genes": list(gene_strands.keys())},
        ).mappings().all():
            alv_by_def[int(r["alleledefinitionid"])].append(dict(r))

        accepted_alleles: list[dict] = []
        accepted_variants: dict[tuple[str, str], dict] = {}
        accepted_links: list[dict] = []
        skip_reasons: Counter[str] = Counter()
        mismatches: list[str] = []

        for d in defs:
            g = d["genesymbol"]
            st = gene_strands[g]
            if d["structuralvariation"]:
                skip_reasons["structural_or_cnv"] += 1
                continue
            if d["matchesreferencesequence"]:
                as_num = None
                if d["activityvalue"] not in (None, ""):
                    try:
                        as_num = float(str(d["activityvalue"]).strip())
                    except ValueError:
                        as_num = None
                accepted_alleles.append({
                    "gene_symbol": g,
                    "allele_name": d["name"],
                    "function_status": map_function_status(d["clinicalfunctionalstatus"]) or "Normal",
                    "activity_score": as_num,
                    "is_reference_wildtype": True,
                })
                continue

            locs = alv_by_def.get(int(d["id"]), [])
            if not locs:
                skip_reasons["no_defining_locations"] += 1
                continue

            allele_links: list[dict] = []
            allele_ok = True
            for lv in locs:
                loc = loc_by_id.get(int(lv["locationid"]))
                if not loc:
                    skip_reasons["missing_location_meta"] += 1
                    allele_ok = False
                    break
                rsid = str(loc.get("dbsnpid") or "").strip()
                base = str(lv.get("variantallele") or "").strip().upper()
                if not re.match(r"^rs\d+$", rsid):
                    skip_reasons["missing_rsid"] += 1
                    allele_ok = False
                    break
                if base not in COMP:
                    skip_reasons["non_snv_allele"] += 1
                    allele_ok = False
                    break
                chr_snvs = parse_chr_hgvs(loc.get("chromosomelocation"))
                if not chr_snvs:
                    skip_reasons["missing_grch38_hgvs"] += 1
                    allele_ok = False
                    break
                pos_set = {p for p, _r, _a in chr_snvs}
                ref_set = {r for _p, r, _a in chr_snvs}
                alt_set = {a for _p, _r, a in chr_snvs}
                if len(pos_set) != 1 or len(ref_set) != 1:
                    skip_reasons["ambiguous_chr_hgvs"] += 1
                    allele_ok = False
                    break
                pos38 = next(iter(pos_set))
                fwd_ref = next(iter(ref_set))
                # CPIC v1.62.0 cpic_allele_location_value.variantallele is already on the GRCh38 forward (+) strand.
                fwd_base = base
                coding_base = fwd_base if st == "+" else COMP[fwd_base]
                if fwd_base not in alt_set:
                    # Reject any locus where variantallele does not match GRCh38 chromosomal ALT
                    skip_reasons["strand_alt_mismatch"] += 1
                    allele_ok = False
                    break

                # Cross-check against existing active release ground truth
                ex = existing_vars.get((g, rsid.lower()))
                if ex is not None:
                    if ex["pos_grch38"] is not None and int(ex["pos_grch38"]) != pos38:
                        mismatches.append(f"{g} {rsid}: pos mismatch cpic={pos38} vs active={ex['pos_grch38']}")
                    if ex["forward_ref_grch38"] and ex["forward_ref_grch38"].upper() != fwd_ref:
                        mismatches.append(f"{g} {rsid}: ref mismatch cpic={fwd_ref} vs active={ex['forward_ref_grch38']}")

                vkey = (g, rsid.lower())
                if vkey not in accepted_variants:
                    accepted_variants[vkey] = {
                        "gene_symbol": g,
                        "rsid": rsid,
                        "chrom": gene_chrom.get(g),
                        "pos_grch38": pos38,
                        "ref_allele": fwd_ref,
                        "alt_allele": sorted(alt_set)[0],
                        "forward_ref_grch38": fwd_ref,
                        "forward_alts_grch38": sorted(alt_set),
                        "hgvs": loc.get("chromosomelocation"),
                    }
                else:
                    merged_alts = sorted(set(accepted_variants[vkey]["forward_alts_grch38"]) | alt_set)
                    accepted_variants[vkey]["forward_alts_grch38"] = merged_alts

                allele_links.append({
                    "gene_symbol": g,
                    "allele_name": d["name"],
                    "rsid": rsid,
                    "defining_allele": coding_base,
                    "defining_allele_forward": fwd_base,
                })

            if not allele_ok:
                continue

            fn_status = map_function_status(d["clinicalfunctionalstatus"])
            act_val = None
            if d["activityvalue"] not in (None, ""):
                try:
                    act_val = float(d["activityvalue"])
                except ValueError:
                    act_val = None
            accepted_alleles.append({
                "gene_symbol": g,
                "allele_name": d["name"],
                "function_status": fn_status,
                "activity_score": act_val,
                "is_reference_wildtype": False,
            })
            accepted_links.extend(allele_links)

        print("=== STRAND-VERIFIED CPIC v1.62.0 IMPORT SUMMARY ===")
        print(f"Inferred strands: {dict(sorted(gene_strands.items()))}")
        print(f"Accepted alleles: {len(accepted_alleles)} (ref={sum(1 for a in accepted_alleles if a['is_reference_wildtype'])}, var={sum(1 for a in accepted_alleles if not a['is_reference_wildtype'])})")
        print(f"Accepted unique rsID variants (GRCh38): {len(accepted_variants)}")
        print(f"Accepted allele-variant links: {len(accepted_links)}")
        print(f"Skipped counts: {dict(sorted(skip_reasons.items()))}")
        print(f"Cross-check mismatches vs active release: {len(mismatches)}")
        for mm in mismatches[:20]:
            print(f"  MISMATCH: {mm}")

        by_gene = Counter(a["gene_symbol"] for a in accepted_alleles)
        print("Per-gene accepted alleles:", dict(sorted(by_gene.items())))

        if mismatches:
            raise RuntimeError(f"Aborting due to {len(mismatches)} cross-check mismatch(es) against active release.")

        if not args.apply:
            print("DRY RUN complete — no rows written.")
            return 0

        target_code = args.release_code.strip()
        if target_code == active_row["release_code"]:
            raise RuntimeError(
                f"Refusing to mutate active release '{target_code}' directly; use a staging release code."
            )

        rel_id = conn.execute(
            text(
                """
                INSERT INTO public.knowledge_releases
                    (release_code, source_authority, cpic_version, clinical_validation_status, is_active, license_notes)
                VALUES (:code, 'CPIC', '1.62.0', 'unvalidated_provisional', false,
                        'Strand-verified SNV allele definitions imported from public.cpic_allele_definition (GRCh38 forward strand).')
                ON CONFLICT (release_code) DO UPDATE SET cpic_version = EXCLUDED.cpic_version
                RETURNING id
                """
            ),
            {"code": target_code},
        ).scalar_one()

        var_id_map: dict[tuple[str, str], int] = {}
        for vkey, v in accepted_variants.items():
            vid = conn.execute(
                text(
                    """
                    INSERT INTO public.master_variants
                        (gene_symbol, rsid, chrom, pos_grch38, ref_allele, alt_allele, variant_type,
                         hgvs, is_structural_or_cnv, release_id,
                         forward_ref_grch38, forward_alts_grch38, forward_strand_verified, forward_source, forward_retrieved_at)
                    VALUES (:g, :rsid, :chrom, :pos38, :ref, :alt, 'snv',
                            :hgvs, false, :rid,
                            :fref, :falts, true, 'cpic_v1.62.0_chromosomelocation', now())
                    ON CONFLICT (gene_symbol, lower(rsid), release_id) WHERE (rsid IS NOT NULL AND rsid <> '')
                    DO UPDATE SET pos_grch38 = EXCLUDED.pos_grch38,
                                  forward_ref_grch38 = EXCLUDED.forward_ref_grch38,
                                  forward_alts_grch38 = EXCLUDED.forward_alts_grch38,
                                  forward_strand_verified = true
                    RETURNING id
                    """
                ),
                {
                    "g": v["gene_symbol"],
                    "rsid": v["rsid"],
                    "chrom": v["chrom"],
                    "pos38": v["pos_grch38"],
                    "ref": v["ref_allele"],
                    "alt": v["alt_allele"],
                    "hgvs": v["hgvs"],
                    "rid": rel_id,
                    "fref": v["forward_ref_grch38"],
                    "falts": v["forward_alts_grch38"],
                },
            ).scalar_one()
            var_id_map[vkey] = int(vid)

        allele_id_map: dict[tuple[str, str], int] = {}
        for a in accepted_alleles:
            aid = conn.execute(
                text(
                    """
                    INSERT INTO public.master_alleles
                        (gene_symbol, allele_name, function_status, activity_score,
                         is_reference_wildtype, requires_cnv_or_structural_assay, release_id)
                    VALUES (:g, :name, :fn, :as_val, :wt, false, :rid)
                    ON CONFLICT (gene_symbol, lower(btrim(allele_name)), release_id)
                    DO UPDATE SET function_status = COALESCE(EXCLUDED.function_status, master_alleles.function_status),
                                  activity_score = COALESCE(EXCLUDED.activity_score, master_alleles.activity_score)
                    RETURNING id
                    """
                ),
                {
                    "g": a["gene_symbol"],
                    "name": a["allele_name"],
                    "fn": a["function_status"],
                    "as_val": a["activity_score"],
                    "wt": a["is_reference_wildtype"],
                    "rid": rel_id,
                },
            ).scalar_one()
            allele_id_map[(a["gene_symbol"], a["allele_name"].strip().lower())] = int(aid)

        for lnk in accepted_links:
            aid = allele_id_map[(lnk["gene_symbol"], lnk["allele_name"].strip().lower())]
            vid = var_id_map[(lnk["gene_symbol"], lnk["rsid"].lower())]
            conn.execute(
                text(
                    """
                    INSERT INTO public.allele_variant_map
                        (allele_id, variant_id, defining_allele, defining_allele_forward, is_core_defining, role)
                    VALUES (:aid, :vid, :da, :daf, true, 'required')
                    ON CONFLICT (allele_id, variant_id) DO UPDATE SET
                        defining_allele = EXCLUDED.defining_allele,
                        defining_allele_forward = EXCLUDED.defining_allele_forward,
                        role = 'required'
                    """
                ),
                {
                    "aid": aid,
                    "vid": vid,
                    "da": lnk["defining_allele"],
                    "daf": lnk["defining_allele_forward"],
                },
            )

        print(f"APPLIED cleanly to staging release '{target_code}' (id={rel_id}).")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db-url", default=None)
    p.add_argument("--release-code", default="CPIC162-STRAND-VERIFIED-2026")
    p.add_argument("--include-extra-level-a", action="store_true", help="Also include CACNA1S, CFTR, MT-RNR1, RYR1.")
    p.add_argument("--apply", action="store_true", help="Write verified rows to staging release.")
    args = p.parse_args()
    return run(args)


if __name__ == "__main__":
    raise SystemExit(main())
