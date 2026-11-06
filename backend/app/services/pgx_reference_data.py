
from dataclasses import dataclass
from typing import Optional



RECOMMENDATION_TYPES = [
    "Lack of Efficacy",
    "Lack of Safety",
    "Increased Dose",
    "Reduced Dose",
]

EVIDENCE_LEVELS = [
    "Actionable",
    "Level 1A",
    "Level 2A",
    "Level 3",
    "Informative",
]

FUNCTION_SCORE = {
    "no_function": 0.0,
    "decreased_function": 0.5,
    "normal_function": 1.0,
    "increased_function": 1.5,
}

FUNCTION_LABEL = {
    "no_function": "No Function",
    "decreased_function": "Decreased Function",
    "normal_function": "Normal Function",
    "increased_function": "Increased Function",
}


@dataclass(frozen=True)
class SnpDefinition:
    rsid: str
    gene: str
    star_allele: str
    hgvs: str
    chrom: str
    ref_allele: str
    alt_allele: str
    alt_function: str
    ref_function: str = "normal_function"
    ref_star: str = "*1"
    grch37_pos: Optional[int] = None
    grch38_pos: Optional[int] = None
    notes: str = ""


@dataclass(frozen=True)
class GeneMeta:
    gene: str
    display_name: str
    phenotype_system: str
    default_star: str
    chrom: str
    drugs: tuple


@dataclass(frozen=True)
class DrugRecommendation:
    gene: str
    tiers: tuple
    drug: str
    evidence_level: str
    recommendation_type: str
    summary: str
    source: str = "CPIC"
    requires_variant: bool = False



GENE_META = {
    "CYP2C19": GeneMeta(
        "CYP2C19", "CYP2C19", "metabolizer", "*1", "10",
        ("Clopidogrel", "Citalopram", "Escitalopram", "Sertraline", "Voriconazole",
         "Lansoprazole", "Omeprazole", "Pantoprazole", "Rabeprazole", "Dexlansoprazole", "Esomeprazole"),
    ),
    "CYP2D6": GeneMeta(
        "CYP2D6", "CYP2D6", "metabolizer", "*1", "22",
        ("Codeine", "Tramadol", "Tamoxifen", "Amitriptyline", "Nortriptyline",
         "Ondansetron", "Aripiprazole", "Clozapine", "Olanzapine", "Morphine",
         "Carvedilol", "Atomoxetine", "Fluoxetine", "Paroxetine", "Metoprolol",
         "Propafenone", "Flecainide", "Oxycodone", "Dihydrocodeine", "Risperidone",
         "Haloperidol", "Perphenazine", "Thioridazine", "Pimozide", "Brexpiprazole",
         "Iloperidone", "Clomipramine", "Desipramine", "Doxepin", "Imipramine",
         "Protriptyline", "Trimipramine"),
    ),
    "CYP2C9": GeneMeta(
        "CYP2C9", "CYP2C9", "metabolizer", "*1", "10",
        ("Warfarin", "Acenocoumarol", "Phenytoin", "Celecoxib", "Flurbiprofen",
         "Ketoprofen", "Ketorolac", "Ibuprofen", "Meloxicam", "Piroxicam", "Diclofenac",
         "Glimepiride", "Glipizide", "Glyburide"),
    ),
    "VKORC1": GeneMeta(
        "VKORC1", "VKORC1", "sensitivity", "GG", "16",
        ("Warfarin", "Acenocoumarol"),
    ),
    "CYP3A5": GeneMeta(
        "CYP3A5", "CYP3A5", "expresser", "*1", "7",
        ("Tacrolimus",),
    ),
    "DPYD": GeneMeta(
        "DPYD", "DPYD", "metabolizer", "*1", "1",
        ("Fluorouracil", "Capecitabine"),
    ),
    "TPMT": GeneMeta(
        "TPMT", "TPMT", "metabolizer", "*1", "6",
        ("Azathioprine", "Mercaptopurine", "Thioguanine"),
    ),
    "UGT1A1": GeneMeta(
        "UGT1A1", "UGT1A1", "metabolizer", "*1", "2",
        ("Irinotecan", "Atazanavir"),
    ),
    "SLCO1B1": GeneMeta(
        "SLCO1B1", "SLCO1B1", "function", "*1", "12",
        ("Simvastatin", "Atorvastatin", "Rosuvastatin", "Repaglinide", "Methotrexate",
         "Pitavastatin", "Fluvastatin", "Lovastatin", "Pravastatin"),
    ),
    "NAT2": GeneMeta(
        "NAT2", "NAT2", "acetylator", "*4", "8",
        ("Isoniazid", "Ethambutol", "Rifampin"),
    ),
    "CYP2B6": GeneMeta(
        "CYP2B6", "CYP2B6", "metabolizer", "*1", "19",
        ("Efavirenz", "Bupropion"),
    ),
}



