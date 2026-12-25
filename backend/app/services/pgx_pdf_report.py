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
    KeepTogether,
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
    ("[?]", "Indeterminate — Cannot Determine Dosing", "Biomarker phenotype is Indeterminate (unphased) or incomplete; do not assume normal metabolizer status."),
    ("[-]", "Requires Separate Testing", "Required assay (direct HLA typing, quantitative G6PD enzyme + biological sex, UGT1A1*28/*37 repeat, or NAT2) was not performed."),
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
        self.setFont("PGxSans", 6.8)
        _page_lbl = f"Page {self._pageNumber} of {total_pages}"
        self.setFont("PGxSans-Bold", 7.2)
        _right_w = self.stringWidth(_page_lbl, "PGxSans-Bold", 7.2)
        self.drawRightString(page_w - 36, 10, _page_lbl)
        _max_left_w = max(120.0, (page_w - 72) - _right_w - 18.0)
        _left = self._footer_left
        if self._pageNumber == total_pages and self._license_line:
            _left = f"{_left} | {self._license_line}"
        _lf = 6.8
        self.setFont("PGxSans", _lf)
        while _lf > 5.4 and self.stringWidth(_left, "PGxSans", _lf) > _max_left_w:
            _lf -= 0.3
            self.setFont("PGxSans", _lf)
        if self.stringWidth(_left, "PGxSans", _lf) > _max_left_w:
            while len(_left) > 20 and self.stringWidth(_left + "...", "PGxSans", _lf) > _max_left_w:
                _left = _left[:-2]
            _left = _left.rstrip(" |/,") + "..."
        self.drawString(36, 10, _left)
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

    # Full Patient & Clinical Metadata Block (integer age + clinician/facility/specimen/dates/meds)
    pt_pairs = []
    _raw_age = _pv("age_years", patient.get("age_years"))
    if _raw_age != "Not provided":
        _raw_age = re.sub(r"\b(\d+)\.0\b", r"\1", _raw_age)
        if _raw_age.isdigit():
            _raw_age = f"{_raw_age} years"
    for _lbl, _val in (
        ("Name", _pv("name", patient.get("name") or report.get("patient_name"))),
        ("MRN", _pv("mrn", patient.get("mrn") or report.get("patient_mrn"))),
        ("Age", _raw_age),
        ("Sex", _pv("sex", patient.get("sex") or patient.get("biological_sex") or patient.get("gender"))),
        ("Ordering Clinician", _pv("physician", patient.get("physician") or report.get("reporting_clinician"))),
        ("Facility / Clinic", _pv("facility", patient.get("facility") or _lab_cfg.get("laboratory_name") or report.get("facility_name"))),
        ("Specimen Type", _pv("specimen_type", patient.get("specimen_type"))),
        ("Collection Date", _pv("collection_date", patient.get("collection_date"))),
        ("Report Date", _pv("report_date", _report_date)),
        ("Active Medications / Inhibitors", _pv("active_medications", patient.get("active_medications"))),
    ):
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
    _rec = exec_m.get("reconciled_counts") or {}
    _total_med = int(_rec.get("total_screened") if _rec else (exec_m.get("drugs_evaluated", 0) or len(payload.get("drug_results") or [])))
    _decided_n = int(_rec.get("decided") if _rec else sum(1 for _d in (payload.get("drug_results") or []) if _d.get("tier")))
    _indet_n = int(_rec.get("indeterminate") if _rec else sum(1 for _d in (payload.get("drug_results") or []) if str(_d.get("state") or "") == "Indeterminate"))
    _req_n = int(_rec.get("requires_testing") if _rec else sum(1 for _d in (payload.get("drug_results") or []) if str(_d.get("state") or "") == "Not tested/Reflex"))
    _noguid_n = int(_rec.get("no_guideline") if _rec else max(0, _total_med - _decided_n - _indet_n - _req_n))
    _act_total = _decided_n + _indet_n + _req_n
    _act_pct = round((_decided_n / _act_total) * 100.0, 1) if _act_total > 0 else 0.0
    story.append(
        P(
            f"{_total_med} screened = {_decided_n} resulted + {_indet_n} indeterminate + {_req_n} require separate testing + {_noguid_n} no guideline on file.",
            "small",
        )
    )
    story.append(
        P(
            f"Actionable PGx Panel Coverage: {_decided_n} of {_act_total} actionable PGx medications resulted ({_act_pct:.1f}%).",
            "small",
        )
    )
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

    # Concise 1-line summary per incomplete/not-covered gene (never dump hundreds of raw rsIDs or "(freq unknown)" lists)
    _gene_assay_summary_map = {
        "G6PD": "Not assayed on SNV panel; perform quantitative G6PD enzyme activity testing + biological sex for high-risk drugs.",
        "HLA-B": "Direct HLA typing required; generic SNV array cannot reliably call HLA-B*15:02 / HLA-B*58:01 / HLA-B*57:01.",
        "HLA-B*15:02": "Direct HLA typing required before prescribing carbamazepine, oxcarbazepine, phenytoin, or fosphenytoin.",
        "HLA-B*57:01": "Direct HLA typing required before prescribing abacavir (proxy SNPs are insufficient).",
        "HLA-B*58:01": "Direct HLA typing required before prescribing allopurinol.",
        "HLA-A": "Direct HLA typing required; generic SNV array cannot reliably call HLA-A*31:01.",
        "HLA-A*31:01": "Direct HLA typing required before prescribing carbamazepine.",
        "UGT1A1": "Targeted UGT1A1*28/*37 TA-repeat assay required (not reliably detected by SNV array).",
        "NAT2": "Targeted NAT2 acetylator panel required; monitor clinically for hepatotoxicity/neuropathy with isoniazid.",
        "CFTR": "Not assayed on targeted PGx SNV panel; order dedicated CFTR sequencing if clinically indicated.",
        "RYR1": "Not assayed on targeted PGx SNV panel; order dedicated malignant hyperthermia genetic panel if indicated.",
    }
    _incomplete_lines: list[str] = []
    for _g in sorted(gene_list, key=lambda x: str(x.get("gene_symbol") or "").lower()):
        _gs = str(_g.get("gene_symbol") or "")
        _gst = str(_g.get("state") or "")
        _dip_l = str(_g.get("diplotype") or "").lower()
        if _gst in ("called", "called_limited") and "indeterminate" not in _dip_l and "unphased" not in _dip_l:
            continue
        if _gs in _gene_assay_summary_map:
            _incomplete_lines.append(f"{_gs} — {_gene_assay_summary_map[_gs]}")
        elif "indeterminate" in _dip_l or "unphased" in _dip_l:
            _incomplete_lines.append(f"{_gs} — Indeterminate (unphased) call on SNV panel; confirmatory phased genotyping/CNV testing recommended.")
        elif _gst == "not covered":
            _incomplete_lines.append(f"{_gs} — Not covered on this SNV panel; separate targeted assay required if clinically relevant.")
        else:
            _miss_n = len(_g.get("missing_loci") or [])
            _nc_n = len(_g.get("indeterminate_loci") or [])
            _detail_parts = []
            if _miss_n:
                _detail_parts.append(f"{_miss_n} missing loci")
            if _nc_n:
                _detail_parts.append(f"{_nc_n} no-call loci")
            if "copy number" in " ".join(str(x) for x in (_g.get("limitations") or [])).lower():
                _detail_parts.append("CNV/deletions not assessed")
            _incomplete_lines.append(f"{_gs} — Incomplete call ({', '.join(_detail_parts) or 'insufficient coverage'}).")
    if _incomplete_lines:
        story.append(P("Incomplete & not-assayed genes (summary — raw variant dumps omitted)", "h3"))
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

    # 5. CONCISE SPECIALTY MEDICATION SUMMARY (actionable / standard / indeterminate / requires testing only)
    # Drugs with "No guideline action on file" move to the compact multi-column Appendix (~1-2 pages).
    _non_clinical_excluded = {
        "cocaine", "heroin", "caffeine", "nicotine", "st. john's wort", "sibutramine", "cerivastatin",
    }
    _low_risk_g6pd_excluded = {"aspirin", "sulfasalazine", "doxorubicin"}
    _rsid_list_re = re.compile(r"(?:rs\d{4,}(?:,\s*|\s+)){4,}rs\d{4,}")

    def _clean_pdf_text(txt: str) -> str:
        t = str(txt or "").replace("et al..", "et al.").replace("mecaptopurine", "mercaptopurine")
        t = _rsid_list_re.sub("multiple uncalled SNV loci (see Section 4)", t)
        t = re.sub(r"(Indeterminate\s*\(unphased\))(?:\s*\(\1\))+", r"\1", t, flags=re.I)
        t = re.sub(r"awaiting\s+pharmacologist\s+approval", "", t, flags=re.I).strip()
        return t

    story.append(P("5. Actionable, Standard &amp; Confirmatory-Testing Medication Guide", "h2"))
    _shared_model = payload.get("shared_report_model") or {}
    _spec_tables = _shared_model.get("specialty_tables") or []
    if not _spec_tables:
        try:
            from app.services.pgx_report_engine import build_shared_report_model
            _spec_tables = build_shared_report_model(payload).get("specialty_tables") or []
        except Exception:
            _spec_tables = []

    def _compact_gene_summary(raw_gs: str) -> str:
        t = _clean_pdf_text(raw_gs)
        # Keep gene, diplotype, phenotype & (limited)/(unverified) tag; drop verbose
        # unassessed-allele lists & raw carrier dumps already detailed in Section 4.
        t = re.sub(r";\s*not assessed:[^)]*", "", t, flags=re.I)
        t = re.sub(r"result limited\s*[—–-]\s*Normal for assessed alleles only", "Normal (limited — see Sec. 4)", t, flags=re.I)
        t = re.sub(r"\(\+\d+\s+more;\s*\d+\s+total unassessed\)", "", t, flags=re.I)
        t = re.sub(r"\s*[—–-]\s*detected:\s*[^·]+", " — see Sec. 4 for detected variants", t, flags=re.I)
        t = re.sub(r"\s{2,}", " ", t).strip()
        return t

    _drug_by_name_l = {str(d.get("drug_name") or "").strip().lower(): d for d in drug_results}
    _appendix_norule: list[str] = []
    _seen_appendix: set[str] = set()
    _sec5_meta: list[dict[str, str]] = []
    _sp_rows_all = [[P("Specialty", "th"), P("Medication &amp; Biomarker", "th"), P("Status / Tier", "th"), P("Directive &amp; Source", "th")]]
    for _st in _spec_tables:
        _sname = str(_st.get("specialty_name") or "General")
        for _r in (_st.get("rows") or []):
            _dn = str(_r.get("drug_name") or "").strip()
            _dnl = _dn.lower()
            if not _dn or _dnl in _non_clinical_excluded:
                continue
            _full_d = _drug_by_name_l.get(_dnl) or {}
            _dec_lbl = str(_r.get("status_label") or _r.get("decision_label") or "").strip()
            _raw_state = str(_full_d.get("state") or "")
            _proposed = str(_full_d.get("proposed_action") or "").upper()
            _cpic_lvl_l = str(_full_d.get("cpic_level") or "").replace("Level", "").strip().upper()
            _has_dpwg_l = any("DPWG" in str(mr.get("source_authority") or "").upper() for mr in (_full_d.get("matched_rules") or []))
            _is_actionable_pair = bool(_full_d.get("tier")) and (_cpic_lvl_l in ("A", "A/B", "B") or _has_dpwg_l or _raw_state == "Actionable")
            _is_no_action = (
                (not _is_actionable_pair)
                and (not _r.get("decision_label"))
                and _raw_state in ("No dosing rule in this knowledge base", "Evidence only (no dosing rule)", "")
                and _proposed not in ("NOT_TESTED_REQUIRES_ASSAY", "INDETERMINATE")
                and "indeterminate" not in _dec_lbl.lower()
                and "not tested" not in _dec_lbl.lower()
            )
            if _dnl in _low_risk_g6pd_excluded and _proposed != "AVOID_HIGH_RISK" and _raw_state in ("Not tested/Reflex", "No dosing rule in this knowledge base"):
                _is_no_action = True
            if _is_no_action:
                if _dnl not in _seen_appendix:
                    _seen_appendix.add(_dnl)
                    _appendix_norule.append(_dn)
                continue
            _med_txt = f"<b>{_dn}</b>"
            if _r.get("gene_summary"):
                _med_txt += f"\n{_compact_gene_summary(_r['gene_summary'])}"
            # ZERO truncation — allow clean multi-line wrapping
            _dir_clean = _clean_pdf_text(_full_d.get("dose_directive") or _r.get("directive_text") or "—")
            _src_txt = _clean_pdf_text(_r.get("source_label") or "—")
            _status_disp = _canonical_tier_label(_full_d.get("tier")) or _dec_lbl or _r.get("decision_label") or _raw_state
            if _raw_state == "Indeterminate":
                _status_disp = "Indeterminate — Cannot Determine Dosing"
            elif _proposed == "NOT_TESTED_REQUIRES_ASSAY" or (_raw_state == "Not tested/Reflex" and not _full_d.get("tier")):
                _status_disp = "Requires Separate Testing"
            elif _status_disp in ("Standard (assessed alleles)", "Standard (limited)"):
                _status_disp = "Standard"
            _sec5_meta.append({"drug_name": _dn, "status": _status_disp, "directive": _dir_clean})
            _sp_rows_all.append([
                P(_sname, "cell"),
                P(_med_txt, "cell"),
                P(_status_disp, "cell_center"),
                P(f"{_dir_clean}\n<i>{_src_txt}</i>", "cell"),
            ])
    if len(_sp_rows_all) == 1:
        _sp_rows_all.append([P("—", "cell"), P("No actionable, standard, or confirmatory-testing rows.", "cell"), "", ""])
    _sp_tbl = Table(
        _sp_rows_all,
        colWidths=[usable_w * 0.16, usable_w * 0.23, usable_w * 0.18, usable_w * 0.43],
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

    # 6. ADDITIONAL TESTING — 100% dynamically aggregated from live drug_results & DB assay metadata
    _sec6_by_cat: dict[str, dict[str, Any]] = {}
    _sec6_drugs_set: set[str] = set()
    for _d in drug_results:
        _dn = str(_d.get("drug_name") or "").strip()
        if not _dn or _dn.lower() in _non_clinical_excluded:
            continue
        _st = str(_d.get("state") or "")
        _pa = str(_d.get("proposed_action") or "").upper()
        _ar = _d.get("assay_requirement") or {}
        if _pa == "NOT_TESTED_REQUIRES_ASSAY" or (_st == "Not tested/Reflex" and not _d.get("tier")):
            _cat_key = str(_ar.get("assay_category") or "").strip() or (
                f"Targeted testing for {', '.join(_d.get('related_genes') or ['missing biomarker'])}"
            )
            _note = str(_ar.get("clinician_text") or _d.get("clinician_text") or _d.get("reason") or "Order dedicated clinical assay before prescribing.").strip()
            _bucket = _sec6_by_cat.setdefault(_cat_key, {"drugs": set(), "note": _note})
            _bucket["drugs"].add(_dn)
            _sec6_drugs_set.add(_dn)
        elif _st == "Indeterminate":
            _ig = str(_d.get("primary_gene") or ", ".join(_d.get("related_genes") or ["Indeterminate biomarker"]))
            _cat_key = f"Confirmatory Phased Genotyping / CNV Assay ({_ig})"
            _bucket = _sec6_by_cat.setdefault(_cat_key, {
                "drugs": set(),
                "note": "Biomarker phenotype was Indeterminate (unphased); do not assume normal metabolizer status.",
            })
            _bucket["drugs"].add(_dn)
            _sec6_drugs_set.add(_dn)

    _sec6_flowables: list[Any] = [P("6. Additional testing required for complete clinical coverage", "h2")]
    if _sec6_by_cat:
        _add_rows = [[P("Required Clinical Assay", "th"), P("Medications Unlocked", "th"), P("Clinical Note", "th")]]
        for _cat_lbl, _info in sorted(_sec6_by_cat.items()):
            _add_rows.append([
                P(_cat_lbl.replace("_", " ").title() if _cat_lbl.isupper() else _cat_lbl, "cell_bold"),
                P(", ".join(sorted(_info["drugs"])), "cell"),
                P(_clean_pdf_text(_info["note"]), "cell"),
            ])
        _add_tbl = Table(_add_rows, colWidths=[usable_w * 0.28, usable_w * 0.30, usable_w * 0.42], repeatRows=1)
        _add_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), _INDIGO),
            ("GRID", (0, 0), (-1, -1), 0.35, _SLATE_BORDER),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SLATE_BG]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))
        _sec6_flowables.append(_add_tbl)
    else:
        _sec6_flowables.append(P("All actionable PGx biomarkers were resolved from the supplied genetic and companion lab inputs.", "body"))
    if any(g.get("encoding_unverified") for g in gene_list):
        _sec6_flowables.append(P("Note: Encoding unverified on uploaded file — supply a nucleotide-letter companion file to verify genotype orientation.", "small"))
    story.append(KeepTogether(_sec6_flowables) if len(_sec6_by_cat) <= 6 else _sec6_flowables[0])
    if len(_sec6_by_cat) > 6:
        story.extend(_sec6_flowables[1:])
    story.append(Spacer(1, 5))

    # COMPACT 3-COLUMN APPENDIX: No Actionable PGx Guideline (keeps PDF ~8-12 pages)
    if _appendix_norule:
        _appendix_sorted = sorted(set(_appendix_norule), key=lambda x: x.lower())
        story.append(P(f"Appendix: Medications with no actionable PGx guideline on file ({len(_appendix_sorted)} medications)", "h2"))
        story.append(P("Absence of an actionable PGx guideline here is NOT a statement that the medication is free of genetic risk; standard clinical prescribing and monitoring apply.", "small"))
        _cols = 3
        _app_rows = []
        for i in range(0, len(_appendix_sorted), _cols):
            chunk = _appendix_sorted[i:i + _cols]
            while len(chunk) < _cols:
                chunk.append("")
            _app_rows.append([P(c, "small") for c in chunk])
        _app_tbl = Table(_app_rows, colWidths=[usable_w / _cols] * _cols)
        _app_tbl.setStyle(TableStyle([
            ("GRID", (0, 0), (-1, -1), 0.25, _SLATE_BORDER),
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, _SLATE_BG]),
            ("TOPPADDING", (0, 0), (-1, -1), 1.8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(_app_tbl)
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

    # 8. GUIDELINE REFERENCES (structured authoritative citations from DB guideline_authorities; no bare stubs)
    story.append(P("8. Guideline references", "h2"))
    _auth_meta = {
        "CPIC": ("Clinical Pharmacogenetics Implementation Consortium (CPIC)", "https://cpicpgx.org/guidelines/"),
        "DPWG": ("Dutch Pharmacogenetics Working Group (DPWG) — Royal Dutch Pharmacists Association (KNMP)", "https://www.knmp.nl/dossiers/farmacogenetica"),
        "FDA": ("U.S. Food and Drug Administration — Table of Pharmacogenetic Associations", "https://www.fda.gov/medical-devices/precision-medicine/table-pharmacogenetic-associations"),
        "PHARMGKB": ("PharmGKB / ClinPGx Pharmacogenomics Knowledgebase", "https://www.pharmgkb.org/"),
        "CLINPGX": ("ClinPGx / PharmGKB Pharmacogenomics Knowledgebase", "https://www.clinpgx.org/"),
    }
    for _ga in (payload.get("guideline_authorities") or []):
        _code = str(_ga.get("authority_code") or "").strip().upper()
        if _code and _ga.get("full_name") and _ga.get("reference_url"):
            _auth_meta[_code] = (str(_ga["full_name"]), str(_ga["reference_url"]))

    _used_authorities: set[str] = set()
    _used_urls: set[str] = set()
    for _d in drug_results:
        for _mr in (_d.get("matched_rules") or []):
            _a = str(_mr.get("source_authority") or "").strip()
            if _a:
                _used_authorities.add(_a)
            _url = str(_mr.get("evidence_url") or _mr.get("cpic_guideline_url") or "").strip()
            if _url:
                _used_urls.add(_url)
    _cited_lines: list[str] = []
    _seen_norm: set[str] = set()
    for _rf in (payload.get("references_formatted") or []):
        _fmt = str(_rf.get("formatted") or "").replace("et al..", "et al.").replace("mecaptopurine", "mercaptopurine").strip()
        if _fmt and (_rf.get("url") in _used_urls or not _used_urls):
            _nk = _fmt.lower()[:80]
            if _nk not in _seen_norm:
                _seen_norm.add(_nk)
                _cited_lines.append(_fmt)
    for _a in sorted(_used_authorities):
        _al = _a.upper()
        for _k, (_full, _u) in _auth_meta.items():
            if _k in _al:
                _entry = f"{_full} — Available at: {_u}"
                if _entry.lower()[:50] not in _seen_norm:
                    _seen_norm.add(_entry.lower()[:50])
                    _cited_lines.append(_entry)
    if not _cited_lines:
        for _full, _u in _auth_meta.values():
            _entry = f"{_full} — Available at: {_u}"
            if _entry.lower()[:50] not in _seen_norm:
                _seen_norm.add(_entry.lower()[:50])
                _cited_lines.append(_entry)
    for _cl in _cited_lines[:18]:
        story.append(P(f"• {_cl}", "small"))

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

    # Permanent runtime invariant check right before PDF rendering
    try:
        from app.services.report_validator import validate_report_invariants
        _rendered_meta = {
            "sec5_rows": _sec5_meta,
            "sec6_drugs": sorted(_sec6_drugs_set),
            "sec8_citations": _cited_lines,
            "sec9_badges": [lbl for _sym, lbl, _defn in _SYMBOL_LEGEND],
            "appendix_drugs": _appendix_norule,
        }
        validate_report_invariants(payload, rendered_meta=_rendered_meta, strict=False)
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
