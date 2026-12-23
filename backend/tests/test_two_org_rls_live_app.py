"""End-to-end two-organization Row-Level Security (RLS) test through the running FastAPI app.

Uses clearly synthetic organizations/patients and authenticates to PostgreSQL
as pgx_app_user (NOSUPERUSER, NOBYPASSRLS). Verifies:
- Org A sees and writes ONLY Org A's rows.
- Org B sees and writes ONLY Org B's rows.
- Cross-org GET and PUT return 404 (no existence leak, no cross-tenant write).
- Unauthenticated requests return 401.
- Direct pgx_app_user queries without app.current_org_id see 0 tenant rows.
"""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import psycopg2
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.main import app
from app.security import create_access_token


def _app_dsn() -> str:
    s = get_settings()
    raw = os.environ.get("DATABASE_URL_APP_SYNC") or s.DATABASE_URL_APP_SYNC or s.DATABASE_URL
    return (
        raw.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )


def _admin_dsn() -> str:
    s = get_settings()
    return (
        (os.environ.get("DATABASE_URL_SYNC") or s.DATABASE_URL_SYNC)
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )


def _auth_headers(org_id: str, user_id: int, role: str = "admin") -> dict[str, str]:
    tok = create_access_token(
        user_id=user_id,
        role=role,
        organization_id=org_id,
        token_version=1,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_two_org_rls_isolation_through_running_app():
    tag = uuid.uuid4().hex[:8]
    org_a = f"synth-rls-a-{tag}"
    org_b = f"synth-rls-b-{tag}"
    mrn_a = f"SYNTH-A-{tag}"
    mrn_b = f"SYNTH-B-{tag}"

    admin_dsn = _admin_dsn()
    app_dsn = _app_dsn()

    # 1. Verify pgx_app_user role invariants and zero-row visibility without org context
    conn_app = psycopg2.connect(app_dsn, connect_timeout=5)
    try:
        conn_app.autocommit = True
        with conn_app.cursor() as cur:
            cur.execute(
                "SELECT session_user, current_user, r.rolsuper, r.rolbypassrls "
                "FROM pg_roles r WHERE r.rolname = session_user"
            )
            sess_u, curr_u, is_super, bypass = cur.fetchone()
            assert sess_u == "pgx_app_user" and curr_u == "pgx_app_user"
            assert not is_super and not bypass
            cur.execute("SELECT count(*) FROM public.clinical_patients")
            assert cur.fetchone()[0] == 0
    finally:
        conn_app.close()

    # 2. Seed two synthetic organizations (cleaned up in finally)
    conn_adm = psycopg2.connect(admin_dsn, connect_timeout=5)
    conn_adm.autocommit = True
    try:
        with conn_adm.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM public.master_specialties WHERE id = 'cardiovascular'"
            )
            created_specialty = cur.fetchone() is None
            if created_specialty:
                cur.execute(
                    "INSERT INTO public.master_specialties (id, name, sort_order) "
                    "VALUES ('cardiovascular', 'Cardiovascular (Synthetic)', 1)"
                )
            for oid, name in ((org_a, "Synthetic RLS Org A"), (org_b, "Synthetic RLS Org B")):
                cur.execute(
                    "INSERT INTO public.organizations (id, name, organization_type) "
                    "VALUES (%s, %s, 'clinic') ON CONFLICT (id) DO NOTHING",
                    (oid, name),
                )
            cur.execute(
                "INSERT INTO public.users (user_type, email, password_hash, name, role, organization_id, is_active, token_version, allowed_modules) "
                "VALUES ('clinician', %s, '$2b$12$synthetic000000000000000000000000000000000000000000000', 'Synth User A', 'admin', %s, TRUE, 1, '[\"clinical_cds\",\"gene_to_drug\",\"drug_to_gene\"]') "
                "RETURNING id",
                (f"synth-a-{tag}@example.invalid", org_a),
            )
            uid_a = cur.fetchone()[0]
            cur.execute(
                "INSERT INTO public.users (user_type, email, password_hash, name, role, organization_id, is_active, token_version, allowed_modules) "
                "VALUES ('clinician', %s, '$2b$12$synthetic000000000000000000000000000000000000000000000', 'Synth User B', 'admin', %s, TRUE, 1, '[\"clinical_cds\",\"gene_to_drug\",\"drug_to_gene\"]') "
                "RETURNING id",
                (f"synth-b-{tag}@example.invalid", org_b),
            )
            uid_b = cur.fetchone()[0]

        headers_a = _auth_headers(org_a, uid_a)
        headers_b = _auth_headers(org_b, uid_b)

        with TestClient(app) as client:
            # Unauthenticated blocked
            assert client.get("/api/cds/patients").status_code == 401

            # Org A creates synthetic patient A
            ra = client.post(
                "/api/cds/patients",
                headers=headers_a,
                json={"name": "Synthetic Patient A", "mrn": mrn_a, "age_value": 40, "age_unit": "years", "gender": "Female"},
            )
            assert ra.status_code in (200, 201), ra.text
            pid_a = ra.json().get("id") or ra.json().get("patient_id") or ra.json().get("patient", {}).get("id")
            assert pid_a is not None

            # Org B creates synthetic patient B
            rb = client.post(
                "/api/cds/patients",
                headers=headers_b,
                json={"name": "Synthetic Patient B", "mrn": mrn_b, "age_value": 52, "age_unit": "years", "gender": "Male"},
            )
            assert rb.status_code in (200, 201), rb.text
            pid_b = rb.json().get("id") or rb.json().get("patient_id") or rb.json().get("patient", {}).get("id")
            assert pid_b is not None

            # Org A lists only Org A's row
            la = client.get("/api/cds/patients", headers=headers_a)
            assert la.status_code == 200, la.text
            body_a = la.json()
            items_a = body_a if isinstance(body_a, list) else body_a.get("patients") or body_a.get("items") or []
            mrns_a = {str(p.get("mrn")) for p in items_a}
            assert mrn_a in mrns_a and mrn_b not in mrns_a

            # Org B lists only Org B's row
            lb = client.get("/api/cds/patients", headers=headers_b)
            assert lb.status_code == 200, lb.text
            body_b = lb.json()
            items_b = body_b if isinstance(body_b, list) else body_b.get("patients") or body_b.get("items") or []
            mrns_b = {str(p.get("mrn")) for p in items_b}
            assert mrn_b in mrns_b and mrn_a not in mrns_b

            # Cross-tenant direct read MUST fail closed (404)
            assert client.get(f"/api/cds/patients/{pid_b}", headers=headers_a).status_code == 404
            assert client.get(f"/api/cds/patients/{pid_a}", headers=headers_b).status_code == 404

            # Cross-tenant write MUST fail closed (404) and leave target untouched
            wa = client.put(
                f"/api/cds/patients/{pid_b}",
                headers=headers_a,
                json={"name": "TAMPERED_BY_ORG_A", "mrn": mrn_b, "age_value": 99, "age_unit": "years", "gender": "Male"},
            )
            assert wa.status_code == 404, wa.text

            check_b = client.get(f"/api/cds/patients/{pid_b}", headers=headers_b)
            assert check_b.status_code == 200
            p_b_data = check_b.json().get("patient") or check_b.json()
            assert p_b_data.get("name") == "Synthetic Patient B"
    finally:
        # Clean up mutable rows for ONLY the two brand-new synthetic test orgs.
        # clinical_audit_logs is intentionally append-only (trigger blocks DELETE).
        with conn_adm.cursor() as cur:
            for tbl in ("clinical_patients", "users"):
                cur.execute(f"DELETE FROM public.{tbl} WHERE organization_id IN (%s, %s)", (org_a, org_b))
            cur.execute(
                "SELECT count(*) FROM public.clinical_audit_logs WHERE organization_id IN (%s, %s)",
                (org_a, org_b),
            )
            if cur.fetchone()[0] == 0:
                cur.execute("DELETE FROM public.organizations WHERE id IN (%s, %s)", (org_a, org_b))
            if locals().get("created_specialty"):
                cur.execute("DELETE FROM public.master_specialties WHERE id = 'cardiovascular'")
        conn_adm.close()