_SNPS = [
    SnpDefinition("rs4244285", "CYP2C19", "*2", "c.681G>A", "10", "G", "A",
                  "no_function", grch37_pos=94781859, grch38_pos=96541616),
    SnpDefinition("rs4986893", "CYP2C19", "*3", "c.636G>A", "10", "G", "A",
                  "no_function", grch37_pos=94780653, grch38_pos=96540410),
    SnpDefinition("rs28399504", "CYP2C19", "*4", "c.1A>G", "10", "A", "G",
                  "no_function"),
    SnpDefinition("rs56337013", "CYP2C19", "*5", "c.1297C>T", "10", "C", "T",
                  "no_function"),
    SnpDefinition("rs72552267", "CYP2C19", "*6", "c.395G>A", "10", "G", "A",
                  "no_function"),
    SnpDefinition("rs72558186", "CYP2C19", "*7", "c.680-2A>G", "10", "A", "G",
                  "no_function"),
    SnpDefinition("rs41291556", "CYP2C19", "*8", "c.358T>C", "10", "T", "C",
                  "no_function"),
    SnpDefinition("rs12248560", "CYP2C19", "*17", "c.-806C>T", "10", "C", "T",
                  "increased_function", grch37_pos=94761900, grch38_pos=96521657,
                  notes="Matches product spec's own Format-2 worked example (chr10-96521657)."),

    SnpDefinition("rs3892097", "CYP2D6", "*4", "c.506-1G>A", "22", "G", "A",
                  "no_function", grch37_pos=42128945, grch38_pos=42524947),
    SnpDefinition("rs5030655", "CYP2D6", "*6", "c.454delT", "22", "T", "-",
                  "no_function",
                  notes="Single-nucleotide deletion; some raw files encode this as an indel/no-call rather than a simple 2-letter genotype."),
    SnpDefinition("rs5030867", "CYP2D6", "*10", "c.886C>T", "22", "C", "T",
                  "decreased_function",
                  notes="Included per product spec's *10 labeling."),
    SnpDefinition("rs1065852", "CYP2D6", "*10", "c.100C>T", "22", "C", "T",
                  "decreased_function", grch37_pos=42130692, grch38_pos=42526694,
                  notes="Primary CYP2D6*10 defining SNP."),
    SnpDefinition("rs28371706", "CYP2D6", "*17", "c.1023C>T", "22", "C", "T",
                  "decreased_function", grch37_pos=42129770, grch38_pos=42525772),
    SnpDefinition("rs16947", "CYP2D6", "*41", "c.2850C>T", "22", "C", "T",
                  "decreased_function", grch37_pos=42127941, grch38_pos=42523943,
                  notes="Labeled *41 per product spec. In real PharmVar nomenclature rs16947 is a common "
                        "background marker shared by several decreased-function haplotypes (*2/*17/*41); "
                        "the true *41-defining SNP rs28371725 is included separately below for accuracy."),
    SnpDefinition("rs28371725", "CYP2D6", "*41", "c.2988G>A", "22", "G", "A",
                  "decreased_function",
                  notes="True PharmVar-defined CYP2D6*41 marker, added alongside rs16947 for accuracy."),
    SnpDefinition("rs1135840", "CYP2D6", "*2/mod", "c.1661G>C", "22", "G", "C",
                  "decreased_function",
                  notes="Common modifier SNP found on several decreased-function backgrounds (*2/*10/*17/*41). "
                        "Tracked per product spec; treated as a weak decreased-function contributor."),
    SnpDefinition("rs1135824", "CYP2D6", "variant", "-", "22", "C", "T",
                  "normal_function",
                  notes="Included per product spec's SNP list. Clinical significance in isolation is not "
                        "well established, so it is tracked/reported but does not shift the activity score."),

    SnpDefinition("rs1799853", "CYP2C9", "*2", "c.430C>T", "10", "C", "T",
                  "decreased_function", grch37_pos=96702047, grch38_pos=94952737),
    SnpDefinition("rs1057910", "CYP2C9", "*3", "c.1075A>C", "10", "A", "C",
                  "no_function", grch37_pos=96741053, grch38_pos=94992743),
    SnpDefinition("rs28371686", "CYP2C9", "*5", "c.1080C>G", "10", "C", "G",
                  "no_function"),
    SnpDefinition("rs9332131", "CYP2C9", "*6", "c.818delA", "10", "A", "-",
                  "no_function"),

    SnpDefinition("rs9923231", "VKORC1", "A", "-1639G>A", "16", "G", "A",
                  "increased_function", grch37_pos=31009727, grch38_pos=31018673,
                  notes="G=normal warfarin sensitivity (ref); A=increased sensitivity (needs a lower dose). "
                        "'increased_function' here is a bookkeeping label only - see pgx_engine_service.py "
                        "for the dedicated warfarin-sensitivity phenotype logic."),

    SnpDefinition("rs776746", "CYP3A5", "*3", "c.219-237A>G", "7", "C", "T",
                  "normal_function", ref_function="no_function", ref_star="*3",
                  grch37_pos=99270539, grch38_pos=99672916,
                  notes="GRCh37: ref(C)=*3 no-function, alt(T)=*1 normal-function (reference genome carries "
                        "the non-functional allele on this build). GRCh38 REVERSES this: ref(T)=*1, alt(C)=*3. "
                        "Source: AMP/CPIC/CAP/DPWG/ESPT/PharmGKB joint consensus, J Mol Diagn 2023."),

    SnpDefinition("rs3918290", "DPYD", "*2A", "c.1905+1G>A", "1", "G", "A",
                  "no_function", grch37_pos=97915614, grch38_pos=97450057),
    SnpDefinition("rs55886062", "DPYD", "*13", "c.1679T>G", "1", "T", "G",
                  "no_function"),
    SnpDefinition("rs67376798", "DPYD", "D949V", "c.2846A>T", "1", "A", "T",
                  "decreased_function", grch37_pos=97981343, grch38_pos=97515786),
    SnpDefinition("rs75017182", "DPYD", "HapB3", "c.1129-5923C>G", "1", "C", "G",
                  "decreased_function"),

    SnpDefinition("rs1800462", "TPMT", "*2", "c.238G>C", "6", "G", "C",
                  "no_function", grch37_pos=18130918, grch38_pos=18130687),
    SnpDefinition("rs1800460", "TPMT", "*3B", "c.460G>A", "6", "G", "A",
                  "no_function", grch37_pos=18139228, grch38_pos=18138997),
    SnpDefinition("rs1142345", "TPMT", "*3C", "c.719A>G", "6", "A", "G",
                  "no_function", grch37_pos=18143955, grch38_pos=18143724),

    SnpDefinition("rs8175347", "UGT1A1", "*28/*37", "TA-repeat promoter", "2", "6", "7",
                  "decreased_function",
                  notes="TA-repeat length polymorphism (TA6=ref/*1, TA7=*28), not a simple biallelic SNP. "
                        "ref_allele/alt_allele above represent repeat count as a pragmatic stand-in; real "
                        "raw-file encodings vary by provider, so detection of this marker is best-effort."),
    SnpDefinition("rs4148323", "UGT1A1", "*6", "c.211G>A", "2", "G", "A",
                  "decreased_function", grch37_pos=234669144, grch38_pos=233810424,
                  notes="Predominantly relevant in East Asian populations."),

    SnpDefinition("rs4149056", "SLCO1B1", "*5", "c.521T>C", "12", "T", "C",
                  "decreased_function", grch37_pos=21331549, grch38_pos=21178615),

    SnpDefinition("rs1801280", "NAT2", "*5", "c.341T>C", "8", "T", "C",
                  "decreased_function", ref_star="*4"),
    SnpDefinition("rs1799930", "NAT2", "*6", "c.590G>A", "8", "G", "A",
                  "decreased_function", ref_star="*4"),
    SnpDefinition("rs1799931", "NAT2", "*7", "c.857G>A", "8", "G", "A",
                  "decreased_function", ref_star="*4"),
    SnpDefinition("rs1801279", "NAT2", "*14", "c.191G>A", "8", "G", "A",
                  "decreased_function", ref_star="*4"),
    SnpDefinition("rs1041983", "NAT2", "tag", "c.282C>T", "8", "C", "T",
                  "normal_function", ref_star="*4",
                  notes="Common synonymous tag SNP used alongside the others to define full NAT2 haplotypes; "
                        "tracked per product spec but not itself scored as reducing function."),

    SnpDefinition("rs3745274", "CYP2B6", "*6", "c.516G>T", "19", "G", "T",
                  "decreased_function", grch37_pos=41512841, grch38_pos=41003934),
]

