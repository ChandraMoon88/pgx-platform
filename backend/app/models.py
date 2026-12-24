import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Double,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    CheckConstraint,
    PrimaryKeyConstraint,
    UniqueConstraint,
    desc,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    product_type: Mapped[str] = mapped_column(Text, nullable=False)
    original_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    brand: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    generic_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mrp: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mrp_value: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)
    primary_use: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    side_effects: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    directions_for_use: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prescription_required: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    alpha_section: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_hash: Mapped[str] = mapped_column(Text, nullable=False)
    canonical_drug_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def tag(self) -> str:
        pt = (self.product_type or "").lower()
        return "OTC" if "otc" in pt else "DRUG"


class PgxDrugMonograph(Base):
    __tablename__ = "pgx_drug_monographs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    drug_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    drug_name: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    drug_class: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    primary_target: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    target_gene: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    primary_cyp: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    transporter: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pgx_gene: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    variant: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    rsid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    metabolizer_phenotype: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mechanism_of_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    half_life: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    bioavailability: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    protein_value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    vd_l_percent: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clearance: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    route: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    renal_ex: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    therapeutic_range: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    common_adr: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dose_adjustment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    pharmgkb_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    canonical_drug_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=True
    )
    release_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PgxAnnotation(Base):
    __tablename__ = "pgx_annotations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    chemical_name: Mapped[str] = mapped_column(Text, nullable=False)
    gene_symbols: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pmid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    variation_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    annotation_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_data: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    row_hash: Mapped[str] = mapped_column(Text, nullable=False)
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FileUpload(Base):
    __tablename__ = "file_uploads"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    file_type: Mapped[str] = mapped_column(Text, nullable=False)
    detected_target: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    detection_confidence: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="pending", server_default="pending")
    total_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    inserted_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    skipped_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    column_mapping: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    preview_data: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    temp_file_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    uploaded_by: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    file_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    scan_status: Mapped[str] = mapped_column(Text, nullable=False, default="clean", server_default="clean")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    committed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, default="", server_default="")
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    user_type: Mapped[str] = mapped_column(String(50), nullable=False, default="patient")
    mobile: Mapped[str | None] = mapped_column(String(50), server_default="")
    address: Mapped[str | None] = mapped_column(Text, server_default="")
    clinical_center: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    clinical_center_logo: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    role: Mapped[str] = mapped_column(String(50), nullable=False, default="user", server_default="user")
    allowed_modules: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default='["dashboard", "demographics", "gene_to_drug", "drug_to_gene", "support"]',
        server_default='["dashboard", "demographics", "gene_to_drug", "drug_to_gene", "support"]',
    )
    analysis_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    analysis_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=5, server_default="5")
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False, server_default="true")
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    mfa_enabled: Mapped[bool] = mapped_column(default=False, nullable=False, server_default="false")
    mfa_secret: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mfa_enrolled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    mfa_recovery_codes_hash: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    license_number: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    license_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    failed_login_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("password_hash LIKE '$2%'", name="ck_users_password_hash_bcrypt"),
        Index("idx_users_organization", "organization_id"),
        Index("uq_users_email_lower", func.lower(func.btrim(email)), unique=True),
    )


class UserRefreshToken(Base):
    __tablename__ = "user_refresh_tokens"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    token_family: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    replaced_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        Index("idx_user_refresh_tokens_user", "user_id", "revoked_at"),
    )


class PatientRegistration(Base):
    __tablename__ = "patient_registrations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    registration_type: Mapped[str] = mapped_column(String(20), nullable=False, default="patient", server_default="patient")
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    dob: Mapped[str | None] = mapped_column(String(50))
    age: Mapped[int | None] = mapped_column(Integer)
    gender: Mapped[str | None] = mapped_column(String(50))
    height: Mapped[float | None] = mapped_column(Numeric)
    weight: Mapped[float | None] = mapped_column(Numeric)
    address: Mapped[str | None] = mapped_column(Text)
    blood_pressure: Mapped[str | None] = mapped_column(String(100))
    lipid_profile: Mapped[str | None] = mapped_column(String(100))
    sugar_levels: Mapped[str | None] = mapped_column(String(100))
    temperature: Mapped[str | None] = mapped_column(String(100))
    clinical_patient_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="SET NULL"), nullable=True
    )
    sex_at_birth: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    gender_identity: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    date_of_birth_partial: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    age_value: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    age_unit: Mapped[Optional[str]] = mapped_column(Text, nullable=True, default="years", server_default="years")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "age_unit IS NULL OR age_unit IN ('days', 'weeks', 'months', 'years')",
            name="ck_patient_registrations_age_unit",
        ),
        Index("idx_patient_registrations_clinical_patient", "clinical_patient_id"),
    )


class KnowledgeRelease(Base):
    __tablename__ = "knowledge_releases"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    release_code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    source_authority: Mapped[str] = mapped_column(Text, nullable=False)
    cpic_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dpwg_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pharmvar_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    effective_date: Mapped[Optional[datetime]] = mapped_column(Date, nullable=True)
    license_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    checksum: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clinical_validation_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="unvalidated_provisional", server_default="unvalidated_provisional"
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    prepared_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    prepared_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    validated_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    validated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    approval_reference: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    retired_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    retired_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    normal_phenotype_policy: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    pgx_rules: Mapped[list["MasterPGXRule"]] = relationship(back_populates="release")

    __table_args__ = (
        CheckConstraint(
            "clinical_validation_status IN ('unvalidated_provisional', 'validated')",
            name="ck_knowledge_releases_validation_status",
        ),
        Index(
            "uq_one_active_release",
            text("(true)"),
            unique=True,
            postgresql_where=(is_active.is_(True)),
        ),
    )


