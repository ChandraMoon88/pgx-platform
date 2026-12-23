"""Phase 5 Authoritative Clinical PGx Consultation PDF Renderer (Upgraded).

Renders every clinical consultation section directly from the validated database
report payload (`clinical_reports.payload`) after running the fail-closed
`validate_report_consistency` pre-render gate:
  - Cover Pages 1-2 images + Page 3 institutional logo, consultation header & patient context
  - Section 1: Executive Action Metrics, 5-Tier Distribution, Regimen Burden Score (0-100, meds-only), EHR note
  - Section 2 (new page): Immediate Clinical Action Plan Cards, PRN Alerts, Transition Pathway, or Empty Blockers
  - Section 3: Extended Genotype & Phenotype Translation (PK/PD, CPIC Tier, Action Level) + Interrogated vs Unassessed Alleles + High-Impact Not Tested Panel + 1-Gene->Many-Drugs Matrix
  - Section 4: Plain-Language Drug Summary Table (5 categories, stored template text, Clinician review advised) + Draft CPIC
  - Section 5: Appendix A Medication Directory (Dose Directive, Alternative, Strength, Evidence Source)
  - Sections 6-8: Methodology (run metadata), Limitations, CPIC A/B/C-D, Licensing, Lab Accreditation/Signature, Formatted PMID Citations, Full Glossary
"""

from __future__ import annotations

import html
import io
import json
import os
import re
from pathlib import Path
from typing import Any, Optional

import reportlab
from app.config import get_settings
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.services.pgx_reason_codes import get_reason_text
from app.services.pgx_report_validator import validate_report_consistency

_FONTS_REGISTERED = False

_PUBLIC_ASSETS_DIR = Path(__file__).resolve().parents[3] / "frontend" / "public"
_LOGO_PATH = _PUBLIC_ASSETS_DIR / "tectum-logo.png"

_INDIGO = colors.HexColor("#5638B7")
_EMERALD_DARK = colors.HexColor("#064E3B")
_EMERALD_BG = colors.HexColor("#F0FDF4")
_EMERALD_BORDER = colors.HexColor("#86EFAC")
_RED_DARK = colors.HexColor("#991B1B")
_RED_BG = colors.HexColor("#FEE2E2")
_ORANGE_DARK = colors.HexColor("#9A3412")
_ORANGE_BG = colors.HexColor("#FFEDD5")
_BLUE_DARK = colors.HexColor("#1E40AF")
_BLUE_BG = colors.HexColor("#EFF6FF")
_GREEN_DARK = colors.HexColor("#14532D")
_GREEN_BG = colors.HexColor("#DCFCE7")
_SLATE_DARK = colors.HexColor("#0F172A")
_SLATE_MUTED = colors.HexColor("#475569")
_SLATE_BG = colors.HexColor("#F8FAFC")
_SLATE_BORDER = colors.HexColor("#CBD5E1")


def _ensure_fonts_registered() -> None:
    global _FONTS_REGISTERED
    if _FONTS_REGISTERED:
        return
    fonts_dir = os.path.join(os.path.dirname(reportlab.__file__), "fonts")
    mapping = {
        "PGxSans": "Vera.ttf",
        "PGxSans-Bold": "VeraBd.ttf",
        "PGxSans-Italic": "VeraIt.ttf",
        "PGxSans-BoldItalic": "VeraBI.ttf",
    }
    for font_name, filename in mapping.items():
        path = os.path.join(fonts_dir, filename)
        if os.path.exists(path):
            pdfmetrics.registerFont(TTFont(font_name, path))
    pdfmetrics.registerFontFamily(
        "PGxSans",
        normal="PGxSans",
        bold="PGxSans-Bold",
        italic="PGxSans-Italic",
        boldItalic="PGxSans-BoldItalic",
    )
    _FONTS_REGISTERED = True


_SYMBOL_LEGEND: list[tuple[str, str, str]] = [
    ("[!]", "Toxicity", "Severe or heightened toxicity / adverse reaction risk under standard dosing."),
    ("[X]", "Lack of Efficacy", "Lack of efficacy / therapeutic failure likely; select alternative."),
    ("[^]", "Increased Dose", "Consider higher dose or alternative per CPIC/DPWG guidance."),
    ("[v]", "Decreased Dose", "Reduce initial or maintenance dosage per CPIC/DPWG guidance."),
    ("[*]", "Standard", "Normal / expected response for the alleles directly assessed on the panel."),
]

def _esc(val: Any) -> str:
    # Phase 2 item 1: never leak literal markup into the PDF text layer.
    # Unescape entities first, strip HTML tags (keeping inner text), then
    # escape once for ReportLab's Paragraph parser.
    s = html.unescape(str(val if val is not None else ""))
    s = re.sub(r"</?[a-zA-Z][^>]*>", "", s)
    return html.escape(s)


# Item 10/G: internal tokens are converted to plain language on clinical pages.
_PLAIN_TOKEN_MAP: tuple[tuple[str, str], ...] = (
    ("approved_only_no_approved_rules", "approved-rules-only mode with no approved rules in the active release"),
    ("provisional_non_clinical", "provisional — not for clinical use"),
    ("UNVALIDATED_PROVISIONAL", "UNVALIDATED PROVISIONAL"),
    ("unvalidated_provisional", "unvalidated provisional"),
    ("declared_or_companion", "declared or companion file"),
    ("covers_cnv=false", "copy-number variants not assessed"),
    ("covers_cnv=False", "copy-number variants not assessed"),
    ("numeric_dosage_012", "0/1/2 numeric dosage"),
    ("vcf_gt", "VCF genotype"),
    ("forward_ref_alt", "forward strand"),
    ("numeric_dosage", "numeric dosage"),
    ("dosage_012", "0/1/2 dosage"),
    ("approved_only", "approved rules only"),
    ("NOT_AVAILABLE", "no rule in knowledge base"),
    ("Ev:", "Evidence:"),
    ("Str:", "Classification:"),
)


def _plain_tokens(txt: Any) -> str:
    s = "" if txt is None else str(txt)
    for tok, repl in _PLAIN_TOKEN_MAP:
        s = s.replace(tok, repl)
    s = re.sub(r"\s*in stored Rule #\d+", "", s)
    s = re.sub(r"Rule #\d+", "the stored rule", s)
    s = re.sub(r"\s*\[Rules?:[^\]]*\]", "", s)
    return s


def _dedupe_lines(lines: list[str]) -> list[str]:
    """Drop lines whose normalised text repeats an earlier line (Item F)."""
    seen: set[str] = set()
    out: list[str] = []
    for ln in lines:
        key = re.sub(r"[^a-z0-9]+", " ", str(ln).lower()).strip()
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        out.append(ln)
    return out


def _canonical_tier_label(value: Any) -> str:
    raw = str(value or "").strip()
    low = raw.lower()
    if not low:
        return ""
    if low == "toxicity":
        return "Toxicity"
    if low in ("inefficacy", "lack of efficacy", "lack of efficiency") or "lack of efficacy" in low:
        return "Lack of Efficacy"
    if low in ("increased dose", "increase", "increase dose"):
        return "Increased Dose"
    if low in ("reduced dose", "decreased dose", "decrease dose", "reduce"):
        return "Decreased Dose"
    if low == "standard" or low.startswith("standard"):
        return "Standard"
    return raw


def _recommendation_label_for_drug(drug: dict[str, Any]) -> str:
    st = str(drug.get("state") or "")
    tier = _canonical_tier_label(drug.get("tier"))
    if (st.startswith("Actionable") or st.startswith("Standard")) and tier:
        return tier
    if st.startswith("Standard"):
        return "Standard"
    return st or tier or "Standard"


def _symbol_for_drug(drug: dict[str, Any]) -> str:
    st = str(drug.get("state") or "")
    tier = str(drug.get("tier") or "")
    if st == "Actionable" or st.startswith("Actionable"):
        return {
            "Toxicity": "[!]",
            "Inefficacy": "[X]",
            "Lack of Efficacy": "[X]",
            "Reduced Dose": "[v]",
            "Decreased Dose": "[v]",
            "Increased Dose": "[^]",
        }.get(tier, "[!]" if st == "Actionable" else "[i]")
    return {
        "Actionable (inferred from absence of assessed variants)": "[i]",
        "Draft CPIC recommendation available (untiered)": "[D]",
        "Standard (assessed alleles)": "[*]",
        "Standard (limited)": "[*]",
        "Indeterminate": "[?]",
        "Not tested/Reflex": "[-]",
        "Evidence only (no dosing rule)": "[E]",
        "No dosing rule in this knowledge base": "[o]",
    }.get(st, "[?]")