SNP_PANEL: dict[str, SnpDefinition] = {s.rsid.lower(): s for s in _SNPS}

POSITION_INDEX: dict[tuple, str] = {}
for _s in _SNPS:
    if _s.grch37_pos:
        POSITION_INDEX[("37", str(_s.chrom), int(_s.grch37_pos))] = _s.rsid.lower()
    if _s.grch38_pos:
        POSITION_INDEX[("38", str(_s.chrom), int(_s.grch38_pos))] = _s.rsid.lower()


def snps_for_gene(gene: str):
    return [s for s in _SNPS if s.gene == gene]



def tier_from_score(score: float) -> int:
    if score <= 0:
        return 0
    if score <= 1.0:
        return 1
    if score <= 2.0:
        return 2
    if score < 3.0:
        return 3
    return 4


_METABOLIZER_LABELS = {
    0: "Poor Metabolizer",
    1: "Intermediate Metabolizer",
    2: "Normal Metabolizer",
    3: "Rapid Metabolizer",
    4: "Ultrarapid Metabolizer",
}

_FUNCTION_LABELS = {
    0: "Poor Function",
    1: "Decreased Function",
    2: "Normal Function",
    3: "Increased Function",
    4: "Increased Function",
}


def phenotype_label(gene: str, tier: int) -> str:
    system = GENE_META[gene].phenotype_system
    if system == "function":
        return _FUNCTION_LABELS[tier]
    return _METABOLIZER_LABELS[tier]



