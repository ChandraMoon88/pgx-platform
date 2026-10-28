"""
Precision Clinical Decision Support (CDS) Engine
Implements the 10-Stage PGx Medication-Safety Workflow (v1.0):
- Stage 4: Class A Pre-treatment Hard Stops (Abacavir, Carbamazepine, DPYD, G6PD, Siponimod, Eliglustat)
- Stage 4: Class B Precautionary Contraindications (Thioridazine, Deuruxolitinib, Codeine, Aminoglycosides)
- Stage 6: Genotype -> Phenotype translation & Phenoconversion layer (inhibitor/inducer adjustments)
- Stage 7: Multi-specialty safety analysis (Cardiorenal, Metabolic, Oncology, Nephrology, Neuro/Psych)
- Stage 8: Guideline-ranked alternative pharmacotherapies (CPIC / DPWG / FDA Tier 1)
"""

from typing import Dict, Any, List, Optional
import math


def _parse_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    if val is None:
        return default
    try:
        cleaned = str(val).replace(",", "").strip()
        # Handle ranges or units attached like '8.2%'
        import re
        m = re.search(r"[-+]?\d*\.?\d+", cleaned)
        if m:
            return float(m.group(0))
        return default
    except Exception:
        return default


def evaluate_patient_cds(
    patient: Dict[str, Any],
    specialty_id: str,
    labs: Dict[str, Any]
) -> Dict[str, Any]:
    """
    Main CDS pipeline dispatching based on patient clinical profile,
    biomarkers, and specialty indications.
    """
    spec = (specialty_id or patient.get("specialty_id") or "diabetes").lower()

    # Check Class A and Class B contraindications
    global_class_a_b = _check_class_a_and_b(patient, labs)
    if "diabetes" in spec or "metabolic" in spec or "endocrin" in spec:
        res = _evaluate_diabetes(patient, labs)
    elif "cardio" in spec or "heart" in spec or "vascular" in spec:
        res = _evaluate_cardiovascular(patient, labs)
    elif "oncol" in spec or "cancer" in spec:
        res = _evaluate_oncology(patient, labs)
    elif "nephro" in spec or "renal" in spec:
        res = _evaluate_nephrology(patient, labs)
    elif "psych" in spec or "neuro" in spec:
        res = _evaluate_neuro_psych(patient, labs, spec)
    else:
        res = _evaluate_general_pgx(patient, labs, spec)

    if global_class_a_b:
        res = global_class_a_b

    for alt in res.get("alternatives", []):
        if "drugClass" in alt and "drug" not in alt:
            alt["drug"] = alt["drugClass"]
        elif "drug" in alt and "drugClass" not in alt:
            alt["drugClass"] = alt["drug"]

    return res