_ENZYME_GENES = frozenset({"TPMT", "DPYD", "NAT2", "UGT1A1", "G6PD"})


def _is_enzyme_gene(gene_row: dict[str, Any]) -> bool:
    g = str(gene_row.get("gene_symbol") or "").upper()
    return g.startswith("CYP") or g in _ENZYME_GENES


def _normalize_cpic_level(value: Any) -> str:
    raw = str(value or "").strip()
    if not raw:
        return "Level A"
    m = re.match(r"(Level [A-Z](?:/[A-Z])?)", raw)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Z]", raw):
        return f"Level {raw}"
    return raw


_TRANSPORTER_GENES = frozenset({"ABCG2", "SLCO1B1"})


def _metabolic_zone(gene_row: dict[str, Any]) -> str:
    if str(gene_row.get("state") or "") not in ("called", "called_limited"):
        return "Not Confirmed"
    low = str(gene_row.get("display_phenotype") or gene_row.get("phenotype") or "").lower()
    gsym = str(gene_row.get("gene_symbol") or "").upper()
    if gsym in _TRANSPORTER_GENES:
        if "poor" in low:
            return "POOR FUNCTION"
        if "decreased" in low or "intermediate" in low:
            return "DECREASED FUNCTION"
        if "increased" in low:
            return "INCREASED FUNCTION"
        if "normal" in low:
            return "NORMAL FUNCTION"
        return "Assessed"
    if gsym == "CYP3A5" and "expresser" in low and "non-expresser" not in low:
        return "EXPRESSER"
    if "ultrarapid" in low or "ultra" in low:
        return "ULTRA (UM)"
    if "rapid" in low or "increased" in low:
        return "RAPID (RM)"
    if "poor" in low or "slow" in low or "non-expresser" in low:
        # "PM" abbreviation is only for enzymes; transporters/targets use function terms.
        return "POOR (PM)" if _is_enzyme_gene(gene_row) else "POOR FUNCTION"
    if "intermediate" in low or "decreased" in low:
        return "INTERMED (IM)"
    if "normal" in low or "extensive" in low or "expresser" in low:
        return "NORMAL (NM)"
    return "Assessed"


def _collect_page_banners(payload: dict[str, Any], *, is_provisional_override: Optional[bool] = None, report_status: Optional[str] = None) -> list[str]:
    rel = payload.get("release") or {}
    meth = payload.get("methodology") or {}
    audit = payload.get("audit") or {}
    conv = audit.get("conversion") or {}
    ai_sec = payload.get("ai_fallback_section") or {}
    ai_items = ai_sec.get("items") or []

    val_status = str(rel.get("clinical_validation_status") or "").lower()
    is_unval = val_status != "validated"
    # Item 11: banner shows while Draft OR release unvalidated; clears only Final + validated.
    show_provisional = is_unval or str(report_status or "Draft") != "Final"
    if is_provisional_override is True:
        show_provisional = True

    banners: list[str] = []
    if show_provisional:
        banners.append("DRAFT — NOT FOR CLINICAL USE" if not is_unval else "UNVALIDATED PROVISIONAL KNOWLEDGE RELEASE - NOT FOR CLINICAL USE")
    if conv.get("convention_verified") is False:
        banners.append("genotype encoding declared by user, not verified")
    pending_ai = sum(1 for it in ai_items if it.get("review_status") == "pending")
    if pending_ai > 0:
        banners.append(f"{pending_ai} AI items pending clinician review")
    if isinstance(conv.get("match_rate"), (int, float)) and conv["match_rate"] < 0.50:
        banners.append("low coverage")
    if meth.get("clinpgx_content_enabled") is False:
        banners.append("ClinPGx-derived content excluded")
    op_state = payload.get("operating_state") or (payload.get("executive_metrics") or {}).get("operating_state")
    if op_state == "approved_only_no_approved_rules":
        banners.append("OPERATING STATE: NO APPROVED RULES IN ACTIVE RELEASE (DRAFTS WITHHELD PENDING REVIEW)")
    return banners


def _collect_gene_to_drug_index(drug_results: list[dict[str, Any]]) -> dict[str, list[str]]:
    by_gene: dict[str, list[str]] = {}
    for d in drug_results:
        dname = d.get("drug_name") or d.get("canonical_name") or ""
        st = str(d.get("state") or "")
        if st == "No dosing rule in this knowledge base":
            continue
        sym = _symbol_for_drug(d)
        tier_sfx = f"/{_canonical_tier_label(d['tier'])}" if d.get("tier") else ""
        matched_genes = {mr.get("gene_symbol") for mr in (d.get("matched_rules") or []) if mr.get("gene_symbol")}
        draft_genes = {dr.get("gene_symbol") for dr in (d.get("draft_cpic_recommendations") or []) if dr.get("gene_symbol")}
        rel_genes = set(d.get("related_genes") or []) | matched_genes | draft_genes
        combo_note = f" [Combo: {'+'.join(sorted(rel_genes))}]" if len(rel_genes) > 1 else ""
        label = f"{sym} {dname}{tier_sfx}{combo_note}"
        for g in rel_genes:
            by_gene.setdefault(str(g), []).append(label)
    for g in by_gene:
        by_gene[g] = sorted(set(by_gene[g]))
    return by_gene


def _split_long_text(txt: str, max_chars: int = 500) -> list[str]:
    clean = str(txt or "").strip()
    if len(clean) <= max_chars:
        return [clean] if clean else [""]
    chunks: list[str] = []
    while len(clean) > max_chars:
        cut = clean.rfind(". ", 0, max_chars)
        if cut < max_chars // 2:
            cut = clean.rfind(" ", 0, max_chars)
        if cut <= 0:
            cut = max_chars
        else:
            cut += 1
        chunks.append(clean[:cut].strip())
        clean = clean[cut:].strip()
    if clean:
        chunks.append(clean)
    return chunks


def _format_alts(alts: Any) -> str:
    if not isinstance(alts, list) or not alts:
        return "—"
    parts = []
    for a in alts:
        if isinstance(a, dict):
            nm = a.get("drug_name") or a.get("name") or ""
            ds = a.get("dose_directive") or a.get("dose") or ""
            nt = a.get("notes") or ""
            lbl = f"{nm} ({ds})" if (nm and ds) else (nm or ds)
            if nt:
                lbl = f"{lbl} — {nt}" if lbl else nt
            if lbl:
                parts.append(lbl)
        elif a:
            parts.append(str(a))
    return "; ".join(parts) or "—"