class CanonicalDrug(Base):
    __tablename__ = "canonical_drugs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    canonical_name: Mapped[str] = mapped_column(Text, nullable=False)
    rxnorm_cui: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    atc_code: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    drug_class: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_combination: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    clinical_status: Mapped[str] = mapped_column(Text, nullable=False, default="active", server_default="active")
    brand_names: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    indication: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    release_id: Mapped[Optional[int]] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"))
    cpic_drug_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("cpic_drug.drugid", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    specialty_links: Mapped[list["CanonicalDrugSpecialty"]] = relationship(
        back_populates="drug", cascade="all, delete-orphan"
    )
    pgx_rules: Mapped[list["MasterPGXRule"]] = relationship(back_populates="canonical_drug")

    __table_args__ = (
        Index("idx_canonical_drugs_rxnorm", "rxnorm_cui"),
        Index(
            "uq_canonical_drugs_name_normalized",
            func.lower(func.btrim(canonical_name)),
            unique=True,
        ),
    )


class DrugComponent(Base):
    __tablename__ = "drug_components"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    parent_drug_id: Mapped[int] = mapped_column(ForeignKey("canonical_drugs.id", ondelete="CASCADE"), nullable=False)
    component_drug_id: Mapped[int] = mapped_column(ForeignKey("canonical_drugs.id", ondelete="RESTRICT"), nullable=False)
    strength_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("parent_drug_id", "component_drug_id", name="uq_drug_component_pair"),
        CheckConstraint("parent_drug_id <> component_drug_id", name="ck_drug_component_not_self"),
        Index("idx_drug_components_parent", "parent_drug_id"),
    )


class DrugAlias(Base):
    __tablename__ = "drug_aliases"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    canonical_drug_id: Mapped[int] = mapped_column(ForeignKey("canonical_drugs.id", ondelete="CASCADE"), nullable=False, index=True)
    alias_text: Mapped[str] = mapped_column(Text, nullable=False)
    alias_type: Mapped[str] = mapped_column(Text, nullable=False, default="generic", server_default="generic")
    is_ambiguous: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("alias_text", "canonical_drug_id", name="uq_drug_alias_pair"),
        Index("uq_drug_alias_unambiguous", func.lower(func.btrim(alias_text)), unique=True, postgresql_where=(is_ambiguous.is_(False))),
        Index("idx_drug_aliases_lower", func.lower(func.btrim(alias_text))),
    )


class MasterGene(Base):
    __tablename__ = "master_genes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    full_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chromosome: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    function: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pharmacogene_class: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mechanism: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    high_impact_drug_consequence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    release_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True
    )
    callable_from_snv: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    cpic_level_source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chrom: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cytoband: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    symbol_is_gene: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    cpic_level_clean: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_gene_symbol: Mapped[Optional[str]] = mapped_column(
        ForeignKey("cpic_gene.symbol", ondelete="SET NULL"), nullable=True
    )
    panel_display_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phenotype_system: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    default_star: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    panel_drugs: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    panel_sort_order: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    pgx_rules: Mapped[list["MasterPGXRule"]] = relationship(back_populates="gene")


class KnowledgeReleaseGene(Base):
    """Release-specific gene membership and metadata for shared gene identities."""

    __tablename__ = "knowledge_release_genes"

    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), primary_key=True
    )
    gene_symbol: Mapped[str] = mapped_column(
        ForeignKey("master_genes.symbol", ondelete="RESTRICT"), primary_key=True
    )
    full_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chromosome: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    function: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pharmacogene_class: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mechanism: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    high_impact_drug_consequence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    retrieved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    callable_from_snv: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    cpic_level_source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("idx_knowledge_release_genes_symbol", "gene_symbol"),)


class MasterVariant(Base):
    __tablename__ = "master_variants"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    gene_symbol: Mapped[str] = mapped_column(ForeignKey("master_genes.symbol", ondelete="RESTRICT"), nullable=False)
    rsid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chrom: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pos_grch37: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    pos_grch38: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    ref_allele: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    alt_allele: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    variant_type: Mapped[str] = mapped_column(Text, nullable=False, default="snv", server_default="snv")
    hgvs: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_structural_or_cnv: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False
    )
    forward_ref_grch37: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    forward_ref_grch38: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    forward_alts_grch37: Mapped[Optional[list[str]]] = mapped_column(ARRAY(Text), nullable=True)
    forward_alts_grch38: Mapped[Optional[list[str]]] = mapped_column(ARRAY(Text), nullable=True)
    forward_strand_verified: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    forward_source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    forward_retrieved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("idx_master_variants_gene", "gene_symbol"),
        Index("idx_master_variants_rsid", "rsid"),
        Index(
            "uq_master_variants_rsid_gene",
            "gene_symbol",
            func.lower(rsid),
            "release_id",
            unique=True,
            postgresql_where=(rsid.is_not(None) & (rsid != "")),
        ),
    )


