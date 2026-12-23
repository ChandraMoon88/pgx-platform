from datetime import date
import re
from typing import Any, Literal, Optional
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules import normalize_module_keys
from app.services.universal_parser import parse_locale_decimal


_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f\x7f]")


def normalize_global_person_name(
    raw: Any,
    *,
    required: bool = False,
    max_length: int = 255,
) -> Optional[str]:
    """Normalize any Unicode person name to NFC; reject only control characters and HTML/script brackets."""
    if raw is None:
        if required:
            raise ValueError("Name is required.")
        return None
    s = unicodedata.normalize("NFC", str(raw).strip())
    if not s:
        if required:
            raise ValueError("Name cannot be empty.")
        return None
    if _CONTROL_CHAR_RE.search(s) or "<" in s or ">" in s:
        raise ValueError("Name cannot contain control characters or '<'/'>' markup.")
    if len(s) > max_length:
        raise ValueError(f"Name exceeds {max_length} characters.")
    return s


def normalize_mrn_value(raw: Any, *, max_length: int = 64) -> Optional[str]:
    """Trim free-text MRN/national ID up to 64 chars with no country-specific alphanumeric restriction."""
    if raw is None:
        return None
    s = unicodedata.normalize("NFC", str(raw).strip())
    if not s:
        return None
    if _CONTROL_CHAR_RE.search(s):
        raise ValueError("MRN/identifier cannot contain control characters.")
    if len(s) > max_length:
        raise ValueError(f"MRN/identifier exceeds {max_length} characters.")
    return s


def _parse_dob_or_partial(raw_dob: Any) -> tuple[Optional[str], Optional[str]]:
    if raw_dob is None:
        return None, None
    val = str(raw_dob).strip()
    if not val:
        return None, None
    if re.fullmatch(r"\d{4}", val):
        yr = int(val)
        if yr < 1900 or yr > date.today().year:
            raise ValueError("Partial birth year must be between 1900 and current year.")
        return None, val
    try:
        parsed = date.fromisoformat(val[:10])
    except ValueError as exc:
        raise ValueError("Date of Birth must follow YYYY-MM-DD or YYYY format.") from exc
    if parsed.year < 1900 or parsed > date.today():
        raise ValueError("Date of Birth year must be between 1900 and today.")
    return parsed.isoformat(), None