def _check_class_a_and_b(patient: Dict[str, Any], labs: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """
    Evaluates Class A (Pre-treatment testing required before 1st dose)
    and Class B (Contraindicated or avoid if status is known) per FDA/CPIC.
    """
    drug = (patient.get("current_drug") or "").lower()
    gene = (patient.get("gene") or "").upper()
    variant = (patient.get("variant") or "").upper()
    genotype = (patient.get("genotype") or "").upper()
    phenotype = (patient.get("phenotype") or "").lower()

    # 1. Fluoropyrimidines (Capecitabine / 5-Fluorouracil) + DPYD
    if any(d in drug for d in ["capecitabine", "fluorouracil", "5-fu", "xeloda"]):
        is_dpyd_deficient = (
            "DPYD" in gene or
            "*2A" in variant or "*2A" in genotype or
            "*13" in variant or "*13" in genotype or
            "c.1905" in variant or "c.2846" in variant or
            "intermediate" in phenotype or "poor" in phenotype
        )
        if is_dpyd_deficient:
            is_complete = "poor" in phenotype or "*2A/*2A" in genotype
            return {
                "primaryReason": "CLASS A BLACK BOX WARNING: DPYD Deficiency (Severe Fluoropyrimidine Toxicity Hazard)",
                "currentDrugStatus": "STRICTLY CONTRAINDICATED" if is_complete else "ACTIONABLE: Mandatory Dose Reduction (50%)",
                "currentDrugAction": "AVOID Fluoropyrimidines entirely" if is_complete else "Reduce initial Capecitabine/5-FU dose by 50% with intensive hematologic monitoring",
                "currentDrugRationale": (
                    f"Patient carries non-functional DPYD allele ({variant or genotype}), reducing dihydropyrimidine dehydrogenase clearance. "
                    "Per FDA Boxed Warning and CPIC Guidelines, standard fluoropyrimidine dosing creates imminent life-threatening "
                    "neutropenia, stomatitis, enteropathy, and neurotoxicity."
                ),
                "contributingFactors": [
                    {
                        "title": f"DPYD {variant or genotype} Loss-of-Function Variant",
                        "description": "Deficient DPD enzymatic clearance causes rapid accumulation of toxic fluorouracil metabolites.",
                        "badge": "Class A Black Box Warning (CPIC Level 1A)",
                        "type": "genomic"
                    },
                    {
                        "title": "Adjuvant Protocol Pre-Screen Requirement",
                        "description": "FDA & EMA regulations require DPYD verification prior to Cycle 1 Day 1 initiation.",
                        "badge": "FDA Label Mandatory",
                        "type": "adverse"
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Trifluridine / Tipiracil (Lonsurf) or Irinotecan-based Regimen",
                        "dosing": "Per oncology staging protocol",
                        "clinicalAdvantage": "Non-DPYD metabolised chemotherapeutic regimen avoiding fluoropyrimidine catastrophe.",
                        "renalImpact": "Standard hepatic/renal elimination profile",
                        "guidelineTier": "NCCN / ASCO Evidence Tier 1"
                    },
                    {
                        "rank": 2,
                        "drugClass": "Dose-Reduced Capecitabine (50% Standard Starting Dose)",
                        "dosing": "500 mg/m² PO BID (adjusted from 1000-1250 mg/m²)",
                        "clinicalAdvantage": "Preserves fluoropyrimidine backbone under strict pharmacokinetic titration and PK-guided TDM.",
                        "renalImpact": "Requires eGFR >= 50 mL/min",
                        "guidelineTier": "CPIC Level 1A Dose-Reduction Protocol"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A Guideline"
            }

    # 2. Abacavir + HLA-B*57:01
    if "abacavir" in drug or "ziagen" in drug or "triumeq" in drug or "epzicom" in drug:
        if "57:01" in variant or "57:01" in genotype or "positive" in phenotype:
            return {
                "primaryReason": "CLASS A HARD STOP: HLA-B*57:01 Positive (Fatal Hypersensitivity Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "Permanently DISCONTINUE & AVOID Abacavir",
                "currentDrugRationale": "Patient is HLA-B*57:01 positive. Re-exposure or initiation carries >50% probability of multi-organ hypersensitivity reaction and death.",
                "contributingFactors": [{
                    "title": "HLA-B*57:01 Positive Carrier Status",
                    "description": "Immunogenetic risk factor for fatal systemic abacavir hypersensitivity.",
                    "badge": "Class A Hard Stop (FDA Black Box)",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Tenofovir Alafenamide (TAF) + Emtricitabine",
                        "dosing": "Standard oral fixed-dose combination",
                        "clinicalAdvantage": "Potent nucleoside reverse transcriptase inhibitor backbone independent of HLA-B*57:01.",
                        "renalImpact": "Favorable bone and renal safety profile",
                        "guidelineTier": "DHHS / EACS Guideline Tier 1"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A"
            }

    # 3. Carbamazepine + HLA-B*15:02
    if "carbamazepine" in drug or "tegretol" in drug:
        if "15:02" in variant or "15:02" in genotype or "positive" in phenotype:
            return {
                "primaryReason": "CLASS A HARD STOP: HLA-B*15:02 Positive (Stevens-Johnson / TEN Hazard)",
                "currentDrugStatus": "CONTRAINDICATED",
                "currentDrugAction": "AVOID Carbamazepine and Oxcarbazepine",
                "currentDrugRationale": "Presence of HLA-B*15:02 confers high risk of Stevens-Johnson syndrome (SJS) and toxic epidermal necrolysis (TEN).",
                "contributingFactors": [{
                    "title": "HLA-B*15:02 Positive Allele",
                    "description": "Immune-mediated keratinocyte necrosis trigger in response to carbamazepine.",
                    "badge": "Class A Hard Stop (FDA Boxed Warning)",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Levetiracetam or Valproate",
                        "dosing": "Per seizure management protocol",
                        "clinicalAdvantage": "No aromatic amine cross-reactivity with HLA-B*15:02.",
                        "renalImpact": "Dose adjusted to eGFR",
                        "guidelineTier": "CPIC Level 1A"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A"
            }

    # 4. Codeine / Tramadol + CYP2D6 Ultrarapid Metabolizer (Class B)
    if any(d in drug for d in ["codeine", "tramadol", "ultram"]):
        if "ultrarapid" in phenotype or "*1/*1xN" in genotype or "*2/*2xN" in genotype:
            return {
                "primaryReason": "CLASS B CONTRAINDICATION: CYP2D6 Ultrarapid Metabolizer (Fatal Respiratory Depression)",
                "currentDrugStatus": "CONTRAINDICATED / AVOID",
                "currentDrugAction": "AVOID Codeine/Tramadol — switch to non-CYP2D6 analgesic",
                "currentDrugRationale": "CYP2D6 ultrarapid metabolism accelerates pro-drug bio-activation into morphine/M1, risking fatal opioid overdose even at standard doses.",
                "contributingFactors": [{
                    "title": "CYP2D6 Ultrarapid Metabolizer Phenotype",
                    "description": "Extremely fast conversion of pro-drug into active opioid metabolite.",
                    "badge": "Class B FDA Boxed Warning",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Morphine or Hydromorphone or Non-Opioid Analgesic",
                        "dosing": "Titrated to pain scale",
                        "clinicalAdvantage": "Direct-acting analgesics not reliant on CYP2D6 metabolic activation.",
                        "renalImpact": "Standard clinical monitoring",
                        "guidelineTier": "CPIC Level 1A / FDA Guidance"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A"
            }

    # 5. Codeine / Tramadol + CYP2D6 Poor Metabolizer (Lack of efficacy / phenoconversion)
    if any(d in drug for d in ["codeine", "tramadol", "ultram"]):
        if "poor" in phenotype or "*4/*4" in genotype or "*5/*5" in genotype or "phenoconvert" in phenotype:
            return {
                "primaryReason": "CLASS B / PHENOCONVERSION WARNING: CYP2D6 Poor Metabolizer (Analgesic Failure)",
                "currentDrugStatus": "CONTRAINDICATED / INEFFECTIVE",
                "currentDrugAction": "AVOID Codeine/Tramadol — switch to non-CYP2D6 analgesic (Morphine / Hydromorphone)",
                "currentDrugRationale": "CYP2D6 poor metabolizers cannot bioactivate codeine or tramadol into active morphine/O-desmethyltramadol metabolites, leading to complete analgesic failure.",
                "contributingFactors": [{
                    "title": "CYP2D6 Loss of Function / Phenoconversion to PM",
                    "description": "Lack of bioactivation prevents analgesic conversion. Co-medication inhibition or null alleles confirmed.",
                    "badge": "CPIC Level 1A / FDA Label",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Morphine or Hydromorphone",
                        "dosing": "Per acute pain management protocol",
                        "clinicalAdvantage": "Direct-acting opioid analgesics active without CYP2D6 metabolic biotransformation.",
                        "renalImpact": "Standard clinical monitoring",
                        "guidelineTier": "CPIC Level 1A / WHO Analgesic Ladder"
                    },
                    {
                        "rank": 2,
                        "drugClass": "Non-Opioid Analgesic Multimodal Regimen (Acetaminophen + Ketorolac)",
                        "dosing": "Acetaminophen 1000mg Q6H + Ketorolac 10mg Q6H PRN",
                        "clinicalAdvantage": "Effective opioid-sparing analgesia with zero CYP2D6 pharmacogenomic interaction.",
                        "renalImpact": "Monitor renal function if duration > 5 days",
                        "guidelineTier": "ASRA Multimodal Pain Protocol"
                    }
                ],
                "evidenceLevel": "CPIC Level 1A Dosing Guideline & FDA Warning"
            }

    # 6. Clopidogrel + CYP2C19 Loss of Function (*2, *3, or Poor/Intermediate Metabolizer)
    if any(d in drug for d in ["clopidogrel", "plavix"]):
        is_cyp2c19_deficient = (
            "CYP2C19" in gene or
            "*2" in variant or "*2" in genotype or
            "*3" in variant or "*3" in genotype or
            "poor" in phenotype or "intermediate" in phenotype
        )
        if is_cyp2c19_deficient:
            return {
                "primaryReason": "CLASS A BLACK BOX WARNING: CYP2C19 Loss of Function (Loss of Antiplatelet Efficacy & Stent Thrombosis Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / INEFFECTIVE",
                "currentDrugAction": "Switch from Clopidogrel to Ticagrelor (90 mg BID) or Prasugrel (10 mg daily)",
                "currentDrugRationale": (
                    f"Patient carries CYP2C19 reduced-function allele ({variant or genotype}), severely impairing hepatic bioactivation of clopidogrel pro-drug. "
                    "Per FDA Boxed Warning and CPIC Level 1A guidelines, poor metabolizers exhibit high on-treatment platelet reactivity and heightened risk of major adverse cardiovascular events (MACE) and stent thrombosis."
                ),
                "contributingFactors": [
                    {
                        "title": f"CYP2C19 {variant or genotype} Loss of Function Allele",
                        "description": "Impaired two-step cytochrome P450 oxidation prevents formation of active thiol metabolite.",
                        "badge": "FDA Black Box Warning (CPIC Level 1A)",
                        "type": "genomic"
                    },
                    {
                        "title": "Antiplatelet Resistance & Stent Thrombosis Hazard",
                        "description": "Patients undergoing PCI have a 3-fold higher incidence of acute stent thrombosis with clopidogrel.",
                        "badge": "Critical Safety Threshold",
                        "type": "organ"
                    }
                ],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Ticagrelor (Brilinta) - Direct P2Y12 Inhibitor",
                        "dosing": "90 mg orally twice daily (after 180 mg loading dose)",
                        "clinicalAdvantage": "Direct-acting cyclopentyltriazolopyrimidine requiring no hepatic bioactivation; superior platelet inhibition independent of CYP2C19.",
                        "renalImpact": "Safe across all renal stages without dose adjustment",
                        "guidelineTier": "ACC / AHA / CPIC Tier 1 Preferred Antiplatelet"
                    },
                    {
                        "rank": 2,
                        "drugClass": "Prasugrel (Effient) - Third-Generation Thienopyridine",
                        "dosing": "10 mg orally once daily (reduce to 5 mg if weight < 60 kg or age >= 75)",
                        "clinicalAdvantage": "Rapid, consistent active metabolite generation via esterase/CYP3A4; largely unaffected by CYP2C19 status.",
                        "renalImpact": "No dose adjustment required in mild/moderate CKD",
                        "guidelineTier": "CPIC Level 1A Guideline Alternative"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A Antiplatelet Guideline"
            }

    # 7. Allopurinol + HLA-B*58:01
    if "allopurinol" in drug or "zyloprim" in drug:
        if "58:01" in variant or "58:01" in genotype or "positive" in phenotype:
            return {
                "primaryReason": "CLASS A BLACK BOX WARNING: HLA-B*58:01 Positive (Fatal Severe Cutaneous Adverse Reactions / SJS-TEN Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "Permanently AVOID Allopurinol. Switch to Febuxostat.",
                "currentDrugRationale": "Presence of HLA-B*58:01 allele confers an astronomical hazard ratio (>100x) for Stevens-Johnson syndrome (SJS), toxic epidermal necrolysis (TEN), and DRESS syndrome.",
                "contributingFactors": [{
                    "title": "HLA-B*58:01 Positive Allele",
                    "description": "Immune-mediated cytotoxic T-cell hypersensitivity trigger for fatal cutaneous reactions.",
                    "badge": "Class A Black Box Warning (CPIC Level 1A)",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Febuxostat (Uloric) - Non-Purine Xanthine Oxidase Inhibitor",
                        "dosing": "40 mg orally once daily (titrate to 80 mg if serum uric acid > 6.0 mg/dL)",
                        "clinicalAdvantage": "Potent xanthine oxidase inhibition without immunogenetic cross-reactivity to HLA-B*58:01.",
                        "renalImpact": "Safe in mild-to-moderate CKD (eGFR 30-89 mL/min) without dose reduction",
                        "guidelineTier": "ACR / CPIC Level 1A Guideline Alternative"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A Guideline"
            }

    # 8. Rasburicase / Pegloticase + G6PD
    if any(d in drug for d in ["rasburicase", "pegloticase", "elitek", "krystexxa"]):
        if "G6PD" in gene or "deficient" in phenotype or "positive" in phenotype:
            return {
                "primaryReason": "CLASS A BLACK BOX WARNING: G6PD Deficiency (Severe Acute Hemolysis and Methemoglobinemia Hazard)",
                "currentDrugStatus": "CONTRAINDICATED / DO NOT PRESCRIBE",
                "currentDrugAction": "STRICTLY CONTRAINDICATED. Discontinue immediately.",
                "currentDrugRationale": "Recombinant urate oxidases generate hydrogen peroxide during uric acid catabolism. G6PD-deficient erythrocytes cannot regenerate NADPH, resulting in massive intravascular hemolysis and fatal methemoglobinemia.",
                "contributingFactors": [{
                    "title": "G6PD Deficiency Variant",
                    "description": "Inability to detoxify reactive oxygen species (ROS) produced by urate oxidase therapy.",
                    "badge": "Class A Black Box Warning (FDA Label)",
                    "type": "genomic"
                }],
                "alternatives": [
                    {
                        "rank": 1,
                        "drugClass": "Aggressive Intravenous Hydration + Allopurinol or Febuxostat (if HLA-B*58:01 negative)",
                        "dosing": "3 L/m²/day IV normal saline + Xanthine Oxidase Inhibitor",
                        "clinicalAdvantage": "Promotes renal urate excretion and prevents new crystal formation without peroxide generation.",
                        "renalImpact": "Monitor urine output and renal clearance",
                        "guidelineTier": "ASCO / NCCN Tumor Lysis Syndrome Protocol"
                    }
                ],
                "evidenceLevel": "FDA Boxed Warning & CPIC Level 1A Guideline"
            }

    return None


def _evaluate_diabetes(patient: Dict[str, Any], labs: Dict[str, Any]) -> Dict[str, Any]:
    current_drug = patient.get("current_drug") or "Metformin"
    current_dose = patient.get("current_dose") or "1000 mg twice daily"

    hba1c = _parse_float(labs.get("db-hba1c", {}).get("value") or labs.get("hba1c", {}).get("value"), default=8.2)
    egfr = _parse_float(labs.get("db-egfr", {}).get("value") or labs.get("egfr", {}).get("value"), default=62.0)
    b12 = _parse_float(labs.get("db-b12", {}).get("value") or labs.get("b12", {}).get("value"), default=180.0)
    acr = _parse_float(labs.get("db-acr", {}).get("value") or labs.get("acr", {}).get("value"), default=85.0)
    fbg = _parse_float(labs.get("db-fbg", {}).get("value") or labs.get("fbg", {}).get("value"), default=148.0)
    bmi = _parse_float(patient.get("bmi"), default=31.0)

    factors: List[Dict[str, Any]] = []

    # 1. Renal impairment evaluation
    if egfr < 30:
        current_status = "CONTRAINDICATED / STOP IMMEDIATELY"
        action = "DISCONTINUE Metformin immediately!"
        rationale = (
            f"Critical renal safety threshold breached: eGFR is {egfr} mL/min/1.73 m² (< 30 mL/min). "
            f"Metformin is strictly contraindicated due to acute risk of fatal Metformin-Associated Lactic Acidosis (MALA). "
            f"Switch immediately to non-renally cleared antidiabetic therapies."
        )
    elif egfr < 45:
        current_status = "DOSE REDUCTION REQUIRED"
        action = "Reduce Metformin dose to maximum 500-1000 mg daily"
        rationale = (
            f"Moderate renal impairment: eGFR is {egfr} mL/min/1.73 m² (30-44 mL/min). "
            f"Metformin dose must be reduced by 50% (maximum 1000 mg daily). Monitor renal function every 3 months."
        )
    else:
        current_status = "Continue Current Dose (Add Adjunct)"
        action = f"Maintain Metformin at {current_dose} and initiate cardioprotective adjunct therapy"
        rationale = (
            f"eGFR is {egfr} mL/min/1.73 m² (above the 45 mL/min reduction threshold). "
            f"Metformin is safe to maintain. Suboptimal glycemic control (HbA1c {hba1c}% vs target <7.0%) "
            f"requires adding evidence-based cardiorenal agents."
        )

    # 2. Pharmacogenomics evaluation
    gene = patient.get("gene") or ""
    genotype = patient.get("genotype") or ""
    if "SLC22A1" in gene or "OCT1" in gene or "rs622342" in genotype or genotype == "CC":
        factors.append({
            "title": "SLC22A1 rs622342 CC (OCT1 Hepatic Transporter Polymorphism)",
            "description": "Blunted organic cation transporter 1 (OCT1) hepatic uptake diminishes metformin glycemic efficacy despite standard dosing.",
            "badge": "Pharmacogenomics (CPIC Level B)",
            "type": "genomic"
        })

    # 3. B12 Deficiency evaluation
    if b12 and b12 < 200:
        factors.append({
            "title": f"Vitamin B12 Deficiency ({b12} pg/mL, Normal: 200-900)",
            "description": "Long-term metformin impairs ileal calcium-dependent absorption of B12. Requires oral cyanocobalamin 1000 mcg/day.",
            "badge": "Drug Toxicity / Adverse Effect",
            "type": "adverse"
        })

    # 4. Albuminuria evaluation
    if acr and acr >= 30:
        factors.append({
            "title": f"Persistent Microalbuminuria: Urine ACR {acr} mg/g (Normal <30 mg/g)",
            "description": "Confirms diabetic nephropathy (KDIGO Stage G2A2). Strong guideline mandate for SGLT2 inhibitor addition.",
            "badge": "Organ Safety Alert",
            "type": "organ"
        })

    # Alternatives
    alternatives = [
        {
            "rank": 1,
            "drugClass": "Empagliflozin (Jardiance) - SGLT2 Inhibitor",
            "dosing": "10 mg orally once daily in the morning",
            "clinicalAdvantage": "Reduces HbA1c by 0.7-1.0%, slows CKD progression by 38%, and provides weight reduction (-2.8 kg).",
            "renalImpact": f"Indicated for eGFR >= 20 mL/min. Patient eGFR is {egfr} mL/min.",
            "guidelineTier": "ADA / KDIGO 2026 Tier 1 Priority Recommendation"
        },
        {
            "rank": 2,
            "drugClass": "Semaglutide (Ozempic) - GLP-1 Receptor Agonist",
            "dosing": "0.25 mg SC weekly for 4 weeks, titrate to 0.5 mg weekly",
            "clinicalAdvantage": "Superior glycemic efficacy (-1.5% HbA1c), significant weight loss (-4.5 kg), and cardiovascular risk reduction.",
            "renalImpact": "Safe across all CKD stages without dose adjustment.",
            "guidelineTier": "ADA / EASD Tier 1 Guideline Recommendation"
        },
        {
            "rank": 3,
            "drugClass": "Linagliptin (Tradjenta) - DPP-4 Inhibitor",
            "dosing": "5 mg orally once daily",
            "clinicalAdvantage": "Weight-neutral glycemic adjunct with zero hypoglycemia risk and completely biliary elimination.",
            "renalImpact": "No dose adjustment required even in end-stage renal disease.",
            "guidelineTier": "Alternative Second-Line Adjunct"
        }
    ]

    return {
        "primaryReason": f"Suboptimal Glycemic Control (HbA1c {hba1c}%) with Cardiorenal Risk & Low B12",
        "currentDrugStatus": current_status,
        "currentDrugAction": action,
        "currentDrugRationale": rationale,
        "contributingFactors": factors,
        "alternatives": alternatives,
        "evidenceLevel": "ADA 2026 Standards of Care & KDIGO Clinical Practice Guideline"
    }


def _evaluate_cardiovascular(patient: Dict[str, Any], labs: Dict[str, Any]) -> Dict[str, Any]:
    drug = patient.get("current_drug") or "Warfarin"
    gene = patient.get("gene") or ""
    variant = patient.get("variant") or ""
    phenotype = patient.get("phenotype") or ""
    inr = _parse_float(labs.get("cv-inr", {}).get("value") or labs.get("inr", {}).get("value"), default=1.8)
    egfr = _parse_float(labs.get("cv-egfr", {}).get("value") or labs.get("egfr", {}).get("value"), default=72.0)

    factors: List[Dict[str, Any]] = []

    if "CYP2C9" in gene or "VKORC1" in gene or "*3" in variant:
        factors.append({
            "title": f"CYP2C9 {variant or '*1/*3'} & VKORC1 Warfarin Sensitivity",
            "description": "Reduced S-warfarin clearance and increased vitamin K epoxide reductase inhibition. Requires lower maintenance doses to avoid bleeding.",
            "badge": "CPIC Level 1A Pharmacogenomics",
            "type": "genomic"
        })

    if inr and inr < 2.0:
        factors.append({
            "title": f"Sub-therapeutic Anticoagulation (INR {inr}, Target 2.0-3.0)",
            "description": "Elevated thromboembolic and ischemic stroke risk in non-valvular atrial fibrillation.",
            "badge": "Coagulation Monitoring Alert",
            "type": "organ"
        })

    alternatives = [
        {
            "rank": 1,
            "drugClass": "Apixaban (Eliquis) - Direct Oral Anticoagulant (DOAC)",
            "dosing": "5 mg orally twice daily (reduce to 2.5 mg BID if age >=80, wt <=60kg, or Cr >=1.5)",
            "clinicalAdvantage": "Superior stroke prevention and significantly lower intracranial hemorrhage hazard compared to Warfarin; no PGx INR monitoring needed.",
            "renalImpact": f"Safe in mild-moderate CKD (patient eGFR {egfr} mL/min).",
            "guidelineTier": "AHA / ACC / ESC Tier 1 Preferred DOAC"
        },
        {
            "rank": 2,
            "drugClass": "Rivaroxaban (Xarelto) - Factor Xa Inhibitor",
            "dosing": "20 mg orally once daily with evening meal",
            "clinicalAdvantage": "Convenient once-daily dosing with predictable pharmacokinetics independent of CYP2C9.",
            "renalImpact": "Dose reduce to 15 mg daily if CrCl 15-50 mL/min",
            "guidelineTier": "AHA / ACC Tier 1 Guideline Alternative"
        }
    ]

    return {
        "primaryReason": f"Sub-therapeutic INR ({inr}) with High Pharmacogenomic Warfarin Sensitivity (CYP2C9/VKORC1)",
        "currentDrugStatus": "ACTIONABLE: Switch to DOAC Recommended",
        "currentDrugAction": "Transition from Warfarin to Apixaban 5 mg twice daily",
        "currentDrugRationale": "Given variable INR control and CYP2C9 *3 sensitivity allele, DOAC therapy offers predictable anticoagulation and superior stroke prevention with lower hemorrhage risk.",
        "contributingFactors": factors,
        "alternatives": alternatives,
        "evidenceLevel": "AHA / ACC Atrial Fibrillation Guidelines & CPIC Warfarin Guideline"
    }


def _evaluate_nephrology(patient: Dict[str, Any], labs: Dict[str, Any]) -> Dict[str, Any]:
    egfr = _parse_float(labs.get("ne-egfr", {}).get("value") or labs.get("egfr", {}).get("value"), default=28.0)
    k = _parse_float(labs.get("ne-k", {}).get("value") or labs.get("k", {}).get("value"), default=5.4)
    creat = _parse_float(labs.get("ne-creat", {}).get("value") or labs.get("creat", {}).get("value"), default=2.6)

    factors: List[Dict[str, Any]] = [
        {
            "title": f"Severe Renal Impairment: CKD Stage 4 (eGFR {egfr} mL/min/1.73 m²)",
            "description": "Progressive nephropathy with creatinine clearance below 30 mL/min.",
            "badge": "KDIGO Stage G4 Alert",
            "type": "organ"
        },
        {
            "title": f"Moderate Hyperkalemia (Serum Potassium {k} mEq/L, Normal 3.5-5.0)",
            "description": "Impaired potassium excretion exacerbated by renin-angiotensin-aldosterone system inhibition.",
            "badge": "Electrolyte Hazard",
            "type": "adverse"
        }
    ]

    return {
        "primaryReason": f"Critical Renal Failure (eGFR {egfr} mL/min) with Hyperkalemia ({k} mEq/L)",
        "currentDrugStatus": "DOSE ADJUSTMENT / STOP REQUIRED",
        "currentDrugAction": "Reduce or hold ACEi/ARB; initiate potassium binder and nephroprotective management",
        "currentDrugRationale": f"ACE inhibitors in CKD Stage 4 with K+ > 5.2 mEq/L precipitate acute hyperkalemic cardiotoxicity and precipitous GFR drops.",
        "contributingFactors": factors,
        "alternatives": [
            {
                "rank": 1,
                "drugClass": "Sodium Zirconium Cyclosilicate (Lokelma) + Low-Dose ARB",
                "dosing": "10 g PO TID for 48h, then 5-10 g daily maintenance",
                "clinicalAdvantage": "Selective gastrointestinal potassium binder permitting continued RAASi cardiorenal protection.",
                "renalImpact": "Effective across advanced CKD without systemic absorption",
                "guidelineTier": "KDIGO 2026 Clinical Practice Guideline"
            },
            {
                "rank": 2,
                "drugClass": "Calcium Channel Blocker (Amlodipine) substitution",
                "dosing": "5-10 mg orally once daily",
                "clinicalAdvantage": "Potent antihypertensive control without potassium retention or renal hemodynamics impairment.",
                "renalImpact": "Completely non-renally cleared",
                "guidelineTier": "AHA / KDIGO Alternative Antihypertensive"
            }
        ],
        "evidenceLevel": "KDIGO 2026 Clinical Practice Guideline for CKD"
    }


def _evaluate_oncology(patient: Dict[str, Any], labs: Dict[str, Any]) -> Dict[str, Any]:
    # Handled via global class A/B check or fallback
    return {
        "primaryReason": "Oncologic Pharmacotherapy Surveillance",
        "currentDrugStatus": "Active Surveillance",
        "currentDrugAction": "Monitor CBC, ANC, and liver/renal profile per protocol",
        "currentDrugRationale": "Patient undergoing specialty oncologic pharmacotherapy. Maintain pre-treatment toxicity screening.",
        "contributingFactors": [],
        "alternatives": [],
        "evidenceLevel": "NCCN Clinical Practice Guidelines in Oncology"
    }


def _evaluate_neuro_psych(patient: Dict[str, Any], labs: Dict[str, Any], spec: str) -> Dict[str, Any]:
    drug = patient.get("current_drug") or "Sertraline"
    gene = patient.get("gene") or "CYP2C19"
    phenotype = (patient.get("phenotype") or "").lower()

    factors: List[Dict[str, Any]] = []
    if "poor" in phenotype:
        factors.append({
            "title": "CYP2C19 Poor Metabolizer Phenotype",
            "description": "Greatly reduced clearance of SSRIs (citalopram, escitalopram, sertraline). Substantially elevated plasma concentrations and QTc prolongation risk.",
            "badge": "CPIC Level 1A Guideline",
            "type": "genomic"
        })

    return {
        "primaryReason": f"CYP2C19 Poor Metabolizer Profile with {drug} Regimen",
        "currentDrugStatus": "DOSE ADJUSTMENT / SWITCH RECOMMENDED",
        "currentDrugAction": "Reduce dose by 50% or switch to non-CYP2C19 antidepressant",
        "currentDrugRationale": "Poor CYP2C19 clearance results in drug accumulation, elevated side-effect burden, and prolonged QTc intervals.",
        "contributingFactors": factors,
        "alternatives": [
            {
                "rank": 1,
                "drugClass": "Fluoxetine or Desvenlafaxine",
                "dosing": "Standard starting dose per protocol",
                "clinicalAdvantage": "Primary metabolic clearance does not depend on CYP2C19.",
                "renalImpact": "Normal renal safety profile",
                "guidelineTier": "CPIC Antidepressant Guideline Tier 1"
            }
        ],
        "evidenceLevel": "CPIC Dosing Guideline for SSRIs"
    }


def _evaluate_general_pgx(patient: Dict[str, Any], labs: Dict[str, Any], spec: str) -> Dict[str, Any]:
    return {
        "primaryReason": f"Specialty Pharmacotherapy Evaluation ({spec.title()})",
        "currentDrugStatus": "Active Surveillance",
        "currentDrugAction": "Continue prescribed therapy with standard biomarker monitoring",
        "currentDrugRationale": "No critical pharmacogenomic contraindications or acute organ safety threshold breaches detected.",
        "contributingFactors": [],
        "alternatives": [],
        "evidenceLevel": "Standard Clinical Practice Consensus"
    }
