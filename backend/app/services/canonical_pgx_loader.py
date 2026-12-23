import hashlib
import json
import logging
import re
from datetime import date
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.pgx_189_panel import PANEL_189_MEDICINES
from app.services.pgx_reference_data import (
    DRUG_TAXONOMY,
    GENE_META,
    GUIDELINE_RULES,
    PHENOCONVERSION_EFFECT_TEXT,
    PHENOCONVERSION_TABLE,
    _SNPS,
)

logger = logging.getLogger(__name__)

PROVISIONAL_RELEASE_CODE = "PROV-LOCAL-2026.1"
PROVISIONAL_SOURCE_AUTHORITY = (
    "Local Repository Provisional PGx Catalog (CPIC/DPWG/FDA/PharmGKB Summary — "
    "Authoritative Release Version Required Before Validation)"
)
CORE_PANEL_CODE = "PGX-CORE-39-SNV-V1"
CORE_PANEL_NAME = "Clinical PGx Core SNV Reference Panel"

_MISSING_MASTER_GENES = [
    {
        "symbol": "NAT2",
        "full_name": "N-Acetyltransferase 2",
        "chromosome": "8p22",
        "function": "Phase II acetylation of isoniazid, hydralazine, and sulfonamides; slow acetylators carry elevated hepatotoxicity risk.",
        "pharmacogene_class": "Phase II Conjugation",
        "cpic_level": "A/B",
    },
    {
        "symbol": "CYP2B6",
        "full_name": "Cytochrome P450 Family 2 Subfamily B Member 6",
        "chromosome": "19q13.2",
        "function": "Primary hepatic enzyme clearing efavirenz, bupropion, ketamine, and methadone.",
        "pharmacogene_class": "Phase I Metabolism",
        "cpic_level": "A",
    },
    {
        "symbol": "ABCG2",
        "full_name": "ATP-Binding Cassette Subfamily G Member 2",
        "chromosome": "4q22.1",
        "function": "Efflux transporter regulating rosuvastatin systemic exposure; decreased/poor function increases rosuvastatin levels.",
        "pharmacogene_class": "Transporter",
        "cpic_level": "A",
    },
    {
        "symbol": "CYP3A4",
        "full_name": "Cytochrome P450 Family 3 Subfamily A Member 4",
        "chromosome": "7q22.1",
        "function": "Hepatic monooxygenase; CYP3A4*22 is screened as a single-marker panel locus.",
        "pharmacogene_class": "Phase I Metabolism",
        "cpic_level": "C",
    },
    {
        "symbol": "CYP4F2",
        "full_name": "Cytochrome P450 Family 4 Subfamily F Member 2",
        "chromosome": "19p13.12",
        "function": "Vitamin K1 monooxygenase modulating warfarin dose requirements.",
        "pharmacogene_class": "Phase I Metabolism",
        "cpic_level": "A",
    },
    {
        "symbol": "IFNL3",
        "full_name": "Interferon Lambda 3",
        "chromosome": "19q13.2",
        "function": "Cytokine locus associated with hepatitis C treatment response; marker only.",
        "pharmacogene_class": "Immune / Marker",
        "cpic_level": "A",
    },
    {
        "symbol": "HLA-B*57:01 proxy",
        "full_name": "HLA-B*57:01 Linkage Proxy (rs2395029)",
        "chromosome": "6p21.33",
        "function": "Research linkage proxy for HLA-B*57:01; non-diagnostic without direct HLA typing.",
        "pharmacogene_class": "HLA Proxy",
        "cpic_level": "A",
    },
]

# Verified non-ambiguous generic/INN synonyms represented directly in local PGx code/DB
_VERIFIED_SYNONYM_ALIASES: list[tuple[str, str, str]] = [
    ("5-fluorouracil", "Fluorouracil", "synonym"),
    ("5-fu", "Fluorouracil", "abbreviation"),
    ("rifampicin", "Rifampin", "inn"),
    ("glibenclamide", "Glyburide", "inn"),
    ("6-mercaptopurine", "Mercaptopurine", "synonym"),
    ("6-mp", "Mercaptopurine", "abbreviation"),
    ("paracetamol", "Acetaminophen", "inn"),
    ("st john's wort", "St. John's Wort", "botanical"),
]

_EXISTING_DB_RULE_DRUGS = [
    ("Rasburicase", "Anti-hyperuricemic", False),
    ("Tafenoquine", "Antimalarial", False),
    ("Metformin", "Biguanide", False),
    ("Abacavir", "Antiretroviral", False),
    ("Warfarin", "Anticoagulant", False),
    ("Clopidogrel", "Antiplatelet", False),
    ("Capecitabine", "Anti-cancer", False),
    ("Fluorouracil", "Anti-cancer", False),
]


def _canonical_display_name(raw: str) -> str:
    cleaned = " ".join(str(raw or "").strip().split())
    if not cleaned:
        return ""
    if cleaned.lower() == "st. john's wort":
        return "St. John's Wort"
    if cleaned.lower().startswith("hmg coa"):
        return "HMG CoA Reductase Inhibitors"
    if len(cleaned) <= 4 and cleaned.isupper():
        return cleaned
    # Preserve mixed case when already title/mixed, otherwise capitalize cleanly
    if cleaned == cleaned.lower():
        return " ".join(
            word.capitalize() if i == 0 or word not in ("and", "or", "with") else word
            for i, word in enumerate(cleaned.split(" "))
        )
    return cleaned


