"""
Unit tests for service layer logic.
These tests are purely in-Python (no DB, no HTTP, no Gemini).
They run fastest and give the most precise coverage.
"""
import json

import pytest

from app.services.column_mapper_service import (
    auto_map_columns,
    apply_mapping,
    detect_target_table,
    get_unmapped_columns,
)
from app.services.conflict_handler_service import compute_row_hash
from app.services.file_parser_service import (
    _parse_csv,
    _parse_json,
    _parse_txt,
    _parse_xlsx,
    PREVIEW_ROWS,
)


# ── Column mapper: target detection ───────────────────────────────────────────

@pytest.mark.unit
def test_detects_products_from_drug_columns():
    cols = ["Product Name", "Salt Composition", "MRP", "Manufacturer", "Uses"]
    table, conf = detect_target_table(cols)
    assert table == "products"
    assert conf > 0.5


@pytest.mark.unit
def test_detects_pgx_from_annotation_columns():
    cols = ["Chemical Name", "Gene Symbols", "PMID", "Variant/Haplotypes", "Annotation Text"]
    table, conf = detect_target_table(cols)
    assert table == "pgx_annotations"
    assert conf > 0.5


@pytest.mark.unit
def test_detects_products_from_otc_columns():
    cols = ["Item Name", "Brand", "Price", "Ingredients", "Benefits", "Category"]
    table, conf = detect_target_table(cols)
    assert table == "products"


@pytest.mark.unit
def test_empty_columns_defaults_to_products():
    table, conf = detect_target_table([])
    assert table == "products"


@pytest.mark.unit
def test_single_generic_column():
    table, conf = detect_target_table(["data"])
    assert table in ("products", "pgx_annotations")  # just don't crash


# ── Column mapper: auto mapping ────────────────────────────────────────────────

@pytest.mark.unit
def test_maps_product_name_to_name():
    mapping = auto_map_columns(["Product Name"], "products")
    assert mapping.get("Product Name") == "name"


@pytest.mark.unit
def test_maps_mrp():
    mapping = auto_map_columns(["MRP", "Price", "Cost", "Rate"], "products")
    # All of these should map to "mrp"
    for col in ["MRP", "Price", "Cost", "Rate"]:
        assert mapping.get(col) == "mrp", f"Expected {col} -> mrp, got {mapping.get(col)}"


@pytest.mark.unit
def test_maps_brand_variants():
    for col in ["Manufacturer", "Brand", "Company", "Marketer"]:
        mapping = auto_map_columns([col], "products")
        assert mapping.get(col) == "brand", f"Expected {col} -> brand, got {mapping.get(col)}"


@pytest.mark.unit
def test_maps_generic_name():
    for col in ["Salt Composition", "Generic Name", "Composition"]:
        mapping = auto_map_columns([col], "products")
        assert mapping.get(col) == "generic_name", f"{col} -> {mapping.get(col)}"


@pytest.mark.unit
def test_maps_pgx_pmid():
    mapping = auto_map_columns(["PMID", "PubMed ID", "pubmed"], "pgx_annotations")
    for col in ["PMID", "PubMed ID", "pubmed"]:
        assert mapping.get(col) == "pmid", f"{col} -> {mapping.get(col)}"


@pytest.mark.unit
def test_unmapped_returns_none():
    mapping = auto_map_columns(["xyzzy_unknown_col_123"], "products")
    assert mapping.get("xyzzy_unknown_col_123") is None


@pytest.mark.unit
def test_get_unmapped_columns():
    mapping = {"Name": "name", "Junk": None, "Also Junk": None}
    unmapped = get_unmapped_columns(mapping)
    assert set(unmapped) == {"Junk", "Also Junk"}


# ── Column mapper: apply mapping ───────────────────────────────────────────────

@pytest.mark.unit
def test_apply_mapping_basic():
    rows = [{"Product Name": "Paracetamol", "MRP": "15"}]
    mapping = {"Product Name": "name", "MRP": "mrp"}
    result = apply_mapping(rows, mapping)
    assert result[0] == {"name": "Paracetamol", "mrp": "15"}


@pytest.mark.unit
def test_apply_mapping_skips_none_targets():
    rows = [{"Name": "Drug A", "Junk": "ignored"}]
    mapping = {"Name": "name", "Junk": None}
    result = apply_mapping(rows, mapping)
    assert "Junk" not in result[0]
    assert result[0]["name"] == "Drug A"


@pytest.mark.unit
def test_apply_mapping_empty_values_excluded():
    rows = [{"Name": "Drug A", "MRP": ""}]
    mapping = {"Name": "name", "MRP": "mrp"}
    result = apply_mapping(rows, mapping)
    assert "mrp" not in result[0]   # empty string excluded


# ── Row hash deduplication ─────────────────────────────────────────────────────

