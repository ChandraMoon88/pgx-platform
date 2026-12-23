from __future__ import annotations

from typing import Iterable

PLATFORM_MODULES: tuple[dict, ...] = (
    {
        "key": "dashboard",
        "label": "Clinical Dashboard",
        "category": "Dashboard",
        "description": "Clinician overview, recent cases, quick metrics & activity feed",
        "path": "/dashboard",
        "defaultForNewUsers": True,
    },
    {
        "key": "demographics",
        "label": "Patient Demographics & Intake",
        "category": "Clinical Onboarding",
        "description": "Clinical demographics intake, baseline vitals, specialization & indications",
        "path": "/register",
        "defaultForNewUsers": True,
    },
    {
        "key": "gene_to_drug",
        "label": "Gene-to-Drug Profile Analyzer",
        "category": "Pharmacogenomics",
        "description": "Patient genotype/diplotype analyzer with metabolizer phenotypes & CPIC drug risk",
        "path": "/pgx-report",
        "defaultForNewUsers": True,
    },
    {
        "key": "drug_to_gene",
        "label": "Drug-to-Gene CDS Report",
        "category": "Pharmacogenomics",
        "description": "CPIC/DPWG drug-gene clinical guidelines, monographs, indications & levels",
        "path": "/drug-to-gene-report",
        "defaultForNewUsers": True,
    },
    {
        "key": "support",
        "label": "Compliance & Complaints Desk",
        "category": "Governance",
        "description": "Clinical compliance desk, regulatory reporting, complaints & audit communications",
        "path": "/support",
        "defaultForNewUsers": True,
    },
    {
        "key": "census",
        "label": "Patient Caseload Census",
        "category": "Clinical CDS",
        "description": "Active inpatient caseload, risk stratification & screening queue",
        "path": "/clinical-cds?stage=census",
        "defaultForNewUsers": False,
    },
    {
        "key": "clinical_cds",
        "label": "Clinical Decision Support",
        "category": "Clinical CDS",
        "description": "Flagship phenoconversion engine & CPIC drug-gene risk contraindications",
        "path": "/clinical-cds",
        "defaultForNewUsers": False,
    },
    {
        "key": "signoff",
        "label": "Review & Sign-Off",
        "category": "Governance",
        "description": "Multi-discipline clinical sign-off, checklist verification & qualified e-signature",
        "path": "/clinical-cds?page=signoff",
        "defaultForNewUsers": False,
    },
    {
        "key": "consult_note",
        "label": "Reports & Patient Outputs",
        "category": "Reporting",
        "description": "Patient PGx wallet passport card & clinical consult notes",
        "path": "/clinical-cds?page=reports",
        "defaultForNewUsers": False,
    },
    {
        "key": "prescription",
        "label": "Prescription Screening (OCR)",
        "category": "Medication Safety",
        "description": "Scan & parse prescription camera captures, drug catalog & dosage verification",
        "path": "/workspace?tab=meds",
        "defaultForNewUsers": False,
    },
    {
        "key": "ddi",
        "label": "Multi-Drug Interactions (DDI)",
        "category": "Medication Safety",
        "description": "CYP450 inhibitor/inducer competitive interaction analysis",
        "path": "/workspace?tab=interactions",
        "defaultForNewUsers": False,
    },
    {
        "key": "food_interactions",
        "label": "Food & Dietary Interactions",
        "category": "Medication Safety",
        "description": "Grapefruit, tyramine, dairy, and dietary kinetic warnings",
        "path": "/workspace?tab=food",
        "defaultForNewUsers": False,
    },
    {
        "key": "adr_checker",
        "label": "Adverse Reaction (ADR) Checker",
        "category": "Medication Safety",
        "description": "Post-marketing pharmacovigilance adverse reaction screening",
        "path": "/workspace?tab=adr",
        "defaultForNewUsers": False,
    },
    {
        "key": "translational_research",
        "label": "Drug Discovery & Translational Research",
        "category": "Drug Discovery & Translation",
        "description": "Candidate dossier, target validation, in vitro ADME, DDI/DGI, PK/PD, safety & research report",
        "path": "/translational-research",
        "defaultForNewUsers": False,
    },
)

VALID_MODULE_KEYS: frozenset[str] = frozenset(m["key"] for m in PLATFORM_MODULES)
DEFAULT_USER_MODULES: tuple[str, ...] = tuple(
    m["key"] for m in PLATFORM_MODULES if m["defaultForNewUsers"]
)

MODULE_KEY_ALIASES: dict[str, str] = {
    "workspace": "prescription",
    "drug-info": "prescription",
    "pgx-monographs": "drug_to_gene",
    "drug-to-gene": "drug_to_gene",
    "clinical-cds": "clinical_cds",
    "pgx-report": "gene_to_drug",
    "translational-research": "translational_research",
}


def normalize_module_keys(
    keys: Iterable[str],
    *,
    allow_all_sentinel: bool = False,
) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for raw in keys:
        if not isinstance(raw, str):
            raise ValueError("Module keys must be strings.")
        cleaned = raw.strip().lower()
        if cleaned == "all":
            if allow_all_sentinel:
                return ["all"]
            raise ValueError("The 'all' sentinel is reserved for administrators.")
        canonical = MODULE_KEY_ALIASES.get(cleaned, cleaned.replace("-", "_"))
        if canonical not in VALID_MODULE_KEYS:
            raise ValueError(f"Unknown platform module key: '{raw}'")
        if canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    return normalized
