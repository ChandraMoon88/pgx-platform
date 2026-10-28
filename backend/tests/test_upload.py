"""
Tests for file upload endpoints:
  POST /api/upload
  POST /api/upload/confirm
  GET  /api/upload/status/{id}
  GET  /api/upload/history
"""
import csv
import io
import json

import pytest
from httpx import AsyncClient


# ── Helpers to build in-memory files ──────────────────────────────────────────

def make_csv(rows: list[dict]) -> bytes:
    buf = io.StringIO()
    if rows:
        writer = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    return buf.getvalue().encode()


DRUG_CSV_ROWS = [
    {"Product Name": "Paracetamol 500mg", "Manufacturer": "GSK",
     "Salt Composition": "Paracetamol", "MRP": "Rs. 15",
     "Uses": "Fever relief", "Category": "1. Analgesics"},
    {"Product Name": "Ibuprofen 400mg", "Manufacturer": "Cipla",
     "Salt Composition": "Ibuprofen", "MRP": "Rs. 20",
     "Uses": "Pain relief", "Category": "1. Analgesics"},
]

PGX_CSV_ROWS = [
    {"Chemical Name": "Warfarin", "Gene Symbols": "CYP2C9",
     "PMID": "11111111", "Variant/Haplotypes": "rs1799853",
     "Annotation Text": "CYP2C9 *2 reduces warfarin clearance."},
]

JSON_DRUG_DATA = [
    {"Product Name": "Metformin 500mg", "Manufacturer": "Sun Pharma",
     "Salt Composition": "Metformin HCl", "MRP": "25",
     "Uses": "Type 2 Diabetes", "Category": "3. Antidiabetics"},
]


# ── Upload step 1: Preview ─────────────────────────────────────────────────────

@pytest.mark.integration
async def test_upload_csv_preview(async_client: AsyncClient):
    data = make_csv(DRUG_CSV_ROWS)
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("drugs.csv", data, "text/csv")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "upload_id" in body
    assert body["file_type"] == "CSV"
    assert body["detected_target"] in ("products", "pgx_annotations")
    assert body["total_rows"] == 2
    assert len(body["preview_rows"]) == 2
    assert "column_mapping" in body
    assert 0.0 <= body["detection_confidence"] <= 1.0


@pytest.mark.integration
async def test_upload_detects_drug_columns(async_client: AsyncClient):
    data = make_csv(DRUG_CSV_ROWS)
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("drugs.csv", data, "text/csv")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["detected_target"] == "products"


@pytest.mark.integration
async def test_upload_detects_pgx_columns(async_client: AsyncClient):
    data = make_csv(PGX_CSV_ROWS)
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("annotations.csv", data, "text/csv")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["detected_target"] == "pgx_annotations"


@pytest.mark.integration
async def test_upload_json_file(async_client: AsyncClient):
    data = json.dumps(JSON_DRUG_DATA).encode()
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("drugs.json", data, "application/json")},
    )
    assert resp.status_code == 200
    assert resp.json()["file_type"] == "JSON"
    assert resp.json()["total_rows"] == 1


@pytest.mark.integration
async def test_upload_txt_tab_delimited(async_client: AsyncClient):
    lines = "Product Name\tMRP\tManufacturer\nParacetamol\t15\tGSK\n"
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("data.txt", lines.encode(), "text/plain")},
    )
    assert resp.status_code == 200
    assert resp.json()["total_rows"] == 1


@pytest.mark.integration
async def test_upload_column_mapping_names(async_client: AsyncClient):
    """Verify well-known column names are correctly auto-mapped."""
    data = make_csv(DRUG_CSV_ROWS)
    resp = await async_client.post(
        "/api/upload",
        files={"file": ("drugs.csv", data, "text/csv")},
    )
    mapping = resp.json()["column_mapping"]
    assert mapping.get("Product Name") == "name"
    assert mapping.get("MRP") == "mrp"