class MasterAllele(Base):
    __tablename__ = "master_alleles"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    gene_symbol: Mapped[str] = mapped_column(ForeignKey("master_genes.symbol"), nullable=False)
    allele_name: Mapped[str] = mapped_column(Text, nullable=False)
    rsid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    hgvs: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    function_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    activity_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    frequency_global: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    frequency_african: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    frequency_asian: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    frequency_european: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    frequency_hispanic: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    is_reference_wildtype: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    requires_cnv_or_structural_assay: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("idx_master_alleles_gene", "gene_symbol"),
        Index(
            "uq_master_alleles_gene_name_lower",
            "gene_symbol",
            func.lower(func.btrim(allele_name)),
            "release_id",
            unique=True,
        ),
    )


class MasterPGXRule(Base):
    __tablename__ = "master_pgx_rules"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    rule_class: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    gene_symbol: Mapped[str] = mapped_column(
        ForeignKey("master_genes.symbol", name="fk_master_pgx_rules_gene", onupdate="CASCADE"),
        nullable=False,
    )
    allele_or_phenotype: Mapped[str] = mapped_column(Text, nullable=False)
    drug_name: Mapped[str] = mapped_column(Text, nullable=False)
    drug_aliases: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    severity: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    rationale: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dpwg_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommendation_key: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    normalized_phenotypes: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    condition_spec: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    source_authority: Mapped[str] = mapped_column(Text, nullable=False)
    source_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    classification: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    fda_label_flag: Mapped[str] = mapped_column(Text, nullable=False, server_default="none", default="none")
    valid_from_partial: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", default=False)
    approval_status: Mapped[str] = mapped_column(Text, nullable=False, server_default="draft", default="draft")
    approved_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    retrieved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    source_passage: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    needs_tier_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    cpic_recommendation_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    cpic_guideline_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    cpic_guideline_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    cpic_guideline_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    population: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_classification: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    implications: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    comments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tier_reviewed_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tier_reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    monitoring: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    alternatives_json: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    patient_message_template: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dose_directive: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    review_status: Mapped[str] = mapped_column(Text, nullable=False, default="pending", server_default="pending")
    review_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    indication: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    canonical_drug_id: Mapped[int] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=False
    )
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    gene: Mapped["MasterGene"] = relationship(back_populates="pgx_rules")
    canonical_drug: Mapped[Optional["CanonicalDrug"]] = relationship(back_populates="pgx_rules")
    release: Mapped[Optional["KnowledgeRelease"]] = relationship(back_populates="pgx_rules")

    __table_args__ = (
        CheckConstraint(
            "severity IN ('Critical', 'Major', 'Moderate', 'Minor', 'Minimal')",
            name="ck_master_pgx_rules_severity",
        ),
        CheckConstraint(
            "rule_class IN ('Class A', 'Class B', 'Class C', 'Informative')",
            name="ck_master_pgx_rules_class",
        ),
        CheckConstraint(
            "approval_status IN ('draft', 'approved', 'superseded')",
            name="ck_master_pgx_rules_approval_status",
        ),
        CheckConstraint(
            "review_status IN ('pending', 'approved', 'rejected', 'changes_requested', 'superseded')",
            name="ck_master_pgx_rules_review_status",
        ),
        CheckConstraint(
            "fda_label_flag IN ('boxed_warning', 'contraindication', 'dose_cap', 'informative', 'none')",
            name="ck_master_pgx_rules_fda_label_flag",
        ),
        CheckConstraint(
            "recommendation_key IS NULL OR recommendation_key IN ('TOXICITY', 'LACK OF EFFICACY', 'INCREASE', 'REDUCE', 'STANDARD', 'INFORMATIONAL')",
            name="ck_master_pgx_rules_rec_key",
        ),
        CheckConstraint(
            "(canonical_drug_id IS NULL) = (release_id IS NULL)",
            name="ck_master_pgx_rules_drug_release_pair",
        ),
        Index("idx_pgx_rules_gene", "gene_symbol"),
        Index("idx_pgx_rules_drug", "drug_name"),
        Index("idx_pgx_rules_class", "rule_class"),
        Index("idx_master_pgx_rules_review_status", "review_status"),
    )


class GeneMinCallableSet(Base):
    """Minimum-callable rsID set per gene (Phase 3, migration 013, unrun).

    Rows start approved=False with approved_by NULL; only a pharmacologist
    reviewer may approve a set, which then enables ASSESSED-tier calls.
    """

    __tablename__ = "gene_min_callable_set"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    gene: Mapped[str] = mapped_column(ForeignKey("master_genes.symbol", onupdate="CASCADE", ondelete="RESTRICT"), nullable=False, unique=True)
    required_rsids: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    optional_rsids: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    approved_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    assessed_allowed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "cardinality(required_rsids) > 0",
            name="ck_gene_min_callable_set_required_nonempty",
        ),
    )