@pytest.mark.unit
def test_hash_same_data_same_result():
    r1 = {"name": "Paracetamol", "mrp": "15", "brand": "GSK"}
    r2 = {"name": "Paracetamol", "mrp": "15", "brand": "GSK"}
    assert compute_row_hash(r1) == compute_row_hash(r2)


@pytest.mark.unit
def test_hash_case_insensitive():
    r1 = {"name": "Paracetamol", "brand": "GSK"}
    r2 = {"name": "PARACETAMOL", "brand": "gsk"}
    assert compute_row_hash(r1) == compute_row_hash(r2)


@pytest.mark.unit
def test_hash_whitespace_insensitive():
    r1 = {"name": "Paracetamol 500mg"}
    r2 = {"name": "  Paracetamol 500mg  "}
    assert compute_row_hash(r1) == compute_row_hash(r2)


@pytest.mark.unit
def test_hash_number_formatting_insensitive():
    r1 = {"mrp": "10.00"}
    r2 = {"mrp": "10"}
    assert compute_row_hash(r1) == compute_row_hash(r2)


@pytest.mark.unit
def test_hash_null_values_excluded():
    r1 = {"name": "Aspirin", "brand": None}
    r2 = {"name": "Aspirin"}
    assert compute_row_hash(r1) == compute_row_hash(r2)


@pytest.mark.unit
def test_hash_different_values_different_hash():
    r1 = {"name": "Paracetamol", "mrp": "15"}
    r2 = {"name": "Paracetamol", "mrp": "20"}
    assert compute_row_hash(r1) != compute_row_hash(r2)


@pytest.mark.unit
def test_hash_order_independent():
    r1 = {"name": "A", "brand": "B", "mrp": "10"}
    r2 = {"mrp": "10", "name": "A", "brand": "B"}
    assert compute_row_hash(r1) == compute_row_hash(r2)


# ── File parser: CSV ───────────────────────────────────────────────────────────

@pytest.mark.unit
def test_parse_csv_basic():
    data = b"Name,MRP,Brand\nParacetamol,15,GSK\nAspirin,10,Bayer\n"
    rows, redirect, msg = _parse_csv(data, "")
    assert len(rows) == 2
    assert rows[0]["Name"] == "Paracetamol"
    assert not redirect


@pytest.mark.unit
def test_parse_csv_latin1_encoding():
    data = "Name,MRP\nParac\xe9tamol,15\n".encode("latin-1")
    rows, _, _ = _parse_csv(data, "")
    assert len(rows) == 1


@pytest.mark.unit
def test_parse_csv_semicolon_delimiter():
    data = b"Name;MRP;Brand\nDrug A;10;Co1\nDrug B;20;Co2\n"
    rows, _, _ = _parse_csv(data, "")
    assert len(rows) == 2


@pytest.mark.unit
def test_parse_csv_drops_empty_columns():
    data = b"Name,,Brand\nDrug,,GSK\n"
    rows, _, _ = _parse_csv(data, "")
    # The unnamed empty column should be dropped
    assert "" not in rows[0].keys() or rows[0].get("") is None


# ── File parser: JSON ──────────────────────────────────────────────────────────

@pytest.mark.unit
def test_parse_json_array():
    data = json.dumps([{"name": "Drug A"}, {"name": "Drug B"}]).encode()
    rows, redirect, _ = _parse_json(data, "")
    assert len(rows) == 2
    assert not redirect


@pytest.mark.unit
def test_parse_json_nested_data_key():
    data = json.dumps({"data": [{"name": "Drug A"}]}).encode()
    rows, _, _ = _parse_json(data, "")
    assert len(rows) == 1


@pytest.mark.unit
def test_parse_json_nested_results_key():
    data = json.dumps({"results": [{"name": "Drug A"}]}).encode()
    rows, _, _ = _parse_json(data, "")
    assert len(rows) == 1


@pytest.mark.unit
def test_parse_json_single_object():
    data = json.dumps({"name": "Drug A", "mrp": "10"}).encode()
    rows, _, _ = _parse_json(data, "")
    assert len(rows) == 1
    assert rows[0]["name"] == "Drug A"


@pytest.mark.unit
def test_parse_json_invalid():
    with pytest.raises(ValueError, match="Could not parse JSON"):
        _parse_json(b"not json at all {{{", "")


# ── File parser: TXT ───────────────────────────────────────────────────────────

@pytest.mark.unit
def test_parse_txt_tab_delimited():
    data = "Name\tMRP\tBrand\nDrug A\t10\tGSK\n".encode()
    rows, _, _ = _parse_txt(data, "")
    assert len(rows) == 1
    assert rows[0]["Name"] == "Drug A"


@pytest.mark.unit
def test_parse_txt_pipe_delimited():
    data = "Name|MRP|Brand\nDrug A|10|GSK\n".encode()
    rows, _, _ = _parse_txt(data, "")
    assert len(rows) == 1