def _compute_payload_checksum(payload: dict[str, Any]) -> str:
    canonical_bytes = json.dumps(payload, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(canonical_bytes).hexdigest()


def build_canonical_seed_payload() -> dict[str, Any]:
    """Assemble deterministic, deduplicated seed entities solely from repository sources."""
    drugs_by_lower: dict[str, dict[str, Any]] = {}

    def register_drug(raw_name: str, drug_class: Optional[str] = None, is_combination: bool = False):
        key = " ".join(str(raw_name or "").strip().lower().split())
        if not key:
            return
        display = _canonical_display_name(raw_name)
        existing = drugs_by_lower.get(key)
        if existing is None:
            drugs_by_lower[key] = {
                "canonical_name": display,
                "drug_class": drug_class,
                "is_combination": bool(is_combination),
                "clinical_status": "active",
            }
        else:
            if not existing["drug_class"] and drug_class:
                existing["drug_class"] = drug_class
            if is_combination:
                existing["is_combination"] = True

    for med_name, _spec, drug_class, _pgene in PANEL_189_MEDICINES:
        register_drug(med_name, drug_class=drug_class)

    for tax_name, (_spec, drug_class) in DRUG_TAXONOMY.items():
        register_drug(tax_name, drug_class=drug_class)

    for rule in GUIDELINE_RULES:
        tax = DRUG_TAXONOMY.get(rule.drug)
        register_drug(rule.drug, drug_class=tax[1] if tax else None)

    for _gene, table in PHENOCONVERSION_TABLE.items():
        for bucket in ("strong_inhibitors", "moderate_inhibitors", "inducers"):
            for perp in table.get(bucket, []):
                if perp.lower() == "rifampicin":
                    continue  # Synonym alias for Rifampin
                register_drug(perp, drug_class="Phenoconversion Modulator")

    for name, dclass, is_comb in _EXISTING_DB_RULE_DRUGS:
        register_drug(name, drug_class=dclass, is_combination=is_comb)

    for botanical, dclass, is_comb in [
        ("St. John's Wort", "Botanical Modulator", False),
        ("Duloxetine", "SNRI Antidepressant", False),
        ("Lisinopril", "ACE Inhibitor", False),
        ("Spironolactone", "Potassium-Sparing Diuretic", False),
    ]:
        register_drug(botanical, drug_class=dclass, is_combination=is_comb)

    canonical_drugs = sorted(drugs_by_lower.values(), key=lambda d: d["canonical_name"].lower())

    specialty_sources: dict[tuple[str, str], set[str]] = {}
    for med_name, specialty, _drug_class, _primary_gene in PANEL_189_MEDICINES:
        drug_key = " ".join(str(med_name or "").strip().lower().split())
        specialty_id = str(specialty or "").strip().lower()
        if drug_key and specialty_id:
            specialty_sources.setdefault((drug_key, specialty_id), set()).add("pgx_panel")

    for drug_name, (specialty, _drug_class) in DRUG_TAXONOMY.items():
        drug_key = " ".join(str(drug_name or "").strip().lower().split())
        specialty_id = str(specialty or "").strip().lower()
        if drug_key and specialty_id:
            specialty_sources.setdefault((drug_key, specialty_id), set()).add("drug_taxonomy")

    specific_specialties_by_drug: dict[str, set[str]] = {}
    for drug_key, specialty_id in specialty_sources:
        if specialty_id != "other":
            specific_specialties_by_drug.setdefault(drug_key, set()).add(specialty_id)
    specialty_sources = {
        pair: sources
        for pair, sources in specialty_sources.items()
        if pair[1] != "other" or not specific_specialties_by_drug.get(pair[0])
    }

    drug_specialties = [
        {
            "canonical_name": drugs_by_lower[drug_key]["canonical_name"],
            "specialty_id": specialty_id,
            "source": ",".join(sorted(sources)),
        }
        for (drug_key, specialty_id), sources in sorted(specialty_sources.items())
        if drug_key in drugs_by_lower
    ]

    # Build deduplicated, ambiguity-safe aliases
    alias_candidates: dict[str, set[str]] = {}
    alias_entries: list[dict[str, Any]] = []

    def add_alias(alias_text: str, target_name: str, alias_type: str, source: str):
        ak = " ".join(str(alias_text or "").strip().lower().split())
        tk = " ".join(str(target_name or "").strip().lower().split())
        if not ak or tk not in drugs_by_lower:
            return
        canon = drugs_by_lower[tk]["canonical_name"]
        alias_candidates.setdefault(ak, set()).add(canon)
        alias_entries.append(
            {
                "alias_text": alias_text.strip(),
                "alias_lower": ak,
                "canonical_name": canon,
                "alias_type": alias_type,
                "source": source,
            }
        )

    for d in canonical_drugs:
        add_alias(d["canonical_name"].lower(), d["canonical_name"], "generic", "pgx_canonical_catalog")

    for alias_text, canon_name, alias_type in _VERIFIED_SYNONYM_ALIASES:
        add_alias(alias_text, canon_name, alias_type, "pgx_verified_synonym")

    deduped_aliases: list[dict[str, Any]] = []
    seen_alias_pairs: set[tuple[str, str]] = set()
    for entry in alias_entries:
        pair = (entry["alias_lower"], entry["canonical_name"])
        if pair in seen_alias_pairs:
            continue
        seen_alias_pairs.add(pair)
        targets = alias_candidates.get(entry["alias_lower"], set())
        deduped_aliases.append(
            {
                "alias_text": entry["alias_text"],
                "canonical_name": entry["canonical_name"],
                "alias_type": entry["alias_type"],
                "is_ambiguous": len(targets) > 1,
                "source": entry["source"],
            }
        )

    variants = []
    for snp in _SNPS:
        vtype = (
            "deletion"
            if snp.alt_allele == "-"
            else "repeat"
            if snp.alt_allele not in ("A", "C", "G", "T")
            else "snv"
        )
        variants.append(
            {
                "gene_symbol": snp.gene,
                "rsid": snp.rsid.lower(),
                "chrom": snp.chrom,
                "pos_grch37": snp.grch37_pos,
                "pos_grch38": snp.grch38_pos,
                "ref_allele": snp.ref_allele,
                "alt_allele": snp.alt_allele,
                "variant_type": vtype,
                "hgvs": snp.hgvs,
                "is_structural_or_cnv": vtype in ("repeat",),
                "star_allele": snp.star_allele,
                "alt_function": snp.alt_function,
            }
        )

    # Required star alleles from panel metadata + SNPs
    alleles: list[dict[str, Any]] = []
    seen_allele_keys: set[tuple[str, str]] = set()

    def register_allele(
        gene: str,
        allele_name: str,
        rsid: Optional[str],
        hgvs: Optional[str],
        func_status: str,
        activity_score: Optional[float],
        is_wildtype: bool = False,
        requires_cnv: bool = False,
    ):
        key = (gene, allele_name.lower())
        if key in seen_allele_keys:
            return
        seen_allele_keys.add(key)
        alleles.append(
            {
                "gene_symbol": gene,
                "allele_name": allele_name,
                "rsid": rsid,
                "hgvs": hgvs,
                "function_status": func_status,
                "activity_score": activity_score,
                "is_reference_wildtype": is_wildtype,
                "requires_cnv_or_structural_assay": requires_cnv,
            }
        )

    func_map = {
        "no_function": ("No Function", 0.0),
        "decreased_function": ("Decreased", 0.5),
        "normal_function": ("Normal", 1.0),
        "increased_function": ("Increased", 1.5),
    }

    for gene, meta in GENE_META.items():
        register_allele(
            gene=gene,
            allele_name=meta.default_star,
            rsid=None,
            hgvs="Reference",
            func_status="Normal",
            activity_score=1.0,
            is_wildtype=True,
            requires_cnv=False,
        )

    # Structural/CNV CYP2D6 alleles not present in the 39-SNP SNV array
    register_allele(
        gene="CYP2D6",
        allele_name="*5",
        rsid=None,
        hgvs="Gene deletion",
        func_status="No Function",
        activity_score=0.0,
        is_wildtype=False,
        requires_cnv=True,
    )
    register_allele(
        gene="CYP2D6",
        allele_name="*1xN",
        rsid=None,
        hgvs="Gene duplication",
        func_status="Increased",
        activity_score=2.0,
        is_wildtype=False,
        requires_cnv=True,
    )

    for snp in _SNPS:
        f_label, f_score = func_map.get(snp.alt_function, ("Uncertain", None))
        requires_cnv = (snp.gene == "CYP2D6" and snp.star_allele in ("*5", "*1xN")) or (
            snp.gene == "UGT1A1" and snp.rsid == "rs8175347"
        )
        register_allele(
            gene=snp.gene,
            allele_name=snp.star_allele,
            rsid=snp.rsid,
            hgvs=snp.hgvs,
            func_status=f_label,
            activity_score=f_score,
            is_wildtype=False,
            requires_cnv=requires_cnv,
        )

    # DPYD rs67376798 canonical CPIC name c.2846A>T (D949V stored as alias in master_allele_aliases)
    allele_variant_links: list[dict[str, Any]] = []
    for snp in _SNPS:
        allele_names = [snp.star_allele]
        if snp.gene == "CYP2B6" and snp.rsid in ("rs3745274", "rs2279343"):
            allele_names.append("*6")
        if snp.gene == "TPMT" and snp.rsid in ("rs1800460", "rs1142345"):
            allele_names.append("*3A")
        for aname in allele_names:
            allele_variant_links.append(
                {
                    "gene_symbol": snp.gene,
                    "allele_name": aname,
                    "rsid": snp.rsid.lower(),
                    "defining_allele": snp.alt_allele,
                    "is_core_defining": (aname == snp.star_allele),
                }
            )

    pgx_rules = []
    for r in GUIDELINE_RULES:
        phenos = list(r.normalized_phenotypes)
        allele_pheno_label = ", ".join(phenos) if phenos else f"tiers:{','.join(str(t) for t in r.tiers)}"
        cond_spec = {
            "type": "phenotype_in",
            "gene": r.gene,
            "phenotypes": phenos,
            "legacy_tiers": [int(t) for t in r.tiers],
        }
        pgx_rules.append(
            {
                "rule_class": "Class A" if r.evidence_level in ("Actionable", "Level 1A") else "Class B",
                "gene_symbol": r.gene,
                "allele_or_phenotype": allele_pheno_label,
                "drug_name": r.drug,
                "severity": r.severity,
                "action": f"[{r.recommendation_type}] {r.summary}",
                "rationale": r.summary,
                "cpic_level": r.evidence_level if "CPIC" in r.source_authority else None,
                "fda_label": (r.fda_label_flag != "none"),
                "dpwg_level": r.evidence_level if r.source_authority == "DPWG" else None,
                "source": f"{r.source} (Local Provisional Ruleset)" if "Local" not in r.source else r.source,
                "recommendation_key": r.recommendation_key,
                "normalized_phenotypes": phenos,
                "condition_spec": cond_spec,
                "source_authority": r.source_authority,
                "source_version": r.source_version,
                "classification": r.classification,
                "evidence_level": r.evidence_level,
                "fda_label_flag": r.fda_label_flag,
                "valid_from_partial": bool(r.valid_from_partial),
                "approval_status": r.approval_status or "draft",
                "source_passage": r.source_passage or r.summary,
            }
        )

    pheno_rules = []
    for gene, table in PHENOCONVERSION_TABLE.items():
        for effect_key, effect_val in (
            ("strong_inhibitors", "strong_inhibitor"),
            ("moderate_inhibitors", "moderate_inhibitor"),
            ("inducers", "inducer"),
        ):
            for perp in table.get(effect_key, []):
                if perp.lower() == "rifampicin":
                    continue
                pheno_rules.append(
                    {
                        "perpetrator_drug": _canonical_display_name(perp),
                        "target_enzyme": gene,
                        "effect": effect_val,
                        "phenotype_shift": "Toward Poor Metabolizer"
                        if "inhibitor" in effect_val
                        else "Toward Rapid/Ultrarapid Metabolizer",
                        "activity_score_adjustment": None,
                        "clinical_note": PHENOCONVERSION_EFFECT_TEXT.get(effect_val, ""),
                        "source": "Local Provisional Phenoconversion Table",
                    }
                )

    payload_for_hash = {
        "release_code": PROVISIONAL_RELEASE_CODE,
        "drug_count": len(canonical_drugs),
        "variant_count": len(variants),
        "rule_count": len(pgx_rules),
    }
    release_meta = {
        "release_code": PROVISIONAL_RELEASE_CODE,
        "source_authority": PROVISIONAL_SOURCE_AUTHORITY,
        "cpic_version": None,
        "dpwg_version": None,
        "pharmvar_version": None,
        "effective_date": None,
        "license_notes": (
            "Internal provisional decision-support seed generated from repository pgx_reference_data.py "
            "and pgx_189_panel.py. Replace/upgrade with accredited versioned CPIC/DPWG release before sign-off."
        ),
        "checksum": _compute_payload_checksum(payload_for_hash),
        "clinical_validation_status": "unvalidated_provisional",
        "is_active": True,
    }

    return {
        "release": release_meta,
        "missing_genes": _MISSING_MASTER_GENES,
        "canonical_drugs": canonical_drugs,
        "drug_specialties": drug_specialties,
        "drug_aliases": deduped_aliases,
        "variants": variants,
        "alleles": alleles,
        "allele_variant_links": allele_variant_links,
        "assay_panel": {
            "panel_code": CORE_PANEL_CODE,
            "panel_name": CORE_PANEL_NAME,
            "genome_build": "GRCh37/GRCh38",
            "covers_cnv": False,
        },
        "pgx_rules": pgx_rules,
        "phenoconversion_rules": pheno_rules,
    }


async def _sync_canonical_drug_specialties(
    session: AsyncSession,
    entries: list[dict[str, Any]],
    release_id: int,
    apply: bool,
) -> dict[str, int]:
    existing_drug_map = {
        " ".join(str(r[0]).strip().lower().split()): int(r[1])
        for r in (await session.execute(text("SELECT canonical_name, id FROM canonical_drugs"))).all()
    }
    existing_specialty_ids = set(
        (await session.execute(text("SELECT id FROM master_specialties"))).scalars().all()
    )
    existing_pairs = {
        (" ".join(str(r[0]).strip().lower().split()), str(r[1]).strip().lower())
        for r in (
            await session.execute(
                text(
                    "SELECT LOWER(BTRIM(cd.canonical_name)), cds.specialty_id "
                    "FROM canonical_drug_specialties cds "
                    "JOIN canonical_drugs cd ON cd.id = cds.canonical_drug_id "
                    "WHERE cds.release_id = :release_id"
                ),
                {"release_id": release_id},
            )
        ).all()
    }
    expected_pairs = {
        (" ".join(entry["canonical_name"].strip().lower().split()), entry["specialty_id"].strip().lower())
        for entry in entries
    }
    missing_drugs = sorted(drug for drug, _specialty_id in expected_pairs if drug not in existing_drug_map)
    missing_specialties = sorted(
        specialty_id
        for specialty_id in {specialty_id for _drug, specialty_id in expected_pairs}
        if specialty_id not in existing_specialty_ids
    )
    if missing_drugs or missing_specialties:
        details = []
        if missing_drugs:
            details.append("canonical drugs: " + ", ".join(missing_drugs))
        if missing_specialties:
            details.append("specialties: " + ", ".join(missing_specialties))
        raise RuntimeError("Cannot create canonical drug-specialty relations; missing " + "; ".join(details))

    pending = expected_pairs - existing_pairs
    inserted = 0
    if apply:
        entry_by_pair = {
            (
                " ".join(entry["canonical_name"].strip().lower().split()),
                entry["specialty_id"].strip().lower(),
            ): entry
            for entry in entries
        }
        for pair in sorted(pending):
            entry = entry_by_pair[pair]
            result = await session.execute(
                text(
                    """
                    INSERT INTO canonical_drug_specialties (
                        canonical_drug_id, specialty_id, release_id, source
                    ) VALUES (
                        :canonical_drug_id, :specialty_id, :release_id, :source
                    )
                    ON CONFLICT (canonical_drug_id, specialty_id, release_id) DO NOTHING
                    """
                ),
                {
                    "canonical_drug_id": existing_drug_map[pair[0]],
                    "specialty_id": entry["specialty_id"],
                    "release_id": release_id,
                    "source": entry["source"],
                },
            )
            inserted += result.rowcount or 0

    return {
        "existing": len(existing_pairs),
        "planned_relations": len(expected_pairs),
        "planned_inserts": len(pending),
        "inserted": inserted,
    }


async def seed_canonical_drug_specialties(
    session: AsyncSession,
    apply: bool = False,
) -> dict[str, Any]:
    """Audit or seed only versioned drug-specialty links; does not change clinical rules."""
    plan = build_canonical_seed_payload()
    if not apply:
        bind = session.get_bind()
        if bind is not None and getattr(getattr(bind, "dialect", None), "name", "") == "postgresql":
            await session.execute(text("SET TRANSACTION READ ONLY"))

    release = (
        await session.execute(
            text(
                "SELECT id, is_active FROM knowledge_releases "
                "WHERE release_code = :release_code"
            ),
            {"release_code": plan["release"]["release_code"]},
        )
    ).mappings().one_or_none()
    if release is None:
        raise RuntimeError(
            f"Knowledge release '{plan['release']['release_code']}' is missing; "
            "seed the canonical PGx catalog before specialty relations."
        )
    if not release["is_active"]:
        raise RuntimeError(
            f"Knowledge release '{plan['release']['release_code']}' is not active; "
            "refusing to publish specialty relations against an inactive release."
        )

    relations = await _sync_canonical_drug_specialties(
        session,
        plan["drug_specialties"],
        int(release["id"]),
        apply=apply,
    )
    return {
        "mode": "apply" if apply else "dry_run",
        "release_code": plan["release"]["release_code"],
        "clinical_validation_status": plan["release"]["clinical_validation_status"],
        "tables": {"canonical_drug_specialties": relations},
    }


async def seed_canonical_pgx_catalog(
    session: AsyncSession,
    apply: bool = False,
    link_monographs: bool = True,
) -> dict[str, Any]:
    """Audit (apply=False) or idempotently seed/backfill (apply=True) canonical PGx tables without
    deleting, truncating, or overwriting any existing user or curated rows.
    """
    plan = build_canonical_seed_payload()
    summary: dict[str, Any] = {
        "mode": "apply" if apply else "dry_run",
        "release_code": plan["release"]["release_code"],
        "clinical_validation_status": plan["release"]["clinical_validation_status"],
        "tables": {},
    }

    if not apply:
        try:
            bind = session.get_bind()
            if bind is not None and getattr(getattr(bind, "dialect", None), "name", "") == "postgresql":
                await session.execute(text("SET TRANSACTION READ ONLY"))
        except Exception:
            pass

        existing_releases = (
            await session.execute(text("SELECT release_code FROM knowledge_releases"))
        ).scalars().all()
        summary["tables"]["knowledge_releases"] = {
            "existing": len(existing_releases),
            "planned_inserts": 0 if plan["release"]["release_code"] in existing_releases else 1,
        }

        existing_genes = set(
            (await session.execute(text("SELECT UPPER(symbol) FROM master_genes"))).scalars().all()
        )
        missing_genes_cnt = sum(1 for g in plan["missing_genes"] if g["symbol"].upper() not in existing_genes)
        summary["tables"]["master_genes"] = {
            "existing": len(existing_genes),
            "planned_inserts": missing_genes_cnt,
        }

        existing_drugs = set(
            (await session.execute(text("SELECT LOWER(BTRIM(canonical_name)) FROM canonical_drugs"))).scalars().all()
        )
        summary["tables"]["canonical_drugs"] = {
            "existing": len(existing_drugs),
            "planned_inserts": sum(
                1 for d in plan["canonical_drugs"] if d["canonical_name"].strip().lower() not in existing_drugs
            ),
        }

        existing_aliases = {
            (str(r[0]).lower().strip(), int(r[1]))
            for r in (await session.execute(text("SELECT alias_text, canonical_drug_id FROM drug_aliases"))).all()
        }
        existing_unambig_alias_keys = set(
            (await session.execute(text("SELECT LOWER(BTRIM(alias_text)) FROM drug_aliases WHERE is_ambiguous = FALSE"))).scalars().all()
        )
        planned_alias_inserts = 0
        for a in plan["drug_aliases"]:
            if not a["is_ambiguous"] and a["alias_text"].lower().strip() in existing_unambig_alias_keys:
                continue
            planned_alias_inserts += 1
        summary["tables"]["drug_aliases"] = {
            "existing": len(existing_aliases),
            "planned_inserts": planned_alias_inserts,
        }

        existing_variants = {
            (str(r[0]), str(r[1]).lower())
            for r in (await session.execute(text("SELECT gene_symbol, rsid FROM master_variants WHERE rsid IS NOT NULL"))).all()
        }
        summary["tables"]["master_variants"] = {
            "existing": len(existing_variants),
            "planned_inserts": sum(
                1 for v in plan["variants"] if (v["gene_symbol"], v["rsid"].lower()) not in existing_variants
            ),
        }

        existing_alleles = {
            (str(r[0]), str(r[1]).lower()): (bool(r[2]), bool(r[3]))
            for r in (
                await session.execute(
                    text(
                        "SELECT gene_symbol, allele_name, is_reference_wildtype, requires_cnv_or_structural_assay "
                        "FROM master_alleles"
                    )
                )
            ).all()
        }
        planned_allele_inserts = sum(
            1 for a in plan["alleles"] if (a["gene_symbol"], a["allele_name"].lower()) not in existing_alleles
        )
        planned_allele_flag_updates = sum(
            1
            for a in plan["alleles"]
            if (a["gene_symbol"], a["allele_name"].lower()) in existing_alleles
            and (
                (a["is_reference_wildtype"] and not existing_alleles[(a["gene_symbol"], a["allele_name"].lower())][0])
                or (
                    a["requires_cnv_or_structural_assay"]
                    and not existing_alleles[(a["gene_symbol"], a["allele_name"].lower())][1]
                )
            )
        )
        summary["tables"]["master_alleles"] = {
            "existing": len(existing_alleles),
            "planned_inserts": planned_allele_inserts,
            "planned_flag_backfills": planned_allele_flag_updates,
        }

        existing_av_map = (await session.execute(text("SELECT COUNT(*) FROM allele_variant_map"))).scalar() or 0
        summary["tables"]["allele_variant_map"] = {
            "existing": existing_av_map,
            "planned_links_up_to": len(plan["allele_variant_links"]),
        }

        existing_panels = set(
            (await session.execute(text("SELECT panel_code FROM assay_panels"))).scalars().all()
        )
        existing_apv = (await session.execute(text("SELECT COUNT(*) FROM assay_panel_variants"))).scalar() or 0
        summary["tables"]["assay_panels"] = {
            "existing": len(existing_panels),
            "planned_inserts": 0 if CORE_PANEL_CODE in existing_panels else 1,
        }
        summary["tables"]["assay_panel_variants"] = {
            "existing": existing_apv,
            "planned_inserts_up_to": len(plan["variants"]),
        }

        release_id = (
            await session.execute(
                text("SELECT id FROM knowledge_releases WHERE release_code = :release_code"),
                {"release_code": plan["release"]["release_code"]},
            )
        ).scalar()
        specialty_relation_summary = (
            await _sync_canonical_drug_specialties(
                session,
                plan["drug_specialties"],
                int(release_id),
                apply=False,
            )
            if release_id is not None
            else {
                "existing": 0,
                "planned_relations": len(plan["drug_specialties"]),
                "planned_inserts": len(plan["drug_specialties"]),
                "inserted": 0,
            }
        )
        summary["tables"]["canonical_drug_specialties"] = specialty_relation_summary

        existing_rules = {
            (
                str(r[0]).lower(),
                str(r[1]).lower(),
                str(r[2]).lower(),
                str(r[3]).lower(),
            )
            for r in (
                await session.execute(
                    text("SELECT gene_symbol, drug_name, allele_or_phenotype, severity FROM master_pgx_rules")
                )
            ).all()
        }
        null_rule_fks = (
            await session.execute(
                text("SELECT COUNT(*) FROM master_pgx_rules WHERE canonical_drug_id IS NULL OR release_id IS NULL")
            )
        ).scalar() or 0
        summary["tables"]["master_pgx_rules"] = {
            "existing": len(existing_rules),
            "planned_inserts": sum(
                1
                for pr in plan["pgx_rules"]
                if (
                    pr["gene_symbol"].lower(),
                    pr["drug_name"].lower(),
                    pr["allele_or_phenotype"].lower(),
                    pr["severity"].lower(),
                )
                not in existing_rules
            ),
            "planned_null_fk_backfills": null_rule_fks,
        }

        existing_pheno = {
            (str(r[0]).lower(), str(r[1]).lower(), str(r[2]).lower())
            for r in (
                await session.execute(
                    text("SELECT perpetrator_drug, target_enzyme, effect FROM master_phenoconversion_rules")
                )
            ).all()
        }
        null_pheno_fks = (
            await session.execute(
                text(
                    "SELECT COUNT(*) FROM master_phenoconversion_rules "
                    "WHERE perpetrator_canonical_id IS NULL OR release_id IS NULL"
                )
            )
        ).scalar() or 0
        summary["tables"]["master_phenoconversion_rules"] = {
            "existing": len(existing_pheno),
            "planned_inserts": sum(
                1
                for pr in plan["phenoconversion_rules"]
                if (
                    pr["perpetrator_drug"].lower(),
                    pr["target_enzyme"].lower(),
                    pr["effect"].lower(),
                )
                not in existing_pheno
            ),
            "planned_null_fk_backfills": null_pheno_fks,
        }

        if link_monographs:
            mono_nulls = (
                await session.execute(
                    text("SELECT COUNT(*) FROM pgx_drug_monographs WHERE canonical_drug_id IS NULL")
                )
            ).scalar() or 0
            canon_names = [d["canonical_name"].lower() for d in plan["canonical_drugs"]]
            mono_matchable = (
                await session.execute(
                    text(
                        "SELECT COUNT(*) FROM pgx_drug_monographs "
                        "WHERE canonical_drug_id IS NULL AND LOWER(BTRIM(drug_name)) = ANY(:names)"
                    ),
                    {"names": canon_names},
                )
            ).scalar() or 0
            summary["tables"]["pgx_drug_monographs_fk"] = {
                "existing_null_canonical_drug_id": mono_nulls,
                "planned_exact_name_backfills": mono_matchable,
            }

        return summary

    # === APPLY MODE (Non-destructive ON CONFLICT DO NOTHING / WHERE fk IS NULL) ===
    rel = plan["release"]
    await session.execute(
        text(
            """
            INSERT INTO knowledge_releases (
                release_code, source_authority, cpic_version, dpwg_version, pharmvar_version,
                effective_date, license_notes, checksum, clinical_validation_status, is_active
            ) VALUES (
                :release_code, :source_authority, :cpic_version, :dpwg_version, :pharmvar_version,
                :effective_date, :license_notes, :checksum, :clinical_validation_status, :is_active
            )
            ON CONFLICT (release_code) DO NOTHING
            """
        ),
        rel,
    )
    release_id = (
        await session.execute(
            text("SELECT id FROM knowledge_releases WHERE release_code = :rc"),
            {"rc": rel["release_code"]},
        )
    ).scalar_one()

    genes_inserted = 0
    for g in plan["missing_genes"]:
        res = await session.execute(
            text(
                """
                INSERT INTO master_genes (symbol, full_name, chromosome, function, pharmacogene_class, cpic_level)
                VALUES (:symbol, :full_name, :chromosome, :function, :pharmacogene_class, :cpic_level)
                ON CONFLICT (symbol) DO NOTHING
                """
            ),
            g,
        )
        genes_inserted += res.rowcount or 0

    drugs_inserted = 0
    existing_drug_map: dict[str, int] = {
        str(r[0]).lower().strip(): int(r[1])
        for r in (await session.execute(text("SELECT canonical_name, id FROM canonical_drugs"))).all()
    }
    for d in plan["canonical_drugs"]:
        key = d["canonical_name"].lower().strip()
        if key in existing_drug_map:
            continue
        res = await session.execute(
            text(
                """
                INSERT INTO canonical_drugs (
                    canonical_name, drug_class, is_combination, clinical_status, release_id
                ) VALUES (
                    :canonical_name, :drug_class, :is_combination, :clinical_status, :release_id
                )
                ON CONFLICT (canonical_name) DO NOTHING
                RETURNING id
                """
            ),
            {**d, "release_id": release_id},
        )
        inserted_id = res.scalar_one_or_none()
        if inserted_id is not None:
            existing_drug_map[key] = int(inserted_id)
            drugs_inserted += 1

    # Refresh complete drug lookup
    existing_drug_map = {
        str(r[0]).lower().strip(): int(r[1])
        for r in (await session.execute(text("SELECT canonical_name, id FROM canonical_drugs"))).all()
    }

    specialty_relation_summary = await _sync_canonical_drug_specialties(
        session,
        plan["drug_specialties"],
        release_id,
        apply=True,
    )
    drug_specialties_inserted = specialty_relation_summary["inserted"]

    aliases_inserted = 0
    for a in plan["drug_aliases"]:
        cid = existing_drug_map.get(a["canonical_name"].lower().strip())
        if not cid:
            continue
        if not a["is_ambiguous"]:
            exists_unamb = (
                await session.execute(
                    text(
                        "SELECT 1 FROM drug_aliases WHERE is_ambiguous = FALSE AND LOWER(BTRIM(alias_text)) = :ak LIMIT 1"
                    ),
                    {"ak": a["alias_text"].lower().strip()},
                )
            ).scalar_one_or_none()
            if exists_unamb is not None:
                continue
        res = await session.execute(
            text(
                """
                INSERT INTO drug_aliases (canonical_drug_id, alias_text, alias_type, is_ambiguous, source)
                VALUES (:cid, :alias_text, :alias_type, :is_ambiguous, :source)
                ON CONFLICT (alias_text, canonical_drug_id) DO NOTHING
                """
            ),
            {
                "cid": cid,
                "alias_text": a["alias_text"],
                "alias_type": a["alias_type"],
                "is_ambiguous": a["is_ambiguous"],
                "source": a["source"],
            },
        )
        aliases_inserted += res.rowcount or 0

    variants_inserted = 0
    for v in plan["variants"]:
        res = await session.execute(
            text(
                """
                INSERT INTO master_variants (
                    gene_symbol, rsid, chrom, pos_grch37, pos_grch38,
                    ref_allele, alt_allele, variant_type, hgvs, is_structural_or_cnv
                ) VALUES (
                    :gene_symbol, :rsid, :chrom, :pos_grch37, :pos_grch38,
                    :ref_allele, :alt_allele, :variant_type, :hgvs, :is_structural_or_cnv
                )
                ON CONFLICT (gene_symbol, LOWER(rsid)) WHERE rsid IS NOT NULL AND rsid <> '' DO NOTHING
                """
            ),
            {
                "gene_symbol": v["gene_symbol"],
                "rsid": v["rsid"],
                "chrom": v["chrom"],
                "pos_grch37": v["pos_grch37"],
                "pos_grch38": v["pos_grch38"],
                "ref_allele": v["ref_allele"],
                "alt_allele": v["alt_allele"],
                "variant_type": v["variant_type"],
                "hgvs": v["hgvs"],
                "is_structural_or_cnv": v["is_structural_or_cnv"],
            },
        )
        variants_inserted += res.rowcount or 0

    variant_id_map: dict[tuple[str, str], int] = {
        (str(r[0]), str(r[1]).lower()): int(r[2])
        for r in (
            await session.execute(text("SELECT gene_symbol, rsid, id FROM master_variants WHERE rsid IS NOT NULL"))
        ).all()
    }

    alleles_inserted = 0
    allele_flags_updated = 0
    existing_allele_rows = {
        (str(r[0]), str(r[1]).lower()): int(r[2])
        for r in (await session.execute(text("SELECT gene_symbol, allele_name, id FROM master_alleles"))).all()
    }
    for a in plan["alleles"]:
        akey = (a["gene_symbol"], a["allele_name"].lower())
        if akey in existing_allele_rows:
            aid = existing_allele_rows[akey]
            if a["is_reference_wildtype"]:
                res_u = await session.execute(
                    text(
                        "UPDATE master_alleles SET is_reference_wildtype = TRUE "
                        "WHERE id = :aid AND is_reference_wildtype = FALSE"
                    ),
                    {"aid": aid},
                )
                allele_flags_updated += res_u.rowcount or 0
            if a["requires_cnv_or_structural_assay"]:
                res_c = await session.execute(
                    text(
                        "UPDATE master_alleles SET requires_cnv_or_structural_assay = TRUE "
                        "WHERE id = :aid AND requires_cnv_or_structural_assay = FALSE"
                    ),
                    {"aid": aid},
                )
                allele_flags_updated += res_c.rowcount or 0
        else:
            res_a = await session.execute(
                text(
                    """
                    INSERT INTO master_alleles (
                        gene_symbol, allele_name, rsid, hgvs, function_status, activity_score,
                        is_reference_wildtype, requires_cnv_or_structural_assay
                    ) VALUES (
                        :gene_symbol, :allele_name, :rsid, :hgvs, :function_status, :activity_score,
                        :is_reference_wildtype, :requires_cnv_or_structural_assay
                    )
                    RETURNING id
                    """
                ),
                a,
            )
            aid = int(res_a.scalar_one())
            existing_allele_rows[akey] = aid
            alleles_inserted += 1

    # Also ensure known CYP2D6 CNV alleles in existing master_alleles (*5, *1xN) are flagged
    res_cnv = await session.execute(
        text(
            "UPDATE master_alleles SET requires_cnv_or_structural_assay = TRUE "
            "WHERE requires_cnv_or_structural_assay = FALSE "
            "AND ((gene_symbol = 'CYP2D6' AND allele_name IN ('*5', '*1xN', '*2xN')) "
            "OR (gene_symbol = 'UGT1A1' AND allele_name LIKE '%*28%'))"
        )
    )
    allele_flags_updated += res_cnv.rowcount or 0

    av_links_inserted = 0
    for link in plan["allele_variant_links"]:
        aid = existing_allele_rows.get((link["gene_symbol"], link["allele_name"].lower()))
        vid = variant_id_map.get((link["gene_symbol"], link["rsid"].lower()))
        if not aid or not vid:
            continue
        res_l = await session.execute(
            text(
                """
                INSERT INTO allele_variant_map (allele_id, variant_id, defining_allele, is_core_defining)
                VALUES (:aid, :vid, :defining_allele, :is_core_defining)
                ON CONFLICT (allele_id, variant_id) DO NOTHING
                """
            ),
            {
                "aid": aid,
                "vid": vid,
                "defining_allele": link["defining_allele"],
                "is_core_defining": link["is_core_defining"],
            },
        )
        av_links_inserted += res_l.rowcount or 0

    panel = plan["assay_panel"]
    await session.execute(
        text(
            """
            INSERT INTO assay_panels (panel_code, panel_name, genome_build, covers_cnv, release_id)
            VALUES (:panel_code, :panel_name, :genome_build, :covers_cnv, :release_id)
            ON CONFLICT (panel_code) DO NOTHING
            """
        ),
        {**panel, "release_id": release_id},
    )
    panel_id = (
        await session.execute(
            text("SELECT id FROM assay_panels WHERE panel_code = :pc"),
            {"pc": panel["panel_code"]},
        )
    ).scalar_one()

    panel_variants_inserted = 0
    for v in plan["variants"]:
        vid = variant_id_map.get((v["gene_symbol"], v["rsid"].lower()))
        if not vid:
            continue
        res_pv = await session.execute(
            text(
                """
                INSERT INTO assay_panel_variants (panel_id, variant_id, is_required)
                VALUES (:pid, :vid, TRUE)
                ON CONFLICT (panel_id, variant_id) DO NOTHING
                """
            ),
            {"pid": panel_id, "vid": vid},
        )
        panel_variants_inserted += res_pv.rowcount or 0

    existing_rule_rows = (
        await session.execute(
            text(
                "SELECT id, release_id, gene_symbol, drug_name, allele_or_phenotype, "
                "recommendation_key, severity, source, cpic_level, approval_status "
                "FROM master_pgx_rules"
            )
        )
    ).all()
    await session.execute(
        text(
            "UPDATE master_pgx_rules SET approval_status = 'superseded' "
            "WHERE UPPER(gene_symbol) = 'SLCO1B1' AND LOWER(drug_name) = 'simvastatin' "
            "AND ((condition_spec->'legacy_tiers') @> '[2]'::jsonb OR LOWER(allele_or_phenotype) LIKE '%normal function%')"
        )
    )
    existing_scope_keys = {
        (
            int(r[1] or 0),
            str(r[2]).lower(),
            str(r[4]).lower(),
            str(r[3]).lower(),
            str(r[5] or "").lower(),
        )
        for r in existing_rule_rows
        if str(r[9] or "").lower() != "superseded"
    }
    plan_by_key = {
        (
            pr["gene_symbol"].lower(),
            pr["drug_name"].lower(),
            pr["allele_or_phenotype"].lower(),
            pr["recommendation_key"].lower(),
        ): pr
        for pr in plan["pgx_rules"]
    }
    for r in existing_rule_rows:
        rid, _rel_id, r_gene, r_drug, r_pheno, r_rkey, r_sev, r_src, r_cpic, r_app = r
        if str(r_app or "").lower() == "superseded":
            continue
        k = (str(r_gene).lower(), str(r_drug).lower(), str(r_pheno).lower(), str(r_rkey or "").lower())
        if k in plan_by_key:
            pr = plan_by_key[k]
            await session.execute(
                text(
                    "UPDATE master_pgx_rules SET action = :action, rationale = :rationale, "
                    "cpic_level = :cpic_level, source = :source, severity = :severity, "
                    "classification = :classification, source_authority = :source_authority, "
                    "source_version = :source_version, fda_label_flag = :fda_label_flag, "
                    "normalized_phenotypes = CAST(:normalized_phenotypes AS jsonb), "
                    "condition_spec = CAST(:condition_spec AS jsonb) "
                    "WHERE id = :id"
                ),
                {
                    "action": pr["action"],
                    "rationale": pr["rationale"],
                    "cpic_level": pr["cpic_level"],
                    "source": pr["source"],
                    "severity": pr["severity"],
                    "classification": pr["classification"],
                    "source_authority": pr["source_authority"],
                    "source_version": pr["source_version"],
                    "fda_label_flag": pr["fda_label_flag"],
                    "normalized_phenotypes": json.dumps(pr["normalized_phenotypes"]),
                    "condition_spec": json.dumps(pr["condition_spec"]),
                    "id": rid,
                },
            )
    await session.execute(
        text(
            "UPDATE master_pgx_rules SET approval_status = 'superseded' "
            "WHERE UPPER(gene_symbol) = 'ABCG2' AND LOWER(drug_name) = 'rosuvastatin' "
            "AND (LOWER(allele_or_phenotype) = 'tiers:0,1' OR (condition_spec->'legacy_tiers') @> '[0, 1]'::jsonb)"
        )
    )
    rules_inserted = 0
    for pr in plan["pgx_rules"]:
        skey = (
            int(release_id or 0),
            pr["gene_symbol"].lower(),
            pr["allele_or_phenotype"].lower(),
            pr["drug_name"].lower(),
            pr["recommendation_key"].lower(),
        )
        if skey in existing_scope_keys:
            continue
        cid = existing_drug_map.get(pr["drug_name"].lower().strip())
        await session.execute(
            text(
                """
                INSERT INTO master_pgx_rules (
                    rule_class, gene_symbol, allele_or_phenotype, drug_name,
                    severity, action, rationale, cpic_level, dpwg_level,
                    source, recommendation_key, normalized_phenotypes, condition_spec,
                    source_authority, source_version, classification, evidence_level,
                    fda_label_flag, valid_from_partial, approval_status, source_passage,
                    canonical_drug_id, release_id
                ) VALUES (
                    :rule_class, :gene_symbol, :allele_or_phenotype, :drug_name,
                    :severity, :action, :rationale, :cpic_level, :dpwg_level,
                    :source, :recommendation_key, CAST(:normalized_phenotypes AS jsonb), CAST(:condition_spec AS jsonb),
                    :source_authority, :source_version, :classification, :evidence_level,
                    :fda_label_flag, :valid_from_partial, :approval_status, :source_passage,
                    :canonical_drug_id, :release_id
                )
                ON CONFLICT DO NOTHING
                """
            ),
            {
                **pr,
                "normalized_phenotypes": json.dumps(pr["normalized_phenotypes"]),
                "condition_spec": json.dumps(pr["condition_spec"]),
                "canonical_drug_id": cid,
                "release_id": release_id,
            },
        )
        existing_scope_keys.add(skey)
        rules_inserted += 1

    rules_fk_backfilled = 0
    null_rules = (
        await session.execute(
            text(
                "SELECT id, gene_symbol, allele_or_phenotype, drug_name, recommendation_key, "
                "canonical_drug_id, release_id, approval_status "
                "FROM master_pgx_rules WHERE canonical_drug_id IS NULL OR release_id IS NULL"
            )
        )
    ).all()
    for rid, gsym, ap, dname, rk, cur_cid, cur_rel, app_stat in null_rules:
        new_cid = cur_cid or existing_drug_map.get(str(dname or "").lower().strip())
        target_rel = cur_rel or release_id
        skey = (int(target_rel or 0), str(gsym).lower(), str(ap).lower(), str(dname).lower(), str(rk or "").lower())
        if cur_rel is None and str(app_stat or "").lower() != "superseded" and skey in existing_scope_keys:
            new_rel = cur_rel
        else:
            new_rel = target_rel
            if str(app_stat or "").lower() != "superseded":
                existing_scope_keys.add(skey)
        if new_cid != cur_cid or new_rel != cur_rel:
            await session.execute(
                text("UPDATE master_pgx_rules SET canonical_drug_id = :cid, release_id = :rel WHERE id = :id"),
                {"cid": new_cid, "rel": new_rel, "id": rid},
            )
            rules_fk_backfilled += 1

    existing_pheno_keys = {
        (int(r[0] or 0), str(r[1]).lower(), str(r[2]).lower())
        for r in (
            await session.execute(text("SELECT release_id, perpetrator_drug, target_enzyme FROM master_phenoconversion_rules"))
        ).all()
    }
    pheno_inserted = 0
    for pr in plan["phenoconversion_rules"]:
        pkey = (int(release_id or 0), pr["perpetrator_drug"].lower(), pr["target_enzyme"].lower())
        if pkey in existing_pheno_keys:
            continue
        cid = existing_drug_map.get(pr["perpetrator_drug"].lower().strip())
        await session.execute(
            text(
                """
                INSERT INTO master_phenoconversion_rules (
                    perpetrator_drug, target_enzyme, effect, phenotype_shift,
                    activity_score_adjustment, clinical_note, source,
                    perpetrator_canonical_id, release_id
                ) VALUES (
                    :perpetrator_drug, :target_enzyme, :effect, :phenotype_shift,
                    :activity_score_adjustment, :clinical_note, :source,
                    :perpetrator_canonical_id, :release_id
                )
                ON CONFLICT DO NOTHING
                """
            ),
            {**pr, "perpetrator_canonical_id": cid, "release_id": release_id},
        )
        existing_pheno_keys.add(pkey)
        pheno_inserted += 1

    pheno_fk_backfilled = 0
    null_pheno = (
        await session.execute(
            text(
                "SELECT id, perpetrator_drug, target_enzyme, perpetrator_canonical_id, release_id "
                "FROM master_phenoconversion_rules WHERE perpetrator_canonical_id IS NULL OR release_id IS NULL"
            )
        )
    ).all()
    for pid_row, p_drug, t_enz, cur_cid, cur_rel in null_pheno:
        new_cid = cur_cid or existing_drug_map.get(str(p_drug or "").lower().strip())
        target_rel = cur_rel or release_id
        pkey = (int(target_rel or 0), str(p_drug).lower(), str(t_enz).lower())
        if cur_rel is None and pkey in existing_pheno_keys:
            new_rel = cur_rel
        else:
            new_rel = target_rel
            existing_pheno_keys.add(pkey)
        if new_cid != cur_cid or new_rel != cur_rel:
            await session.execute(
                text(
                    "UPDATE master_phenoconversion_rules SET perpetrator_canonical_id = :cid, release_id = :rel WHERE id = :id"
                ),
                {"cid": new_cid, "rel": new_rel, "id": pid_row},
            )
            pheno_fk_backfilled += 1

    monographs_linked = 0
    if link_monographs:
        res_m = await session.execute(
            text(
                """
                UPDATE pgx_drug_monographs m
                SET canonical_drug_id = cd.id,
                    release_id = COALESCE(m.release_id, :rel_id)
                FROM canonical_drugs cd
                WHERE m.canonical_drug_id IS NULL
                  AND LOWER(BTRIM(m.drug_name)) = LOWER(BTRIM(cd.canonical_name))
                """
            ),
            {"rel_id": release_id},
        )
        monographs_linked = res_m.rowcount or 0

    manifest_counts = await refresh_dataset_manifest(session)

    summary["applied"] = {
        "release_id": release_id,
        "master_genes_inserted": genes_inserted,
        "canonical_drugs_inserted": drugs_inserted,
        "canonical_drug_specialties_inserted": drug_specialties_inserted,
        "drug_aliases_inserted": aliases_inserted,
        "master_variants_inserted": variants_inserted,
        "master_alleles_inserted": alleles_inserted,
        "master_alleles_flags_updated": allele_flags_updated,
        "allele_variant_links_inserted": av_links_inserted,
        "assay_panel_variants_inserted": panel_variants_inserted,
        "master_pgx_rules_inserted": rules_inserted,
        "master_pgx_rules_fk_backfilled": rules_fk_backfilled,
        "master_phenoconversion_rules_inserted": pheno_inserted,
        "master_phenoconversion_rules_fk_backfilled": pheno_fk_backfilled,
        "pgx_drug_monographs_linked": monographs_linked,
        "dataset_manifest_updated": manifest_counts,
    }
    return summary


_CLASS_OR_GROUP_RE = re.compile(
    r"(\b(opioids|antipsychotics|antidepressants|corticosteroids|inhibitors|compounds|agents|"
    r"analogs|derivatives|antagonists|agonists|therapy|NSAIDs|radiocontrast|beta-?blockers|"
    r"statins|thiazides|anticoagulants|chemotherapeutics|platinum|macrolides|benzodiazepines|"
    r"barbiturates|salicylates|sulfonamides|retinoids|vaccines|estrogens|androgens|progestins)\b"
    r"|[/+;]|\bor\b)",
    re.IGNORECASE,
)

_SALT_SUFFIX_RE = re.compile(
    r"\s+(hydrochloride|hcl|sodium|potassium|calcium|maleate|tartrate|bitartrate|"
    r"sulfate|sulphate|citrate|fumarate|mesylate|besylate|tosylate|acetate|"
    r"succinate|phosphate|carbonate|bicarbonate|nitrate|bromide|chloride|"
    r"monohydrate|dihydrate|trihydrate|anhydrous|disodium|hemifumarate|gluconate|"
    r"lactate|stearate|benzoate|palmitate|propionate|valerate|furoate|dipropionate)\b$",
    re.IGNORECASE,
)


def _normalize_drug_token(raw: Optional[str]) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"\([^)]*\)", " ", str(raw))
    cleaned = re.sub(r"\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|ml|iu|%|w/v|w/w)\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,;-").lower()
    return cleaned