class MasterDrugInteraction(Base):
    __tablename__ = "master_drug_interactions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    drug_a: Mapped[str] = mapped_column(Text, nullable=False)
    drug_b: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False)
    mechanism: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clinical_effect: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommendation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    drug_a_canonical_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=True
    )
    drug_b_canonical_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=True
    )
    release_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("idx_interactions_drug_a", "drug_a"),
        Index("idx_interactions_drug_b", "drug_b"),
    )


class MasterPhenoconversionRule(Base):
    __tablename__ = "master_phenoconversion_rules"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    perpetrator_drug: Mapped[str] = mapped_column(Text, nullable=False)
    target_enzyme: Mapped[str] = mapped_column(Text, nullable=False)
    effect: Mapped[str] = mapped_column(Text, nullable=False)
    phenotype_shift: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    activity_score_adjustment: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    clinical_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    perpetrator_canonical_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="SET NULL"), nullable=True
    )
    release_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("idx_phenoconv_drug", "perpetrator_drug"),
        Index("idx_phenoconv_enzyme", "target_enzyme"),
    )

class AlleleVariantMap(Base):
    __tablename__ = "allele_variant_map"

    allele_id: Mapped[int] = mapped_column(ForeignKey("master_alleles.id", ondelete="CASCADE"), primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("master_variants.id", ondelete="CASCADE"), primary_key=True)
    defining_allele: Mapped[str] = mapped_column(Text, nullable=False)
    defining_allele_forward: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_core_defining: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    role: Mapped[str] = mapped_column(Text, nullable=False, default="required", server_default="required")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("role IN ('required', 'informational', 'not_assayable')", name="ck_allele_variant_map_role"),
    )


class AssayPanel(Base):
    __tablename__ = "assay_panels"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    panel_code: Mapped[str] = mapped_column(Text, nullable=False)
    panel_name: Mapped[str] = mapped_column(Text, nullable=False)
    genome_build: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    covers_cnv: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    release_id: Mapped[Optional[int]] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index(
            "uq_assay_panels_release_code",
            "release_id",
            "panel_code",
            unique=True,
            postgresql_where=release_id.is_not(None),
        ),
    )


class AssayPanelVariant(Base):
    __tablename__ = "assay_panel_variants"

    panel_id: Mapped[int] = mapped_column(ForeignKey("assay_panels.id", ondelete="CASCADE"), primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("master_variants.id", ondelete="CASCADE"), primary_key=True)
    is_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")


class MasterSpecialty(Base):
    __tablename__ = "master_specialties"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    canonical_specialty_id: Mapped[Optional[str]] = mapped_column(ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    canonical_specialty: Mapped[Optional["MasterSpecialty"]] = relationship(
        remote_side="MasterSpecialty.id",
        foreign_keys=[canonical_specialty_id],
    )
    drug_links: Mapped[list["CanonicalDrugSpecialty"]] = relationship(back_populates="specialty")


class CanonicalDrugSpecialty(Base):
    __tablename__ = "canonical_drug_specialties"

    canonical_drug_id: Mapped[int] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="CASCADE"), primary_key=True
    )
    specialty_id: Mapped[str] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="RESTRICT"), primary_key=True
    )
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), primary_key=True
    )
    source: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    drug: Mapped["CanonicalDrug"] = relationship(back_populates="specialty_links")
    specialty: Mapped["MasterSpecialty"] = relationship(back_populates="drug_links")
    release: Mapped["KnowledgeRelease"] = relationship()

    __table_args__ = (
        PrimaryKeyConstraint(name="pk_canonical_drug_specialties"),
        CheckConstraint("length(btrim(source)) > 0", name="ck_canonical_drug_specialties_source_nonempty"),
        Index("idx_canonical_drug_specialties_specialty_release", "specialty_id", "release_id"),
        Index("idx_canonical_drug_specialties_release_drug", "release_id", "canonical_drug_id"),
    )


class MasterDiagnosticTest(Base):
    __tablename__ = "master_diagnostic_tests"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    specialty_id: Mapped[Optional[str]] = mapped_column(ForeignKey("master_specialties.id"), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    unit: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    loinc_code: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reference_low: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    reference_high: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    critical_low: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    critical_high: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    population_scope: Mapped[str] = mapped_column(Text, nullable=False, default="adult", server_default="adult")
    release_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class MasterDiagnosticTestAlias(Base):
    __tablename__ = "master_diagnostic_test_aliases"

    alias_test_id: Mapped[str] = mapped_column(Text, primary_key=True)
    canonical_test_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_diagnostic_tests.id", ondelete="RESTRICT"), nullable=True
    )
    legacy_specialty_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True
    )
    mapping_status: Mapped[str] = mapped_column(Text, nullable=False, default="proposed", server_default="proposed")
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ClinicalReport(Base):
    __tablename__ = "clinical_reports"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    report_type: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="SET NULL"), nullable=True
    )
    patient_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    patient_mrn: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Draft", server_default="Draft")
    version: Mapped[str] = mapped_column(Text, nullable=False, default="v1.0", server_default="v1.0")
    reporting_clinician: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reporting_clinician_reg: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewing_clinician: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewing_clinician_reg: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    verification_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    release_id: Mapped[Optional[int]] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True)
    source_file_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_file_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    source_input_encrypted: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    report_payload_encrypted: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    source_encryption_algorithm: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    encryption_key_id: Mapped[str] = mapped_column(Text, nullable=False, default="k1", server_default="k1")
    content_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    signed_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    signature_meaning: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    auth_method: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    legal_hold: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    legal_hold_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    retention_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    signoff_data: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    rule_mode: Mapped[str] = mapped_column(Text, nullable=False, default="approved_only", server_default="approved_only")
    ai_fallback_consent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    rule_set_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("status IN ('Draft', 'Final', 'Amended', 'Revoked', 'Superseded')", name="ck_clinical_reports_status"),
        CheckConstraint("rule_mode IN ('approved_only', 'provisional')", name="ck_clinical_reports_rule_mode"),
    )


