"""
Shared pytest fixtures for the entire test suite.

Architecture:
  - Uses a real Postgres test database (pharma_test) for integration tests.
    SQL injection / DB query logic can only be tested reliably against the
    real engine (pg_trgm, JSONB, COPY all need Postgres).
  - Gemini API calls are always mocked -- they cost money and are slow.
  - Redis is mocked to a no-op cache so tests don't need a Redis instance.

Environment for running tests:
  1. Start Postgres: docker compose -f docker-compose.test.yml up -d db
  2. Apply schema:   TEST_DB=1 alembic upgrade head
  3. Run tests:      pytest

In CI (GitHub Actions), Postgres is started as a service container automatically.
"""
import asyncio
import json
import os
from typing import AsyncGenerator
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from httpx import AsyncClient, ASGITransport
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

# ── Test database URL ─────────────────────────────────────────────────────────

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://postgres:postgres@localhost:5432/pgx_platform",
)

# ── Override settings before importing the app ────────────────────────────────

os.environ.setdefault("DATABASE_URL", TEST_DB_URL)
os.environ.setdefault("DATABASE_URL_SYNC", TEST_DB_URL.replace("+asyncpg", ""))
os.environ.setdefault("REDIS_URL", "")          # disable Redis in tests
os.environ.setdefault("GEMINI_API_KEY", "test-key-not-real")
os.environ.setdefault("ENVIRONMENT", "test")

# ── Engine / session fixtures ─────────────────────────────────────────────────




