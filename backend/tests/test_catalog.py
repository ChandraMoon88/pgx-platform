"""
Tests for catalog endpoints:
  GET /api/health
  GET /api/categories
  GET /api/search
  GET /api/products
  GET /api/products/meta
  GET /api/products/{id}
"""
import pytest
from httpx import AsyncClient


# ── Health ─────────────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_health_ok(async_client: AsyncClient):
    resp = await async_client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert "status" in data
    assert "database" in data
    assert "gemini_configured" in data


# ── Categories ─────────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_categories_empty_db(async_client: AsyncClient):
    """Returns empty dict when no products exist."""
    resp = await async_client.get("/api/categories")
    assert resp.status_code == 200
    assert isinstance(resp.json(), dict)


@pytest.mark.integration
async def test_categories_with_data(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/categories")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, dict)
    # Seeded data has "1. Analgesics" and "2. Antibiotics"
    categories_flat = [v["name"] for v in data.values()]
    assert any("Analgesic" in c or "Antibiotic" in c for c in categories_flat)


# ── Search (typeahead) ─────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_search_empty_query(async_client: AsyncClient):
    resp = await async_client.get("/api/search", params={"q": ""})
    assert resp.status_code == 200
    assert resp.json() == []


@pytest.mark.integration
async def test_search_too_short(async_client: AsyncClient):
    resp = await async_client.get("/api/search", params={"q": "a"})
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


@pytest.mark.integration
async def test_search_returns_suggestions(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/search", params={"q": "Para"})
    assert resp.status_code == 200
    results = resp.json()
    assert isinstance(results, list)
    terms = [r["term"] for r in results]
    assert any("Paracetamol" in t for t in terms)


@pytest.mark.integration
async def test_search_by_brand(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/search", params={"q": "GSK"})
    assert resp.status_code == 200
    results = resp.json()
    brands = [r for r in results if r.get("type") == "Brand"]
    assert len(brands) > 0


# ── Products listing ───────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_products_list_default(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list)
    assert len(data) >= 3


@pytest.mark.integration
async def test_products_filter_by_type_drug(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products", params={"product_type": "DRUG"})
    assert resp.status_code == 200
    data = resp.json()
    assert all(p["product_type"] == "DRUG" for p in data)


@pytest.mark.integration
async def test_products_filter_by_type_otc(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products", params={"product_type": "OTC"})
    assert resp.status_code == 200
    data = resp.json()
    assert all(p["product_type"] == "OTC" for p in data)


@pytest.mark.integration
async def test_products_filter_by_alpha(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products", params={"alpha": "P"})
    assert resp.status_code == 200
    data = resp.json()
    assert all(p.get("alpha_section") == "P" for p in data)


@pytest.mark.integration
async def test_products_search_query(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products", params={"q": "Amox"})
    assert resp.status_code == 200
    data = resp.json()
    assert any("Amoxicillin" in (p.get("name") or "") for p in data)


@pytest.mark.integration
async def test_products_pagination(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products", params={"page": 1, "page_size": 2})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) <= 2


@pytest.mark.integration
async def test_products_meta_includes_total(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products/meta")
    assert resp.status_code == 200
    data = resp.json()
    assert "total" in data
    assert "items" in data
    assert "page" in data
    assert data["total"] >= 3


# ── Single product ─────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_get_product_by_id(async_client: AsyncClient, seed_products, db_session):
    from sqlalchemy import text
    row = (await db_session.execute(
        text("SELECT id FROM products WHERE name ILIKE '%Paracetamol%' LIMIT 1")
    )).scalar_one_or_none()
    assert row is not None, "Seed data should have a Paracetamol product"

    resp = await async_client.get(f"/api/products/{row}")
    assert resp.status_code == 200
    data = resp.json()
    assert "Paracetamol" in (data.get("name") or "")


@pytest.mark.integration
async def test_get_product_not_found(async_client: AsyncClient):
    resp = await async_client.get("/api/products/999999999")
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()


# ── Response shape validation ──────────────────────────────────────────────────

@pytest.mark.integration
async def test_product_response_has_required_fields(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/products")
    assert resp.status_code == 200
    products = resp.json()
    required_keys = {"id", "product_type", "name", "tag"}
    for product in products:
        missing = required_keys - product.keys()
        assert not missing, f"Product missing keys: {missing}"
        assert product["tag"] in ("DRUG", "OTC")