def _strip_salt_suffix(norm: str) -> str:
    prev = None
    cur = norm
    while cur and cur != prev:
        prev = cur
        cur = _SALT_SUFFIX_RE.sub("", cur).strip()
    return cur


async def refresh_dataset_manifest(session: AsyncSession) -> dict[str, int]:
    """Recalculate live dataset_manifest row_count values directly from PostgreSQL tables."""
    queries = {
        "products": ("SELECT COUNT(*) FROM products", "%Drug & OTC Product%"),
        "products_rx_details": (
            "SELECT COUNT(*) FROM products WHERE product_type = 'DRUG'",
            "%Detailed Clinical Drug Monographs%",
        ),
        "pgx_annotations": ("SELECT COUNT(*) FROM pgx_annotations", "%Variant Annotations%"),
        "autocomplete_names": (
            "SELECT COUNT(DISTINCT LOWER(BTRIM(name))) FROM products WHERE name IS NOT NULL",
            "%Predictive Clinical Search%",
        ),
        "clinical_patients": ("SELECT COUNT(*) FROM clinical_patients", "%Patient Caseload%"),
        "master_diagnostic_tests": ("SELECT COUNT(*) FROM master_diagnostic_tests", "%Diagnostic Panels%"),
        "pgx_drug_monographs": ("SELECT COUNT(*) FROM pgx_drug_monographs", "%PGx Drug Monographs%"),
    }
    counts: dict[str, int] = {}
    for key, (count_sql, name_like) in queries.items():
        try:
            async with session.begin_nested():
                cnt = int((await session.execute(text(count_sql))).scalar() or 0)
                counts[key] = cnt
                await session.execute(
                    text(
                        "UPDATE dataset_manifest SET row_count = :cnt, loaded_at = NOW() "
                        "WHERE dataset_name ILIKE :pat"
                    ),
                    {"cnt": cnt, "pat": name_like},
                )
        except Exception as exc:
            logger.debug("dataset_manifest count skipped for %s: %s", key, exc)
    await session.commit()
    return counts