# ── Upload step 2: Confirm ─────────────────────────────────────────────────────

@pytest.mark.integration
async def test_upload_confirm_inserts_rows(async_client: AsyncClient, db_session):
    # Step 1
    data = make_csv(DRUG_CSV_ROWS)
    preview = await async_client.post(
        "/api/upload",
        files={"file": ("drugs.csv", data, "text/csv")},
    )
    assert preview.status_code == 200
    upload_id = preview.json()["upload_id"]

    # Step 2
    confirm = await async_client.post(
        "/api/upload/confirm",
        json={"upload_id": upload_id},
    )
    assert confirm.status_code == 200
    body = confirm.json()
    assert body["status"] == "committed"
    assert body["inserted_rows"] == 2
    assert body["skipped_rows"] == 0
    assert body["total_rows"] == 2


@pytest.mark.integration
async def test_upload_confirm_dedup_on_second_upload(async_client: AsyncClient):
    """Uploading the exact same file twice should result in 0 new inserts on the second upload."""
    data = make_csv(DRUG_CSV_ROWS)

    # First upload
    p1 = await async_client.post("/api/upload", files={"file": ("d.csv", data, "text/csv")})
    id1 = p1.json()["upload_id"]
    c1 = await async_client.post("/api/upload/confirm", json={"upload_id": id1})
    assert c1.json()["inserted_rows"] == 2

    # Second upload — same data → all skipped
    p2 = await async_client.post("/api/upload", files={"file": ("d.csv", data, "text/csv")})
    id2 = p2.json()["upload_id"]
    c2 = await async_client.post("/api/upload/confirm", json={"upload_id": id2})
    assert c2.json()["skipped_rows"] == 2
    assert c2.json()["inserted_rows"] == 0


@pytest.mark.integration
async def test_upload_confirm_with_override_mapping(async_client: AsyncClient):
    """Frontend can override auto-detected mapping before confirming."""
    data = make_csv([{"Drug": "Aspirin", "Cost": "10", "Lab": "Bayer"}])
    preview = await async_client.post(
        "/api/upload",
        files={"file": ("custom.csv", data, "text/csv")},
    )
    upload_id = preview.json()["upload_id"]

    # Override the mapping explicitly
    confirm = await async_client.post(
        "/api/upload/confirm",
        json={
            "upload_id": upload_id,
            "column_mapping": {"Drug": "name", "Cost": "mrp", "Lab": "brand"},
        },
    )
    assert confirm.status_code == 200
    assert confirm.json()["inserted_rows"] >= 1


@pytest.mark.integration
async def test_upload_confirm_twice_rejected(async_client: AsyncClient):
    """Confirming the same upload_id twice should return 409."""
    data = make_csv(DRUG_CSV_ROWS)
    p = await async_client.post("/api/upload", files={"file": ("d.csv", data, "text/csv")})
    uid = p.json()["upload_id"]
    await async_client.post("/api/upload/confirm", json={"upload_id": uid})

    resp2 = await async_client.post("/api/upload/confirm", json={"upload_id": uid})
    assert resp2.status_code == 409


@pytest.mark.integration
async def test_upload_confirm_unknown_id(async_client: AsyncClient):
    resp = await async_client.post(
        "/api/upload/confirm",
        json={"upload_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert resp.status_code == 404


# ── Status and history ─────────────────────────────────────────────────────────

@pytest.mark.integration
async def test_upload_status_after_preview(async_client: AsyncClient):
    data = make_csv(DRUG_CSV_ROWS)
    p = await async_client.post("/api/upload", files={"file": ("d.csv", data, "text/csv")})
    uid = p.json()["upload_id"]

    status = await async_client.get(f"/api/upload/status/{uid}")
    assert status.status_code == 200
    assert status.json()["status"] == "previewed"


@pytest.mark.integration
async def test_upload_history_returns_list(async_client: AsyncClient):
    resp = await async_client.get("/api/upload/history")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)