GUIDELINE_RULES = [
    DrugRecommendation("CYP2C19", (0, 1), "Clopidogrel", "Actionable", "Lack of Efficacy",
                        "Reduced conversion to the active metabolite lowers antiplatelet effect; "
                        "CPIC recommends an alternative agent (e.g. prasugrel, ticagrelor) if no contraindication."),
    DrugRecommendation("CYP2C19", (0,), "Citalopram", "Actionable", "Lack of Safety",
                        "Higher exposure increases QT-prolongation risk at standard doses."),
    DrugRecommendation("CYP2C19", (0,), "Citalopram", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction or an alternative not predominantly "
                        "metabolized by CYP2C19."),
    DrugRecommendation("CYP2C19", (0,), "Escitalopram", "Actionable", "Lack of Safety",
                        "Higher exposure increases QT-prolongation risk at standard doses."),
    DrugRecommendation("CYP2C19", (0,), "Escitalopram", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction or an alternative agent."),
    DrugRecommendation("CYP2C19", (3, 4), "Citalopram", "Actionable", "Lack of Efficacy",
                        "Faster clearance may lead to subtherapeutic levels; consider an alternative or monitor closely."),
    DrugRecommendation("CYP2C19", (0,), "Sertraline", "Actionable", "Reduced Dose",
                        "Consider a lower starting dose; monitor for tolerability."),
    DrugRecommendation("CYP2C19", (0,), "Voriconazole", "Actionable", "Reduced Dose",
                        "Higher trough levels increase hepatotoxicity/QT risk; CPIC recommends selecting an "
                        "alternative agent or therapeutic drug monitoring."),
    DrugRecommendation("CYP2C19", (3, 4), "Voriconazole", "Actionable", "Lack of Efficacy",
                        "Subtherapeutic levels are common; CPIC recommends an alternative antifungal with "
                        "therapeutic drug monitoring."),
    DrugRecommendation("CYP2C19", (3, 4), "Omeprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; CPIC suggests an increased "
                        "starting dose with monitoring, or an alternative agent."),
    DrugRecommendation("CYP2C19", (3, 4), "Lansoprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; consider an increased dose."),
    DrugRecommendation("CYP2C19", (3, 4), "Pantoprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; consider an increased dose."),
    DrugRecommendation("CYP2C19", (3, 4), "Rabeprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; consider an increased dose."),
    DrugRecommendation("CYP2C19", (3, 4), "Dexlansoprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; consider an increased dose."),
    DrugRecommendation("CYP2C19", (3, 4), "Esomeprazole", "Actionable", "Increased Dose",
                        "Faster clearance can reduce acid-suppression efficacy; consider an increased dose."),

    DrugRecommendation("CYP2D6", (0,), "Codeine", "Actionable", "Lack of Efficacy",
                        "Cannot convert codeine to morphine; CPIC recommends an alternative analgesic not "
                        "reliant on CYP2D6 activation."),
    DrugRecommendation("CYP2D6", (4,), "Codeine", "Actionable", "Lack of Safety",
                        "Excess morphine formation raises the risk of serious/fatal respiratory depression; "
                        "CPIC recommends avoiding codeine."),
    DrugRecommendation("CYP2D6", (0,), "Tramadol", "Actionable", "Lack of Efficacy",
                        "Reduced formation of the active O-desmethyl metabolite lowers analgesic effect."),
    DrugRecommendation("CYP2D6", (4,), "Tramadol", "Actionable", "Lack of Safety",
                        "Excess active metabolite raises toxicity/respiratory-depression risk; CPIC recommends "
                        "an alternative analgesic."),
    DrugRecommendation("CYP2D6", (0, 1), "Tamoxifen", "Actionable", "Lack of Efficacy",
                        "Reduced endoxifen formation is associated with a higher risk of recurrence; CPIC "
                        "recommends an alternative or an aromatase inhibitor where appropriate."),
    DrugRecommendation("CYP2D6", (0,), "Amitriptyline", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Amitriptyline", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring, or an alternative."),
    DrugRecommendation("CYP2D6", (0,), "Nortriptyline", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Nortriptyline", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (4,), "Amitriptyline", "Actionable", "Lack of Efficacy",
                        "Faster clearance may cause subtherapeutic levels; consider an alternative with TDM."),
    DrugRecommendation("CYP2D6", (4,), "Ondansetron", "Actionable", "Lack of Efficacy",
                        "Faster clearance reduces antiemetic effect; CPIC recommends an alternative antiemetic."),
    DrugRecommendation("CYP2D6", (0,), "Aripiprazole", "Actionable", "Reduced Dose",
                        "CPIC recommends reducing the dose (e.g. to ~50%) and monitoring for side effects."),
    DrugRecommendation("CYP2D6", (0,), "Clozapine", "Level 3", "Reduced Dose",
                        "Higher exposure may increase side-effect burden; consider closer monitoring.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2D6", (0,), "Olanzapine", "Level 3", "Reduced Dose",
                        "Higher exposure may increase side-effect burden; consider closer monitoring.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2D6", (0,), "Morphine", "Level 3", "Lack of Safety",
                        "CYP2D6 plays a minor role in morphine disposition; evidence is weaker than for "
                        "codeine/tramadol but altered opioid response has been reported.", source="PharmGKB"),
    DrugRecommendation("CYP2D6", (0,), "Carvedilol", "Level 3", "Reduced Dose",
                        "CYP2D6 poor metabolizers have higher carvedilol exposure and greater beta-blockade; "
                        "evidence is PharmGKB/literature-based rather than a formal CPIC guideline.",
                        source="PharmGKB"),

    DrugRecommendation("CYP2D6", (0,), "Atomoxetine", "Actionable", "Lack of Safety",
                        "Substantially higher plasma exposure raises the risk of dose-dependent side effects "
                        "(appetite suppression, cardiovascular effects)."),
    DrugRecommendation("CYP2D6", (0,), "Atomoxetine", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose with slower titration, guided by response/tolerability."),

    DrugRecommendation("CYP2D6", (0,), "Fluoxetine", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose or an alternative not predominantly metabolized by CYP2D6."),
    DrugRecommendation("CYP2D6", (0,), "Paroxetine", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic and CNS side-effect risk."),
    DrugRecommendation("CYP2D6", (0,), "Paroxetine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction or an alternative agent."),

    DrugRecommendation("CYP2D6", (0,), "Metoprolol", "Level 1A", "Lack of Safety",
                        "Higher exposure increases beta-blockade (bradycardia, hypotension) risk.", source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Metoprolol", "Level 1A", "Reduced Dose",
                        "DPWG recommends starting at a lower dose and titrating to response/tolerability.",
                        source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Propafenone", "Level 1A", "Lack of Safety",
                        "Higher exposure raises the risk of pronounced beta-blockade and proarrhythmic effects.",
                        source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Propafenone", "Level 1A", "Reduced Dose",
                        "DPWG recommends a lower dose with ECG monitoring.", source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Flecainide", "Level 1A", "Lack of Safety",
                        "Higher exposure raises proarrhythmic risk; flecainide already carries a narrow "
                        "therapeutic window.", source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Flecainide", "Level 1A", "Reduced Dose",
                        "DPWG recommends a lower dose with ECG/level monitoring.", source="DPWG"),

    DrugRecommendation("CYP2D6", (0,), "Oxycodone", "Level 3", "Lack of Efficacy",
                        "Reduced conversion to the active metabolite oxymorphone may modestly lower analgesic "
                        "effect; oxycodone's parent compound retains activity, so evidence is weaker than for codeine.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2D6", (0,), "Dihydrocodeine", "Level 3", "Lack of Efficacy",
                        "Reduced conversion to the active metabolite may lower analgesic effect.", source="PharmGKB"),

    DrugRecommendation("CYP2D6", (0,), "Risperidone", "Level 1A", "Reduced Dose",
                        "Higher combined active-moiety exposure raises extrapyramidal side-effect risk; DPWG "
                        "recommends a lower dose.", source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Haloperidol", "Level 1A", "Reduced Dose",
                        "Higher exposure raises extrapyramidal side-effect risk; DPWG recommends a lower dose "
                        "or increased monitoring.", source="DPWG"),
    DrugRecommendation("CYP2D6", (0,), "Perphenazine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with monitoring, or an alternative."),
    DrugRecommendation("CYP2D6", (0,), "Thioridazine", "Actionable", "Lack of Safety",
                        "Thioridazine already carries a dose-dependent QT-prolongation warning; higher exposure "
                        "compounds that risk."),
    DrugRecommendation("CYP2D6", (0,), "Thioridazine", "Actionable", "Reduced Dose",
                        "FDA labeling and CPIC support a reduced dose or an alternative agent for poor metabolizers."),
    DrugRecommendation("CYP2D6", (0,), "Pimozide", "Actionable", "Lack of Safety",
                        "Higher exposure raises QT-prolongation risk; the FDA label specifically addresses "
                        "CYP2D6 poor-metabolizer status for this drug."),
    DrugRecommendation("CYP2D6", (0,), "Pimozide", "Actionable", "Reduced Dose",
                        "The FDA label caps the maximum dose for CYP2D6 poor metabolizers."),
    DrugRecommendation("CYP2D6", (0,), "Brexpiprazole", "Actionable", "Reduced Dose",
                        "The FDA label recommends a reduced maximum dose for CYP2D6 poor metabolizers."),
    DrugRecommendation("CYP2D6", (0,), "Iloperidone", "Actionable", "Reduced Dose",
                        "The FDA label recommends a reduced target dose for CYP2D6 poor metabolizers."),

    DrugRecommendation("CYP2D6", (0,), "Clomipramine", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Clomipramine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (0,), "Desipramine", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Desipramine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (0,), "Doxepin", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Doxepin", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (0,), "Imipramine", "Actionable", "Lack of Safety",
                        "Higher exposure raises anticholinergic/cardiac toxicity risk."),
    DrugRecommendation("CYP2D6", (0,), "Imipramine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (0,), "Protriptyline", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),
    DrugRecommendation("CYP2D6", (0,), "Trimipramine", "Actionable", "Reduced Dose",
                        "CPIC recommends a 50% starting-dose reduction with therapeutic drug monitoring."),

    DrugRecommendation("CYP2C9", (0, 1), "Phenytoin", "Actionable", "Lack of Safety",
                        "Reduced clearance raises the risk of dose-dependent CNS toxicity (ataxia, nystagmus)."),
    DrugRecommendation("CYP2C9", (0, 1), "Phenytoin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower maintenance dose with therapeutic drug monitoring."),
    DrugRecommendation("CYP2C9", (0,), "Celecoxib", "Actionable", "Reduced Dose",
                        "CPIC recommends starting at the lowest labeled dose and titrating cautiously."),
    DrugRecommendation("CYP2C9", (0,), "Flurbiprofen", "Level 3", "Reduced Dose",
                        "Reduced clearance may raise GI/renal toxicity risk with prolonged exposure.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2C9", (0,), "Ketoprofen", "Level 3", "Lack of Safety",
                        "Reduced clearance may prolong exposure and raise GI toxicity risk.", source="PharmGKB"),
    DrugRecommendation("CYP2C9", (0,), "Ketorolac", "Level 3", "Lack of Safety",
                        "Reduced clearance may prolong exposure and raise GI/renal toxicity risk.",
                        source="PharmGKB"),

    DrugRecommendation("CYP2C9", (0,), "Ibuprofen", "Level 3", "Reduced Dose",
                        "Reduced clearance may raise GI/renal toxicity risk with prolonged exposure.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2C9", (0,), "Meloxicam", "Level 3", "Reduced Dose",
                        "Reduced clearance may raise GI/renal toxicity risk with prolonged exposure.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2C9", (0,), "Piroxicam", "Level 3", "Reduced Dose",
                        "Reduced clearance may raise GI toxicity risk, notable given piroxicam's already long half-life.",
                        source="PharmGKB"),
    DrugRecommendation("CYP2C9", (0,), "Diclofenac", "Level 3", "Reduced Dose",
                        "Reduced clearance may raise GI/hepatic toxicity risk with prolonged exposure.",
                        source="PharmGKB"),

    DrugRecommendation("CYP2C9", (0, 1), "Glimepiride", "Level 2A", "Lack of Safety",
                        "Reduced clearance raises hypoglycemia risk.", source="DPWG"),
    DrugRecommendation("CYP2C9", (0, 1), "Glimepiride", "Level 2A", "Reduced Dose",
                        "DPWG recommends a lower starting dose with glucose monitoring.", source="DPWG"),
    DrugRecommendation("CYP2C9", (0, 1), "Glipizide", "Level 2A", "Lack of Safety",
                        "Reduced clearance raises hypoglycemia risk.", source="DPWG"),
    DrugRecommendation("CYP2C9", (0, 1), "Glipizide", "Level 2A", "Reduced Dose",
                        "DPWG recommends a lower starting dose with glucose monitoring.", source="DPWG"),
    DrugRecommendation("CYP2C9", (0, 1), "Glyburide", "Level 2A", "Lack of Safety",
                        "Reduced clearance raises hypoglycemia risk.", source="DPWG"),
    DrugRecommendation("CYP2C9", (0, 1), "Glyburide", "Level 2A", "Reduced Dose",
                        "DPWG recommends a lower starting dose with glucose monitoring.", source="DPWG"),

    DrugRecommendation("CYP3A5", (2, 3, 4), "Tacrolimus", "Actionable", "Increased Dose",
                        "CYP3A5 expressers clear tacrolimus faster and need a higher starting dose "
                        "(commonly ~1.5-2x) to reach target trough levels; CPIC guideline applies."),
    DrugRecommendation("CYP3A5", (0,), "Tacrolimus", "Informative", "Reduced Dose",
                        "Non-expressers (the more common phenotype in many populations) typically reach "
                        "target levels on standard/lower doses; shown for completeness, not a deviation from "
                        "typical starting doses."),

    DrugRecommendation("DPYD", (0,), "Fluorouracil", "Actionable", "Lack of Safety",
                        "Complete DPD deficiency carries a high risk of severe, potentially fatal toxicity."),
    DrugRecommendation("DPYD", (0,), "Fluorouracil", "Actionable", "Reduced Dose",
                        "CPIC recommends avoiding fluoropyrimidines or using a drastically reduced dose (e.g. "
                        "~50% or less) with early toxicity monitoring, guided by an oncologist."),
    DrugRecommendation("DPYD", (1,), "Fluorouracil", "Actionable", "Reduced Dose",
                        "CPIC recommends a starting-dose reduction (commonly 25-50%) with early toxicity monitoring."),
    DrugRecommendation("DPYD", (0,), "Capecitabine", "Actionable", "Lack of Safety",
                        "Complete DPD deficiency carries a high risk of severe, potentially fatal toxicity."),
    DrugRecommendation("DPYD", (0,), "Capecitabine", "Actionable", "Reduced Dose",
                        "CPIC recommends avoiding fluoropyrimidines or using a drastically reduced dose with "
                        "early toxicity monitoring, guided by an oncologist."),
    DrugRecommendation("DPYD", (1,), "Capecitabine", "Actionable", "Reduced Dose",
                        "CPIC recommends a starting-dose reduction (commonly 25-50%) with early toxicity monitoring."),

    DrugRecommendation("TPMT", (0,), "Azathioprine", "Actionable", "Lack of Safety",
                        "High risk of severe, life-threatening myelosuppression at standard doses."),
    DrugRecommendation("TPMT", (0,), "Azathioprine", "Actionable", "Reduced Dose",
                        "CPIC recommends drastically reducing the dose (~90%) or using a non-thiopurine alternative."),
    DrugRecommendation("TPMT", (1,), "Azathioprine", "Actionable", "Reduced Dose",
                        "CPIC recommends starting with a reduced dose (~30-70%) and titrating based on toxicity/response."),
    DrugRecommendation("TPMT", (0,), "Mercaptopurine", "Actionable", "Lack of Safety",
                        "High risk of severe, life-threatening myelosuppression at standard doses."),
    DrugRecommendation("TPMT", (0,), "Mercaptopurine", "Actionable", "Reduced Dose",
                        "CPIC recommends drastically reducing the dose (~90%) or using an alternative."),
    DrugRecommendation("TPMT", (1,), "Mercaptopurine", "Actionable", "Reduced Dose",
                        "CPIC recommends starting with a reduced dose and titrating based on toxicity/response."),
    DrugRecommendation("TPMT", (0,), "Thioguanine", "Actionable", "Reduced Dose",
                        "CPIC recommends drastically reducing the dose or using an alternative."),
    DrugRecommendation("TPMT", (1,), "Thioguanine", "Actionable", "Reduced Dose",
                        "CPIC recommends a reduced starting dose with monitoring."),

    DrugRecommendation("UGT1A1", (0,), "Irinotecan", "Actionable", "Lack of Safety",
                        "Higher risk of severe neutropenia and diarrhea, particularly at higher irinotecan doses."),
    DrugRecommendation("UGT1A1", (0,), "Irinotecan", "Actionable", "Reduced Dose",
                        "CPIC recommends a reduced starting dose for regimens ≥180 mg/m², with toxicity-guided titration."),
    DrugRecommendation("UGT1A1", (0,), "Atazanavir", "Actionable", "Lack of Safety",
                        "Higher risk of clinically significant hyperbilirubinemia/jaundice, which can prompt discontinuation.",
                        source="FDA Label"),

    DrugRecommendation("SLCO1B1", (0, 1), "Simvastatin", "Actionable", "Lack of Safety",
                        "Higher plasma exposure increases the risk of myopathy, especially at higher doses."),
    DrugRecommendation("SLCO1B1", (0, 1), "Simvastatin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower dose or an alternative statin (e.g. rosuvastatin, pravastatin)."),
    DrugRecommendation("SLCO1B1", (0, 1), "Atorvastatin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose or routine myopathy monitoring."),
    DrugRecommendation("SLCO1B1", (0, 1), "Rosuvastatin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose or routine myopathy monitoring."),
    DrugRecommendation("SLCO1B1", (0, 1), "Pitavastatin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose or routine myopathy monitoring."),
    DrugRecommendation("SLCO1B1", (0, 1), "Fluvastatin", "Level 3", "Reduced Dose",
                        "Fluvastatin is less SLCO1B1-dependent than other statins; evidence for a specific dosing "
                        "action is weaker.", source="PharmGKB"),
    DrugRecommendation("SLCO1B1", (0, 1), "Lovastatin", "Actionable", "Reduced Dose",
                        "CPIC recommends a lower starting dose or routine myopathy monitoring."),
    DrugRecommendation("SLCO1B1", (0, 1), "Pravastatin", "Level 3", "Reduced Dose",
                        "Pravastatin is less SLCO1B1-dependent than simvastatin/atorvastatin; evidence for a "
                        "specific dosing action is weaker.", source="PharmGKB"),
    DrugRecommendation("SLCO1B1", (2,), "Simvastatin", "Actionable", "Reduced Dose",
                        "One decreased-function SLCO1B1*5 copy was detected. CPIC classifies single-copy "
                        "carriers as Decreased Function, with a milder myopathy-risk caution than two-copy "
                        "carriers; consider a lower dose or routine monitoring.", requires_variant=True),
    DrugRecommendation("SLCO1B1", (0, 1), "Repaglinide", "Level 3", "Lack of Safety",
                        "Reduced transporter function may raise repaglinide exposure and hypoglycemia risk; "
                        "evidence is DPWG/literature-based rather than a full CPIC guideline.", source="DPWG"),
    DrugRecommendation("SLCO1B1", (0, 1), "Methotrexate", "Level 2A", "Lack of Safety",
                        "Reduced hepatic uptake may slow methotrexate clearance and raise toxicity risk; "
                        "replicated literature evidence, not yet a formal CPIC guideline.", source="PharmGKB"),

    DrugRecommendation("NAT2", (0,), "Isoniazid", "Level 2A", "Lack of Safety",
                        "Slow acetylators accumulate isoniazid and its metabolites, raising the risk of "
                        "hepatotoxicity and peripheral neuropathy; DPWG has published dosing/monitoring guidance.",
                        source="DPWG"),
    DrugRecommendation("NAT2", (4,), "Isoniazid", "Level 3", "Lack of Efficacy",
                        "Rapid acetylators clear isoniazid quickly, which some studies link to lower efficacy.",
                        source="PharmGKB"),
    DrugRecommendation("NAT2", (0,), "Ethambutol", "Level 3", "Lack of Safety",
                        "Included per product spec; NAT2 dependence is weaker/less established than for isoniazid.",
                        source="PharmGKB"),
    DrugRecommendation("NAT2", (0,), "Rifampin", "Level 3", "Lack of Safety",
                        "Included per product spec; NAT2 dependence is weaker/less established than for isoniazid.",
                        source="PharmGKB"),

    DrugRecommendation("CYP2B6", (0, 1), "Efavirenz", "Actionable", "Lack of Safety",
                        "Slower clearance raises plasma levels and CNS side effects (vivid dreams, dizziness, "
                        "concentration difficulty)."),
    DrugRecommendation("CYP2B6", (0, 1), "Efavirenz", "Actionable", "Reduced Dose",
                        "CPIC recommends a reduced dose (e.g. 400 mg instead of 600 mg) where locally available, "
                        "or an alternative agent."),
    DrugRecommendation("CYP2B6", (2,), "Efavirenz", "Level 1A", "Lack of Safety",
                        "One decreased-function CYP2B6*6 copy was detected. CPIC recognizes single-copy "
                        "carriers as Intermediate Metabolizers, with somewhat elevated plasma levels; "
                        "monitor for CNS side effects.", requires_variant=True),

    DrugRecommendation("CYP2B6", (0,), "Bupropion", "Level 2A", "Lack of Efficacy",
                        "Reduced conversion to the active metabolite hydroxybupropion may lower antidepressant/"
                        "smoking-cessation effect.", source="PharmGKB"),
]


NAT2_LABELS = {
    0: "Slow Acetylator",
    1: "Intermediate Acetylator",
    2: "Rapid Acetylator",
}

VKORC1_LABELS = {
    "GG": "Normal Sensitivity",
    "GA": "Intermediate Sensitivity",
    "AG": "Intermediate Sensitivity",
    "AA": "High Sensitivity",
}

CYP3A5_LABELS = {
    0: "Poor Metabolizer (Non-Expresser)",
    1: "Intermediate Metabolizer",
    2: "Normal Metabolizer (Expresser)",
}



DRUG_TAXONOMY = {
    "Citalopram": ("Psychiatric", "Antidepressant"),
    "Escitalopram": ("Psychiatric", "Antidepressant"),
    "Sertraline": ("Psychiatric", "Antidepressant"),
    "Fluoxetine": ("Psychiatric", "Antidepressant"),
    "Paroxetine": ("Psychiatric", "Antidepressant"),
    "Amitriptyline": ("Psychiatric", "Antidepressant"),
    "Nortriptyline": ("Psychiatric", "Antidepressant"),
    "Clomipramine": ("Psychiatric", "Antidepressant"),
    "Desipramine": ("Psychiatric", "Antidepressant"),
    "Doxepin": ("Psychiatric", "Antidepressant"),
    "Imipramine": ("Psychiatric", "Antidepressant"),
    "Protriptyline": ("Psychiatric", "Antidepressant"),
    "Trimipramine": ("Psychiatric", "Antidepressant"),
    "Aripiprazole": ("Psychiatric", "Antipsychotic"),
    "Clozapine": ("Psychiatric", "Antipsychotic"),
    "Olanzapine": ("Psychiatric", "Antipsychotic"),
    "Risperidone": ("Psychiatric", "Antipsychotic"),
    "Haloperidol": ("Psychiatric", "Antipsychotic"),
    "Perphenazine": ("Psychiatric", "Antipsychotic"),
    "Thioridazine": ("Psychiatric", "Antipsychotic"),
    "Pimozide": ("Psychiatric", "Antipsychotic"),
    "Brexpiprazole": ("Psychiatric", "Antipsychotic"),
    "Iloperidone": ("Psychiatric", "Antipsychotic"),
    "Atomoxetine": ("Neurological", "Anti-ADHD"),
    "Bupropion": ("Neurological", "Antiaddictives"),
    "Omeprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Lansoprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Pantoprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Rabeprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Dexlansoprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Esomeprazole": ("Gastrointestinal", "Proton Pump Inhibitor"),
    "Ondansetron": ("Gastrointestinal", "Antiemetic"),
    "Warfarin": ("Cardiovascular", "Anticoagulant"),
    "Acenocoumarol": ("Cardiovascular", "Anticoagulant"),
    "Clopidogrel": ("Cardiovascular", "Antiplatelet"),
    "Metoprolol": ("Cardiovascular", "Beta blocker"),
    "Carvedilol": ("Cardiovascular", "Beta blocker"),
    "Propafenone": ("Cardiovascular", "Antiarrhythmic"),
    "Flecainide": ("Cardiovascular", "Antiarrhythmic"),
    "Simvastatin": ("Cardiovascular", "Statin"),
    "Atorvastatin": ("Cardiovascular", "Statin"),
    "Rosuvastatin": ("Cardiovascular", "Statin"),
    "Pitavastatin": ("Cardiovascular", "Statin"),
    "Fluvastatin": ("Cardiovascular", "Statin"),
    "Lovastatin": ("Cardiovascular", "Statin"),
    "Pravastatin": ("Cardiovascular", "Statin"),
    "Codeine": ("Pain", "Opioid"),
    "Tramadol": ("Pain", "Opioid"),
    "Morphine": ("Pain", "Opioid"),
    "Oxycodone": ("Pain", "Opioid"),
    "Dihydrocodeine": ("Pain", "Opioid"),
    "Celecoxib": ("Pain", "NSAID"),
    "Flurbiprofen": ("Pain", "NSAID"),
    "Ketoprofen": ("Pain", "NSAID"),
    "Ketorolac": ("Pain", "NSAID"),
    "Ibuprofen": ("Pain", "NSAID"),
    "Meloxicam": ("Pain", "NSAID"),
    "Piroxicam": ("Pain", "NSAID"),
    "Diclofenac": ("Pain", "NSAID"),
    "Phenytoin": ("Neurological", "Anticonvulsant"),
    "Glimepiride": ("Diabetes", "Sulfonylurea"),
    "Glipizide": ("Diabetes", "Sulfonylurea"),
    "Glyburide": ("Diabetes", "Sulfonylurea"),
    "Repaglinide": ("Diabetes", "Meglitinide"),
    "Tamoxifen": ("Anti-cancer", "Anti-cancer"),
    "Capecitabine": ("Anti-cancer", "Anti-cancer"),
    "Fluorouracil": ("Anti-cancer", "Anti-cancer"),
    "Irinotecan": ("Anti-cancer", "Anti-cancer"),
    "Mercaptopurine": ("Anti-cancer", "Anti-cancer"),
    "Thioguanine": ("Anti-cancer", "Anti-cancer"),
    "Tacrolimus": ("Immunosuppressant", "Anti-rejection"),
    "Azathioprine": ("Rheumatology", "DMARDs"),
    "Methotrexate": ("Rheumatology", "DMARDs"),
    "Isoniazid": ("Infections", "Anti-tuberculosis"),
    "Ethambutol": ("Infections", "Anti-tuberculosis"),
    "Rifampin": ("Infections", "Anti-tuberculosis"),
    "Voriconazole": ("Infections", "Anti-fungal"),
    "Atazanavir": ("Infections", "Anti-HIV"),
    "Efavirenz": ("Infections", "Anti-HIV"),
}




PHENOCONVERSION_TABLE = {
    "CYP2D6": {
        "strong_inhibitors": ["fluoxetine", "paroxetine", "quinidine", "bupropion"],
        "moderate_inhibitors": ["duloxetine", "terbinafine", "mirabegron", "cinacalcet"],
        "inducers": [],
    },
    "CYP2C19": {
        "strong_inhibitors": ["fluvoxamine", "ticlopidine"],
        "moderate_inhibitors": ["omeprazole", "esomeprazole", "voriconazole", "fluconazole"],
        "inducers": ["rifampin", "rifampicin", "efavirenz"],
    },
}

PHENOCONVERSION_EFFECT_TEXT = {
    "strong_inhibitor": (
        "a strong inhibitor of this enzyme - functional activity is likely reduced toward "
        "Poor Metabolizer regardless of what the genetic result alone shows"
    ),
    "moderate_inhibitor": (
        "a moderate inhibitor of this enzyme - functional activity is likely reduced by one "
        "phenotype tier (e.g. Normal toward Intermediate) while co-administered"
    ),
    "inducer": (
        "an inducer of this enzyme - functional activity may be increased above what the "
        "genetic result alone shows"
    ),
}