async def link_products_monographs_and_ddi(
    session: AsyncSession,
    review_report_path: Optional[str] = None,
) -> dict[str, Any]:
    """Link products, pgx_drug_monographs, and master_drug_interactions to canonical_drugs,
    generating a review log for ambiguous / class-level / multi-ingredient entries.
    """
    rel_row = (
        await session.execute(
            text(
                "SELECT id FROM knowledge_releases "
                "ORDER BY is_active DESC, (LOWER(clinical_validation_status) = 'validated') DESC, id DESC LIMIT 1"
            )
        )
    ).first()
    release_id = int(rel_row[0]) if rel_row else None

    canon_rows = (
        await session.execute(text("SELECT id, canonical_name FROM canonical_drugs"))
    ).all()
    canon_map: dict[str, int] = {str(name).strip().lower(): int(cid) for cid, name in canon_rows if name}

    alias_rows = (
        await session.execute(
            text("SELECT LOWER(BTRIM(alias_text)), canonical_drug_id, is_ambiguous FROM drug_aliases")
        )
    ).all()
    alias_map: dict[str, int] = {}
    ambiguous_terms: set[str] = set()
    for ak, cid, is_amb in alias_rows:
        if not ak:
            continue
        if is_amb:
            ambiguous_terms.add(ak)
        else:
            alias_map[ak] = int(cid)

    # Known INN/USAN equivalents for common products & monographs
    inn_synonym_aliases = {
        "paracetamol": "acetaminophen",
        "frusemide": "furosemide",
        "salbutamol": "albuterol",
        "lignocaine": "lidocaine",
        "adrenaline": "epinephrine",
        "noradrenaline": "norepinephrine",
        "valproate": "valproic acid",
        "valproate semisodium": "valproic acid",
        "divalproex": "valproic acid",
    }

    def resolve_existing_id(raw_name: Optional[str]) -> tuple[Optional[int], str]:
        if not raw_name:
            return None, "empty"
        raw_l = str(raw_name).strip().lower()
        if raw_l in ambiguous_terms:
            return None, "ambiguous_alias"
        if raw_l in canon_map:
            return canon_map[raw_l], "exact_canonical"
        if raw_l in alias_map:
            return alias_map[raw_l], "exact_alias"
        norm = _normalize_drug_token(raw_name)
        if not norm:
            return None, "empty"
        if norm in ambiguous_terms:
            return None, "ambiguous_alias"
        if norm in canon_map:
            return canon_map[norm], "normalized_canonical"
        if norm in alias_map:
            return alias_map[norm], "normalized_alias"
        base = _strip_salt_suffix(norm)
        if base in ambiguous_terms:
            return None, "ambiguous_alias"
        if base in canon_map:
            return canon_map[base], "salt_stripped_canonical"
        if base in alias_map:
            return alias_map[base], "salt_stripped_alias"
        syn = inn_synonym_aliases.get(base) or inn_synonym_aliases.get(norm)
        if syn and syn in canon_map:
            return canon_map[syn], "inn_synonym"
        if syn and syn in alias_map:
            return alias_map[syn], "inn_synonym_alias"
        return None, "unmatched"

    # 1. Link & promote clear single-agent monograph drugs into canonical_drugs
    unlinked_monographs = (
        await session.execute(
            text(
                "SELECT DISTINCT BTRIM(drug_name) AS dname, MAX(drug_class) AS dclass "
                "FROM pgx_drug_monographs "
                "WHERE canonical_drug_id IS NULL AND drug_name IS NOT NULL "
                "GROUP BY BTRIM(drug_name)"
            )
        )
    ).all()

    monograph_review: list[dict[str, str]] = []
    monograph_mapping: dict[str, int] = {}
    new_canonical_inserted = 0

    for raw_name, dclass in unlinked_monographs:
        cid, reason = resolve_existing_id(raw_name)
        if cid is not None:
            monograph_mapping[raw_name] = cid
            continue

        if reason == "ambiguous_alias" or _CLASS_OR_GROUP_RE.search(raw_name or ""):
            monograph_review.append({
                "drug_name": raw_name,
                "reason": "drug_class_or_ambiguous_or_combo" if reason != "ambiguous_alias" else "ambiguous_alias",
                "drug_class": dclass or "",
            })
            continue

        # Clear single-agent PharmGKB/monograph drug: register canonical entry cleanly
        norm = _strip_salt_suffix(_normalize_drug_token(raw_name))
        if not norm or len(norm) < 3 or any(ch in norm for ch in ("(", ")", "/", "+", ";")):
            monograph_review.append({"drug_name": raw_name, "reason": "complex_name_needs_review", "drug_class": dclass or ""})
            continue

        # Plural non-drug catch (generic plural terms like "statins" already filtered above; filter short plurals ending 's' only when obvious class)
        if norm in canon_map:
            monograph_mapping[raw_name] = canon_map[norm]
            continue

        ins = (
            await session.execute(
                text(
                    "INSERT INTO canonical_drugs (canonical_name, drug_class, is_combination, clinical_status, release_id) "
                    "VALUES (:cname, :dclass, FALSE, 'active', :rel_id) "
                    "ON CONFLICT (canonical_name) DO UPDATE SET drug_class = COALESCE(canonical_drugs.drug_class, EXCLUDED.drug_class) "
                    "RETURNING id"
                ),
                {"cname": raw_name.strip().lower(), "dclass": dclass, "rel_id": release_id},
            )
        ).first()
        if ins:
            new_id = int(ins[0])
            canon_map[raw_name.strip().lower()] = new_id
            canon_map[norm] = new_id
            monograph_mapping[raw_name] = new_id
            new_canonical_inserted += 1

    # Batch-update pgx_drug_monographs
    monographs_linked = 0
    if monograph_mapping:
        pairs = [{"dn": dn, "cid": cid, "rel": release_id} for dn, cid in monograph_mapping.items()]
        for i in range(0, len(pairs), 500):
            chunk = pairs[i : i + 500]
            res = await session.execute(
                text(
                    "UPDATE pgx_drug_monographs m "
                    "SET canonical_drug_id = :cid, release_id = COALESCE(m.release_id, :rel) "
                    "WHERE m.canonical_drug_id IS NULL AND BTRIM(m.drug_name) = :dn"
                ),
                chunk,
            )
            monographs_linked += res.rowcount or 0
    await session.commit()

    # 2. Link products (single-ingredient generic_name / exact canonical name matches)
    distinct_generics = (
        await session.execute(
            text(
                "SELECT DISTINCT generic_name FROM products "
                "WHERE canonical_drug_id IS NULL AND generic_name IS NOT NULL AND BTRIM(generic_name) != ''"
            )
        )
    ).scalars().all()

    product_generic_map: dict[str, int] = {}
    combo_products_count = 0
    unmatched_generic_samples: list[str] = []
    for gname in distinct_generics:
        if "+" in gname:
            combo_products_count += 1
            continue
        cid, _ = resolve_existing_id(gname)
        if cid is not None:
            product_generic_map[gname] = cid
        elif len(unmatched_generic_samples) < 100:
            unmatched_generic_samples.append(gname)

    products_linked_via_generic = 0
    if product_generic_map:
        await session.execute(text("CREATE TEMP TABLE IF NOT EXISTS _tmp_prod_canon_map (gname TEXT PRIMARY KEY, cid BIGINT) ON COMMIT DROP"))
        await session.execute(text("TRUNCATE TABLE _tmp_prod_canon_map"))
        rows_to_load = [{"gname": g, "cid": c} for g, c in product_generic_map.items()]
        for i in range(0, len(rows_to_load), 1000):
            await session.execute(
                text("INSERT INTO _tmp_prod_canon_map (gname, cid) VALUES (:gname, :cid) ON CONFLICT (gname) DO NOTHING"),
                rows_to_load[i : i + 1000],
            )
        upd_prod = await session.execute(
            text(
                "UPDATE products p SET canonical_drug_id = m.cid "
                "FROM _tmp_prod_canon_map m "
                "WHERE p.canonical_drug_id IS NULL AND p.generic_name = m.gname"
            )
        )
        products_linked_via_generic = upd_prod.rowcount or 0

    # Also match OTC / products without generic_name by exact normalized product name
    upd_otc = await session.execute(
        text(
            "UPDATE products p SET canonical_drug_id = cd.id "
            "FROM canonical_drugs cd "
            "WHERE p.canonical_drug_id IS NULL AND LOWER(BTRIM(p.name)) = LOWER(BTRIM(cd.canonical_name))"
        )
    )
    products_linked_via_name = upd_otc.rowcount or 0
    await session.commit()

    # 3. Link master_drug_interactions canonical IDs & release_id
    ddi_rows = (
        await session.execute(text("SELECT id, drug_a, drug_b FROM master_drug_interactions"))
    ).all()
    ddi_updated = 0
    ddi_review: list[dict[str, Any]] = []
    for ddi_id, da, db in ddi_rows:
        ca, ra = resolve_existing_id(da)
        cb, rb = resolve_existing_id(db)
        await session.execute(
            text(
                "UPDATE master_drug_interactions "
                "SET drug_a_canonical_id = COALESCE(drug_a_canonical_id, :ca), "
                "    drug_b_canonical_id = COALESCE(drug_b_canonical_id, :cb), "
                "    release_id = COALESCE(release_id, :rel) "
                "WHERE id = :id"
            ),
            {"ca": ca, "cb": cb, "rel": release_id, "id": ddi_id},
        )
        ddi_updated += 1
        if ca is None or cb is None:
            ddi_review.append({"id": ddi_id, "drug_a": da, "drug_a_reason": ra, "drug_b": db, "drug_b_reason": rb})
    await session.commit()

    # 4. Refresh dataset_manifest dynamically
    manifest = await refresh_dataset_manifest(session)

    summary_out = {
        "release_id": release_id,
        "new_canonical_drugs_created": new_canonical_inserted,
        "pgx_drug_monographs_linked": monographs_linked,
        "monograph_ambiguous_or_class_for_review": len(monograph_review),
        "products_linked_via_generic": products_linked_via_generic,
        "products_linked_via_name": products_linked_via_name,
        "products_combination_skipped_for_review": combo_products_count,
        "master_drug_interactions_updated": ddi_updated,
        "ddi_partial_review": ddi_review,
        "dataset_manifest": manifest,
    }

    if review_report_path:
        import json as _json
        from pathlib import Path as _Path
        rp = _Path(review_report_path)
        rp.parent.mkdir(parents=True, exist_ok=True)
        rp.write_text(
            _json.dumps(
                {
                    **summary_out,
                    "monograph_review_items": monograph_review,
                    "product_unmatched_generic_samples": unmatched_generic_samples,
                },
                indent=2,
            ),
            encoding="utf-8",
        )

    return summary_out


