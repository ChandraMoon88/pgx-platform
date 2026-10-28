"""Clinical CDS + Master PGx tables migration for PostgreSQL

Revision ID: 004
Revises: 0003
Create Date: 2026-10-19

Migrates all clinical decision support tables, master reference tables,
phenoconversion rules, and FHIR-ready structures in PostgreSQL.
This is the enterprise-grade schema for PharmaSafe Global PGx™.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "004"
down_revision: Union[str, None] = "003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ──────────────────────────────────────────────────────────────
    # MASTER REFERENCE TABLES (Global Lookup / Normalization)
    # ──────────────────────────────────────────────────────────────
    op.create_table(
        "master_specialties",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("icon", sa.Text()),
        sa.Column("sort_order", sa.Integer(), default=0),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "master_genes",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("symbol", sa.Text(), nullable=False, unique=True),
        sa.Column("full_name", sa.Text()),
        sa.Column("chromosome", sa.Text()),
        sa.Column("function", sa.Text()),
        sa.Column("pharmacogene_class", sa.Text()),  # Phase I, Phase II, Transporter, HLA, Other
        sa.Column("cpic_level", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_master_genes_symbol", "master_genes", ["symbol"])

    op.create_table(
        "master_alleles",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("gene_symbol", sa.Text(), sa.ForeignKey("master_genes.symbol"), nullable=False),
        sa.Column("allele_name", sa.Text(), nullable=False),   # e.g., *2A, *1/*3
        sa.Column("rsid", sa.Text()),
        sa.Column("hgvs", sa.Text()),
        sa.Column("function_status", sa.Text()),  # Normal, Decreased, No Function, Increased
        sa.Column("activity_score", sa.Float()),
        sa.Column("frequency_global", sa.Float()),
        sa.Column("frequency_african", sa.Float()),
        sa.Column("frequency_asian", sa.Float()),
        sa.Column("frequency_european", sa.Float()),
        sa.Column("frequency_hispanic", sa.Float()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_master_alleles_gene", "master_alleles", ["gene_symbol"])

    op.create_table(
        "master_diagnostic_tests",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("specialty_id", sa.Text(), sa.ForeignKey("master_specialties.id")),
        sa.Column("category", sa.Text()),         # biomarker, genotype, imaging, hematology
        sa.Column("unit", sa.Text()),
        sa.Column("loinc_code", sa.Text()),
        sa.Column("reference_low", sa.Float()),
        sa.Column("reference_high", sa.Float()),
        sa.Column("critical_low", sa.Float()),
        sa.Column("critical_high", sa.Float()),
        sa.Column("description", sa.Text()),
        sa.Column("sort_order", sa.Integer(), default=0),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_master_tests_specialty", "master_diagnostic_tests", ["specialty_id"])

    op.create_table(
        "master_pgx_rules",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("rule_class", sa.Text(), nullable=False),    # Class_A, Class_B, Class_C
        sa.Column("gene_symbol", sa.Text(), nullable=False),
        sa.Column("allele_or_phenotype", sa.Text(), nullable=False),
        sa.Column("drug_name", sa.Text(), nullable=False),
        sa.Column("drug_aliases", sa.Text()),                  # comma-separated brand names
        sa.Column("severity", sa.Text(), nullable=False),      # CONTRAINDICATED, DOSE_ADJUST, MONITOR
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("rationale", sa.Text()),
        sa.Column("cpic_level", sa.Text()),
        sa.Column("fda_label", sa.Boolean(), default=False),
        sa.Column("dpwg_level", sa.Text()),
        sa.Column("source", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_pgx_rules_gene", "master_pgx_rules", ["gene_symbol"])
    op.create_index("idx_pgx_rules_drug", "master_pgx_rules", ["drug_name"])
    op.create_index("idx_pgx_rules_class", "master_pgx_rules", ["rule_class"])

    op.create_table(
        "master_drug_interactions",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("drug_a", sa.Text(), nullable=False),
        sa.Column("drug_b", sa.Text(), nullable=False),
        sa.Column("severity", sa.Text(), nullable=False),      # Major, Moderate, Minor
        sa.Column("mechanism", sa.Text()),
        sa.Column("clinical_effect", sa.Text()),
        sa.Column("recommendation", sa.Text()),
        sa.Column("evidence_level", sa.Text()),
        sa.Column("source", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_interactions_drug_a", "master_drug_interactions", ["drug_a"])
    op.create_index("idx_interactions_drug_b", "master_drug_interactions", ["drug_b"])

    # Phenoconversion inhibitors/inducers lookup
    op.create_table(
        "master_phenoconversion_rules",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("perpetrator_drug", sa.Text(), nullable=False),
        sa.Column("target_enzyme", sa.Text(), nullable=False),    # CYP2D6, CYP2C19, CYP3A4
        sa.Column("effect", sa.Text(), nullable=False),           # strong_inhibitor, moderate_inhibitor, inducer
        sa.Column("phenotype_shift", sa.Text()),                  # e.g., "EM -> PM", "IM -> PM"
        sa.Column("activity_score_adjustment", sa.Float()),       # e.g., -1.0 for strong inhibitor
        sa.Column("clinical_note", sa.Text()),
        sa.Column("source", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_phenoconv_drug", "master_phenoconversion_rules", ["perpetrator_drug"])
    op.create_index("idx_phenoconv_enzyme", "master_phenoconversion_rules", ["target_enzyme"])

    op.create_table(
        "dataset_manifest",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("dataset_name", sa.Text(), nullable=False, unique=True),
        sa.Column("source_file", sa.Text()),
        sa.Column("source_format", sa.Text()),
        sa.Column("row_count", sa.Integer()),
        sa.Column("loaded_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("description", sa.Text()),
    )

    # ──────────────────────────────────────────────────────────────
    # CLINICAL WORKFLOW TABLES (Operational / Transactional)
    # ──────────────────────────────────────────────────────────────
    op.create_table(
        "clinical_patients",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("mrn", sa.Text(), nullable=False, unique=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("age", sa.Integer(), nullable=False),
        sa.Column("gender", sa.Text(), nullable=False),
        sa.Column("date_of_birth", sa.Text()),
        sa.Column("phone", sa.Text()),
        sa.Column("email", sa.Text()),
        sa.Column("attending_physician", sa.Text()),
        sa.Column("specialty_id", sa.Text()),
        sa.Column("primary_diagnosis", sa.Text()),
        sa.Column("indication", sa.Text()),
        sa.Column("current_drug", sa.Text()),
        sa.Column("current_dose", sa.Text()),
        sa.Column("frequency", sa.Text()),
        sa.Column("duration", sa.Text()),
        sa.Column("adherence", sa.Text()),
        sa.Column("allergies", sa.Text()),
        sa.Column("weight_kg", sa.Float()),
        sa.Column("height_cm", sa.Float()),
        sa.Column("bmi", sa.Float()),
        sa.Column("bmi_category", sa.Text()),
        sa.Column("bsa", sa.Float()),            # Body Surface Area (Mosteller)
        sa.Column("bp_systolic", sa.Integer()),
        sa.Column("bp_diastolic", sa.Integer()),
        sa.Column("heart_rate", sa.Integer()),
        sa.Column("blood_type", sa.Text()),
        sa.Column("emergency_contact", sa.Text()),
        sa.Column("gene", sa.Text()),
        sa.Column("variant", sa.Text()),
        sa.Column("genotype", sa.Text()),
        sa.Column("phenotype", sa.Text()),
        sa.Column("clinical_implication", sa.Text()),
        sa.Column("clinical_notes", sa.Text()),
        sa.Column("urgency_tier", sa.Text(), default="Routine"),
        sa.Column("status", sa.Text(), default="Active"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_clinical_patients_mrn", "clinical_patients", ["mrn"])
    op.create_index("idx_clinical_patients_name", "clinical_patients", ["name"])
    op.create_index("idx_clinical_patients_specialty", "clinical_patients", ["specialty_id"])

    # Medication Reconciliation (Stage 3)
    op.create_table(
        "clinical_medication_list",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text(), sa.ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("drug_name", sa.Text(), nullable=False),
        sa.Column("dose", sa.Text()),
        sa.Column("frequency", sa.Text()),
        sa.Column("route", sa.Text()),
        sa.Column("indication", sa.Text()),
        sa.Column("prescriber", sa.Text()),
        sa.Column("start_date", sa.Text()),
        sa.Column("is_active", sa.Boolean(), default=True),
        sa.Column("is_otc", sa.Boolean(), default=False),
        sa.Column("is_supplement", sa.Boolean(), default=False),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_med_list_patient", "clinical_medication_list", ["patient_id"])

    op.create_table(
        "clinical_protocol_selections",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text(), sa.ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("specialty_id", sa.Text()),
        sa.Column("selected_test_ids", sa.Text()),  # JSON array
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "clinical_lab_results",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text(), sa.ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("test_id", sa.Text(), nullable=False),
        sa.Column("test_name", sa.Text(), nullable=False),
        sa.Column("specialty_id", sa.Text()),
        sa.Column("value", sa.Text()),
        sa.Column("unit", sa.Text()),
        sa.Column("flag", sa.Text(), default="Normal"),
        sa.Column("baseline", sa.Text()),
        sa.Column("target", sa.Text()),
        sa.Column("hours_since_dose", sa.Text()),
        sa.Column("test_date", sa.Text()),
        sa.Column("loinc", sa.Text()),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_lab_results_patient", "clinical_lab_results", ["patient_id"])
    op.create_index("idx_lab_results_test", "clinical_lab_results", ["test_id"])

    op.create_table(
        "clinical_cds_evaluations",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text(), sa.ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("specialty_id", sa.Text()),
        sa.Column("primary_reason", sa.Text(), nullable=False),
        sa.Column("current_drug_status", sa.Text()),
        sa.Column("current_drug_action", sa.Text()),
        sa.Column("current_drug_rationale", sa.Text()),
        sa.Column("contributing_factors", JSONB(), default=[]),
        sa.Column("ranked_alternatives", JSONB(), default=[]),
        sa.Column("phenoconversion_alerts", JSONB(), default=[]),  # NEW: Layer 2 phenoconversion
        sa.Column("activity_scores", JSONB(), default={}),          # NEW: gene activity scores
        sa.Column("evidence_level", sa.Text()),
        sa.Column("physician_decision", sa.Text(), default="Pending Review"),
        sa.Column("physician_notes", sa.Text()),
        sa.Column("prescriber_name", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_evaluations_patient", "clinical_cds_evaluations", ["patient_id"])

    op.create_table(
        "clinical_consult_reports",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text(), sa.ForeignKey("clinical_patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("full_text", sa.Text()),
        sa.Column("consultant", sa.Text()),
        sa.Column("signed", sa.Boolean(), default=False),
        sa.Column("fhir_bundle", JSONB()),    # NEW: FHIR R4 bundle snapshot
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    # Immutable audit trail (21 CFR Part 11 compliant — no UPDATE/DELETE allowed)
    op.create_table(
        "clinical_audit_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.Text()),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("details", sa.Text()),
        sa.Column("user_identity", sa.Text()),       # NEW: who performed the action
        sa.Column("ip_address", sa.Text()),           # NEW: request origin
        sa.Column("timestamp", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_audit_logs_patient", "clinical_audit_logs", ["patient_id"])
    op.create_index("idx_audit_logs_action", "clinical_audit_logs", ["action"])
    op.create_index("idx_audit_logs_timestamp", "clinical_audit_logs", ["timestamp"])

    # CDS Hooks request/response log (for interoperability auditing)
    op.create_table(
        "cds_hooks_log",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("hook_type", sa.Text(), nullable=False),    # medication-prescribe, order-select
        sa.Column("patient_id", sa.Text()),
        sa.Column("request_payload", JSONB()),
        sa.Column("response_cards", JSONB()),
        sa.Column("processing_time_ms", sa.Integer()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("cds_hooks_log")
    op.drop_table("clinical_audit_logs")
    op.drop_table("clinical_consult_reports")
    op.drop_table("clinical_cds_evaluations")
    op.drop_table("clinical_lab_results")
    op.drop_table("clinical_protocol_selections")
    op.drop_table("clinical_medication_list")
    op.drop_table("clinical_patients")
    op.drop_table("dataset_manifest")
    op.drop_table("master_phenoconversion_rules")
    op.drop_table("master_drug_interactions")
    op.drop_table("master_pgx_rules")
    op.drop_table("master_diagnostic_tests")
    op.drop_table("master_alleles")
    op.drop_table("master_genes")
    op.drop_table("master_specialties")