def _convert_age_to_years(age_value: float, age_unit: str) -> int:
    if age_value < 0:
        raise ValueError("Age cannot be negative.")
    unit = (age_unit or "years").strip().lower()
    if unit == "years":
        if age_value > 130:
            raise ValueError("Age cannot exceed 130 years.")
        return int(age_value)
    if unit == "months":
        if age_value > 130 * 12:
            raise ValueError("Age cannot exceed 130 years.")
        return int(age_value // 12)
    if unit == "weeks":
        if age_value > 130 * 53:
            raise ValueError("Age cannot exceed 130 years.")
        return int((age_value * 7.0) // 365.25)
    if unit == "days":
        if age_value > 130 * 366:
            raise ValueError("Age cannot exceed 130 years.")
        return int(age_value // 365.25)
    raise ValueError("age_unit must be one of days, weeks, months, years.")


def _normalize_sex_field(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    low = s.lower()
    mapping = {
        "m": "Male",
        "male": "Male",
        "f": "Female",
        "female": "Female",
        "o": "Other",
        "other": "Other",
        "non-binary": "Other",
        "nonbinary": "Other",
        "u": "Unknown",
        "unknown": "Unknown",
    }
    return mapping.get(low, "Unknown")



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
    canonical_drug_id: Optional[int] = None
    canonical_linked: bool = False
    reason_code: Optional[str] = None
    reason_text: Optional[str] = None


class ProductListResponse(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int


class SearchSuggestion(BaseModel):
    term: str
    type: str


class CategoryNode(BaseModel):
    name: str
    subs: list[str]



MAX_ITEMS_PER_LIST = 25
MAX_ITEM_LENGTH = 200


def _clean_string_list(items: list[str]) -> list[str]:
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
    db_interactions: list[dict[str, Any]] = Field(default_factory=list)
    ai_generated: bool = True
    ai_notice: str = "AI-generated - not clinically validated. Review against curated clinical sources."
    curated_sources: list[str] = Field(default_factory=list)


class FoodInteractionResponse(BaseModel):
    insight: str
    drug_details: list[dict[str, Any]]
    pgx: list[dict[str, Any]]
    ai_generated: bool = True
    ai_notice: str = "AI-generated - not clinically validated. Review against curated clinical sources."
    curated_sources: list[str] = Field(default_factory=list)


class SymptomSearchResponse(BaseModel):
    insight: str
    drug_details: list[dict[str, Any]]
    pgx: list[dict[str, Any]]
    ai_generated: bool = True
    ai_notice: str = "AI-generated - not clinically validated. Review against curated clinical sources."
    curated_sources: list[str] = Field(default_factory=list)


class DietarySuggestionResponse(BaseModel):
    insight: str
    ai_generated: bool = True
    ai_notice: str = "AI-generated - not clinically validated. Review against curated clinical sources."
    curated_sources: list[str] = Field(default_factory=list)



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
    confirmation_required: bool = True
    confirmed: bool = False
    medication_screening: Optional[dict[str, Any]] = None


class PrescriptionConfirmRequest(BaseModel):
    clinician_confirmed: bool = False
    medications: list[PrescriptionItem] = Field(default_factory=list)
    notes: Optional[str] = Field(default=None, max_length=1000)


class HealthResponse(BaseModel):
    status: str
    database: bool
    gemini_configured: bool
    connection_budget: Optional[dict] = None
    ai_status: Optional[dict] = None



class ColumnMappingItem(BaseModel):
    source_column: str
    target_column: Optional[str] = None


class UploadPreviewResponse(BaseModel):
    upload_id: str
    filename: str
    file_type: str
    detected_target: str
    detection_confidence: float
    column_mapping: dict[str, Optional[str]]
    preview_rows: list[dict[str, Any]]
    total_rows: int
    message: Optional[str] = None


class UploadConfirmRequest(BaseModel):
    upload_id: str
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



class PgxDetectedVariant(BaseModel):
    rsid: str
    star_allele: str
    hgvs: str
    zygosity: str
    function: str
    genotype_observed: str
    phased: Optional[bool] = None
    call_status: str = "called"


class PgxGeneResult(BaseModel):
    gene: str
    display_name: str
    phenotype_system: str
    diplotype: str
    phenotype: str
    activity_score: Optional[float] = None
    tier: Optional[int] = None
    data_available: bool
    status: str = "Not Tested"
    coverage_status: str = "not_tested"
    called_snps: int = 0
    total_panel_snps: int = 0
    phasing_uncertain: bool = False
    assay_limitations: list[str] = Field(default_factory=list)
    detected_variants: list[PgxDetectedVariant] = Field(default_factory=list)
    extra_findings: list[PgxDetectedVariant] = Field(default_factory=list)
    drugs: list[str] = Field(default_factory=list)
    note: Optional[str] = None
    tested_alleles: list[str] = Field(default_factory=list)
    missing_loci: list[str] = Field(default_factory=list)
    indeterminate_loci: list[str] = Field(default_factory=list)
    locus_reasons: dict[str, str] = Field(default_factory=dict)
    locus_statuses: dict[str, str] = Field(default_factory=dict)
    coverage_text: str = ""
    candidate_diplotypes: list[str] = Field(default_factory=list)
    candidate_phenotypes: list[str] = Field(default_factory=list)
    phase_status: Optional[str] = None
    most_cautious_phenotype: Optional[str] = None
    review_required: bool = False


class PgxRecommendationNote(BaseModel):
    gene: str
    drug: str
    evidence_level: str
    recommendation_type: str
    summary: str
    source: str = "CPIC"
    source_version: Optional[str] = None
    requires_clinical_verification: bool = True


class PgxPhenoconversionAlert(BaseModel):
    gene: str
    medication: str
    effect: str
    genetic_phenotype: str
    note: str
    gene_status: Optional[str] = None


class PgxRecommendationRow(BaseModel):
    specialty: str
    drug_class: str
    medicine: str
    primary_gene: Optional[str] = None
    genes_involved: list[str] = Field(default_factory=list)
    recommendation: str
    recommendation_key: str = "NOT ASSESSED"
    status_code: str = "not_assessed"
    assessment_status: str = "Not Tested"
    evidence: str
    severity: Optional[str] = "n/a"
    tier: Optional[str] = "Not Assessed"
    actionability_basis: Optional[str] = None
    source_authority: Optional[str] = None
    source_version: Optional[str] = None
    why_withheld: Optional[str] = None
    fda_label_flag: str = "none"
    valid_from_partial: bool = False
    approval_status: str = "draft"
    dosage_convention_assumed: bool = False
    provisional: bool = False


class PgxLiteratureHit(BaseModel):
    rsid: str
    gene: Optional[str] = None
    drug: Optional[str] = None
    annotation: Optional[str] = None
    pmid: Optional[str] = None


class PgxPatientInfo(BaseModel):
    name: Optional[str] = None
    date_of_birth: Optional[str] = None
    age: Optional[str] = None
    sex: Optional[str] = None
    height: Optional[str] = None
    weight: Optional[str] = None
    referring_physician: Optional[str] = None
    notes: Optional[str] = None


class PgxUploadedVariant(BaseModel):
    rsid: Optional[str] = None
    gene: Optional[str] = None
    chrom: Optional[str] = None
    pos: Optional[int] = None
    raw_genotype: Optional[str] = None
    normalized_genotype: Optional[str] = None
    call_status: str = "called"
    matched_panel: bool = False
    source_sheet: Optional[str] = None
    source_row_number: Optional[int] = None
    raw_line: str = ""
    extra_fields: dict[str, str] = Field(default_factory=dict)
    coordinate_note: Optional[str] = None
    row_reason: Optional[str] = None
    reason_code: Optional[str] = None
    dosage_convention_assumed: bool = False
    alt_allele_count: Optional[int] = None
    locus_status: Optional[str] = None


class PgxAnalysisResponse(BaseModel):
    format_id: int
    format_label: str
    genome_build: Optional[str] = None
    dosage_convention: dict[str, Any] = Field(default_factory=dict)
    panel_size: int
    variants_detected: int
    supplemental_variants_detected: int = 0
    total_file_rows: int = 0
    rows_parsed: int = 0
    rows_rejected: int = 0
    duplicate_rows: int = 0
    discordant_duplicate_groups: int = 0
    rejected_row_reasons: list[dict[str, Any]] = Field(default_factory=list)
    non_panel_variants_count: int = 0
    no_call_count: int = 0
    indeterminate_count: int = 0
    gene_results: list[PgxGeneResult]
    summary_grid: dict[str, dict[str, list[str]]]
    recommendation_notes: list[PgxRecommendationNote] = Field(default_factory=list)
    literature_hits: list[PgxLiteratureHit] = Field(default_factory=list)
    uploaded_variants: list[PgxUploadedVariant] = Field(default_factory=list)
    uploaded_variants_truncated: bool = False
    file_metadata_lines: list[str] = Field(default_factory=list)
    sample_column: Optional[str] = None
    warnings: list[str] = Field(default_factory=list)
    patient_input_warnings: list[str] = Field(default_factory=list)
    evidence_levels: list[str]
    recommendation_types: list[str]
    phenoconversion_alerts: list[PgxPhenoconversionAlert] = Field(default_factory=list)
    pediatric_notice: Optional[str] = None
    patient_age_years: Optional[float] = None
    cpic_activity_score_genes: list[str] = Field(default_factory=lambda: ["CYP2C9", "CYP2D6", "DPYD"])
    gene_panel_metadata: list[dict[str, Any]] = Field(default_factory=list)
    palindromic_withheld_loci: list[str] = Field(default_factory=list)
    current_medications: list[str] = Field(default_factory=list)
    full_recommendation_table: list[PgxRecommendationRow] = Field(default_factory=list)
    specialty_catalog: list[dict[str, Any]] = Field(default_factory=list)
    knowledge_provenance: dict[str, Any] = Field(default_factory=dict)
    medication_screening: Optional[dict[str, Any]] = None
    validation_errors: list[str] = Field(default_factory=list)
    reason_counts: dict[str, int] = Field(default_factory=dict)
    confirmed_mapping: Optional[dict[str, Any]] = None
    unassayed_clinical_targets: list[dict[str, Any]] = Field(default_factory=list)
    dosage_convention_assumed: bool = False
    dosage_counted_allele: str = "alt"
    dosage_build: str = "unspecified"
    enforce_approved_rules_only: bool = False
    parse_report: dict[str, Any] = Field(default_factory=dict)
    analysis_count: Optional[int] = 0
    analysis_limit: Optional[int] = 5
    disclaimer: str = (
        "This report is for clinical decision support / research and educational purposes only. "
        "It does not constitute clinical laboratory validation or autonomous prescribing advice; "
        "verify all results against accredited clinical testing and treating clinician judgment."
    )



class LoginRequest(BaseModel):
    user_type: Optional[str] = Field(default="patient")
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=72)
    mfa_code: Optional[str] = Field(default=None, max_length=32)


class RefreshTokenRequest(BaseModel):
    refresh_token: Optional[str] = Field(default=None, max_length=512)


class MFAVerifyPayload(BaseModel):
    code: str = Field(..., min_length=6, max_length=32)


class MFADisablePayload(BaseModel):
    password: str = Field(..., min_length=1, max_length=72)
    code: str = Field(..., min_length=6, max_length=32)


class UserLicenseUpdate(BaseModel):
    license_number: str = Field(..., min_length=2, max_length=100)
    license_verified: bool = Field(default=True)


class OrgAISettingsUpdate(BaseModel):
    ai_enabled: bool = False
    ai_dpa_reference: Optional[str] = Field(default=None, max_length=255)
    ai_input_resolution_enabled: Optional[bool] = None
    report_rule_mode: Optional[str] = Field(default=None, pattern="^(approved_only|provisional)$")
    ai_fallback_enabled: Optional[bool] = None
    ai_free_recall_enabled: Optional[bool] = None
    clinpgx_content_enabled: Optional[bool] = None
    ai_max_items_per_report: Optional[int] = Field(default=None, ge=1, le=100)


class PatientConsentCreate(BaseModel):
    scope: str = Field(...)
    action: str = Field(...)
    version: str = Field(default="v1.0", min_length=1, max_length=64)
    reason: Optional[str] = Field(default=None, max_length=1000)


class ReportRevisePayload(BaseModel):
    change_summary: str = Field(..., min_length=3, max_length=1000)
    title: Optional[str] = Field(default=None, max_length=500)
    payload: Optional[dict[str, Any]] = None


class AuditAnchorCreateRequest(BaseModel):
    storage_uri: Optional[str] = Field(default=None, max_length=500)


class LegalHoldUpdate(BaseModel):
    legal_hold: bool
    reason: Optional[str] = Field(default=None, max_length=1000)


class PatientErasureRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=1000)


class SignupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=4, max_length=72)
    mobile: Optional[str] = Field(default="")
    address: Optional[str] = Field(default="")
    user_type: Optional[str] = Field(default="clinician")
    clinical_center: Optional[str] = Field(default="")
    clinical_center_logo: Optional[str] = Field(default="")
    invite_code: Optional[str] = Field(default=None, max_length=128)

    @field_validator("name")
    @classmethod
    def validate_name_nfc(cls, v: str) -> str:
        return normalize_global_person_name(v, required=True, max_length=255) or ""

    @field_validator("password")
    @classmethod
    def validate_password_byte_length(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Password exceeds 72-byte maximum length.")
        return v


class UserProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    mobile: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None)
    clinical_center: Optional[str] = Field(default=None, max_length=255)
    clinical_center_logo: Optional[str] = Field(default=None)

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=255)


class UserPermissionUpdate(BaseModel):
    allowed_modules: list[str] = Field(...)

    @field_validator("allowed_modules")
    @classmethod
    def _validate_modules(cls, v: list[str]) -> list[str]:
        return normalize_module_keys(v, allow_all_sentinel=False)


class SystemDefaultModulesUpdate(BaseModel):
    default_modules: list[str] = Field(...)
    apply_to_existing_users: bool = Field(default=False)

    @field_validator("default_modules")
    @classmethod
    def _validate_default_modules(cls, v: list[str]) -> list[str]:
        return normalize_module_keys(v, allow_all_sentinel=False)


class KnowledgeReleasePrepareRequest(BaseModel):
    cpic_version: str = Field(..., min_length=1, max_length=100)
    dpwg_version: Optional[str] = Field(default=None, max_length=100)
    pharmvar_version: str = Field(..., min_length=1, max_length=100)
    effective_date: str = Field(..., min_length=8, max_length=32)
    approval_reference: str = Field(..., min_length=3, max_length=255)
    notes: Optional[str] = Field(default=None, max_length=2000)


class KnowledgeReleasePublishRequest(BaseModel):
    approval_reference: str = Field(..., min_length=3, max_length=255)
    mfa_code: Optional[str] = Field(default=None, max_length=16)
    password: Optional[str] = Field(default=None, max_length=72)


class KnowledgeReleaseRollbackRequest(BaseModel):
    approval_reference: str = Field(..., min_length=3, max_length=255)
    mfa_code: Optional[str] = Field(default=None, max_length=16)
    password: Optional[str] = Field(default=None, max_length=72)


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

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_global_person_name(v, required=True, max_length=255) or ""


def _validate_iso_dob(raw_dob: Optional[str]) -> Optional[str]:
    iso_dob, partial = _parse_dob_or_partial(raw_dob)
    return iso_dob or partial


class PatientRegistrationRequest(BaseModel):
    user_id: Optional[int] = None
    registration_type: str = Field(default="patient")
    name: str = Field(..., min_length=1, max_length=255)
    dob: Optional[str] = None
    date_of_birth_partial: Optional[str] = None
    age: Optional[int] = Field(default=None, ge=0, le=130)
    age_value: Optional[float] = Field(default=None, ge=0)
    age_unit: Optional[Literal["days", "weeks", "months", "years"]] = "years"
    gender: Optional[str] = None
    sex_at_birth: Optional[str] = None
    gender_identity: Optional[str] = None
    height: Optional[float] = None
    weight: Optional[float] = None
    address: Optional[str] = None
    blood_pressure: Optional[str] = None
    lipid_profile: Optional[str] = None
    sugar_levels: Optional[str] = None
    temperature: Optional[str] = None
    grant_pgx_consent: bool = False
    consent_version: str = Field(default="v1.0", max_length=40)

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_global_person_name(v, required=True, max_length=255) or ""

    @field_validator("height", "weight", "age_value", mode="before")
    @classmethod
    def _val_locale_nums(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        parsed = parse_locale_decimal(v)
        if parsed is None:
            raise ValueError("Numeric value could not be parsed.")
        return parsed

    @field_validator("sex_at_birth", mode="before")
    @classmethod
    def _val_sex_at_birth(cls, v: Any) -> Optional[str]:
        return _normalize_sex_field(v)

    @field_validator("gender_identity")
    @classmethod
    def _val_gender_id(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=100)

    @field_validator("dob")
    @classmethod
    def check_dob(cls, v: Optional[str]) -> Optional[str]:
        return _validate_iso_dob(v)

    @field_validator("date_of_birth_partial")
    @classmethod
    def check_dob_partial(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        _, partial = _parse_dob_or_partial(v)
        if not partial:
            raise ValueError("date_of_birth_partial must be YYYY.")
        return partial

    @model_validator(mode="after")
    def derive_age_from_dob(self):
        if self.dob:
            if re.fullmatch(r"\d{4}", self.dob):
                if not self.date_of_birth_partial:
                    self.date_of_birth_partial = self.dob
                self.dob = None
                if self.age is None:
                    self.age = max(0, min(130, date.today().year - int(self.date_of_birth_partial)))
            else:
                b = date.fromisoformat(self.dob)
                today = date.today()
                calc = today.year - b.year - ((today.month, today.day) < (b.month, b.day))
                if self.age is None:
                    self.age = calc
        if self.age_value is not None:
            computed = _convert_age_to_years(self.age_value, self.age_unit or "years")
            if self.age is None:
                self.age = computed
        elif self.age is not None:
            self.age_value = float(self.age)
            self.age_unit = self.age_unit or "years"
        if not self.gender and self.sex_at_birth:
            self.gender = self.sex_at_birth
        elif not self.gender:
            self.gender = "Unknown"
        return self


class ClinicalPatientCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    age: Optional[int] = Field(default=None, ge=0, le=130)
    age_value: Optional[float] = Field(default=None, ge=0)
    age_unit: Optional[Literal["days", "weeks", "months", "years"]] = "years"
    gender: Optional[str] = Field(default="Unknown")
    sex_at_birth: Optional[str] = None
    gender_identity: Optional[str] = None
    mrn: Optional[str] = Field(default=None, max_length=64)
    date_of_birth: Optional[str] = None
    date_of_birth_partial: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_global_person_name(v, required=True, max_length=255) or ""

    @field_validator("mrn")
    @classmethod
    def _val_mrn(cls, v: Optional[str]) -> Optional[str]:
        return normalize_mrn_value(v, max_length=64)

    @field_validator("sex_at_birth", mode="before")
    @classmethod
    def _val_sex_at_birth(cls, v: Any) -> Optional[str]:
        return _normalize_sex_field(v)

    @field_validator("gender_identity")
    @classmethod
    def _val_gender_id(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=100)

    @field_validator("date_of_birth")
    @classmethod
    def check_date_of_birth(cls, v: Optional[str]) -> Optional[str]:
        return _validate_iso_dob(v)

    @field_validator("date_of_birth_partial")
    @classmethod
    def check_dob_partial(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        _, partial = _parse_dob_or_partial(v)
        if not partial:
            raise ValueError("date_of_birth_partial must be YYYY.")
        return partial
    phone: Optional[str] = None
    email: Optional[str] = None
    attending_physician: Optional[str] = "Dr. Sarah Alistair, PharmD"
    specialty_id: str = "cardiovascular"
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

    @field_validator("age_value", "weight_kg", "height_cm", "bmi", mode="before")
    @classmethod
    def _val_locale_floats(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        parsed = parse_locale_decimal(v)
        if parsed is None:
            raise ValueError("Numeric value could not be parsed.")
        return parsed

    @model_validator(mode="after")
    def _finalize_global_fields(self):
        if self.date_of_birth and re.fullmatch(r"\d{4}", self.date_of_birth):
            if not self.date_of_birth_partial:
                self.date_of_birth_partial = self.date_of_birth
            self.date_of_birth = None
        if self.age_value is not None:
            computed = _convert_age_to_years(self.age_value, self.age_unit or "years")
            if self.age is None:
                self.age = computed
        elif self.age is not None:
            self.age_value = float(self.age)
            self.age_unit = self.age_unit or "years"
        elif self.date_of_birth:
            b = date.fromisoformat(self.date_of_birth)
            today = date.today()
            self.age = max(0, min(130, today.year - b.year - ((today.month, today.day) < (b.month, b.day))))
            self.age_value = float(self.age)
            self.age_unit = "years"
        elif self.date_of_birth_partial:
            self.age = max(0, min(130, date.today().year - int(self.date_of_birth_partial)))
            self.age_value = float(self.age)
            self.age_unit = "years"
        else:
            raise ValueError("Provide age, age_value, or date_of_birth.")
        if not (self.gender and str(self.gender).strip()):
            self.gender = self.sex_at_birth or "Unknown"
        return self


class ClinicalPatientUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    age: Optional[int] = Field(default=None, ge=0, le=130)
    age_value: Optional[float] = Field(default=None, ge=0)
    age_unit: Optional[Literal["days", "weeks", "months", "years"]] = None
    gender: Optional[str] = None
    sex_at_birth: Optional[str] = None
    gender_identity: Optional[str] = None
    mrn: Optional[str] = Field(default=None, max_length=64)
    date_of_birth: Optional[str] = None
    date_of_birth_partial: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=255)

    @field_validator("mrn")
    @classmethod
    def _val_mrn(cls, v: Optional[str]) -> Optional[str]:
        return normalize_mrn_value(v, max_length=64)

    @field_validator("sex_at_birth", mode="before")
    @classmethod
    def _val_sex_at_birth(cls, v: Any) -> Optional[str]:
        return _normalize_sex_field(v)

    @field_validator("gender_identity")
    @classmethod
    def _val_gender_id(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=100)

    @field_validator("age_value", "weight_kg", "height_cm", mode="before")
    @classmethod
    def _val_locale_floats(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        parsed = parse_locale_decimal(v)
        if parsed is None:
            raise ValueError("Numeric value could not be parsed.")
        return parsed

    @field_validator("date_of_birth")
    @classmethod
    def check_update_dob(cls, v: Optional[str]) -> Optional[str]:
        return _validate_iso_dob(v)

    @field_validator("date_of_birth_partial")
    @classmethod
    def check_update_dob_partial(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        _, partial = _parse_dob_or_partial(v)
        if not partial:
            raise ValueError("date_of_birth_partial must be YYYY.")
        return partial

    @model_validator(mode="after")
    def _finalize_update_fields(self):
        if self.date_of_birth and re.fullmatch(r"\d{4}", self.date_of_birth):
            if not self.date_of_birth_partial:
                self.date_of_birth_partial = self.date_of_birth
            self.date_of_birth = None
        if self.age_value is not None:
            _convert_age_to_years(self.age_value, self.age_unit or "years")
        return self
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
    age_value: Optional[float] = None
    age_unit: Optional[str] = None
    gender: str
    sex_at_birth: Optional[str] = None
    gender_identity: Optional[str] = None
    date_of_birth: Optional[str] = None
    date_of_birth_partial: Optional[str] = None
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
    status: Optional[str] = "Active"
    selected_test_ids: list[str] = Field(default_factory=list)
    lab_count: int = 0
    latest_evaluation_id: Optional[int] = None
    created_at: Optional[Any] = None
    updated_at: Optional[Any] = None
    consent_status: Optional[str] = "Not recorded"
    consent_version: Optional[str] = None
    consent_obtained_at: Optional[Any] = None
    consent_obtained_by: Optional[str] = None
    medication_reconciliation_status: Optional[str] = "not_recorded"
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
    unit_status: Optional[Literal["known", "unknown", "unrecognized"]] = None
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
    unit_status: Optional[str] = "known"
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
    provisional: bool = False
    provisional_banner: Optional[str] = None
    clinical_validation_status: Optional[str] = None
    knowledge_release: Optional[dict] = None


class ClinicalDecisionUpdate(BaseModel):
    decision: Optional[str] = None
    physician_decision: Optional[str] = None
    notes: Optional[str] = None
    prescriber_name: Optional[str] = None
    password: Optional[str] = Field(default=None, max_length=72)
    mfa_code: Optional[str] = Field(default=None, max_length=32)
    signature_meaning: Optional[str] = Field(default="Clinical Decision Sign-Off", max_length=255)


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
    provisional: bool = False
    provisional_banner: Optional[str] = None
    clinical_validation_status: Optional[str] = None
    knowledge_release: Optional[dict] = None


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
    is_prn: bool = False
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
    is_prn: bool = False
    notes: Optional[str] = None
    created_at: Optional[Any] = None


class ActiveMedicationItemDTO(BaseModel):
    drug_name: str = Field(..., min_length=1, max_length=150)
    dose: Optional[str] = Field(default=None, max_length=80)
    route: Optional[str] = Field(default=None, max_length=50)
    frequency: Optional[str] = Field(default=None, max_length=60)
    indication: Optional[str] = Field(default=None, max_length=160)
    is_prn: bool = False

    @field_validator("drug_name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("drug_name cannot be empty")
        return s


_SEX_CANON: dict[str, str] = {
    "m": "Male",
    "male": "Male",
    "f": "Female",
    "female": "Female",
    "other": "Other",
    "non-binary": "Other",
    "unknown": "Unknown",
}
_SMOKING_CANON: dict[str, str] = {
    "non-smoker": "Non-Smoker",
    "non smoker": "Non-Smoker",
    "never": "Non-Smoker",
    "former smoker": "Former Smoker",
    "former": "Former Smoker",
    "current smoker": "Current Smoker",
    "current": "Current Smoker",
    "smoker": "Current Smoker",
    "unknown": "Unknown",
}
_HEPATIC_CANON: dict[str, str] = {
    "normal": "Normal",
    "normal (child-pugh a)": "Normal (Child-Pugh A)",
    "child-pugh a": "Mild Impairment (Child-Pugh A)",
    "mild": "Mild",
    "mild impairment (child-pugh a)": "Mild Impairment (Child-Pugh A)",
    "moderate": "Moderate",
    "moderate impairment (child-pugh b)": "Moderate Impairment (Child-Pugh B)",
    "child-pugh b": "Moderate Impairment (Child-Pugh B)",
    "severe": "Severe",
    "severe impairment (child-pugh c)": "Severe Impairment (Child-Pugh C)",
    "child-pugh c": "Severe Impairment (Child-Pugh C)",
    "unknown": "Unknown",
}


class PatientClinicalContextDTO(BaseModel):
    name: Optional[str] = Field(default=None, max_length=150)
    mrn: Optional[str] = Field(default=None, max_length=64)
    dob: Optional[str] = Field(default=None, max_length=32)
    date_of_birth_partial: Optional[str] = Field(default=None, max_length=8)
    age_years: Optional[int] = Field(default=None, ge=0, le=130)
    age_value: Optional[float] = Field(default=None, ge=0)
    age_unit: Optional[Literal["days", "weeks", "months", "years"]] = "years"
    sex: Optional[Literal["Male", "Female", "Other", "Unknown"]] = None
    sex_at_birth: Optional[Literal["Male", "Female", "Other", "Unknown"]] = None
    gender_identity: Optional[str] = Field(default=None, max_length=100)
    physician: Optional[str] = Field(default=None, max_length=150)
    specimen_type: Optional[str] = Field(default=None, max_length=120)
    ancestry: Optional[str] = Field(default=None, max_length=150)
    indication: Optional[str] = Field(default=None, max_length=250)
    egfr: Optional[float] = Field(default=None, ge=0.0, le=250.0)
    hepatic_status: Optional[
        Literal[
            "Normal",
            "Normal (Child-Pugh A)",
            "Mild",
            "Mild Impairment (Child-Pugh A)",
            "Moderate",
            "Moderate Impairment (Child-Pugh B)",
            "Severe",
            "Severe Impairment (Child-Pugh C)",
            "Unknown",
        ]
    ] = None
    smoking_status: Optional[Literal["Non-Smoker", "Former Smoker", "Current Smoker", "Unknown"]] = None
    report_date: Optional[str] = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def _val_ctx_name(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=150)

    @field_validator("mrn")
    @classmethod
    def _val_ctx_mrn(cls, v: Optional[str]) -> Optional[str]:
        return normalize_mrn_value(v, max_length=64)

    @field_validator("gender_identity")
    @classmethod
    def _val_ctx_gender_id(cls, v: Optional[str]) -> Optional[str]:
        return normalize_global_person_name(v, required=False, max_length=100)

    @field_validator("dob")
    @classmethod
    def _val_ctx_dob(cls, v: Optional[str]) -> Optional[str]:
        return _validate_iso_dob(v)

    @field_validator("age_years", "age_value", "egfr", mode="before")
    @classmethod
    def _val_ctx_nums(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        parsed = parse_locale_decimal(v)
        if parsed is None:
            raise ValueError("Numeric value could not be parsed.")
        return parsed

    @field_validator("sex", "sex_at_birth", mode="before")
    @classmethod
    def _norm_sex(cls, v: Any) -> Any:
        if v is None or str(v).strip() == "":
            return None
        key = str(v).strip().lower()
        if key not in _SEX_CANON:
            raise ValueError("sex must be one of Male, Female, Other, Unknown")
        return _SEX_CANON[key]

    @field_validator("smoking_status", mode="before")
    @classmethod
    def _norm_smoking(cls, v: Any) -> Any:
        if v is None or str(v).strip() == "":
            return None
        key = str(v).strip().lower()
        if key not in _SMOKING_CANON:
            raise ValueError("smoking_status must be Non-Smoker, Former Smoker, Current Smoker, or Unknown")
        return _SMOKING_CANON[key]

    @field_validator("hepatic_status", mode="before")
    @classmethod
    def _norm_hepatic(cls, v: Any) -> Any:
        if v is None or str(v).strip() == "":
            return None
        key = str(v).strip().lower()
        if key not in _HEPATIC_CANON:
            raise ValueError("hepatic_status must be Normal, Mild/Child-Pugh A, Moderate/Child-Pugh B, Severe/Child-Pugh C, or Unknown")
        return _HEPATIC_CANON[key]


class ClinicalLabConfigDTO(BaseModel):
    laboratory_name: Optional[str] = Field(default=None, max_length=200)
    accreditation_line: Optional[str] = Field(default=None, max_length=250)
    medical_director_name: Optional[str] = Field(default=None, max_length=150)
    medical_director_credentials: Optional[str] = Field(default=None, max_length=150)
    signature_label: Optional[str] = Field(default=None, max_length=200)


class CDSHooksSuggestion(BaseModel):
    label: str
    uuid: Optional[str] = None
    actions: list[dict] = Field(default_factory=list)


class CDSHooksCard(BaseModel):
    summary: str
    indicator: str
    detail: Optional[str] = None
    source: dict = Field(default_factory=dict)
    suggestions: list[CDSHooksSuggestion] = Field(default_factory=list)
    links: list[dict] = Field(default_factory=list)


class CDSHooksResponse(BaseModel):
    cards: list[CDSHooksCard] = Field(default_factory=list)