async def load_runtime_pgx_catalog(session: Optional[AsyncSession]) -> dict[str, Any]:
    """Read live provenance, unambiguous canonical drug aliases, panel variants, and rule metadata
    directly from PostgreSQL. Never fabricates validated status if no validated release exists.
    """
    catalog: dict[str, Any] = {
        "release": None,
        "alias_to_canonical": {},
        "ambiguous_aliases": set(),
        "canonical_drugs_count": 0,
        "panel_variants_count": 0,
        "validated_rules_count": 0,
        "provisional_rules_count": 0,
    }
    if session is None:
        return catalog

    try:
        rel_rows = (
            await session.execute(
                text(
                    "SELECT id, release_code, source_authority, cpic_version, dpwg_version, pharmvar_version, "
                    "effective_date, clinical_validation_status, is_active "
                    "FROM knowledge_releases "
                    "ORDER BY (LOWER(clinical_validation_status) = 'validated') DESC, is_active DESC, id DESC LIMIT 1"
                )
            )
        ).mappings().all()
        if isinstance(rel_rows, list) and rel_rows:
            r = dict(rel_rows[0])
            if isinstance(r.get("effective_date"), date):
                r["effective_date"] = r["effective_date"].isoformat()
            catalog["release"] = r
    except Exception as exc:
        logger.debug("Runtime knowledge_releases lookup skipped: %s", exc)

    try:
        alias_rows = (
            await session.execute(
                text(
                    "SELECT LOWER(BTRIM(da.alias_text)) AS ak, cd.canonical_name, da.is_ambiguous "
                    "FROM drug_aliases da "
                    "JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id"
                )
            )
        ).mappings().all()
        if isinstance(alias_rows, list):
            for row in alias_rows:
                ak = str(row.get("ak") or "").strip().lower()
                if not ak:
                    continue
                if row.get("is_ambiguous"):
                    catalog["ambiguous_aliases"].add(ak)
                else:
                    catalog["alias_to_canonical"][ak] = str(row.get("canonical_name") or "").strip().lower()
    except Exception as exc:
        logger.debug("Runtime drug_aliases lookup skipped: %s", exc)

    try:
        counts_row = (
            await session.execute(
                text(
                    "SELECT "
                    "(SELECT COUNT(*) FROM public.canonical_drugs) AS drug_cnt, "
                    "(SELECT COUNT(*) FROM public.assay_panel_variants) AS panel_var_cnt, "
                    "(SELECT COUNT(*) FROM public.knowledge_releases k JOIN public.master_pgx_rules r ON r.release_id = k.id "
                    " WHERE k.is_active = TRUE AND LOWER(k.clinical_validation_status) = 'validated') AS val_rule_cnt, "
                    "(SELECT COUNT(*) FROM public.master_pgx_rules) AS total_rule_cnt"
                )
            )
        ).mappings().all()
        if isinstance(counts_row, list) and counts_row:
            cr = counts_row[0]
            catalog["canonical_drugs_count"] = int(cr.get("drug_cnt") or 0)
            catalog["panel_variants_count"] = int(cr.get("panel_var_cnt") or 0)
            catalog["validated_rules_count"] = int(cr.get("val_rule_cnt") or 0)
            catalog["provisional_rules_count"] = int(cr.get("total_rule_cnt") or 0)
    except Exception as exc:
        logger.debug("Runtime canonical counts lookup skipped: %s", exc)

    return catalog


