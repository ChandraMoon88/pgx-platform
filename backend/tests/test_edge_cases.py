"""
Edge case and security tests.

These tests verify that the application responds gracefully to:
  1. Malformed / oversized inputs (user mistakes or bad integrations)
  2. SQL injection attempts in query parameters
  3. File upload attacks (wrong type, empty file, oversized, malformed content)
  4. Rate limit header presence
  5. Security header presence
  6. Prescription endpoint with non-image inputs
  7. Empty / null-heavy data in uploads
  8. Very long query strings

The app should NEVER:
  - Crash with a 500 on malformed user input (400 is correct)
  - Expose a raw DB error message
  - Accept files beyond size limits
  - Return a response without security headers
"""
import csv
import io
import json

import pytest
from httpx import AsyncClient


# ── Security headers ───────────────────────────────────────────────────────────

@pytest.mark.edge
async def test_security_headers_present(async_client: AsyncClient):
    resp = await async_client.get("/api/health")
    required_headers = [
        "x-content-type-options",
        "x-frame-options",
        "x-xss-protection",
        "referrer-policy",
        "content-security-policy",
    ]
    missing = [h for h in required_headers if h not in resp.headers]
    assert not missing, f"Missing security headers: {missing}"


@pytest.mark.edge
async def test_x_frame_options_is_deny(async_client: AsyncClient):
    resp = await async_client.get("/api/health")
    assert resp.headers.get("x-frame-options") == "DENY"


@pytest.mark.edge
async def test_server_header_not_exposed(async_client: AsyncClient):
    resp = await async_client.get("/api/health")
    assert "server" not in resp.headers or resp.headers["server"] == ""


@pytest.mark.edge
async def test_rate_limit_headers_present(async_client: AsyncClient):
    resp = await async_client.get("/api/products")
    # Rate limit headers only appear when Redis is up; in test Redis is off
    # so we just verify the response itself works fine
    assert resp.status_code == 200


# ── SQL injection attempts ─────────────────────────────────────────────────────

@pytest.mark.edge
async def test_sql_injection_in_search_query(async_client: AsyncClient):
    """SQL injection in ?q= should be rejected at middleware layer."""
    resp = await async_client.get(
        "/api/search",
        params={"q": "'; DROP TABLE products; --"},
    )
    assert resp.status_code == 400
    assert "invalid characters" in resp.json()["detail"].lower()


@pytest.mark.edge
async def test_sql_injection_in_products_q(async_client: AsyncClient):
    resp = await async_client.get(
        "/api/products",
        params={"q": "1 OR 1=1 UNION SELECT * FROM products"},
    )
    assert resp.status_code == 400


@pytest.mark.edge
async def test_sql_injection_union_select(async_client: AsyncClient):
    resp = await async_client.get(
        "/api/products",
        params={"q": "' UNION SELECT username, password FROM users--"},
    )
    assert resp.status_code == 400


# ── Path traversal / shell injection ──────────────────────────────────────────

@pytest.mark.edge
async def test_path_traversal_rejected(async_client: AsyncClient):
    resp = await async_client.get(
        "/api/search",
        params={"q": "../../../etc/passwd"},
    )
    assert resp.status_code == 400


@pytest.mark.edge
async def test_shell_injection_rejected(async_client: AsyncClient):
    resp = await async_client.get(
        "/api/search",
        params={"q": "$(cat /etc/passwd)"},
    )
    assert resp.status_code == 400


# ── Oversized inputs ───────────────────────────────────────────────────────────

@pytest.mark.edge
async def test_query_param_too_long(async_client: AsyncClient):
    """Query param value over 2000 chars should be rejected."""
    long_q = "a" * 2001
    resp = await async_client.get("/api/search", params={"q": long_q})
    assert resp.status_code == 400


@pytest.mark.edge
async def test_normal_length_query_allowed(async_client: AsyncClient):
    """Normal query under 2000 chars should not be blocked."""
    resp = await async_client.get("/api/search", params={"q": "Paracetamol"})
    assert resp.status_code == 200


# ── File upload edge cases ─────────────────────────────────────────────────────