class ClinicalReportVersion(Base):
    __tablename__ = "clinical_report_versions"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    report_id: Mapped[str] = mapped_column(ForeignKey("clinical_reports.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    content_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    signoff_data: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    change_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ClinicalReportShare(Base):
    __tablename__ = "clinical_report_shares"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    report_id: Mapped[str] = mapped_column(ForeignKey("clinical_reports.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recipient_email: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recipient_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    access_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    last_accessed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="ck_clinical_report_shares_expiry"),
        Index(
            "uq_clinical_report_shares_token_hash",
            "token_hash",
            unique=True,
            postgresql_where=(token_hash.is_not(None)),
        ),
    )


# ---------------------------------------------------------------------------
# Clinical CDS & Operations ORM Models (previously raw-SQL only)
# Note: The 11th non-ORM table `alembic_version` is Alembic's internal schema
# version tracker and is intentionally excluded from Base.metadata.
# ---------------------------------------------------------------------------


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    organization_type: Mapped[str] = mapped_column(Text, nullable=False, default="clinic", server_default="clinic")
    default_locale: Mapped[str] = mapped_column(Text, nullable=False, default="en", server_default="en")
    default_timezone: Mapped[str] = mapped_column(Text, nullable=False, default="UTC", server_default="UTC")
    settings: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    ai_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    ai_input_resolution_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    ai_dpa_reference: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    report_rule_mode: Mapped[str] = mapped_column(Text, nullable=False, default="approved_only", server_default="approved_only")
    ai_fallback_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    ai_free_recall_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    ai_max_items_per_report: Mapped[int] = mapped_column(Integer, nullable=False, default=25, server_default="25")
    ai_daily_cap: Mapped[int] = mapped_column(Integer, nullable=False, default=100, server_default="100")
    clinpgx_content_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    audit_updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    audit_updated_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("report_rule_mode IN ('approved_only', 'provisional')", name="ck_organizations_report_rule_mode"),
    )


class ClinicalPatient(Base):
    __tablename__ = "clinical_patients"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    mrn: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    gender: Mapped[str] = mapped_column(Text, nullable=False)
    date_of_birth_date: Mapped[Optional[datetime]] = mapped_column(Date, nullable=True)
    sex_at_birth: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    gender_identity: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    date_of_birth_partial: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    age_value: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    age_unit: Mapped[Optional[str]] = mapped_column(Text, nullable=True, default="years", server_default="years")
    legal_hold: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    legal_hold_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    erasure_requested_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    anonymized_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    phone: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    email: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attending_physician: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    specialty_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True
    )
    primary_diagnosis: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    indication: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    allergies: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    emergency_contact: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clinical_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    urgency_tier: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    specimen_type: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ancestry: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    hepatic_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    smoking_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    egfr_value: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    consent_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="Not recorded", server_default="Not recorded"
    )
    consent_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    consent_obtained_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_obtained_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    medication_reconciliation_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="not_recorded", server_default="not_recorded"
    )
    medication_reconciled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    medication_reconciled_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phi_encrypted_blob: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    encryption_key_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint(
            "age_unit IS NULL OR age_unit IN ('days', 'weeks', 'months', 'years')",
            name="ck_clinical_patients_age_unit",
        ),
    )


class PatientConsent(Base):
    __tablename__ = "patient_consents"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[str] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False
    )
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    consent_version: Mapped[str] = mapped_column(Text, nullable=False)
    actor_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_identity: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "scope IN ('pgx_analysis', 'cds_evaluation', 'external_sharing', 'ai_processing', 'research')",
            name="ck_patient_consents_scope",
        ),
        CheckConstraint("action IN ('granted', 'revoked')", name="ck_patient_consents_action"),
        Index("idx_patient_consents_lookup", "organization_id", "patient_id", "scope", desc("recorded_at"), desc("id")),
    )


class ClinicalMedicationList(Base):
    __tablename__ = "clinical_medication_list"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[str] = mapped_column(ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False)
    drug_name: Mapped[str] = mapped_column(Text, nullable=False)
    dose: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    frequency: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    route: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    indication: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prescriber: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    start_date: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    is_otc: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    is_supplement: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    is_prn: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ClinicalProtocolSelection(Base):
    __tablename__ = "clinical_protocol_selections"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[str] = mapped_column(ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False, unique=True)
    specialty_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True
    )
    selected_test_ids: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class ClinicalLabResult(Base):
    __tablename__ = "clinical_lab_results"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[str] = mapped_column(ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False)
    test_id: Mapped[str] = mapped_column(Text, nullable=False)
    canonical_test_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_diagnostic_tests.id", ondelete="SET NULL"), nullable=True
    )
    test_name: Mapped[str] = mapped_column(Text, nullable=False)
    specialty_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True
    )
    flag: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    baseline: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    target: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    hours_since_dose: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    observed_at: Mapped[Optional[datetime]] = mapped_column(Date, nullable=True)
    numeric_value: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    ucum_unit: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    unit_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True, default="known", server_default="known")
    loinc: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint(
            "unit_status IS NULL OR unit_status IN ('known', 'unknown', 'unrecognized')",
            name="ck_clinical_lab_results_unit_status",
        ),
    )


