"""
Pydantic schemas for request validation and response shaping.

Response shapes are kept deliberately close to what the old Flask
prototypes returned (see README "API compatibility notes") so the
existing frontend needs minimal changes -- ideally just pointing at
one base URL instead of three.
"""
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# ---------------------------------------------------------------------------
# Catalog (products / search / categories)
# ---------------------------------------------------------------------------

class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_type: str
    original_id: Optional[str] = None
    name: Optional[str] = None
    brand: Optional[str] = None
    generic_name: Optional[str] = None
    mrp: Optional[str] = None
    primary_use: Optional[str] = None
    side_effects: Optional[str] = None
    directions_for_use: Optional[str] = None
    prescription_required: Optional[str] = None
    image_url: Optional[str] = None
    alpha_section: Optional[str] = None
    category: Optional[str] = None
    tag: Optional[str] = None


class ProductListResponse(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int


class SearchSuggestion(BaseModel):
    term: str
    type: str  # "Product" | "Brand" | "Generic"


class CategoryNode(BaseModel):
    name: str
    subs: list[str]


# ---------------------------------------------------------------------------
# Pharma AI (interactions / food / symptoms / dietary)
# ---------------------------------------------------------------------------
#
# These lists come straight from user-entered form fields (drug names, food
# items, symptoms) and get baked into a Gemini prompt. Without limits here,
# a client could submit an empty request (wastes a Gemini call on nothing),
# a single absurdly long string (prompt-injection / cost blowup), or
# thousands of items (cost blowup / timeout). The validators below reject
# bad input at the API boundary with a clear 422 error instead of letting
# it reach Gemini, the cache layer, or the database.

MAX_ITEMS_PER_LIST = 25
MAX_ITEM_LENGTH = 200


def _clean_string_list(items: list[str]) -> list[str]:
    """Trim whitespace, drop empties/dupes (case-insensitive), enforce limits."""
    if not isinstance(items, list):
        raise ValueError("must be a list of strings")
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in items:
        if not isinstance(raw, str):
            raise ValueError("each item must be a string")
        item = raw.strip()
        if not item:
            continue
        if len(item) > MAX_ITEM_LENGTH:
            raise ValueError(f"'{item[:40]}...' exceeds {MAX_ITEM_LENGTH} characters")
        key = item.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(item)
    if len(cleaned) > MAX_ITEMS_PER_LIST:
        raise ValueError(f"too many items (max {MAX_ITEMS_PER_LIST})")
    return cleaned


class InteractionRequest(BaseModel):
    chronic: list[str] = Field(default_factory=list)
    current: list[str] = Field(default_factory=list)

    @field_validator("chronic", "current")
    @classmethod
    def _validate_list(cls, v: list[str]) -> list[str]:
        return _clean_string_list(v)

class FoodInteractionRequest(BaseModel):
    food: list[str] = Field(default_factory=list)
    drugs: list[str] = Field(default_factory=list)

    @field_validator("food", "drugs")
    @classmethod
    def _validate_list(cls, v: list[str]) -> list[str]:
        return _clean_string_list(v)

class SymptomSearchRequest(BaseModel):
    symptoms: list[str] = Field(default_factory=list)

    @field_validator("symptoms")
    @classmethod
    def _validate_list(cls, v: list[str]) -> list[str]:
        return _clean_string_list(v)

class DietarySuggestionRequest(BaseModel):
    drugs: list[str] = Field(default_factory=list)

    @field_validator("drugs")
    @classmethod
    def _validate_list(cls, v: list[str]) -> list[str]:
        return _clean_string_list(v)

    @model_validator(mode="after")
    def _require_drug(self) -> "DietarySuggestionRequest":
        if not self.drugs:
            raise ValueError("Enter at least one medication for dietary suggestions.")
        return self


class PgxAnnotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    pmid: Optional[str] = None
    gene_symbols: Optional[str] = None
    variation_name: Optional[str] = None
    chemical_name: Optional[str] = None
    matched_drug: Optional[str] = None
    publication_text: Optional[str] = None


class InteractionResponse(BaseModel):
    risk_level: str
    insight: str
    drug_details: list[dict[str, Any]]
    pgx: list[dict[str, Any]]


class FoodInteractionResponse(BaseModel):
    insight: str
    drug_details: list[dict[str, Any]]
    pgx: list[dict[str, Any]]


class SymptomSearchResponse(BaseModel):
    insight: str
    drug_details: list[dict[str, Any]]
    pgx: list[dict[str, Any]]


class DietarySuggestionResponse(BaseModel):
    insight: str


# ---------------------------------------------------------------------------
# Prescription OCR (was the Streamlit "MediScript AI" tool)
# ---------------------------------------------------------------------------

class PatientInfo(BaseModel):
    Name: str = ""
    Age: str = ""
    Gender: str = ""
    Contact: str = ""


class PrescriptionItem(BaseModel):
    MedicineName: str = ""
    Dosage: str = ""
    Frequency: str = ""
    Duration: str = ""
    Instructions: str = ""


class DoctorInfo(BaseModel):
    Name: str = ""
    Specialization: str = ""
    ClinicName: str = ""
    LicenseNumber: str = ""


class PrescriptionAnalysisResponse(BaseModel):
    Patient: PatientInfo = Field(default_factory=PatientInfo)
    Prescription: list[PrescriptionItem] = Field(default_factory=list)
    Doctor: DoctorInfo = Field(default_factory=DoctorInfo)
    DateOfIssue: str = ""
    Diagnosis: str = ""
    medicine_names: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    database: bool
    gemini_configured: bool


# ---------------------------------------------------------------------------
# File upload (preview-then-confirm flow)
# ---------------------------------------------------------------------------

class ColumnMappingItem(BaseModel):
    source_column: str
    target_column: Optional[str] = None  # None = unmapped / ignored


class UploadPreviewResponse(BaseModel):
    upload_id: str
    filename: str
    file_type: str
    detected_target: str                 # "products" | "pgx_annotations" | "prescription"
    detection_confidence: float          # 0.0 – 1.0
    column_mapping: dict[str, Optional[str]]  # {source_col: target_col | None}
    preview_rows: list[dict[str, Any]]   # first 10 rows after mapping applied
    total_rows: int
    message: Optional[str] = None        # e.g. prescription redirect notice


class UploadConfirmRequest(BaseModel):
    upload_id: str
    # Optional: frontend can override auto-detected mapping before committing
    column_mapping: Optional[dict[str, Optional[str]]] = None


class UploadConfirmResponse(BaseModel):
    upload_id: str
    status: str
    inserted_rows: int
    skipped_rows: int
    total_rows: int
    message: str


class UploadStatusResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    file_type: str
    detected_target: Optional[str] = None
    status: str
    total_rows: Optional[int] = None
    inserted_rows: Optional[int] = None
    skipped_rows: Optional[int] = None
    error_message: Optional[str] = None
    created_at: Any
    committed_at: Any = None


# ---------------------------------------------------------------------------
# PGx (pharmacogenomics star-allele report)
# ---------------------------------------------------------------------------

class PgxDetectedVariant(BaseModel):
    rsid: str
    star_allele: str
    hgvs: str
    zygosity: str
    function: str
    genotype_observed: str


class PgxGeneResult(BaseModel):
    gene: str
    display_name: str
    phenotype_system: str
    diplotype: str
    phenotype: str
    activity_score: Optional[float] = None
    tier: int
    data_available: bool
    detected_variants: list[PgxDetectedVariant] = Field(default_factory=list)
    extra_findings: list[PgxDetectedVariant] = Field(default_factory=list)
    drugs: list[str] = Field(default_factory=list)
    note: Optional[str] = None
    tested_alleles: list[str] = Field(default_factory=list)


class PgxRecommendationNote(BaseModel):
    gene: str
    drug: str
    evidence_level: str
    recommendation_type: str
    summary: str
    source: str = "CPIC"


class PgxPhenoconversionAlert(BaseModel):
    gene: str
    medication: str
    effect: str
    genetic_phenotype: str
    note: str


class PgxRecommendationRow(BaseModel):
    specialty: str
    drug_class: str
    medicine: str
    recommendation: str
    evidence: str
    severity: Optional[str] = "Minimal"
    tier: Optional[str] = "Preferred"


class PgxLiteratureHit(BaseModel):
    rsid: str
    gene: Optional[str] = None
    drug: Optional[str] = None
    annotation: Optional[str] = None
    pmid: Optional[str] = None


class PgxPatientInfo(BaseModel):
    """Optional demographic header info, passed through from the frontend's
    patient/hospital registration step. Never persisted - display only."""
    name: Optional[str] = None
    date_of_birth: Optional[str] = None
    age: Optional[str] = None
    sex: Optional[str] = None
    height: Optional[str] = None
    weight: Optional[str] = None
    referring_physician: Optional[str] = None
    notes: Optional[str] = None


class PgxAnalysisResponse(BaseModel):
    format_id: int
    format_label: str
    panel_size: int
    variants_detected: int
    gene_results: list[PgxGeneResult]
    summary_grid: dict[str, dict[str, list[str]]]
    recommendation_notes: list[PgxRecommendationNote] = Field(default_factory=list)
    literature_hits: list[PgxLiteratureHit] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    evidence_levels: list[str]
    recommendation_types: list[str]
    phenoconversion_alerts: list[PgxPhenoconversionAlert] = Field(default_factory=list)
    pediatric_notice: Optional[str] = None
    current_medications: list[str] = Field(default_factory=list)
    full_recommendation_table: list[PgxRecommendationRow] = Field(default_factory=list)
    analysis_count: Optional[int] = 0
    analysis_limit: Optional[int] = 5
    disclaimer: str = (
        "This report is for research and educational purposes only. Not for clinical use "
        "without professional validation."
    )


# ---------------------------------------------------------------------------
# Auth & Patient Registration Schemas
# ---------------------------------------------------------------------------

class LoginRequest(BaseModel):
    user_type: Optional[str] = Field(default="patient")  # "patient" | "hospital"
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=72)


class SignupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=4, max_length=72)
    mobile: Optional[str] = Field(default="")
    address: Optional[str] = Field(default="")
    user_type: Optional[str] = Field(default="patient")
    clinical_center: Optional[str] = Field(default="")
    clinical_center_logo: Optional[str] = Field(default="")


class UserProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    mobile: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None)
    clinical_center: Optional[str] = Field(default=None, max_length=255)
    clinical_center_logo: Optional[str] = Field(default=None)


class UserPermissionUpdate(BaseModel):
    allowed_modules: list[str] = Field(...)


class UserQuotaUpdate(BaseModel):
    analysis_limit: int = Field(..., ge=0, le=10000)


class UserRoleUpdate(BaseModel):
    role: str = Field(..., pattern="^(user|admin)$")


class UserStatusUpdate(BaseModel):
    is_active: bool


class UserCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=4, max_length=72)
    role: str = Field(default="user", pattern="^(user|admin)$")
    analysis_limit: int = Field(default=5, ge=0, le=10000)


class PatientRegistrationRequest(BaseModel):
    user_id: Optional[int] = None
    registration_type: str = Field(default="patient")  # "patient" | "hospital"
    name: str = Field(..., min_length=1, max_length=255)
    dob: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    height: Optional[float] = None
    weight: Optional[float] = None
    address: Optional[str] = None
    blood_pressure: Optional[str] = None
    lipid_profile: Optional[str] = None
    sugar_levels: Optional[str] = None
    temperature: Optional[str] = None