def _collect_drug_rule_entries(drug: dict[str, Any]) -> tuple[list[str], list[tuple[str, str, str, str]]]:
    """Return (all_genes, [(dose_directive, alt_text, strength_source, basis_text), ...])."""
    matched = drug.get("matched_rules") or []
    drafts = drug.get("draft_cpic_recommendations") or []
    ann_ev = drug.get("annotation_evidence") or []
    genes = sorted(
        set(drug.get("related_genes") or [])
        | {m.get("gene_symbol") for m in matched if m.get("gene_symbol")}
        | {g for m in matched for g in (m.get("required_genes") or [])}
        | {dr.get("gene_symbol") for dr in drafts if dr.get("gene_symbol")}
    )
    entries: list[tuple[str, str, str, str]] = []
    if matched:
        for mr in matched:
            dose_dir = mr.get("dose_directive") or mr.get("action") or "—"
            alt_txt = _format_alts(mr.get("alternatives_json"))
            _src_auth = mr.get('source_authority', 'CPIC')
            _src_ver = str(mr.get('source_version') or '').strip()
            src = f"{_src_auth} {_src_ver}, Evidence: {mr.get('evidence_level') or 'not stated'}".replace("  ", " ").strip()
            basis = f"{mr.get('gene_symbol')}: {mr.get('rationale') or mr.get('source_passage') or dose_dir}"
            for idx, chunk in enumerate(_split_long_text(basis)):
                entries.append(
                    (
                        dose_dir if idx == 0 else "(continued)",
                        alt_txt if idx == 0 else "",
                        src if idx == 0 else "",
                        chunk,
                    )
                )
        return genes, entries

    if drafts:
        for dr in drafts:
            src = (
                f"{dr.get('cpic_classification') or 'CPIC Draft'} | "
                f"Population: {dr.get('population_label') or 'not specified'}"
            )
            full_txt = f"[{dr.get('gene_symbol')}] {dr.get('banner')}: {dr.get('source_passage')}"
            for idx, chunk in enumerate(_split_long_text(full_txt)):
                entries.append(
                    (
                        "— (Draft untiered)" if idx == 0 else "",
                        "—",
                        src if idx == 0 else "(cont.)",
                        chunk,
                    )
                )
        return genes, entries

    if ann_ev:
        uniq_sources = list(
            dict.fromkeys(
                f"{e.get('source_table')} ({e.get('source_authority') or 'DATABASE'})"
                for e in ann_ev
                if e.get("source_table")
            )
        )
        ev_src = "Background annotation sources: " + "; ".join(uniq_sources[:4])
        rc = drug.get("reason_code")
        rt = drug.get("reason_text") or (get_reason_text(rc) if rc else "")
        basis = rt or drug.get("reason") or ""
        return genes, [("—", "—", ev_src, basis)]

    rc = drug.get("reason_code")
    rt = drug.get("reason_text") or (get_reason_text(rc) if rc else "")
    basis = rt or drug.get("reason") or ""
    return genes, [("—", "—", drug.get("evidence_source") or "No rule in knowledge base", basis)]


class _PgxNumberedCanvas(canvas.Canvas):
    def __init__(self, *args, banners: Optional[list[str]] = None, footer_left: str = "", license_line: str = "", **kwargs):
        kwargs.setdefault("invariant", 1)
        super().__init__(*args, **kwargs)
        self._saved_page_states: list[dict[str, Any]] = []
        self._banners = list(banners or [])
        self._footer_left = footer_left
        self._license_line = license_line or ""

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(num_pages)
            super().showPage()
        super().save()

    def _draw_chrome(self, total_pages: int) -> None:
        page_w, page_h = A4
        # Slim banner strip inside the 36pt bottom margin (never collides with content).
        if self._banners:
            joined = " · ".join(self._banners)
            is_danger = any("UNVALIDATED" in b or "low coverage" in b.lower() for b in self._banners)
            self.saveState()
            self.setFillColor(_RED_DARK if is_danger else colors.HexColor("#92400E"))
            self.rect(36, 20, page_w - 72, 14, stroke=0, fill=1)
            self.setFillColor(colors.white)
            _banner_font = 6.8
            self.setFont("PGxSans-Bold", _banner_font)
            while _banner_font > 4.2 and self.stringWidth(joined, "PGxSans-Bold", _banner_font) > page_w - 72 - 16:
                _banner_font -= 0.4
                self.setFont("PGxSans-Bold", _banner_font)
            self.drawCentredString(page_w / 2.0, 24.5, joined)
            self.restoreState()
        self.saveState()
        self.setFillColor(_SLATE_MUTED)
        self.setFont("PGxSans", 7.2)
        _left = self._footer_left
        if self._pageNumber == total_pages and self._license_line:
            _left = f"{_left} | {self._license_line}"
        self.drawString(36, 10, _left[:130])
        self.setFont("PGxSans-Bold", 7.5)
        self.drawRightString(page_w - 36, 10, f"Page {self._pageNumber} of {total_pages}")
        self.restoreState()