class ClinicalCDSEvaluation(Base):
    __tablename__ = "clinical_cds_evaluations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=True
    )
    specialty_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_specialties.id", ondelete="SET NULL"), nullable=True
    )
    primary_reason: Mapped[str] = mapped_column(Text, nullable=False)
    current_drug_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    current_drug_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    current_drug_rationale: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    contributing_factors: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    ranked_alternatives: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    phenoconversion_alerts: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    activity_scores: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    evidence_level: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    physician_decision: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    physician_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prescriber_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    release_id: Mapped[Optional[int]] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=True)
    engine_version: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    input_snapshot: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    matched_rule_ids: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ClinicalCDSDecision(Base):
    __tablename__ = "clinical_cds_decisions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    evaluation_id: Mapped[int] = mapped_column(
        ForeignKey("clinical_cds_evaluations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=True
    )
    decision: Mapped[str] = mapped_column(Text, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    signed_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    signer_name: Mapped[str] = mapped_column(Text, nullable=False)
    signer_license_number: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    auth_method: Mapped[str] = mapped_column(Text, nullable=False)
    signature_meaning: Mapped[str] = mapped_column(Text, nullable=False)
    signature_hash: Mapped[str] = mapped_column(Text, nullable=False)
    report_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_item_key: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "decision IN ('Approved', 'Modified', 'Deferred', 'Returned', 'Rejected')",
            name="ck_clinical_cds_decisions_val",
        ),
        Index("idx_clinical_cds_decisions_eval", "organization_id", "evaluation_id", desc("decided_at")),
    )


class ClinicalConsultReport(Base):
    __tablename__ = "clinical_consult_reports"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[str] = mapped_column(ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    full_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    consultant: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    signed: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    fhir_bundle: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ClinicalAuditLog(Base):
    __tablename__ = "clinical_audit_logs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    patient_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    user_identity: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    result: Mapped[str] = mapped_column(Text, nullable=False, default="success", server_default="success")
    record_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    previous_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    entry_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class AuditChainAnchor(Base):
    __tablename__ = "audit_chain_anchors"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    last_audit_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    entry_hash: Mapped[str] = mapped_column(Text, nullable=False)
    anchor_signature: Mapped[str] = mapped_column(Text, nullable=False)
    storage_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    anchored_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    anchored_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        Index("idx_audit_chain_anchors_org", "organization_id", desc("anchored_at")),
    )


class CDSHooksLog(Base):
    __tablename__ = "cds_hooks_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    hook_type: Mapped[str] = mapped_column(Text, nullable=False)
    patient_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    request_payload: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    response_cards: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    processing_time_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class DatasetManifest(Base):
    __tablename__ = "dataset_manifest"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    dataset_name: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    source_file: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_format: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    raw_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    deduped_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    manifest_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    loaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class MasterDiagnosticReferenceRange(Base):
    __tablename__ = "master_diagnostic_reference_ranges"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    test_id: Mapped[str] = mapped_column(
        ForeignKey("master_diagnostic_tests.id", ondelete="CASCADE"), nullable=False
    )
    age_group: Mapped[str] = mapped_column(Text, nullable=False, default="adult", server_default="adult")
    sex: Mapped[str] = mapped_column(Text, nullable=False, default="all", server_default="all")
    pregnancy_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="non_pregnant", server_default="non_pregnant"
    )
    reference_low: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    reference_high: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    critical_low: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    critical_high: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("test_id", "age_group", "sex", "pregnancy_status", name="uq_diag_ref_range"),
    )


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    user_email: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    user_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    subject: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="Standard", server_default="Standard")
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Open", server_default="Open")
    admin_reply: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class AiResolutionAudit(Base):
    __tablename__ = "ai_resolution_audit"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    request_id: Mapped[str] = mapped_column(Text, nullable=False)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    input_hash: Mapped[str] = mapped_column(Text, nullable=False)
    item_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    prompt_version: Mapped[str] = mapped_column(Text, nullable=False)
    model_id: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    accepted_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    edited_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    rejected_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    outcome: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "kind IN ('medication_list', 'lab_tests', 'genotype_file', 'ai_fallback')",
            name="ck_ai_res_audit_kind",
        ),
        CheckConstraint(
            "source IN ('typed', 'ocr', 'file_inspect', 'evidence_pack', 'free_recall')",
            name="ck_ai_res_audit_source",
        ),
        Index("idx_ai_resolution_audit_org_created", "organization_id", desc("created_at")),
        Index("idx_ai_resolution_audit_request_id", "request_id"),
    )