def normalize_phenoconversion_effect(raw_effect: Optional[str]) -> str:
    eff = str(raw_effect or "").strip().lower()
    if eff == "strong_inducer":
        return "inducer"
    if eff in ("strong_inhibitor", "moderate_inhibitor", "inducer"):
        return eff
    if "inhibitor" in eff:
        return "strong_inhibitor" if "strong" in eff else "moderate_inhibitor"
    if "inducer" in eff:
        return "inducer"
    return eff or "moderate_inhibitor"


_PHENO_STRENGTH_RANK: dict[str, int] = {
    "strong_inhibitor": 3,
    "inducer": 2,
    "moderate_inhibitor": 1,
}


def resolve_phenoconversion_rules(rows: list[Any]) -> list[dict[str, Any]]:
    """Resolve phenoconversion rules across scoped and NULL-release rows with explicit precedence.

    When both ``release_id IS NULL`` (global curated baseline) and release-scoped rows exist for the
    same ``(perpetrator_drug, target_enzyme)`` pair, this keeps all rows intact in the DB, selects the
    strongest normalized clinical effect (breaking ties in favor of curated ``release_id IS NULL`` rows,
    then lowest ``id``), and marks conflicting pairs with ``requires_pharmacist_review = True``.
    """
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in rows or []:
        r = dict(row)
        perp = str(r.get("perpetrator_drug") or "").strip()
        enz = str(r.get("target_enzyme") or "").strip().upper()
        if not perp or not enz:
            continue
        r["perpetrator_drug"] = perp
        r["target_enzyme"] = enz
        r["effect"] = normalize_phenoconversion_effect(r.get("effect"))
        r["phenotype_shift"] = r.get("phenotype_shift") or ""
        r["clinical_note"] = r.get("clinical_note") or ""
        r["source"] = r.get("source") or "PostgreSQL master_phenoconversion_rules"
        grouped.setdefault((perp.lower(), enz), []).append(r)

    resolved: list[dict[str, Any]] = []
    for _key, candidates in grouped.items():
        ranked = sorted(
            candidates,
            key=lambda c: (
                _PHENO_STRENGTH_RANK.get(c["effect"], 0),
                1 if c.get("release_id") is None else 0,
                -(int(c["id"]) if c.get("id") is not None else 0),
            ),
            reverse=True,
        )
        chosen = dict(ranked[0])
        has_null = any(c.get("release_id") is None for c in candidates)
        has_scoped = any(c.get("release_id") is not None for c in candidates)
        effs = {c["effect"] for c in candidates}
        shifts = {str(c.get("phenotype_shift") or "").strip() for c in candidates if str(c.get("phenotype_shift") or "").strip()}
        conflict = len(candidates) > 1 and (len(effs) > 1 or len(shifts) > 1 or (has_null and has_scoped))
        chosen["requires_pharmacist_review"] = bool(conflict)
        chosen["has_null_release_conflict"] = bool(has_null and has_scoped)
        chosen["conflicting_rule_ids"] = [c.get("id") for c in candidates if c.get("id") is not None]
        if conflict:
            alts = [
                f"id={c.get('id')}(release={c.get('release_id')},effect={c['effect']},source={c.get('source')})"
                for c in ranked[1:]
            ]
            chosen["pharmacist_review_note"] = (
                f"Conflicting phenoconversion rules for {chosen['perpetrator_drug']} ({chosen['target_enzyme']}): "
                f"using id={chosen.get('id')} (release={chosen.get('release_id')}, effect={chosen['effect']}, "
                f"source={chosen.get('source')}) over {', '.join(alts)}; pharmacist review required."
            )
        else:
            chosen["pharmacist_review_note"] = None
        resolved.append(chosen)
    return resolved


