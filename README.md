# PharmaSafe PGx™ · Global Pharmacogenomic Clinical Decision Support Platform

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-7.3-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev)
[![Database](https://img.shields.io/badge/PostgreSQL-16%20Relational-4169E1?style=flat&logo=postgresql&logoColor=white)](https://postgresql.org)

PharmaSafe PGx™ is an enterprise-grade precision pharmacotherapy and medication-safety platform designed to prevent adverse drug reactions (ADRs), model drug-drug-gene phenoconversions, and guide individualized prescribing at bedside and in outpatient specialty clinics globally.

The application adheres strictly to the **10-Stage Clinical Medication-Safety Workflow** governed by CPIC (ClinPGx), DPWG, FDA Table of Pharmacogenetic Associations, and EMA clinical guidance.

---

## 🏛️ Clean Repository Architecture

The entire platform is organized cleanly into **two core application tiers** backed by a unified PostgreSQL relational database:

```text
pgx/
├── backend/                       # Unified FastAPI Backend & Clinical CDS Engine
│   ├── app/
│   │   ├── main.py                # Single ASGI Application Entrypoint (55+ endpoints)
│   │   ├── config.py              # Environment & Database Configuration
│   │   ├── database.py            # Async Engine & Session Factory (PostgreSQL)
│   │   ├── schemas.py             # Pydantic v2 Models & FHIR Genomic Schemas
│   │   ├── routers/               # Modular Endpoints
│   │   │   ├── cds_workflow.py    # 10-Stage PGx Clinical Decision Support API
│   │   │   ├── catalog.py         # Drug & OTC Search & Alpha-Catalog
│   │   │   ├── pharma.py          # Interactions, Food, & Symptoms
│   │   │   ├── pgx.py             # Genomic Variant Analysis & CPIC Lookups
│   │   │   ├── prescription.py    # MediScript Vision OCR Extraction
│   │   │   ├── auth.py            # JWT Authentication & Role-Based Access
│   │   │   └── upload.py          # Clinical Dataset Importer
│   │   └── services/
│   │       ├── cds_engine_service.py   # Algorithmic Rules, Class A/B Hard Stops
│   │       └── pgx_engine_service.py   # Allele Translation & Diplotype Calling
│   ├── tests/                     # Automated Test Suite (pytest)
│   └── requirements.txt           # Python Dependencies
│
├── frontend/                      # Modern React Single Page Application
│   ├── src/
│   │   ├── ClinicalCDS/           # Complete 10-Stage Clinical CDS Suite
│   │   │   ├── ClinicalCDSPage.jsx# Clinical Census, LOINC Labs, CDS, Sign-off, Wallet Card
│   │   │   └── ClinicalCDS.css    # Pure Blue & White Clinical Design System
│   │   ├── DrugInfo/              # Drug & OTC Monograph Directory
│   │   ├── DrugInteraction/       # Multi-Drug Interaction & Severity Matrix
│   │   ├── Pharmaco/              # Patient Pharmacogenomic Report Generator
│   │   ├── Workspace/             # Clinical Workspace & Prescription Scanner
│   │   ├── Home/                  # Healthcare Institutional Landing Page
│   │   └── Layout/                # Top Header & Primary Navigation
│   └── package.json               # Node.js Dependencies (React 19, Vite, Lucide)
│
├── data/                          # Pharmaceutical Datasets & Raw Sources
│   └── raw/                       # Original Verified Source Datasets & SQL Backups
│
├── docker-compose.yml             # Root Multi-Service Orchestrator (PostgreSQL 16)
├── PGx Medication-Safety Workflow (v1.0).md  # Authoritative Clinical Specification
└── README.md                      # Platform Documentation
```

---

## 🗄️ Relational Database Schema (`PostgreSQL pgx_platform`)

All catalog products, monographs, genomic literature, diagnostic tests, patient census records, and regulatory audit trails reside in a **single consolidated PostgreSQL database** (`pgx_platform`) configured with pg_trgm trigram indexing, GIN indexes, foreign keys, and JSONB clinical structures.

### 1. Master Catalog Tables
- **`products`** (644,177 rows): Standardized product catalog uniting ethical prescription (`DRUG`) and over-the-counter (`OTC`) products with image URLs, manufacturer brands, therapeutic categories, and prescription status.
- **`pgx_annotations`** (19,290 rows): PharmGKB automated annotations with gene symbols, chemical names, evidence levels, and PMIDs.
- **`master_genes`** (17 rows): Curated master pharmacogenes (`CYP2D6`, `CYP2C19`, `CYP2C9`, `VKORC1`, `DPYD`, `TPMT`, `NUDT15`, `SLCO1B1`, `HLA-B`, `HLA-A`, `CYP3A4`, `CYP3A5`, `G6PD`, `SLC22A1`, `UGT1A1`) with CPIC levels and chromosome mapping.
- **`master_alleles`** (32 rows): CPIC star-alleles with standardized activity scores (0.0 to 2.0) and ancestral frequencies (African, Asian, European, Hispanic).
- **`master_specialties`** (12 rows): The 12 clinical specialties (Oncology, Cardiology, Endocrinology, Nephrology, Psychiatry, Neurological, Infections, Immunosuppressant, Pain, Rheumatology, GI, Urology).
- **`master_diagnostic_tests`** (205 rows): Standardized diagnostic test catalog with LOINC codes, clinical purpose, data types, units, and reference intervals.
- **`master_pgx_rules`** (8 rows): Authoritative FDA Boxed Warning and CPIC dosing rules (e.g. Capecitabine/DPYD*2A Class A, Abacavir/HLA-B*57:01 Class A, Warfarin/CYP2C9 Class B).
- **`master_phenoconversion_rules`** (11 rows): Dynamic cytochrome inhibitor/inducer rules adjusting genotype-predicted activity scores to phenotypic scores.
- **`master_drug_interactions`** (6 rows): High-risk drug-drug interaction matrix with pharmacokinetic mechanisms and clinical management guidance.
- **`dataset_manifest`** (6 rows): Live dataset audit tracking source files, version timestamps, and row counts.

### 2. Clinical Workflow Linked Tables (Relational to `clinical_patients.id`)
- **`clinical_patients`**: Master patient registry tracking MRN, demographics, vitals, primary diagnosis, current medication regimen, genomic biomarker profile, and urgency tier.
- **`clinical_protocol_selections`**: Ordered diagnostic panels for each patient case (`patient_id` FK).
- **`clinical_lab_results`**: LOINC standardized biomarker readings and star-allele calls (`patient_id` FK).
- **`clinical_medication_list`**: Active medication reconciliation records including prescription, OTC, and herbal supplements.
- **`clinical_cds_evaluations`**: Algorithmic decision support evaluations, phenoconversion shifts, and ranked therapeutic alternatives (`patient_id` FK).
- **`clinical_consult_reports`**: Formal EHR consultation documentation notes (`patient_id` FK).
- **`clinical_audit_logs`**: Immutable 21 CFR Part 11 / GDPR regulatory compliance audit trail (`patient_id` FK).

---

## 🔬 10-Stage Clinical Safety Workflow

```text
Stage 1: Trigger & Triage ─────────────► Hospital Caseload Census, Urgency Tiers (STAT / Expedited)
Stage 2: Registration & Consent ──────► Identity check, Vitals, Adherence, Mandatory Consent Gates
Stage 3 & 4: Protocol & Orders ───────► Class A Pre-Treatment Checks, LOINC Diagnostic Orders
Stage 5: Lab & Genotype Entry ────────► LOINC Standardized Biomarkers, "Missing is never normal"
Stage 6 & 7: CDS & Phenoconversion ───► Dual-Layer translation, Hard Stop alerts, Ranked Alternatives
Stage 8: Clinician Sign-Off ──────────► Prescriber review: Accept / Modify / Override with Rationale
Stage 9: Consult Report & Wallet Card ─► Formal EHR Document, Printable PDF, QR Emergency Wallet Card
Stage 10: Audit Trail & Compliance ───► 21 CFR Part 11 immutable audit ledger of all clinical actions
```

---

## 🚀 Quickstart Guide

### Prerequisites
- **Python 3.11+**
- **Node.js 18+ & npm**
- **PostgreSQL 14+ (PostgreSQL 16 recommended)**

### 1. Backend Setup
```bash
cd backend
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env with your PostgreSQL credentials:
# DATABASE_URL=postgresql+asyncpg://postgres:password@localhost:5432/pgx_platform
# DATABASE_URL_SYNC=postgresql://postgres:password@localhost:5432/pgx_platform

# Run database migrations and seed reference data:
alembic upgrade head
# Current migration head: 010 (identity, organization scope, MFA enrollment metadata, audit hash chain, explicit genetic-data consent, and medication reconciliation status)
python -m scripts.seed_postgres_clinical
python -m scripts.validate

# Start backend server:
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload \
  --reload-dir app --reload-exclude "*.pyc" --reload-exclude "__pycache__"
```

### 2. Frontend Setup
```bash
cd ../frontend
npm install
npm run dev
```

### 3. Docker Compose (Full Stack)
```bash
docker compose up -d
```

### 4. Production deployment

The root Compose stack is the production deployment path. It builds the
backend and frontend images, keeps PostgreSQL and Redis on private networks,
requires secrets instead of using defaults, and exposes only the frontend.

```bash
cp .env.production.example .env
# Replace every placeholder. URL-encode special characters in database passwords.
docker compose config --quiet
docker compose run --rm backend alembic upgrade head
docker compose up -d --build
docker compose ps
curl -fsS http://localhost/api/health
```

For a public deployment, terminate TLS at a managed load balancer or a
reverse proxy in front of this stack, set `ALLOWED_ORIGINS` to the exact HTTPS
origin, and do not expose ports 5432, 6379, or 8000. Back up the `pgdata`
volume before upgrades:

```bash
docker compose exec -T db pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > backup.sql
docker compose pull
docker compose run --rm backend alembic upgrade head
docker compose up -d --build
```

Do not commit `.env`; rotate any API key that was previously placed in a
Compose file or shared in shell history.

---

## 📜 Regulatory Governance & Clinical Compliance

- **CPIC Level A/B Rules**: ClinPGx peer-reviewed gene-drug dosing algorithms.
- **FDA Boxed Warnings**: Contraindicated therapies flagged as Hard Stops (Class A).
- **21 CFR Part 11 & GDPR**: Cryptographic SHA-256 digital signatures on clinician sign-offs and immutable audit logs.
- **HL7 FHIR Genomics STU3**: Standardized FHIR `DiagnosticReport` outputs with LOINC coding and emergency wallet card generation.