class RetiredRsidMapping(Base):
    __tablename__ = "retired_rsid_mappings"

    retired_rsid: Mapped[str] = mapped_column(Text, primary_key=True)
    canonical_rsid: Mapped[str] = mapped_column(Text, nullable=False)
    gene: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="dbSNP/PharmGKB", server_default="dbSNP/PharmGKB")
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    variant_class: Mapped[str] = mapped_column(Text, nullable=False, default="snv", server_default="snv")
    allele_equivalence_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint(
            "variant_class IN ('snv', 'repeat', 'indel', 'cnv', 'unknown')",
            name="ck_retired_rsid_variant_class",
        ),
    )


class PgxFileMapping(Base):
    __tablename__ = "pgx_file_mappings"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    request_id: Mapped[str] = mapped_column(Text, nullable=False)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    file_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    file_format: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    confirmed_mapping: Mapped[dict] = mapped_column(JSONB, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False, default="deterministic", server_default="deterministic")
    model_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    confirmed_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        Index("idx_pgx_file_mappings_org_req", "organization_id", "request_id"),
    )


class DrugGeneCurationAudit(Base):
    __tablename__ = "drug_gene_curation_audit"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    drug_name: Mapped[str] = mapped_column(Text, nullable=False)
    legacy_gene: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    pharmacologist_decision: Mapped[str] = mapped_column(Text, nullable=False)
    reference: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PatientDataRequest(Base):
    __tablename__ = "patient_data_requests"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False
    )
    request_type: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    requested_by_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    result_summary: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint("request_type IN ('export', 'erasure')", name="ck_patient_data_requests_type"),
        CheckConstraint(
            "status IN ('pending', 'completed', 'blocked_legal_hold', 'rejected')",
            name="ck_patient_data_requests_status",
        ),
        Index("idx_patient_data_requests_org_patient", "organization_id", "patient_id", desc("created_at")),
    )


class PatientPgxProfile(Base):
    __tablename__ = "patient_pgx_profiles"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False
    )
    gene_symbol: Mapped[Optional[str]] = mapped_column(
        ForeignKey("master_genes.symbol", ondelete="RESTRICT"), nullable=True
    )
    variant: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    genotype: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phenotype: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clinical_implication: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sample_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("samples.id", ondelete="SET NULL"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class PatientVitalsMeasurement(Base):
    __tablename__ = "patient_vitals_measurements"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False
    )
    weight_kg: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    height_cm: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    bp_systolic: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    bp_diastolic: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    heart_rate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    blood_type: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    row_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Sample(Base):
    __tablename__ = "samples"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("clinical_patients.id", ondelete="SET NULL"), nullable=True
    )
    sample_code: Mapped[str] = mapped_column(Text, nullable=False)
    source_format: Mapped[str] = mapped_column(Text, nullable=False)
    genome_build: Mapped[str] = mapped_column(Text, nullable=False)
    dosage_encoding: Mapped[str] = mapped_column(Text, nullable=False, default="unknown", server_default="unknown")
    dosage_counted_allele: Mapped[str] = mapped_column(Text, nullable=False, default="alt", server_default="alt")
    strand_convention: Mapped[str] = mapped_column(Text, nullable=False, default="unknown", server_default="unknown")
    convention_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    file_sha256: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    uploaded_by_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("organization_id", "sample_code", name="uq_samples_org_code"),
        CheckConstraint("genome_build IN ('GRCh37', 'GRCh38')", name="ck_samples_genome_build"),
        CheckConstraint(
            "dosage_encoding IN ('numeric_dosage_012', 'diploid_letters', 'plus_minus_strand', 'vcf_gt', 'unknown')",
            name="ck_samples_dosage_encoding",
        ),
        CheckConstraint("dosage_counted_allele IN ('alt', 'ref', 'effect', 'unknown')", name="ck_samples_counted_allele"),
    )


class SampleVariantCall(Base):
    __tablename__ = "sample_variant_calls"

    sample_id: Mapped[int] = mapped_column(ForeignKey("samples.id", ondelete="CASCADE"), primary_key=True)
    raw_variant_id: Mapped[str] = mapped_column(Text, primary_key=True)
    rsid_normalized: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    master_variant_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("master_variants.id", ondelete="SET NULL"), nullable=True
    )
    chrom: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pos: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    raw_genotype: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    alt_allele_count: Mapped[Optional[int]] = mapped_column(SmallInteger, nullable=True)
    alleles: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    call_status: Mapped[str] = mapped_column(Text, nullable=False, default="called", server_default="called")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("alt_allele_count IS NULL OR alt_allele_count IN (0, 1, 2)", name="ck_svc_alt_count"),
        CheckConstraint("call_status IN ('called', 'no_call', 'ambiguous', 'unparseable')", name="ck_svc_call_status"),
        {"postgresql_partition_by": "HASH (sample_id)"},
    )


class MasterAlleleAlias(Base):
    __tablename__ = "master_allele_aliases"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    allele_id: Mapped[int] = mapped_column(ForeignKey("master_alleles.id", ondelete="CASCADE"), nullable=False)
    gene_symbol: Mapped[str] = mapped_column(Text, nullable=False)
    alias_name: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("gene_symbol", "alias_name", name="uq_master_allele_aliases"),
        Index("idx_master_allele_aliases_allele", "allele_id"),
    )