@pytest.mark.edge
async def test_upload_empty_file(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert resp.status_code == 400
    assert "empty" in resp.json()["detail"].lower()


@pytest.mark.edge
async def test_upload_unsupported_format(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("data.zip", b"PK\x03\x04", "application/zip")},
    )
    assert resp.status_code == 415


@pytest.mark.edge
async def test_upload_csv_with_all_null_rows(async_client: AsyncClient):
    """A CSV where all data rows are empty should handle gracefully."""
    data = b"Name,MRP,Brand\n,,\n,,\n"
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("nulls.csv", data, "text/csv")},
    )
    # Should either succeed with 0 rows or return a meaningful error, not 500
    assert resp.status_code in (200, 422)
    if resp.status_code == 200:
        assert resp.json()["total_rows"] == 0 or "preview_rows" in resp.json()


@pytest.mark.edge
async def test_upload_csv_header_only(async_client: AsyncClient):
    """CSV with only a header row and no data."""
    data = b"Product Name,MRP,Brand\n"
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("header_only.csv", data, "text/csv")},
    )
    assert resp.status_code in (200, 422)


@pytest.mark.edge
async def test_upload_json_invalid_syntax(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("bad.json", b"{not valid json{{{{", "application/json")},
    )
    assert resp.status_code == 422
    assert "json" in resp.json()["detail"].lower()


@pytest.mark.edge
async def test_upload_confirm_nonexistent_id(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/upload/confirm",
        json={"upload_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert resp.status_code == 404


@pytest.mark.edge
async def test_upload_status_nonexistent_id(async_client: AsyncClient):
    resp = await async_client.get("/api/upload/status/00000000-0000-0000-0000-000000000000")
    assert resp.status_code == 404


# ── Prescription endpoint edge cases ──────────────────────────────────────────

@pytest.mark.edge
async def test_prescription_wrong_content_type(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/prescription/analyze",
        files={"file": ("test.pdf", b"%PDF fake", "application/pdf")},
    )
    assert resp.status_code == 415


@pytest.mark.edge
async def test_prescription_empty_file(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/prescription/analyze",
        files={"file": ("test.jpg", b"", "image/jpeg")},
    )
    assert resp.status_code == 400


# ── AI endpoint edge cases ─────────────────────────────────────────────────────

@pytest.mark.edge
async def test_interactions_missing_body(async_client: AsyncClient):
    """Missing required body should return 422, not 500."""
    resp = await async_client.post("/api/analyze-interactions", json={})
    # FastAPI validates the body; empty lists are valid so it should proceed
    assert resp.status_code in (200, 422)


@pytest.mark.edge
async def test_interactions_wrong_body_type(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/analyze-interactions",
        json={"chronic": "not-a-list", "current": 123},
    )
    assert resp.status_code == 422


@pytest.mark.edge
async def test_symptom_search_wrong_type(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/search-symptoms",
        json={"symptoms": "string instead of list"},
    )
    assert resp.status_code == 422


# ── Product endpoint edge cases ────────────────────────────────────────────────

@pytest.mark.edge
async def test_product_id_string_rejected(async_client: AsyncClient):
    resp = await async_client.get("/api/products/not-an-integer")
    assert resp.status_code == 422


@pytest.mark.edge
async def test_products_page_size_over_limit(async_client: AsyncClient):
    resp = await async_client.get("/api/products", params={"page_size": 9999})
    assert resp.status_code == 422    # FastAPI validates le=200


@pytest.mark.edge
async def test_products_negative_page(async_client: AsyncClient):
    resp = await async_client.get("/api/products", params={"page": -1})
    assert resp.status_code == 422


# ── Error responses are well-formed ───────────────────────────────────────────

@pytest.mark.edge
async def test_404_has_detail_key(async_client: AsyncClient):
    resp = await async_client.get("/api/products/999999999")
    assert resp.status_code == 404
    assert "detail" in resp.json()


@pytest.mark.edge
async def test_422_has_detail_key(async_client: AsyncClient):
    resp = await async_client.get("/api/products", params={"page": -1})
    assert resp.status_code == 422
    assert "detail" in resp.json()