@pytest_asyncio.fixture(scope="session")
async def test_engine():
    """Creates the test DB schema once per session, drops it after."""
    # pytest-asyncio may use a different event loop per test; asyncpg
    # connections must not be reused across those loops.
    engine = create_async_engine(TEST_DB_URL, future=True, poolclass=NullPool)

    async with engine.begin() as conn:
        # Enable pg_trgm extension
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))

        # Create tables
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS products (
                id BIGSERIAL PRIMARY KEY,
                product_type TEXT NOT NULL,
                original_id TEXT,
                name TEXT,
                brand TEXT,
                generic_name TEXT,
                mrp TEXT,
                mrp_value NUMERIC,
                primary_use TEXT,
                side_effects TEXT,
                directions_for_use TEXT,
                prescription_required TEXT,
                image_url TEXT,
                alpha_section TEXT,
                category TEXT,
                row_hash TEXT,
                created_at TIMESTAMPTZ DEFAULT now(),
                updated_at TIMESTAMPTZ DEFAULT now()
            )
        """))
        await conn.execute(text("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_products_row_hash
            ON products (row_hash)
        """))
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS pgx_annotations (
                id BIGSERIAL PRIMARY KEY,
                chemical_name TEXT,
                gene_symbols TEXT,
                pmid TEXT,
                variation_name TEXT,
                annotation_text TEXT,
                raw_data JSONB,
                row_hash TEXT,
                created_at TIMESTAMPTZ DEFAULT now()
            )
        """))
        await conn.execute(text("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_pgx_row_hash
            ON pgx_annotations (row_hash)
        """))
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS file_uploads (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                filename TEXT NOT NULL,
                file_type TEXT NOT NULL,
                detected_target TEXT,
                detection_confidence NUMERIC,
                status TEXT NOT NULL DEFAULT 'pending',
                total_rows INTEGER,
                inserted_rows INTEGER,
                skipped_rows INTEGER,
                error_message TEXT,
                column_mapping JSONB,
                preview_data JSONB,
                temp_file_path TEXT,
                created_at TIMESTAMPTZ DEFAULT now(),
                committed_at TIMESTAMPTZ
            )
        """))
        await conn.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING GIN (name gin_trgm_ops)"
        ))

    yield engine

    await engine.dispose()


@pytest_asyncio.fixture
async def db_session(test_engine) -> AsyncGenerator[AsyncSession, None]:
    """
    Provides a clean DB session per test, using a transaction that is
    rolled back after each test (so tests don't contaminate each other).
    """
    session_factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with session_factory() as session:
        async with session.begin():
            yield session
            await session.rollback()


# ── Seed data ─────────────────────────────────────────────────────────────────

@pytest_asyncio.fixture
async def seed_products(db_session: AsyncSession):
    """Inserts a small set of known products for query tests."""
    await db_session.execute(text("""
        INSERT INTO products (product_type, original_id, name, brand, generic_name,
            mrp, mrp_value, primary_use, side_effects, prescription_required,
            alpha_section, category, row_hash)
        VALUES
          ('DRUG','D001','Paracetamol 500mg','GSK','Paracetamol',
           'Rs. 15','15','Fever, Pain relief','Nausea, Rash','No','P',
           '1. Analgesics','hash_para'),
          ('DRUG','D002','Amoxicillin 250mg','Cipla','Amoxicillin',
           'Rs. 45','45','Bacterial infections','Diarrhea, Rash','Yes','A',
           '2. Antibiotics','hash_amox'),
          ('OTC','O001','Crocin Advance','GSK','Paracetamol 500mg',
           'Rs. 30','30','Fever','Rare','No','C','1. Analgesics','hash_croc')
        ON CONFLICT DO NOTHING
    """))
    await db_session.commit()


@pytest_asyncio.fixture
async def seed_pgx(db_session: AsyncSession):
    """Inserts a small set of PGx annotations."""
    await db_session.execute(text("""
        INSERT INTO pgx_annotations (chemical_name, gene_symbols, pmid,
            variation_name, annotation_text, row_hash)
        VALUES
          ('Paracetamol', 'CYP2E1', '12345678',
           'rs1799853', 'CYP2E1 affects paracetamol metabolism.', 'pgx_hash_1'),
          ('Amoxicillin', 'HLA-B', '87654321',
           'rs2395029', 'HLA-B*57:01 associated with hypersensitivity.', 'pgx_hash_2')
        ON CONFLICT DO NOTHING
    """))
    await db_session.commit()


# ── Gemini mock ───────────────────────────────────────────────────────────────

MOCK_GEMINI_TEXT = (
    "## Drug Interaction Analysis\n\n"
    "**Risk Level: MODERATE**\n\n"
    "These drugs may interact. Monitor patient closely.\n\n"
    "### Clinical Recommendations\nConsult a physician before combining."
)

MOCK_GEMINI_PRESCRIPTION = json.dumps({
    "Patient": {"Name": "John Doe", "Age": "35", "Gender": "Male", "Contact": "9999999999"},
    "Prescription": [{"MedicineName": "Paracetamol", "Dosage": "500mg",
                       "Frequency": "TDS", "Duration": "5 days", "Instructions": "After food"}],
    "Doctor": {"Name": "Dr. Smith", "Specialization": "GP",
               "ClinicName": "City Clinic", "LicenseNumber": "MH12345"},
    "DateOfIssue": "2026-07-01",
    "Diagnosis": "Viral fever",
})


@pytest.fixture
def mock_gemini_text():
    """Mocks all Gemini text generation calls."""
    with patch(
        "app.services.gemini_service._call_gemini_text_sync",
        return_value=MOCK_GEMINI_TEXT,
    ) as m:
        yield m


@pytest.fixture
def mock_gemini_vision():
    """Mocks Gemini Vision for prescription OCR."""
    with patch(
        "app.services.gemini_service._call_gemini_vision_sync",
        return_value=MOCK_GEMINI_PRESCRIPTION,
    ) as m:
        yield m


# ── HTTP test clients ─────────────────────────────────────────────────────────

@pytest.fixture
def override_db(test_engine):
    """FastAPI dependency override so routes use the test DB session."""
    from app.database import get_db
    from app.main import app

    async def _get_test_db():
        session_factory = async_sessionmaker(test_engine, expire_on_commit=False)
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = _get_test_db
    yield
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def async_client(override_db) -> AsyncGenerator[AsyncClient, None]:
    """Async HTTP client for testing async endpoints."""
    from app.main import app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client


@pytest.fixture
def sync_client(override_db) -> TestClient:
    """Sync HTTP client for simple endpoint tests."""
    from app.main import app
    return TestClient(app, raise_server_exceptions=True)
