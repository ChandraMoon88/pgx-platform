"""Database-backed PGx panel medicine list (no hardcoded drug tables)."""

from __future__ import annotations

from app.services.pgx_db_reference import load_panel_medicines, load_specialties_order


def get_specialties_order() -> list[str]:
    return load_specialties_order()


def get_panel_medicines() -> list[tuple[str, str, str, str]]:
    return load_panel_medicines()


def __getattr__(name: str):
    if name == "SPECIALTIES_ORDER":
        return load_specialties_order()
    if name in ("PANEL_MEDICINES", "PANEL_189_MEDICINES"):
        return load_panel_medicines()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