def render_pgx_clinical_pdf(
    report: dict[str, Any],
    *,
    is_provisional: Optional[bool] = None,
    verify_url: Optional[str] = None,
    generated_at: Optional[str] = None,
) -> bytes:
    """Validate report consistency and render deterministic clinical PGx consultation PDF."""
    _ensure_fonts_registered()

    raw_payload = report.get("payload")
    if isinstance(raw_payload, str):
        payload = json.loads(raw_payload)
    elif isinstance(raw_payload, dict) and "executive_metrics" in raw_payload:
        payload = raw_payload
    elif isinstance(report, dict) and "executive_metrics" in report:
        payload = report
    else:
        raise ValueError("Canonical persisted PGx report payload with 'executive_metrics' is required.")

    # Fail-closed consistency check (Hard Safety Rule 6)
    validate_report_consistency(payload)

    report_id = str(report.get("id") or payload.get("report_id") or "PGX-REPORT")
    status_val = str(report.get("status") or "Draft")
    rel = payload.get("release") or {}
    patient = payload.get("patient") or {}
    pctx = payload.get("patient_context_display") or {}
    meth = payload.get("methodology") or {}
    exec_m = payload.get("executive_metrics") or {}
    audit = payload.get("audit") or {}
    conv = audit.get("conversion") or {}

    banners = _collect_page_banners(payload, is_provisional_override=is_provisional, report_status=status_val)
    top_margin = 36.0
    usable_w = A4[0] - 72.0

    styles = {
        "h1": ParagraphStyle("PGxH1", fontName="PGxSans-Bold", fontSize=14, leading=17, textColor=_INDIGO, spaceAfter=2, keepWithNext=1),
        "center_title": ParagraphStyle("PGxCenter", fontName="PGxSans-Bold", fontSize=12, leading=15, textColor=_EMERALD_DARK),
        "h2": ParagraphStyle("PGxH2", fontName="PGxSans-Bold", fontSize=12.5, leading=15.5, textColor=_INDIGO, spaceBefore=8, spaceAfter=4, keepWithNext=1),
        "h3": ParagraphStyle("PGxH3", fontName="PGxSans-Bold", fontSize=12, leading=15, textColor=_SLATE_DARK, spaceBefore=5, spaceAfter=2, keepWithNext=1),
        "body": ParagraphStyle("PGxBody", fontName="PGxSans", fontSize=9, leading=12.5, textColor=_SLATE_DARK),
        "small": ParagraphStyle("PGxSmall", fontName="PGxSans", fontSize=8, leading=10.5, textColor=_SLATE_MUTED),
        "cell": ParagraphStyle("PGxCell", fontName="PGxSans", fontSize=9, leading=12, textColor=_SLATE_DARK, wordWrap="LTR"),
        "cell_bold": ParagraphStyle("PGxCellBold", fontName="PGxSans-Bold", fontSize=9, leading=12, textColor=_SLATE_DARK, wordWrap="LTR"),
        "cell_center": ParagraphStyle("PGxCellC", fontName="PGxSans-Bold", fontSize=9, leading=12, textColor=_SLATE_DARK, wordWrap="LTR", alignment=1),
        "th": ParagraphStyle("PGxTH", fontName="PGxSans-Bold", fontSize=9, leading=12, textColor=colors.white, wordWrap="LTR"),
        "kpi_lbl": ParagraphStyle("PGxKpiL", fontName="PGxSans-Bold", fontSize=10, leading=13, alignment=1),
        "ai_banner": ParagraphStyle("PGxAiBanner", fontName="PGxSans-Bold", fontSize=9, leading=12, textColor=colors.HexColor("#5B21B6")),
    }

    def P(txt: Any, st: str = "cell") -> Paragraph:
        return Paragraph(_esc(_plain_tokens(txt)), styles[st])

    story: list[Any] = []

    # Institutional Header + Consultation Title + Full Patient & Clinical Context Block
    # (No image-only cover pages: report content starts on page 1.)
    logo_cell: Any = P("PGx", "center_title")
    if _LOGO_PATH.exists():
        logo_cell = RLImage(str(_LOGO_PATH), width=38, height=38, kind="proportional")

    clinician_lbl = patient.get("physician") or report.get("reporting_clinician") or pctx.get("physician") or ""
    if str(clinician_lbl).strip() == "Not provided":
        clinician_lbl = ""
    # Phase 2 item 8: "validated" only with a named reviewer sign-off.
    _is_validated_rel = (
        str(rel.get("clinical_validation_status") or "").lower() == "validated"
        and bool(rel.get("validated_by") or rel.get("validated_by_user_id"))
    )
    banner_badge = "Validated · Final" if (_is_validated_rel and status_val == "Final") else "Unvalidated · Draft"
    _lab_cfg = payload.get("lab_signature_config") or {}
    _lab_lines = [
        str(_lab_cfg["laboratory_name"]).strip()
        if _lab_cfg.get("laboratory_name")
        else "Pharmacogenomics Clinical Decision Support",
    ]
    if clinician_lbl:
        _lab_lines.append(f"Ordering Physician / Clinician: {clinician_lbl}")
    if _lab_cfg.get("accreditation_line"):
        _lab_lines.insert(1, str(_lab_cfg["accreditation_line"]).strip())

    def _date_only(v: Any) -> Optional[str]:
        if v is None:
            return None
        if hasattr(v, "date"):
            return v.date().isoformat()
        s = str(v).strip()
        return s[:10] if len(s) >= 10 else (s or None)

    _report_date = (
        generated_at
        or _date_only(report.get("created_at"))
        or (pctx.get("report_date") if str(pctx.get("report_date") or "").strip() not in ("", "Not provided") else None)
        or _date_only(patient.get("report_date"))
        or "Not provided"
    )
    inst_header = Table(
        [
            [
                logo_cell,
                P("\n".join(_lab_lines), "center_title"),
                P(banner_badge, "cell_bold"),
            ]
        ],
        colWidths=[48, usable_w - 190, 142],
    )
    inst_header.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), _EMERALD_BG),
                ("BOX", (0, 0), (-1, -1), 0.8, _EMERALD_BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(inst_header)
    story.append(Spacer(1, 5))

    story.append(P("PRECISION PHARMACOGENOMIC CONSULTATION REPORT", "h1"))
    story.append(P("TRANSLATIONAL PHARMACOGENOMICS (PGx) CLINICAL DECISION SUPPORT REPORT • CPIC / DPWG / FDA", "small"))
    meta_parts = [
        f"Report ID: {report_id}" + (f" · {_report_date}" if _report_date and _report_date != "Not provided" else ""),
        f"Status: {status_val}",
        f"Release: {rel.get('release_code') or 'N/A'} ({'validated' if _is_validated_rel else 'unvalidated provisional'})",
    ]
    story.append(P(" | ".join(meta_parts), "small"))
    # SHA-256 traceability lines live in the page footer (Items 8-10).

    # Full 13-field Patient & Clinical Context Block ("Not provided" when empty, never default placeholders)
    def _pv(key: str, raw_fallback: Any = None) -> str:
        if key in pctx:
            _v = str(pctx[key]).strip()
            if _v and _v != "Not provided":
                return _v
        if raw_fallback is not None and str(raw_fallback).strip():
            return str(raw_fallback)
        return "Not provided"

    # Step 3: only demographics entered at intake (Name, MRN, Age, Sex);
    # empty fields are omitted entirely — never a "Not provided" field.
    pt_pairs = []
    for _lbl, _key, _fallback in (
        ("Name", "name", patient.get("name") or report.get("patient_name")),
        ("MRN", "mrn", patient.get("mrn") or report.get("patient_mrn")),
        ("Age", "age_years", patient.get("age_years")),
        ("Sex", "sex", patient.get("sex") or patient.get("biological_sex") or patient.get("gender")),
    ):
        _val = _pv(_key, _fallback)
        if _val != "Not provided":
            pt_pairs.append((_lbl, _val))
    if pt_pairs:
        pt_rows: list[list[Any]] = []
        for idx in range(0, len(pt_pairs), 2):
            l1, v1 = pt_pairs[idx]
            if idx + 1 < len(pt_pairs):
                l2, v2 = pt_pairs[idx + 1]
                pt_rows.append([P(f"{l1}: {v1}", "cell"), P(f"{l2}: {v2}", "cell")])
            else:
                pt_rows.append([P(f"{l1}: {v1}", "cell"), P("", "cell")])
        pt_tbl = Table(pt_rows, colWidths=[usable_w * 0.5, usable_w * 0.5])
        pt_tbl.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.4, _SLATE_BORDER),
                    ("BACKGROUND", (0, 0), (-1, -1), _SLATE_BG),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
                ]
            )
        )
        story.append(Spacer(1, 4))
        story.append(P("Patient", "h2"))
        story.append(pt_tbl)

    # 1. Executive Metrics, Regimen Burden Score (0-100, meds only) & EHR Lifetime Note
    state_counts = exec_m.get("state_counts") or {}
    tier_counts = exec_m.get("tier_counts") or {}
    ai_sec = payload.get("ai_fallback_section") or {}
    ai_interp_count = int(ai_sec.get("ai_grounded_count") or 0)

    story.append(P("1. Decision summary", "h2"))
    no_app_panel = payload.get("no_approved_rules_panel")
    if isinstance(no_app_panel, dict) and no_app_panel.get("visible"):
        panel_txt = (
            f"{no_app_panel.get('title', 'No approved rules in the active release')}: "
            f"{no_app_panel.get('reason_text', '')} "
            f"(Rules awaiting review: {no_app_panel.get('drafts_awaiting_review', 0)}, "
            f"awaiting tier assignment: {no_app_panel.get('drafts_awaiting_tier', 0)}, "
            f"incomplete local rules: {no_app_panel.get('local_incomplete', 0)}). "
            f"{no_app_panel.get('action', '')}"
        )
        p_tbl = Table([[P(panel_txt, "cell_bold")]], colWidths=[usable_w])
        p_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), _ORANGE_BG),
                    ("BOX", (0, 0), (-1, -1), 0.7, _ORANGE_DARK),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(p_tbl)
        story.append(Spacer(1, 4))
    kpi_tbl = Table(
        [
            [
                P(f"{tier_counts.get('Toxicity', 0)}\nToxicity", "kpi_lbl"),
                P(f"{tier_counts.get('Inefficacy', 0)}\nLack of Efficacy", "kpi_lbl"),
                P(f"{tier_counts.get('Increased Dose', 0)}\nIncreased Dose", "kpi_lbl"),
                P(f"{tier_counts.get('Reduced Dose', 0)}\nDecreased Dose", "kpi_lbl"),
                P(f"{tier_counts.get('Standard', (state_counts.get('Standard (assessed alleles)', 0) + state_counts.get('Standard (limited)', 0)))}\nStandard", "kpi_lbl"),
            ]
        ],
        colWidths=[usable_w / 5.0] * 5,
    )
    kpi_tbl.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.6, _SLATE_BORDER),
                ("BACKGROUND", (0, 0), (1, 0), _RED_BG),
                ("BACKGROUND", (2, 0), (3, 0), _ORANGE_BG),
                ("BACKGROUND", (4, 0), (4, 0), _GREEN_BG),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(kpi_tbl)
    story.append(Spacer(1, 4))
    _total_med = int(exec_m.get('drugs_evaluated', 0) or len(payload.get('drug_results') or []))
    _with_decision = sum(1 for _d in (payload.get('drug_results') or []) if _d.get('tier'))
    story.append(P(f"{_total_med} medicines screened · {_with_decision} with a decision · {_total_med - _with_decision} without a decision (see appendix)", "small"))
    # Phase 2 item 14: preview results counted separately; encoding tag in summary.
    if payload.get("preview_results_line"):
        story.append(P(str(payload["preview_results_line"]) + " (excluded from counts above)", "small"))
    if payload.get("encoding_notice"):
        story.append(P(f"Encoding: {payload['encoding_notice']}", "small"))
    story.append(Spacer(1, 4))

    # Regimen Burden Score (0-100): ONLY shown when active medication list is supplied
    burden = exec_m.get("regimen_burden_score")
    if payload.get("medications_supplied") and isinstance(burden, dict):
        b_tbl = Table(
            [
                [
                    P(f"CORELLI MRS™ SCORE: {burden.get('total_score', 0)} / 100 ({burden.get('risk_level', 'LOW')})\nMEDICATION REGIMEN BURDEN SCORE:", "cell_bold"),
                    P(
                        f"Genomic Collisions: +{burden.get('genomic_collisions', 0)} | "
                        f"Phenoconversion: +{burden.get('phenoconversion_contributions', 0)} | "
                        f"Antithrombotic Bleeding Index: +{burden.get('antithrombotic_bleeding_index', 0)}",
                        "cell",
                    ),
                ]
            ],
            colWidths=[215, usable_w - 215],
        )
        b_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), _ORANGE_BG if int(burden.get("total_score", 0)) >= 25 else _SLATE_BG),
                    ("BOX", (0, 0), (-1, -1), 0.6, _SLATE_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(b_tbl)
        story.append(Spacer(1, 3))

    # Item H: EHR lifetime-retention line only on Final, validated reports.
    if status_val == "Final" and _is_validated_rel:
        ehr_note = exec_m.get("ehr_lifetime_note") or (
            "Germline pharmacogenomic DNA variants remain lifetime-stable; retain this report permanently in the EHR."
        )
        story.append(P(f"EHR Lifetime Utility: {ehr_note}", "small"))
        story.append(Spacer(1, 3))


    # 2. PLAIN-LANGUAGE LIMITATIONS (Items 8/C: reasons in prose, no codes)
    story.append(Spacer(1, 4))
    story.append(P("2. Limitations — plain-language summary", "h2"))
    _cov_entries = (payload.get("audit") or {}).get("per_gene_coverage") or []
    _panel_total = sum(int(c.get("required_snv_total") or 0) for c in _cov_entries)
    _panel_called = sum(len(c.get("called_required_variants") or []) for c in _cov_entries)
    _pct_not_found = round(100.0 * (1.0 - (_panel_called / _panel_total)), 1) if _panel_total else 0.0
    _lim_lines = [
        "Results apply only to the alleles assessed on this panel; unassessed alleles cannot be ruled out.",
        f"{_pct_not_found}% of panel positions were not found in the file ({_panel_called} of {_panel_total} required panel SNVs were called). Genes with missing required variants are shown with the missing rsIDs listed in the gene table.",
        "Copy-number changes (gene deletions/duplications) and structural variants were not assessed by this SNV panel.",
    ]
    if conv.get("convention_verified") is False:
        _lim_lines.append("Genotype encoding was declared by the user and has not been verified — provide a nucleotide-letter companion file to verify encoding.")
    if any(str(g.get("gene_symbol") or "").endswith("proxy") for g in (payload.get("gene_results") or [])):
        _lim_lines.append("HLA results marked as proxy markers are not HLA typing; confirmatory HLA typing is required and proxy performance varies by ancestry.")
    if not payload.get("medications_supplied"):
        _lim_lines.append("No medication list was supplied, so interactions between medicines were not assessed.")
    for _lim in _lim_lines:
        story.append(P(f"• {_lim}", "body"))

    # 3. IMMEDIATE CLINICAL ACTION PLAN (no forced page break — avoids near-empty pages)
    story.append(P("3. Priority actions", "h2"))

    action_plan = payload.get("immediate_action_plan") or {}
    cards = action_plan.get("cards") or []
    prn_alerts = action_plan.get("prn_alerts") or []

    if payload.get("medications_supplied"):
        for idx, pc in enumerate(payload.get("phenoconversion_alerts") or [], 1):
            story.append(
                P(
                    f"PHENOCONVERSION ALERT {idx} ({pc.get('perpetrator_drug')} -> {pc.get('target_enzyme')}): "
                    f"{pc.get('unquantified_shift_note') or pc.get('phenotype_shift') or pc.get('effect')} "
                    f"[{pc.get('provenance')} | {pc.get('source_authority')}]",
                    "body",
                )
            )
        for idx, ddi in enumerate(payload.get("ddi_alerts") or [], 1):
            story.append(
                P(
                    f"DRUG-DRUG INTERACTION {idx} ({ddi.get('drug_a')} + {ddi.get('drug_b')}, {ddi.get('severity')}): "
                    f"{ddi.get('recommendation') or ddi.get('clinical_effect')}",
                    "body",
                )
            )

    if cards:
        for card in cards:
            g_str = ", ".join(f"{g['gene_symbol']} {g.get('display_diplotype') or g['diplotype']} ({g['phenotype']})" for g in card.get("driving_genes") or [])
            alts_str = _format_alts(card.get("alternatives"))
            _decision_label = _canonical_tier_label(card.get("tier")) or str(card.get("tier") or "")
            card_lines = [
                f"Medicine: {card.get('drug_name')} ({card.get('drug_class') or 'Medication'})"
                + (" [ACTIVE PRESCRIPTION]" if card.get("is_active_rx") else ""),
                f"Gene: {g_str}",
                f"Decision: {_decision_label}",
            ]
            if card.get("current_dose") or card.get("current_indication"):
                card_lines.append(
                    f"Current medication: Dose={card.get('current_dose') or 'not provided'} | Indication={card.get('current_indication') or 'not provided'}"
                )
            _action_clean = re.sub(r"^\[[^\]]+\]\s*", "", str(card.get("action_line") or "")).strip()
            if _action_clean:
                card_lines.append(f"Directive: {_action_clean}")
            _mon = str(card.get("key_monitoring") or "").strip()
            if _mon and "not specified" not in _mon.lower():
                card_lines.append(f"Monitoring: {_mon}")
            if alts_str and alts_str not in ("—", "-"):
                card_lines.append(f"Alternatives: {alts_str}")
            if card.get("patient_message"):
                card_lines.append(f"Patient message: {card['patient_message']}")
            if card.get("guideline_source"):
                card_lines.append(f"Source: {card.get('guideline_source')}")
            if card.get("encoding_notice"):
                card_lines.append(f"Encoding: {card['encoding_notice']}")
            # Item F/1d: never repeat the same statement within a card
            # (equality or containment, after stripping the field label).
            card_lines = _dedupe_lines(card_lines)
            _seen_stmts: list[str] = []
            _deduped: list[str] = []
            for _ln in card_lines:
                _stmt = re.sub(r"[^a-z0-9]+", " ", _ln.split(":", 1)[-1].lower()).strip()
                if _stmt and not _ln.startswith(("Medicine:", "Gene:", "Decision:", "Current medication:")):
                    if any(_stmt in _s or _s in _stmt for _s in _seen_stmts):
                        continue
                if _stmt:
                    _seen_stmts.append(_stmt)
                _deduped.append(_ln)
            card_lines = _deduped
            if card.get("phenoconversion_notes"):
                card_lines.append(f"Phenoconversion Note: {'; '.join(card['phenoconversion_notes'])}")
            if card.get("ddi_notes"):
                card_lines.append(f"Interaction Note: {'; '.join(card['ddi_notes'])}")

            card_tbl = Table([[P("\n".join(card_lines), "cell")]], colWidths=[usable_w])
            is_red = _canonical_tier_label(card.get("tier")) in ("Toxicity", "Lack of Efficacy")
            card_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), _RED_BG if is_red else _ORANGE_BG),
                        ("BOX", (0, 0), (-1, -1), 0.7, _RED_DARK if is_red else _ORANGE_DARK),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(card_tbl)
            story.append(Spacer(1, 4))

        if prn_alerts:
            story.append(P("Concomitant PRN Medication Alerts", "h3"))
            for pa in prn_alerts:
                story.append(P(f"• [PRN] {pa['drug_name']} ({pa['tier']}): {pa['action_line']}", "body"))

    else:
        story.append(P("No priority actions from this file.", "body"))

    # 4. EXTENDED GENOTYPE & PHENOTYPE TABLE + INTERROGATED ALLELES + GENE->DRUGS
    # Item B: use the full gene_results list so table/sub-tables/summary always agree.
    gene_list = payload.get("gene_results") or payload.get("consolidated_gene_results") or []
    drug_results = payload.get("drug_results") or []

    story.append(P("4. Patient genotype and phenotype", "h2"))
    # Compact table (Step 4): Gene | Genotype | Phenotype | Missing variants (only if any).
    # Genes with a result first, then the rest; alphabetical within groups.
    # Step 3d: genotype table shows only genes with a result; the rest appear in §6.
    _ordered_genes = sorted(
        [g for g in gene_list if str(g.get("state") or "") in ("called", "called_limited")],
        key=lambda g: str(g.get("gene_symbol") or "").lower(),
    )
    _show_missing_col = any(
        (g.get("missing_loci") or g.get("indeterminate_loci"))
        for g in _ordered_genes
    )
    _gene_header = [P("Gene", "th"), P("Genotype", "th"), P("Phenotype", "th")]
    if _show_missing_col:
        _gene_header.append(P("Missing variants", "th"))
    gene_rows = [_gene_header]
    for g in _ordered_genes:
        gsym = str(g.get("gene_symbol") or "")
        gst = str(g.get("state") or "")
        _called = gst in ("called", "called_limited")
        _dip = (g.get("display_diplotype") or g.get("diplotype") or "—") if _called else "—"
        _pheno = (g.get("display_phenotype") or g.get("phenotype") or "—") if _called else "—"
        # Step 3e: clean phenotype/genotype cells.
        if gsym.upper() == "VKORC1":
            _gt_m = re.search(r"([ACGT]/[ACGT])", str(_dip))
            _gt = _gt_m.group(1) if _gt_m else ""
            _pheno = {
                "A/A": "High warfarin sensitivity",
                "G/A": "Moderate warfarin sensitivity",
                "G/G": "Normal warfarin sensitivity",
            }.get(_gt, str(_pheno))
        elif gsym.upper() == "CYP4F2":
            # Phase 2 item 6: never show a raw genotype as the phenotype.
            _pheno = "No CPIC phenotype"
        # Generic guard: any remaining raw-genotype phenotype -> label it.
        if _pheno and (
            re.fullmatch(r"[ACGT]/[ACGT]", str(_pheno).strip())
            or re.fullmatch(r"[ACGT]", str(_pheno).strip())
            or (re.search(r"rs\d+", str(_pheno)) and "/" in str(_pheno))
        ):
            _pheno = "No CPIC phenotype"
        elif "proxy" in gsym.lower():
            _rs_m = re.search(r"rs\d+", str(_pheno))
            _pol = "negative" if "negative" in str(_pheno).lower() else "positive" if "positive" in str(_pheno).lower() else "reported"
            _pheno = f"{_rs_m.group(0) if _rs_m else gsym} {_pol} (proxy marker, not HLA typing)"
            _dip = "—"
        _row = [P(gsym, "cell_bold"), P(str(_dip), "cell"), P(str(_pheno), "cell")]
        if _show_missing_col:
            _missing = [str(x) for x in (g.get("missing_loci") or [])]
            _nocall = [str(x) for x in (g.get("indeterminate_loci") or [])]
            _miss_parts = []
            if int(g.get("total_panel_snps") or 0) == 0:
                _miss_parts.append("not on this panel")
            if _missing:
                _miss_parts.append(", ".join(_missing))
            if _nocall:
                _miss_parts.append(f"no-call: {', '.join(_nocall)}")
            _row.append(P("; ".join(_miss_parts) or "—", "cell"))
        gene_rows.append(_row)
    _gene_widths = (
        [usable_w * 0.18, usable_w * 0.30, usable_w * 0.32, usable_w * 0.20]
        if _show_missing_col
        else [usable_w * 0.22, usable_w * 0.38, usable_w * 0.40]
    )
    g_tbl = Table(gene_rows, colWidths=_gene_widths, repeatRows=1)
    g_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), _INDIGO),
                ("GRID", (0, 0), (-1, -1), 0.4, _SLATE_BORDER),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SLATE_BG]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
            ]
        )
    )
    story.append(g_tbl)
    story.append(Spacer(1, 5))

    # Phase 2 item 10: incomplete-call detail shown ONCE here (Section 4);
    # drug rows in Section 5 reference it ("incomplete (see Section 4)").
    _incomplete_lines: list[str] = []
    for _g in gene_list:
        if str(_g.get("state") or "") in ("called", "called_limited"):
            continue
        _gs = str(_g.get("gene_symbol") or "")
        _bits: list[str] = []
        if _g.get("missing_loci"):
            _bits.append("missing: " + ", ".join(str(x) for x in _g["missing_loci"]))
        if _g.get("indeterminate_loci"):
            _bits.append("no-call: " + ", ".join(str(x) for x in _g["indeterminate_loci"]))
        if _g.get("tier_unassessed_frequency_notes"):
            _bits.append(
                "unassessed alleles (not assayable by SNV): "
                + ", ".join(str(x) for x in _g["tier_unassessed_frequency_notes"])
            )
        if "copy number" in " ".join(str(x) for x in (_g.get("limitations") or [])).lower():
            _bits.append("copy number and deletions not assessed")
        if str(_g.get("state") or "") == "not covered":
            _bits.append("not covered by this panel/knowledge base")
        if _bits:
            _incomplete_lines.append(f"{_gs}: {'; '.join(_bits)}")
    if _incomplete_lines:
        story.append(P("Incomplete calls (detail shown once here; drug rows reference this section)", "h3"))
        for _il in _incomplete_lines:
            story.append(P(f"• {_il}", "body"))

    def _primary_specialty(d: dict) -> tuple[str, str]:
        _specs = [x for x in (d.get("specialties") or []) if isinstance(x, dict) and x.get("specialty_id")]
        if _specs:
            _specs.sort(key=lambda x: (x.get("sort_order") if x.get("sort_order") is not None else 999, str(x.get("specialty_name") or "")))
            return str(_specs[0].get("specialty_id")), str(_specs[0].get("specialty_name") or _specs[0].get("specialty_id"))
        return "unassigned", "Unassigned"

    _severity_rank_map = {"Critical": 0, "Major": 1, "Moderate": 2, "Minor": 3, "Minimal": 4}

    def _drug_severity_rank(d: dict) -> int:
        _ranks = [_severity_rank_map.get(str(mr.get("severity") or ""), 5) for mr in (d.get("matched_rules") or [])]
        return min(_ranks) if _ranks else 5

    # 5. SHARED 12-SPECIALTY MEDICATION DIRECTORY (matches web viewer 1:1)
    story.append(P("5. Specialty-Wise Medication Directory (All 12 Clinical Specialties)", "h2"))
    _shared_model = payload.get("shared_report_model") or {}
    _spec_tables = _shared_model.get("specialty_tables") or []
    if not _spec_tables:
        # Backwards-compatibility for reports generated before shared_report_model existed
        try:
            from app.services.pgx_report_engine import build_shared_report_model
            _spec_tables = build_shared_report_model(payload).get("specialty_tables") or []
        except Exception:
            _spec_tables = []

    for _st in _spec_tables:
        _sname = str(_st.get("specialty_name") or "General")
        _rows_data = _st.get("rows") or []
        story.append(
            P(
                f"Clinical Specialty: {_sname.upper()} ({_st.get('screened_count', len(_rows_data))} Medications Screened · "
                f"{_st.get('with_decision_count', 0)} With Decision)",
                "h3",
            )
        )
        _sp_rows = [[P("Medication &amp; Biomarker", "th"), P("Decision", "th"), P("Dose Directive / Status", "th"), P("Evidence &amp; Source", "th")]]
        for _r in _rows_data:
            _med_txt = f"<b>{_r.get('drug_name') or ''}</b>"
            if _r.get("drug_class"):
                _med_txt += f"\n{_r['drug_class']}"
            if _r.get("gene_summary"):
                _med_txt += f"\n{_r['gene_summary']}"
            _dec_lbl = _r.get("status_label") or _r.get("decision_label") or "No guideline action on file"
            _dir_txt = _r.get("directive_text") or "—"
            _src_txt = _r.get("source_label") or "—"
            if _r.get("source_version"):
                _src_txt += f"\n{_r['source_version']}"
            _sp_rows.append([
                P(_med_txt, "cell"),
                P(_dec_lbl, "cell_center"),
                P(_dir_txt, "cell"),
                P(_src_txt, "cell"),
            ])
        if len(_sp_rows) == 1:
            _sp_rows.append([P("No medications in this specialty.", "cell"), "", "", ""])
        _sp_tbl = Table(
            _sp_rows,
            colWidths=[usable_w * 0.27, usable_w * 0.16, usable_w * 0.36, usable_w * 0.21],
            repeatRows=1,
        )
        _sp_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), _INDIGO),
            ("GRID", (0, 0), (-1, -1), 0.35, _SLATE_BORDER),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SLATE_BG]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 2.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
        ]))
        story.append(_sp_tbl)
        story.append(Spacer(1, 5))

    _gene_by_sym = {str(g.get("gene_symbol") or "").lower(): g for g in gene_list}
    # 6. ADDITIONAL TESTING THAT WOULD COMPLETE MORE RESULTS (Step 2)
    story.append(P("6. Additional testing that would complete more results", "h2"))
    _gene_state2 = {str(g.get("gene_symbol") or "").lower(): str(g.get("state") or "") for g in gene_list}
    _unlock: dict[str, list[str]] = {}
    _assessed_norule: list[str] = []
    _ver_drugs = [d for d in drug_results if d.get("withheld_pending_verification")]
    if _ver_drugs:
        story.append(P("Verification needed", "h3"))
        for _d in _ver_drugs:
            _req_genes_v = sorted({
                g
                for _mr in (_d.get("matched_rules") or [])
                for g in ((_mr.get("required_genes") or [_mr.get("gene_symbol")]) if _mr else [])
                if g
            })
            _gene_v = _req_genes_v[0] if _req_genes_v else ((_d.get("related_genes") or ["the required gene"])[0])
            story.append(P(
                f"{_d.get('drug_name') or _d.get('canonical_name')}: result depends on verifying how "
                f"{_gene_v} {', '.join(str(x) for x in (_d.get('unverified_rsids') or []))} was encoded in the uploaded file.",
                "body",
            ))
    for _d in drug_results:
        if _d.get("tier") or _d.get("withheld_pending_verification"):
            continue
        _dname = str(_d.get("drug_name") or _d.get("canonical_name") or "")
        _rel = [str(x) for x in (_d.get("related_genes") or [])]
        _blocking = None
        for _gs in _rel:
            if _gene_state2.get(_gs.lower()) in ("indeterminate", "not tested"):
                _blocking = _gs
                break
        if _blocking:
            _unlock.setdefault(_blocking, []).append(_dname)
        else:
            _assessed_norule.append(_dname)
    if _unlock:
        for _gname in sorted(_unlock):
            _gr = _gene_by_sym.get(_gname.lower()) or {}
            _miss = [str(x) for x in (_gr.get("missing_loci") or [])]
            _nocall = [str(x) for x in (_gr.get("indeterminate_loci") or [])]
            if int(_gr.get("total_panel_snps") or 0) == 0:
                _detail = "not on this panel"
            elif _miss:
                _detail = f"missing rsIDs {', '.join(_miss)}"
                if _nocall:
                    _detail += f"; no-call {', '.join(_nocall)}"
            elif _nocall:
                _detail = f"no-call {', '.join(_nocall)}"
            else:
                _detail = "incomplete"
            _names = sorted(set(_unlock[_gname]))
            story.append(P(f"{_gname} — incomplete (see Section 4): would unlock {len(_names)} medicine(s): {', '.join(_names)}", "body"))
            if _gname == "HLA-B*57:01" and "Abacavir" in _names:
                _proxy_row = _gene_by_sym.get("hla-b*57:01 proxy") or {}
                _pol = "negative" if "negative" in str(_proxy_row.get("display_phenotype") or "").lower() else "positive" if "positive" in str(_proxy_row.get("display_phenotype") or "").lower() else "reported"
                story.append(P(f"Abacavir: HLA-B*57:01 proxy marker was {_pol} but is not HLA typing; confirmatory HLA typing required.", "body"))
    if any(g.get("encoding_unverified") for g in gene_list):
        story.append(P("Encoding unverified: provide a nucleotide-letter companion file to verify encoding.", "body"))
    if not _unlock and not _ver_drugs:
        story.append(P("Every medicine received a decision.", "body"))
    story.append(Spacer(1, 5))

    # APPENDIX (compacted, Phase 2 item 10): counts only — the full medicine
    # list lives once in Section 5; do not duplicate it here.
    story.append(P("Appendix: Medicines without a decision from this file", "h2"))
    story.append(P("No decision is made for these medicines from this file. More genotype data is needed or no approved guidance exists. This is not a statement that the medicine is safe. The full medicine list is in Section 5 above; counts by specialty follow.", "body"))
    _spec_order: list[tuple[str, str]] = []
    for _entry in (payload.get("specialty_directory") or []):
        _sname = str(_entry.get("specialty_name") or "")
        _sid = str(_entry.get("specialty_id") or _sname)
        if _sname:
            _spec_order.append((_sid, _sname))
    _spec_stats: dict[str, dict[str, Any]] = {}
    for _d in drug_results:
        _sid2, _sname2 = _primary_specialty(_d)
        _st = _spec_stats.setdefault(_sid2, {"name": _sname2, "screened": 0, "with_decision": 0, "without": []})
        _st["screened"] += 1
        if _d.get("tier"):
            _st["with_decision"] += 1
        else:
            _st["without"].append(str(_d.get("drug_name") or _d.get("canonical_name") or ""))
        if (_sid2, _sname2) not in _spec_order:
            _spec_order.append((_sid2, _sname2))
    _dir_order = {sid: i for i, (sid, _n) in enumerate(_spec_order)}
    _spec_order.sort(key=lambda t: (_dir_order.get(t[0], 999), t[1].lower()))
    for _sid3, _sname3 in _spec_order:
        _st3 = _spec_stats.get(_sid3)
        if not _st3 or not _st3["screened"]:
            continue
        story.append(P(f"{_sname3}: {_st3['screened']} screened, {_st3['with_decision']} with a decision ({len(set(_st3['without']))} without a decision — see Section 5)", "h3"))
    story.append(Spacer(1, 5))

    # 6. BACK MATTER: METHODOLOGY, LIMITATIONS, CPIC DEFINITIONS, LICENSES & LAB SIGNATURE
    story.append(P("7. Methodology, limitations detail & laboratory sign-off", "h2"))
    story.append(
        P(
            f"Run Assay & File Telemetry: Assay Panel={meth.get('release_code', 'N/A')} | "
            f"Source Format={conv.get('source_format', 'N/A')} | Encoding={conv.get('source_encoding', 'N/A')} | "
            f"Genome Build={conv.get('genome_build') or 'rsID-resolved'} | Strand={conv.get('strand_convention') or 'N/A'} | "
            f"Panel SNVs called={_panel_called}/{_panel_total} | "
            f"Panel positions not found={_pct_not_found}% | "
            f"No-Calls={conv.get('no_call_count', 0)} | Replicate Conflicts={conv.get('replicate_conflicts_count', 0)}.",
            "body",
        )
    )
    story.append(
        P(
            "REGULATORY & CLINICAL LIMITATIONS: (1) Clinical Decision Support Only — does not replace independent clinical judgment or therapeutic drug monitoring. "
            "(2) Targeted Star Alleles Only — panel assesses only pre-specified loci; unassessed alleles cannot be ruled out. "
            "(3) CNV & Structural Variants — SNV-only genotyping does not measure gene deletions or duplications (covers_cnv=false). "
            "(4) Phenoconversion & Organ Function — germline genotype does not capture concomitant enzyme inhibitors/inducers, renal, or hepatic impairment unless explicitly supplied.",
            "body",
        )
    )
    story.append(
        P(
            "CPIC EVIDENCE LEVELS: Level A — genetic information should be used to change prescribing of affected drug; "
            "Level B — alternative therapies or dosing adjustments are reasonable based on genotype; "
            "Level C/D — informational or emerging evidence, testing generally not required without specific clinical indication.",
            "body",
        )
    )
    story.append(P("Draft: pending pharmacologist review and sign-off.", "body"))
    if meth.get("excluded_content_note"):
        story.append(P(f"Excluded Content Policy: {meth['excluded_content_note']}", "body"))
    # Licence governance detail lives in the viewer audit view; the PDF keeps
    # only the one-line attribution (below) and the final-page footer link.

    _lic_parts: list[str] = []
    _lic_url = ""
    for ds in meth.get("data_sources_used") or []:
        _attr = str(ds.get("attribution_text") or "").strip()
        if _attr and _attr not in _lic_parts:
            _lic_parts.append(_attr)
        if not _lic_url and ds.get("license_url"):
            _lic_url = str(ds["license_url"])
    if _lic_parts:
        story.append(Spacer(1, 4))
        story.append(P("Data licences: " + " ".join(_lic_parts), "small"))

    # Lab Accreditation, Medical Director & Signature Config
    lab_cfg = payload.get("lab_signature_config") or {}
    has_lab = any(lab_cfg.get(k) for k in ("laboratory_name", "accreditation_line", "medical_director_name", "signature_label"))
    story.append(P("Laboratory Accreditation & Pharmacologist Review Block", "h3"))
    if has_lab:
        lab_txt = (
            f"Laboratory: {lab_cfg.get('laboratory_name') or 'Not configured'} | "
            f"Accreditation: {lab_cfg.get('accreditation_line') or 'Not configured'}\n"
            f"Medical Director: {lab_cfg.get('medical_director_name') or 'Not configured'} "
            f"({lab_cfg.get('medical_director_credentials') or 'N/A'}) | "
            f"Status: {status_val}"
        )
    else:
        lab_txt = "Signature pending pharmacologist review (Laboratory accreditation and medical director not configured; status remains Draft)."
    story.append(P(lab_txt, "body"))

    # 7. FULLY FORMATTED REFERENCES (from reference_citations keyed by PMID)
    story.append(P("8. Guideline references", "h2"))
    # Step 4: cite only guidelines actually used for decisions in this report.
    # The full PMID list lives in the viewer/audit view, not on clinical pages.
    _used_guidelines: list[tuple[str, str, str]] = []
    _used_urls: set[str] = set()
    for _d in drug_results:
        for _mr in (_d.get("matched_rules") or []):
            _url = str(_mr.get("evidence_url") or _mr.get("cpic_guideline_url") or "").strip()
            _key = (str(_mr.get("source_authority") or "Guideline"), str(_mr.get("source_version") or "").strip(), _url)
            if _key not in _used_guidelines:
                _used_guidelines.append(_key)
            if _url:
                _used_urls.add(_url)
    _refs_struct = payload.get("references_structured") or []
    _pmids_by_url: dict[str, list[str]] = {}
    _used_pmids: set[str] = set()
    for _rf in _refs_struct:
        _gurl = str(_rf.get("guideline_url") or _rf.get("url") or "")
        if _gurl in _used_urls and _rf.get("pmid"):
            _pmids_by_url.setdefault(_gurl, []).append(str(_rf["pmid"]))
            _used_pmids.add(str(_rf["pmid"]))
    if _used_guidelines:
        # Phase 2 item 4: exactly one full citation per source (no citation
        # repeated as both a guideline line and a formatted reference).
        _fmt_by_pmid = {
            str(rf.get("pmid") or ""): str(rf.get("formatted") or "")
            for rf in (payload.get("references_formatted") or [])
            if str(rf.get("pmid") or "")
        }
        _seen_sources: set[tuple[str, str, str]] = set()
        for _auth, _ver, _url in sorted(set(_used_guidelines)):
            _src_key = (str(_auth), str(_ver or ""), str(_url or ""))
            if _src_key in _seen_sources:
                continue
            _seen_sources.add(_src_key)
            _pmids = sorted(set(_pmids_by_url.get(_url, []))) if _url else []
            _formatted = next((_fmt_by_pmid[p] for p in _pmids if _fmt_by_pmid.get(p)), "")
            if _formatted:
                story.append(P(_formatted, "small"))
                continue
            _year_m = re.search(r"\d{4}", _ver or "")
            _line = f"{_auth} {_year_m.group(0)} guideline" if _year_m else f"{_auth} guideline"
            if _url and _url.startswith(("http://", "https://")):
                _line += f" — {_url}"
            if _pmids:
                _line += f" — PMID: {', '.join(_pmids)}"
            story.append(P(_line, "small"))
    else:
        story.append(P("No guideline-based decisions in this report.", "body"))

    # 9. DECISION KEY (five keys only; full glossary lives in the viewer audit view)
    story.append(P("9. Decision key", "h2"))

    _pill_bg = {
        "Toxicity": _RED_BG,
        "Lack of Efficacy": colors.HexColor("#F3E8F7"),
        "Increased Dose": colors.HexColor("#E3EFFA"),
        "Decreased Dose": colors.HexColor("#FDF0DC"),
        "Standard": _GREEN_BG,
    }
    leg_rows = [[P("Decision", "th"), P("Meaning", "th")]]
    for _sym, lbl, defn in _SYMBOL_LEGEND:
        leg_rows.append([P(lbl, "cell_center"), P(defn, "cell")])
    leg_tbl = Table(leg_rows, colWidths=[usable_w * 0.30, usable_w * 0.70], repeatRows=1)
    _leg_style = [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#334155")), ("GRID", (0, 0), (-1, -1), 0.35, _SLATE_BORDER), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5)]
    for _ri, (_sym, lbl, _defn) in enumerate(_SYMBOL_LEGEND, 1):
        if lbl in _pill_bg:
            _leg_style.append(("BACKGROUND", (0, _ri), (0, _ri), _pill_bg[lbl]))
    leg_tbl.setStyle(TableStyle(_leg_style))
    story.append(leg_tbl)

    # Separate AI-Generated Supplementary Interpretation (only when applicable)
    visible_ai_items = [
        it for it in (ai_sec.get("items") or [])
        if it.get("status") != "no_evidence_pack" and not (status_val.lower() == "final" and it.get("review_status") == "rejected")
    ]
    if ai_sec and (visible_ai_items or ai_sec.get("ai_grounded_count", 0) > 0):
        story.append(P("9. AI-generated supplementary interpretation (not validated knowledge base)", "h2"))
        story.append(P(ai_sec.get("banner") or "Generated by AI; not clinically validated.", "ai_banner"))
        story.append(P(f"Drugs interpreted by AI: {ai_interp_count} | Pending clinician review: {ai_sec.get('ai_items_pending', 0)}", "body"))
        for it in visible_ai_items:
            cites = []
            texts = []
            for st_obj in it.get("statements") or []:
                texts.append(st_obj.get("text") or "")
                for c in st_obj.get("citations") or []:
                    cites.append(f"{c.get('source')} PMID:{c.get('pmid') or '-'} ({c.get('citation_id') or '-'})")
                for eid in st_obj.get("evidence_row_ids") or []:
                    cites.append(str(eid))
            story.append(
                P(
                    f"{it.get('drug_name')} ({it.get('gene_symbol')} / {it.get('phenotype')}) — Review: {it.get('review_status')} | "
                    f"Provenance: {it.get('provenance')}\n"
                    f"Summary: {' '.join(texts)}\n"
                    f"Citations: {'; '.join(cites) or 'None'}",
                    "body",
                )
            )

    if status_val.lower() == "final":
        signoff = report.get("signoff_data") or {}
        if isinstance(signoff, str):
            signoff = json.loads(signoff)
        ver_hash = str(report.get("verification_hash") or "")
        story.append(P("Clinician Digital Signature & Verification", "h2"))
        story.append(
            P(
                f"Signed By: {signoff.get('approver_name') or report.get('reviewing_clinician') or 'Clinician'} "
                f"({signoff.get('license_number') or report.get('reviewing_clinician_reg') or 'Licensed'}) | "
                f"Role: {signoff.get('role') or 'Signer'} | Meaning: {signoff.get('signature_meaning') or 'Clinical Verification'} | "
                f"Signed At: {report.get('signed_at') or signoff.get('signed_at') or ''} | "
                f"Verification Token: {ver_hash}",
                "body",
            )
        )
        qr_target = verify_url or (get_settings().verify_url_for(ver_hash) if ver_hash else "") or report_id
        try:
            qr_widget = QrCodeWidget(qr_target)
            bounds = qr_widget.getBounds()
            qw = bounds[2] - bounds[0]
            qh = bounds[3] - bounds[1]
            size = 64
            drawing = Drawing(size, size, transform=[size / qw, 0, 0, size / qh, 0, 0])
            drawing.add(qr_widget)
            story.append(drawing)
        except Exception:
            pass

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=36,
        rightMargin=36,
        topMargin=top_margin,
        bottomMargin=36,
        title=f"Clinical PGx Report ({report_id})",
        author=str(_lab_cfg.get("laboratory_name") or "Clinical PGx Engine"),
        invariant=1,
    )
    _footer_hash = str(payload.get("content_sha256") or "")[:12]
    footer_left = (
        f"{report_id} | Release: {rel.get('release_code', 'N/A')}"
        + (f" | SHA-256: {_footer_hash}" if _footer_hash else "")
    )
    doc.build(
        story,
        canvasmaker=lambda *a, **kw: _PgxNumberedCanvas(*a, banners=banners, footer_left=footer_left, license_line=(f"Licences: {_lic_url}" if _lic_url else ""), **kw),
    )
    return buf.getvalue()