# ---------------------------------------------------------------------------
# Clinical Decision Support (CDS) Workflow Schemas
# ---------------------------------------------------------------------------

class ClinicalPatientCreate(BaseModel):
    name: str = Field(..., min_length=1)
    age: int = Field(..., ge=0, le=130)
    gender: str = Field(...)
    mrn: Optional[str] = None
    date_of_birth: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    attending_physician: Optional[str] = "Dr. Sarah Alistair, PharmD"
    specialty_id: str = "diabetes"
    primary_diagnosis: Optional[str] = None
    indication: Optional[str] = None
    current_drug: Optional[str] = None
    current_dose: Optional[str] = None
    frequency: Optional[str] = None
    duration: Optional[str] = None
    adherence: Optional[str] = "Good"
    allergies: Optional[str] = "NKDA (No Known Drug Allergies)"
    weight_kg: Optional[float] = None
    height_cm: Optional[float] = None
    bmi: Optional[float] = None
    bmi_category: Optional[str] = None
    bp_systolic: Optional[int] = None
    bp_diastolic: Optional[int] = None
    heart_rate: Optional[int] = None
    gene: Optional[str] = None
    variant: Optional[str] = None
    genotype: Optional[str] = None
    phenotype: Optional[str] = None
    clinical_implication: Optional[str] = None
    clinical_notes: Optional[str] = None
    urgency_tier: Optional[str] = "Routine"
    consent_status: str = Field(default="Not recorded", pattern="^(Not recorded|Pending|Granted|Withdrawn)$")
    consent_version: Optional[str] = None
    medication_reconciliation_status: Literal["recorded", "no_current", "not_recorded"] = "not_recorded"


class ClinicalPatientUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    date_of_birth: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    attending_physician: Optional[str] = None
    specialty_id: Optional[str] = None
    primary_diagnosis: Optional[str] = None
    indication: Optional[str] = None
    current_drug: Optional[str] = None
    current_dose: Optional[str] = None
    frequency: Optional[str] = None
    duration: Optional[str] = None
    adherence: Optional[str] = None
    allergies: Optional[str] = None
    weight_kg: Optional[float] = None
    height_cm: Optional[float] = None
    bp_systolic: Optional[int] = None
    bp_diastolic: Optional[int] = None
    heart_rate: Optional[int] = None
    gene: Optional[str] = None
    variant: Optional[str] = None
    genotype: Optional[str] = None
    phenotype: Optional[str] = None
    clinical_implication: Optional[str] = None
    clinical_notes: Optional[str] = None
    urgency_tier: Optional[str] = None
    status: Optional[Literal[
        "Active", "In progress", "Awaiting consent", "Awaiting results",
        "Ready for review", "Signed off", "Cancelled"
    ]] = None


class ClinicalPatientStatusUpdate(BaseModel):
    status: Literal[
        "Active", "In progress", "Awaiting consent", "Awaiting results",
        "Ready for review", "Signed off", "Cancelled"
    ]
    reason: Optional[str] = Field(default=None, max_length=500)


class ClinicalMedicationStatusUpdate(BaseModel):
    status: Literal["no_current", "not_recorded"]
    reason: Optional[str] = Field(default=None, max_length=500)


class ClinicalConsentUpdate(BaseModel):
    status: Literal["Granted", "Withdrawn"]
    version: str = Field(..., min_length=1, max_length=100)


class ClinicalPatientResponse(BaseModel):
    id: str
    mrn: str
    name: str
    age: int
    gender: str
    date_of_birth: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    attending_physician: Optional[str] = None
    specialty_id: str
    primary_diagnosis: Optional[str] = None
    indication: Optional[str] = None
    current_drug: Optional[str] = None
    current_dose: Optional[str] = None
    frequency: Optional[str] = None
    duration: Optional[str] = None
    adherence: Optional[str] = None
    allergies: Optional[str] = None
    weight_kg: Optional[float] = None
    height_cm: Optional[float] = None
    bmi: Optional[float] = None
    bmi_category: Optional[str] = None
    bp_systolic: Optional[int] = None
    bp_diastolic: Optional[int] = None
    heart_rate: Optional[int] = None
    gene: Optional[str] = None
    variant: Optional[str] = None
    genotype: Optional[str] = None
    phenotype: Optional[str] = None
    clinical_implication: Optional[str] = None
    clinical_notes: Optional[str] = None
    urgency_tier: Optional[str] = "Routine"
    status: str = "Active"
    selected_test_ids: list[str] = Field(default_factory=list)
    lab_count: int = 0
    latest_evaluation_id: Optional[int] = None
    created_at: Optional[Any] = None
    updated_at: Optional[Any] = None
    consent_status: str = "Not recorded"
    consent_version: Optional[str] = None
    consent_obtained_at: Optional[Any] = None
    consent_obtained_by: Optional[str] = None
    medication_reconciliation_status: str = "not_recorded"
    medication_reconciled_at: Optional[Any] = None
    medication_reconciled_by: Optional[str] = None


class ClinicalProtocolUpdate(BaseModel):
    specialty_id: str
    selected_test_ids: list[str]


class ClinicalProtocolResponse(BaseModel):
    id: int
    patient_id: str
    specialty_id: str
    selected_test_ids: list[str]
    created_at: Optional[Any] = None
    updated_at: Optional[Any] = None