async def load_active_pgx_engine_catalog(
    session: Optional[AsyncSession],
    approved_only: Optional[bool] = None,
) -> dict[str, Any]:
    from app.config import get_settings
    from app.services.pgx_reference_data import DrugRecommendation, GUIDELINE_RULES
    from app.services.pgx_severity_config import (
        TIER_TO_PHENOTYPE_BY_SYSTEM,
        GENE_PHENOTYPE_SYSTEM_BY_SYMBOL,
        derive_rule_severity,
        map_legacy_recommendation_type_to_key,
        parse_legacy_tier_string,
        parse_source_authority_and_version,
    )

    enforce_approved = get_settings().PGX_ENFORCE_APPROVED_ONLY if approved_only is None else bool(approved_only)

    result: dict[str, Any] = {
        "release": None,
        "genes": {},
        "alleles": [],
        "pgx_rules": [],
        "phenoconversion_rules": [],
        "approved_only": enforce_approved,
        "draft_rules": [],
    }
    if session is None:
        return result

    try:
        rel_row = (
            await session.execute(
                text(
                    "SELECT id, release_code, source_authority, cpic_version, dpwg_version, "
                    "pharmvar_version, effective_date, clinical_validation_status, is_active "
                    "FROM knowledge_releases "
                    "WHERE is_active = TRUE "
                    "ORDER BY (LOWER(clinical_validation_status) = 'validated') DESC, id DESC LIMIT 1"
                )
            )
        ).mappings().first()
        if rel_row:
            rel_dict = dict(rel_row)
            if isinstance(rel_dict.get("effective_date"), date):
                rel_dict["effective_date"] = rel_dict["effective_date"].isoformat()
            result["release"] = rel_dict
    except Exception as exc:
        logger.debug("Active knowledge_releases lookup skipped: %s", exc)

    release_id = result["release"]["id"] if result["release"] else None

    try:
        gene_rows = (
            await session.execute(
                text("SELECT symbol, full_name, chromosome, pharmacogene_class, cpic_level FROM master_genes")
            )
        ).mappings().all()
        result["genes"] = {str(r["symbol"]): dict(r) for r in gene_rows if r.get("symbol")}
    except Exception as exc:
        logger.debug("master_genes load skipped: %s", exc)

    try:
        allele_rows = (
            await session.execute(
                text(
                    "SELECT gene_symbol, allele_name, rsid, function_status, activity_score, "
                    "is_reference_wildtype, requires_cnv_or_structural_assay FROM master_alleles"
                )
            )
        ).mappings().all()
        result["alleles"] = [dict(r) for r in allele_rows]
    except Exception as exc:
        logger.debug("master_alleles load skipped: %s", exc)

    curated_by_key = {
        (r.gene.upper(), r.drug.lower(), tuple(r.tiers), r.recommendation_type.lower()): r
        for r in GUIDELINE_RULES
    }
    curated_rule_keys = set(curated_by_key.keys())

    def _resolve_tiers_from_row(row_dict: dict[str, Any], gene_sym: str) -> tuple[int, ...]:
        cond = row_dict.get("condition_spec")
        if isinstance(cond, str):
            try:
                cond = json.loads(cond)
            except Exception:
                cond = None
        if isinstance(cond, dict) and cond.get("legacy_tiers"):
            return tuple(int(t) for t in cond["legacy_tiers"])
        norm_p = row_dict.get("normalized_phenotypes")
        if isinstance(norm_p, str):
            try:
                norm_p = json.loads(norm_p)
            except Exception:
                norm_p = None
        if isinstance(norm_p, list) and norm_p:
            sys_name = GENE_PHENOTYPE_SYSTEM_BY_SYMBOL.get(gene_sym, "metabolizer")
            tmap = TIER_TO_PHENOTYPE_BY_SYSTEM.get(sys_name, {})
            inv = {v.lower(): k for k, v in tmap.items()}
            resolved = [inv[str(p).strip().lower()] for p in norm_p if str(p).strip().lower() in inv]
            if resolved:
                return tuple(sorted(set(resolved)))
        legacy_tiers = parse_legacy_tier_string(row_dict.get("allele_or_phenotype"))
        return tuple(legacy_tiers)

    try:
        cols = (
            "id, rule_class, gene_symbol, allele_or_phenotype, drug_name, "
            "severity, action, rationale, cpic_level, "
            "(COALESCE(fda_label_flag, 'none') <> 'none') AS fda_label, dpwg_level, source, "
            "recommendation_key, normalized_phenotypes, condition_spec, "
            "source_authority, source_version, classification, evidence_level, "
            "fda_label_flag, valid_from_partial, approval_status, source_passage"
        )
        if release_id is not None:
            rule_rows = (
                await session.execute(
                    text(
                        f"SELECT {cols} FROM master_pgx_rules "
                        "WHERE (release_id = :rid OR release_id IS NULL) "
                        "AND approval_status <> 'superseded' "
                        "ORDER BY id ASC"
                    ),
                    {"rid": release_id},
                )
            ).mappings().all()
        else:
            rule_rows = (
                await session.execute(
                    text(
                        f"SELECT {cols} FROM master_pgx_rules "
                        "WHERE approval_status <> 'superseded' ORDER BY id ASC"
                    )
                )
            ).mappings().all()

        parsed_rules: list[DrugRecommendation] = []
        seen_db_keys: set[tuple] = set()
        draft_skipped: list[dict[str, Any]] = []
        for row in rule_rows:
            row_dict = dict(row)
            gene_sym = str(row_dict.get("gene_symbol") or "")
            drug_nm = str(row_dict.get("drug_name") or "")
            app_status = str(row_dict.get("approval_status") or "draft").lower()
            tier_nums = _resolve_tiers_from_row(row_dict, gene_sym)
            if not tier_nums:
                continue
            action_text = str(row_dict.get("action") or "")
            rec_type = "Informative"
            summary = str(row_dict.get("rationale") or action_text)
            if action_text.startswith("[") and "]" in action_text:
                rec_type = action_text[1 : action_text.index("]")].strip()
                if not row_dict.get("rationale"):
                    summary = action_text[action_text.index("]") + 1 :].strip()

            rec_key = str(row_dict.get("recommendation_key") or map_legacy_recommendation_type_to_key(rec_type)).upper()
            raw_source = str(row_dict.get("source") or "CPIC")
            auth, ver = parse_source_authority_and_version(raw_source)
            src_auth = str(row_dict.get("source_authority") or auth)
            src_ver = str(row_dict.get("source_version") or ver)
            ev_level = (
                row_dict.get("evidence_level")
                or row_dict.get("cpic_level")
                or row_dict.get("dpwg_level")
                or ("Level 2A" if "pharmgkb" in raw_source.lower() else "Actionable")
            )
            fda_flag = str(row_dict.get("fda_label_flag") or "none")
            cls = str(row_dict.get("classification") or "")
            sev = str(
                row_dict.get("severity")
                or derive_rule_severity(
                    recommendation_key=rec_key,
                    classification=cls or None,
                    fda_label_flag=fda_flag,
                    drug_name=drug_nm,
                )
            )
            if enforce_approved and app_status != "approved":
                draft_skipped.append(
                    {
                        "id": row_dict.get("id"),
                        "gene": gene_sym,
                        "drug": drug_nm,
                        "recommendation_key": rec_key,
                        "severity": sev,
                        "source_authority": src_auth,
                        "approval_status": app_status,
                    }
                )
                continue

            r_key = (gene_sym.upper(), drug_nm.lower(), tier_nums, rec_type.lower())
            if gene_sym.upper() == "SLCO1B1" and drug_nm.lower() == "simvastatin" and 2 in tier_nums and rec_key != "STANDARD":
                continue
            if (
                drug_nm.lower()
                in ("simvastatin", "atorvastatin", "rosuvastatin", "fluvastatin", "pravastatin", "lovastatin", "pitavastatin")
                and r_key not in curated_rule_keys
            ):
                continue

            curated_match = curated_by_key.get(r_key)
            req_var = curated_match.requires_variant if curated_match is not None else True
            norm_phenos = row_dict.get("normalized_phenotypes") or []
            if isinstance(norm_phenos, str):
                try:
                    norm_phenos = json.loads(norm_phenos)
                except Exception:
                    norm_phenos = []

            seen_db_keys.add(r_key)
            parsed_rules.append(
                DrugRecommendation(
                    gene=gene_sym,
                    tiers=tier_nums,
                    drug=drug_nm,
                    evidence_level=ev_level,
                    recommendation_type=rec_type,
                    summary=summary,
                    source=raw_source.split("(", 1)[0].strip() or src_auth,
                    requires_variant=req_var,
                    normalized_phenotypes=tuple(norm_phenos) if isinstance(norm_phenos, list) else (),
                    recommendation_key=rec_key,
                    classification=cls,
                    source_authority=src_auth,
                    source_version=src_ver,
                    fda_label_flag=fda_flag,
                    valid_from_partial=bool(row_dict.get("valid_from_partial", False)),
                    approval_status=app_status,
                    severity=sev,
                    source_passage=str(row_dict.get("source_passage") or summary),
                )
            )
        result["draft_rules"] = draft_skipped
        if not enforce_approved:
            for cr in GUIDELINE_RULES:
                ck = (cr.gene.upper(), cr.drug.lower(), tuple(cr.tiers), cr.recommendation_type.lower())
                if ck not in seen_db_keys:
                    parsed_rules.append(cr)
        result["pgx_rules"] = parsed_rules
    except Exception as exc:
        logger.debug("master_pgx_rules load skipped: %s", exc)

    try:
        if release_id is not None:
            pheno_rows = (
                await session.execute(
                    text(
                        "SELECT id, release_id, perpetrator_drug, target_enzyme, effect, "
                        "phenotype_shift, activity_score_adjustment, clinical_note, source "
                        "FROM master_phenoconversion_rules "
                        "WHERE release_id = :rid OR release_id IS NULL "
                        "ORDER BY id ASC"
                    ),
                    {"rid": release_id},
                )
            ).mappings().all()
        else:
            pheno_rows = (
                await session.execute(
                    text(
                        "SELECT id, release_id, perpetrator_drug, target_enzyme, effect, "
                        "phenotype_shift, activity_score_adjustment, clinical_note, source "
                        "FROM master_phenoconversion_rules ORDER BY id ASC"
                    )
                )
            ).mappings().all()

        result["phenoconversion_rules"] = resolve_phenoconversion_rules(pheno_rows)
    except Exception as exc:
        logger.debug("master_phenoconversion_rules load skipped: %s", exc)

    return result
