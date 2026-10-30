"""
ORM models for the unified Postgres schema.

Two original tables (from ETL):
  * Product          -- every DRUG and OTC item in the catalog
  * PgxAnnotation    -- pharmacogenomics annotations

One new table (from upload system):
  * FileUpload       -- tracks every file upload through its lifecycle

Both Product and PgxAnnotation now carry a row_hash column used for
full-record deduplication on upload: a new record is skipped only if
ALL its field values exactly match an existing row, not just the ID.
"""
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, DateTime, Numeric, Text, Integer, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    product_type: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    original_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    brand: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    generic_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mrp: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mrp_value: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)
    primary_use: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    side_effects: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    directions_for_use: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prescription_required: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    alpha_section: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    category: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)

    # Full-record deduplication fingerprint (migration 002)
    row_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def tag(self) -> str:
        pt = (self.product_type or "").lower()
        return "OTC" if "otc" in pt else "DRUG"


class PgxDrugMonograph(Base):
    """Curated clinical pharmacogenomic drug monographs from CPIC / PharmGKB."""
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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PgxAnnotation(Base):
    __tablename__ = "pgx_annotations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    chemical_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)
    gene_symbols: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pmid: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    variation_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    annotation_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_data: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)

    # Full-record deduplication fingerprint (migration 002)
    row_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FileUpload(Base):
    """Tracks every file upload from receipt through preview to commit."""

    __tablename__ = "file_uploads"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    file_type: Mapped[str] = mapped_column(Text, nullable=False)      # CSV|XLSX|JSON|TXT|PDF|DOCX
    detected_target: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # products|pgx_annotations|prescription
    detection_confidence: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)

    # pending → previewed → committed | failed
    status: Mapped[str] = mapped_column(Text, nullable=False, default="pending", index=True)

    total_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    inserted_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    skipped_rows: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Auto-detected column mapping stored for the confirm step
    column_mapping: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    # First 10 rows after mapping applied (for preview UI)
    preview_data: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    # Temp file path on disk (cleaned after commit)
    temp_file_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    committed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), default="")
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    user_type: Mapped[str] = mapped_column(String(50), nullable=False, default="patient")
    mobile: Mapped[str | None] = mapped_column(String(50))
    address: Mapped[str | None] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(50), default="user")
    allowed_modules: Mapped[str] = mapped_column(Text, default='["gene_to_drug"]')
    analysis_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    analysis_limit: Mapped[int] = mapped_column(Integer, default=5, server_default="5")
    is_active: Mapped[bool] = mapped_column(default=True, server_default="true")
    organization_id: Mapped[str] = mapped_column(Text, default="default", server_default="default", index=True)
    mfa_enabled: Mapped[bool] = mapped_column(default=False, server_default="false")
    mfa_secret: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mfa_enrolled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )


class PatientRegistration(Base):
    __tablename__ = "patient_registrations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    organization_id: Mapped[str] = mapped_column(Text, default="default", server_default="default", index=True)

    registration_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="patient",
    )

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

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
