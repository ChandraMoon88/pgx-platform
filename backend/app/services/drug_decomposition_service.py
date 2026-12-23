from __future__ import annotations

from typing import Any, Iterable

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.drug_name_normalizer import (
    is_combination_name,
    normalize_drug_name,
    parse_combination_components,
)


def _clean_tokens(raw_names: Iterable[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in raw_names or []:
        cleaned = " ".join(str(raw or "").strip().split())
        if not cleaned:
            continue
        low = cleaned.lower()
        if low in seen:
            continue
        seen.add(low)
        out.append(cleaned)
    return out


def _strip_dose_suffix(name: str) -> str:
    norm = normalize_drug_name(name, strip_salts=True)
    return norm or name


async def screen_medications_async(session: AsyncSession, raw_names: Iterable[str]) -> dict[str, Any]:
    meds = _clean_tokens(raw_names)
    if not meds:
        return {
            "screening_status": "no_medications_supplied",
            "resolved_ingredients": [],
            "decomposed_combinations": [],
            "unscreened_medications": [],
        }

    resolved: list[str] = []
    decomposed: list[dict[str, Any]] = []
    unscreened: list[str] = []
    seen_res: set[str] = set()

    def _add_resolved(val: str) -> None:
        key = val.lower()
        if key not in seen_res:
            seen_res.add(key)
            resolved.append(val)

    for med in meds:
        probe = _strip_dose_suffix(med)
        if is_combination_name(med):
            split_parts = [comp for comp, _strength in parse_combination_components(med) if comp]
        else:
            split_parts = []

        matched_parent = False
        try:
            row = (
                await session.execute(
                    text(
                        """
                        SELECT cd.id, cd.canonical_name, cd.is_combination
                        FROM canonical_drugs cd
                        WHERE LOWER(BTRIM(cd.canonical_name)) = LOWER(:q)
                        UNION
                        SELECT cd.id, cd.canonical_name, cd.is_combination
                        FROM drug_aliases da
                        JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                        WHERE LOWER(BTRIM(da.alias_text)) = LOWER(:q)
                          AND da.is_ambiguous = FALSE
                        LIMIT 1
                        """
                    ),
                    {"q": probe},
                )
            ).mappings().first()
        except Exception:
            row = None

        if row:
            matched_parent = True
            comps = (
                await session.execute(
                    text(
                        """
                        SELECT c.canonical_name, dc.strength_text
                        FROM drug_components dc
                        JOIN canonical_drugs c ON c.id = dc.component_drug_id
                        WHERE dc.parent_drug_id = :pid
                        ORDER BY c.canonical_name ASC
                        """
                    ),
                    {"pid": row["id"]},
                )
            ).mappings().all()
            if comps:
                comp_names = [c["canonical_name"] for c in comps]
                decomposed.append({"medication": med, "canonical": row["canonical_name"], "components": comp_names})
                for cn in comp_names:
                    _add_resolved(cn)
            else:
                _add_resolved(row["canonical_name"])

        if not matched_parent and split_parts:
            resolved_sub: list[str] = []
            unresolved_sub: list[str] = []
            for part in split_parts:
                try:
                    sub_row = (
                        await session.execute(
                            text(
                                """
                                SELECT cd.canonical_name
                                FROM canonical_drugs cd
                                WHERE LOWER(BTRIM(cd.canonical_name)) = LOWER(:q)
                                UNION
                                SELECT cd.canonical_name
                                FROM drug_aliases da
                                JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                                WHERE LOWER(BTRIM(da.alias_text)) = LOWER(:q)
                                  AND da.is_ambiguous = FALSE
                                LIMIT 1
                                """
                            ),
                            {"q": part},
                        )
                    ).mappings().first()
                except Exception:
                    sub_row = None
                if sub_row:
                    resolved_sub.append(sub_row["canonical_name"])
                    _add_resolved(sub_row["canonical_name"])
                else:
                    unresolved_sub.append(part)
            if resolved_sub:
                decomposed.append({"medication": med, "canonical": probe, "components": resolved_sub})
            if unresolved_sub:
                unscreened.append(f"{med} (unresolved: {', '.join(unresolved_sub)})")
        elif not matched_parent:
            unscreened.append(med)

    if unscreened and resolved:
        status_val = "partial_not_screened"
    elif unscreened:
        status_val = "not_screened"
    else:
        status_val = "complete"

    return {
        "screening_status": status_val,
        "resolved_ingredients": resolved,
        "decomposed_combinations": decomposed,
        "unscreened_medications": unscreened,
    }


def screen_medications_sync(conn: Any, raw_names: Iterable[str]) -> dict[str, Any]:
    meds = _clean_tokens(raw_names)
    if not meds:
        return {
            "screening_status": "no_medications_supplied",
            "resolved_ingredients": [],
            "decomposed_combinations": [],
            "unscreened_medications": [],
        }

    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    resolved: list[str] = []
    decomposed: list[dict[str, Any]] = []
    unscreened: list[str] = []
    seen_res: set[str] = set()

    def _add_resolved(val: str) -> None:
        key = val.lower()
        if key not in seen_res:
            seen_res.add(key)
            resolved.append(val)

    for med in meds:
        probe = _strip_dose_suffix(med)
        split_parts = [comp for comp, _strength in parse_combination_components(med) if comp] if is_combination_name(med) else []
        matched_parent = False
        try:
            row = cur.execute(
                """
                SELECT cd.id, cd.canonical_name, cd.is_combination
                FROM canonical_drugs cd
                WHERE LOWER(BTRIM(cd.canonical_name)) = LOWER(?)
                UNION
                SELECT cd.id, cd.canonical_name, cd.is_combination
                FROM drug_aliases da
                JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                WHERE LOWER(BTRIM(da.alias_text)) = LOWER(?)
                  AND da.is_ambiguous = FALSE
                LIMIT 1
                """,
                (probe, probe),
            ).fetchone()
        except Exception:
            row = None

        if row:
            matched_parent = True
            comps = cur.execute(
                """
                SELECT c.canonical_name, dc.strength_text
                FROM drug_components dc
                JOIN canonical_drugs c ON c.id = dc.component_drug_id
                WHERE dc.parent_drug_id = ?
                ORDER BY c.canonical_name ASC
                """,
                (row["id"],),
            ).fetchall()
            if comps:
                comp_names = [c["canonical_name"] for c in comps]
                decomposed.append({"medication": med, "canonical": row["canonical_name"], "components": comp_names})
                for cn in comp_names:
                    _add_resolved(cn)
            else:
                _add_resolved(row["canonical_name"])

        if not matched_parent and split_parts:
            resolved_sub: list[str] = []
            unresolved_sub: list[str] = []
            for part in split_parts:
                try:
                    sub_row = cur.execute(
                        """
                        SELECT cd.canonical_name
                        FROM canonical_drugs cd
                        WHERE LOWER(BTRIM(cd.canonical_name)) = LOWER(?)
                        UNION
                        SELECT cd.canonical_name
                        FROM drug_aliases da
                        JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id
                        WHERE LOWER(BTRIM(da.alias_text)) = LOWER(?)
                          AND da.is_ambiguous = FALSE
                        LIMIT 1
                        """,
                        (part, part),
                    ).fetchone()
                except Exception:
                    sub_row = None
                if sub_row:
                    resolved_sub.append(sub_row["canonical_name"])
                    _add_resolved(sub_row["canonical_name"])
                else:
                    unresolved_sub.append(part)
            if resolved_sub:
                decomposed.append({"medication": med, "canonical": probe, "components": resolved_sub})
            if unresolved_sub:
                unscreened.append(f"{med} (unresolved: {', '.join(unresolved_sub)})")
        elif not matched_parent:
            unscreened.append(med)

    if unscreened and resolved:
        status_val = "partial_not_screened"
    elif unscreened:
        status_val = "not_screened"
    else:
        status_val = "complete"

    return {
        "screening_status": status_val,
        "resolved_ingredients": resolved,
        "decomposed_combinations": decomposed,
        "unscreened_medications": unscreened,
    }