class ClinicalLabItem(BaseModel):
    test_id: str
    test_name: Optional[str] = None
    specialty_id: Optional[str] = None
    value: Any
    unit: Optional[str] = None
    flag: Optional[str] = "Normal"
    baseline: Optional[str] = None
    target: Optional[str] = None
    hours_since_dose: Optional[str] = None
    test_date: Optional[str] = None
    loinc: Optional[str] = None
    notes: Optional[str] = None


class ClinicalLabBatchSave(BaseModel):
    labs: list[ClinicalLabItem]


class ClinicalLabResultResponse(BaseModel):
    id: int
    patient_id: str
    test_id: str
    test_name: str
    specialty_id: str
    value: str
    unit: Optional[str] = None
    flag: Optional[str] = "Normal"
    baseline: Optional[str] = None
    target: Optional[str] = None
    hours_since_dose: Optional[str] = None
    test_date: Optional[str] = None
    loinc: Optional[str] = None
    notes: Optional[str] = None
    created_at: Optional[Any] = None


class ClinicalCDSEvaluationResponse(BaseModel):
    id: int
    patient_id: str
    specialty_id: str
    primary_reason: str
    current_drug_status: Optional[str] = None
    current_drug_action: Optional[str] = None
    current_drug_rationale: Optional[str] = None
    contributing_factors: list[dict] = Field(default_factory=list)
    ranked_alternatives: list[dict] = Field(default_factory=list)
    evidence_level: Optional[str] = None
    physician_decision: Optional[str] = "Pending Review"
    physician_notes: Optional[str] = None
    prescriber_name: Optional[str] = None
    created_at: Optional[Any] = None


class ClinicalDecisionUpdate(BaseModel):
    decision: Optional[str] = None
    physician_decision: Optional[str] = None
    notes: Optional[str] = None
    prescriber_name: Optional[str] = None


class ClinicalConsultReportCreate(BaseModel):
    title: str
    full_text: str
    consultant: Optional[str] = "Precision Clinical Pharmacotherapy Team"
    signed: Optional[bool] = True


class ClinicalConsultReportResponse(BaseModel):
    id: int
    patient_id: str
    title: str
    full_text: str
    consultant: str
    signed: bool
    created_at: Optional[Any] = None


class ClinicalAuditLogResponse(BaseModel):
    id: int
    patient_id: Optional[str] = None
    action: str
    details: Optional[str] = None
    user_identity: Optional[str] = None
    ip_address: Optional[str] = None
    organization_id: Optional[str] = None
    result: Optional[str] = None
    record_id: Optional[str] = None
    previous_hash: Optional[str] = None
    entry_hash: Optional[str] = None
    timestamp: Optional[Any] = None


class ClinicalMedicationCreate(BaseModel):
    drug_name: str
    dose: Optional[str] = None
    frequency: Optional[str] = None
    route: Optional[str] = "Oral"
    indication: Optional[str] = None
    prescriber: Optional[str] = None
    start_date: Optional[str] = None
    is_active: bool = True
    is_otc: bool = False
    is_supplement: bool = False
    notes: Optional[str] = None


class ClinicalMedicationResponse(BaseModel):
    id: int
    patient_id: str
    drug_name: str
    dose: Optional[str] = None
    frequency: Optional[str] = None
    route: Optional[str] = "Oral"
    indication: Optional[str] = None
    prescriber: Optional[str] = None
    start_date: Optional[str] = None
    is_active: bool = True
    is_otc: bool = False
    is_supplement: bool = False
    notes: Optional[str] = None
    created_at: Optional[Any] = None


class CDSHooksSuggestion(BaseModel):
    label: str
    uuid: Optional[str] = None
    actions: list[dict] = Field(default_factory=list)


class CDSHooksCard(BaseModel):
    summary: str
    indicator: str  # info, warning, critical
    detail: Optional[str] = None
    source: dict = Field(default_factory=dict)
    suggestions: list[CDSHooksSuggestion] = Field(default_factory=list)
    links: list[dict] = Field(default_factory=list)


class CDSHooksResponse(BaseModel):
    cards: list[CDSHooksCard] = Field(default_factory=list)
