"""Shared private data directory resolver for operator scripts.

Reads strictly from PGX_DATA_DIR environment variable (never repo paths).
"""

from __future__ import annotations

import os
from pathlib import Path


def get_data_dir(subdir: str = "", *, must_exist: bool = True) -> Path:
    raw = (os.environ.get("PGX_DATA_DIR") or "").strip()
    if not raw:
        raise RuntimeError(
            "PGX_DATA_DIR environment variable is required to locate private data files "
            "(data files are not stored inside this repository)."
        )
    base = Path(raw).resolve()
    target = (base / subdir) if subdir else base
    if must_exist and not target.exists():
        raise FileNotFoundError(f"Required private data path does not exist: {target}")
    return target


def get_backend_data_dir(*, must_exist: bool = False) -> Path:
    return get_data_dir("backend/data", must_exist=must_exist)


def optional_data_file(rel: str) -> Path | None:
    """Return PGX_DATA_DIR / rel when PGX_DATA_DIR is set, else None."""
    raw = (os.environ.get("PGX_DATA_DIR") or "").strip()
    if not raw:
        return None
    return Path(raw).resolve() / rel
