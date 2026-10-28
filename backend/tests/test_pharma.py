"""
Tests for pharma AI endpoints:
  GET  /api/autocomplete
  POST /api/analyze-interactions
  POST /api/analyze-food
  POST /api/search-symptoms
  POST /api/dietary-suggestions
"""
import pytest
from httpx import AsyncClient


# ── Autocomplete ────────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_autocomplete_empty(async_client: AsyncClient):
    resp = await async_client.get("/api/autocomplete", params={"q": ""})
    assert resp.status_code == 200
    assert resp.json() == []


@pytest.mark.integration
async def test_autocomplete_single_char(async_client: AsyncClient):
    resp = await async_client.get("/api/autocomplete", params={"q": "a"})
    assert resp.status_code == 200
    assert resp.json() == []    # min 2 chars required


@pytest.mark.integration
async def test_autocomplete_returns_list(async_client: AsyncClient, seed_products):
    resp = await async_client.get("/api/autocomplete", params={"q": "Para"})
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


# ── Analyze interactions ────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_interactions_basic(async_client: AsyncClient, seed_products, seed_pgx, mock_gemini_text):
    resp = await async_client.post(
        "/api/analyze-interactions",
        json={"chronic": ["Paracetamol"], "current": ["Amoxicillin"]},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "insight" in data
    assert "risk_level" in data
    assert "drug_details" in data
    assert "pgx" in data
    assert data["risk_level"] in ("HIGH", "MODERATE", "LOW", "UNKNOWN")
    # Gemini was called (not from cache since fresh session)
    mock_gemini_text.assert_called_once()


@pytest.mark.integration
async def test_interactions_risk_extracted(async_client: AsyncClient, seed_products, mock_gemini_text):
    resp = await async_client.post(
        "/api/analyze-interactions",
        json={"chronic": ["Metformin"], "current": ["Warfarin"]},
    )
    assert resp.status_code == 200
    # MOCK_GEMINI_TEXT contains "MODERATE" so that should be extracted
    assert resp.json()["risk_level"] == "MODERATE"


@pytest.mark.integration
async def test_interactions_insight_is_html(async_client: AsyncClient, mock_gemini_text):
    resp = await async_client.post(
        "/api/analyze-interactions",
        json={"chronic": ["Aspirin"], "current": ["Ibuprofen"]},
    )
    assert resp.status_code == 200
    insight = resp.json()["insight"]
    # Markdown should have been converted to HTML
    assert "<" in insight and ">" in insight


@pytest.mark.integration
async def test_interactions_empty_lists(async_client: AsyncClient, mock_gemini_text):
    """Empty drug lists should still return a valid response (Gemini handles it)."""
    resp = await async_client.post(
        "/api/analyze-interactions",
        json={"chronic": [], "current": []},
    )
    assert resp.status_code == 200
    assert "insight" in resp.json()


# ── Analyze food ─────────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_food_interaction_basic(async_client: AsyncClient, seed_products, seed_pgx, mock_gemini_text):
    resp = await async_client.post(
        "/api/analyze-food",
        json={"food": ["Grapefruit", "Milk"], "drugs": ["Amoxicillin"]},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "insight" in data
    assert "drug_details" in data
    assert "pgx" in data


@pytest.mark.integration
async def test_food_interaction_drug_details_present(async_client: AsyncClient, seed_products, mock_gemini_text):
    resp = await async_client.post(
        "/api/analyze-food",
        json={"food": ["Tea"], "drugs": ["Paracetamol"]},
    )
    assert resp.status_code == 200
    drug_details = resp.json()["drug_details"]
    assert len(drug_details) >= 1
    assert any("Paracetamol" in str(d) for d in drug_details)


# ── Search symptoms ─────────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_symptom_search_basic(async_client: AsyncClient, seed_products, mock_gemini_text):
    resp = await async_client.post(
        "/api/search-symptoms",
        json={"symptoms": ["fever", "headache"]},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "insight" in data
    assert "drug_details" in data
    assert isinstance(data["drug_details"], list)


@pytest.mark.integration
async def test_symptom_search_empty(async_client: AsyncClient, mock_gemini_text):
    resp = await async_client.post(
        "/api/search-symptoms",
        json={"symptoms": []},
    )
    assert resp.status_code == 200


# ── Dietary suggestions ─────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_dietary_suggestions_basic(async_client: AsyncClient, mock_gemini_text):
    resp = await async_client.post(
        "/api/dietary-suggestions",
        json={"drugs": ["Metformin", "Lisinopril"]},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "insight" in data
    assert len(data["insight"]) > 0


@pytest.mark.integration
async def test_dietary_suggestions_html_response(async_client: AsyncClient, mock_gemini_text):
    resp = await async_client.post(
        "/api/dietary-suggestions",
        json={"drugs": ["Paracetamol"]},
    )
    assert resp.status_code == 200
    insight = resp.json()["insight"]
    assert isinstance(insight, str)