class GenePhenotypeMap(Base):
    __tablename__ = "gene_phenotype_map"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    gene_symbol: Mapped[str] = mapped_column(Text, nullable=False)
    lookup_method: Mapped[str] = mapped_column(Text, nullable=False)
    min_score: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    max_score: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    function_pair: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    genotype_key: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phenotype: Mapped[str] = mapped_column(Text, nullable=False)
    release_id: Mapped[int] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    snapshot_version: Mapped[str] = mapped_column(Text, nullable=False)
    snapshot_retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("lookup_method IN ('activity_score', 'function_pair', 'genotype')", name="ck_gpm_lookup_method"),
        Index("idx_gpm_gene_release", "gene_symbol", "release_id"),
        Index("idx_gene_phenotype_map_release", "release_id"),
    )


class PhenotypeAlias(Base):
    __tablename__ = "phenotype_aliases"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    gene_symbol: Mapped[str] = mapped_column(Text, nullable=False)
    canonical_phenotype: Mapped[str] = mapped_column(Text, nullable=False)
    rule_phenotype: Mapped[str] = mapped_column(Text, nullable=False)
    needs_verification: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    release_id: Mapped[int] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("gene_symbol", "canonical_phenotype", "rule_phenotype", "release_id", name="uq_phenotype_aliases"),
        Index("idx_phenotype_aliases_gene_rel", "gene_symbol", "release_id"),
        Index("idx_phenotype_aliases_release", "release_id"),
    )


class GeneAssayLimitation(Base):
    __tablename__ = "gene_assay_limitations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    gene_symbol: Mapped[str] = mapped_column(Text, nullable=False)
    unassessed_alleles: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=text("ARRAY[]::text[]")
    )
    downgrade_normal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    note: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    needs_pharmacologist_review: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    release_id: Mapped[int] = mapped_column(ForeignKey("knowledge_releases.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("gene_symbol", "release_id", name="uq_gene_assay_limitations_gene_rel"),
        Index("idx_gene_assay_limitations_release", "release_id"),
    )


class PgxAiFallbackCache(Base):
    __tablename__ = "pgx_ai_fallback_cache"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    cache_key: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    gene_symbol: Mapped[str] = mapped_column(Text, nullable=False)
    phenotype: Mapped[str] = mapped_column(Text, nullable=False)
    drug_name: Mapped[str] = mapped_column(Text, nullable=False)
    mode: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_pack_hash: Mapped[str] = mapped_column(Text, nullable=False)
    prompt_version: Mapped[str] = mapped_column(Text, nullable=False)
    model_id: Mapped[str] = mapped_column(Text, nullable=False)
    request_id: Mapped[str] = mapped_column(Text, nullable=False)
    response_payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class DataSourceLicense(Base):
    __tablename__ = "data_source_licenses"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    source_key: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    source_authority: Mapped[str] = mapped_column(Text, nullable=False)
    license_name: Mapped[str] = mapped_column(Text, nullable=False)
    license_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attribution_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    commercial_use_allowed: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    share_alike: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    quoted_from: Mapped[str] = mapped_column(Text, nullable=False)
    is_adaptation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("status IN ('stated', 'not_stated')", name="data_source_licenses_status_check"),
    )


class ReferenceCitation(Base):
    __tablename__ = "reference_citations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    pmid: Mapped[Optional[str]] = mapped_column(Text, unique=True, nullable=True)
    authors: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    title: Mapped[str] = mapped_column(Text, nullable=False)
    journal: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    volume: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pages: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    doi: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(
        Text, nullable=False, default="clinpgx_guideline_annotations", server_default="clinpgx_guideline_annotations"
    )
    source_authority: Mapped[str] = mapped_column(Text, nullable=False)
    license_id: Mapped[int] = mapped_column(
        ForeignKey("data_source_licenses.id", ondelete="RESTRICT"), nullable=False
    )
    cpic_pub_id: Mapped[Optional[int]] = mapped_column(Integer, unique=True, nullable=True)
    guidelineid: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    month: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    pmcid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    highlighted_on_site: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    fulltext_file: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cpic_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        Index("idx_reference_citations_license_id", "license_id"),
        Index(
            "idx_reference_citations_guidelineid",
            "guidelineid",
            postgresql_where=(guidelineid.is_not(None)),
        ),
    )


class ClinicalLabConfig(Base):
    __tablename__ = "clinical_lab_config"

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True
    )
    laboratory_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    accreditation_line: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    medical_director_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    medical_director_credentials: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    signature_label: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ProductLinkReview(Base):
    __tablename__ = "product_link_review"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    candidate_canonical_drug_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("canonical_drugs.id", ondelete="CASCADE"), nullable=True
    )
    match_method: Mapped[str] = mapped_column(Text, nullable=False)
    similarity_score: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    candidate_names: Mapped[Optional[list]] = mapped_column(
        JSONB, nullable=True, default=list, server_default=text("'[]'::jsonb")
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, default="pending", server_default="pending")
    reviewed_by: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        CheckConstraint("status IN ('pending', 'approved', 'rejected')", name="ck_product_link_review_status"),
        Index("idx_product_link_review_product", "product_id"),
        Index("idx_product_link_review_candidate_drug", "candidate_canonical_drug_id"),
        Index("idx_product_link_review_status", "status"),
    )
