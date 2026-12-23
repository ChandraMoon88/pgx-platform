"""XLSX + printable PDF renderers for the stored source trace (Round 6 Part A).

Both render ONLY from payload["source_trace"] as stored at generation time;
neither re-derives clinical content.
"""
from __future__ import annotations

import io
import json
from typing import Any


def _med_sort_key(med: dict[str, Any]):
    spec = med.get("specialty") or {}
    return (
        spec.get("sort_order") if spec.get("sort_order") is not None else 999,
        str(spec.get("specialty_name") or ""),
        str(med.get("drug_name") or "").lower(),
    )


def build_source_trace_xlsx(report_id: str, trace: dict[str, Any]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    header_fill = PatternFill("solid", fgColor="1F3864")
    header_font = Font(color="FFFFFF", bold=True)

    def style_header(ws, ncols):
        for col in range(1, ncols + 1):
            cell = ws.cell(row=1, column=col)
            cell.fill = header_fill
            cell.font = header_font
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions

    # README
    ws = wb.active
    ws.title = "README"
    ws.column_dimensions["A"].width = 110
    lines = [
        ("Source trace — " + report_id, True),
        ("", False),
        ("How to verify: every value in this workbook was copied verbatim from database rows during the original engine run and stored in the report payload. To re-check, run the lookup_sql cited on each medicine row (Medicine trace) or the SQL in the Part D verifier; the cited column value must equal the value shown here.", False),
        ("", False),
        ("Provenance labels:", True),
        ("DATABASE RULE — the decision came from the cited master_pgx_rules row(s).", False),
        ("DATABASE (derived by engine) — the decision was derived by engine logic from database rows without a single matched rule row.", False),
        ("AI — the result came from the AI interpretation path only (see AI usage sheet).", False),
        ("DATABASE + AI — a database decision with an AI interpretation attached in the same run.", False),
        ("NONE (no decision) — no decision was made; the exact blocking chain is shown on the medicine row.", False),
        ("SOURCE NOT FOUND — no source could be cited; report validation must fail if this appears.", False),
        ("", False),
        ("Evidence-only annotation rows are display text only and are never used for a decision.", False),
        ("This workbook is audit material. It is not part of the patient PDF and is available to admin/clinician users only.", False),
    ]
    for i, (text, bold) in enumerate(lines, start=1):
        cell = ws.cell(row=i, column=1, value=text)
        cell.font = Font(bold=bold, size=14 if bold and i == 1 else 11)
        cell.alignment = cell.alignment.copy(wrap_text=True, vertical="top")
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    # Specialty summary
    ws2 = wb.create_sheet("Specialty summary")
    ws2.append(["Specialty", "Specialty ID", "Screened", "With a decision", "Without a decision"])
    for s in trace.get("specialty_summary") or []:
        ws2.append([s.get("specialty_name"), s.get("specialty_id"), s.get("screened"), s.get("with_decision"), s.get("without_decision")])
    style_header(ws2, 5)
    for col, width in zip("ABCDE", [26, 18, 12, 16, 18]):
        ws2.column_dimensions[col].width = width

    # Medicine trace
    ws3 = wb.create_sheet("Medicine trace")
    ws3.append(["Specialty", "Drug", "Canonical drug ID", "Drug class", "Decision key", "Tier (raw)", "Provenance", "Provenance note", "Rule IDs", "Driving genes", "No-decision chain", "AI"])
    medicines = sorted(trace.get("medicines") or [], key=_med_sort_key)
    for med in medicines:
        spec = med.get("specialty") or {}
        genes = "; ".join(
            f"{g.get('gene_symbol')}: {g.get('genotype')} ({g.get('phenotype')})"
            for g in (med.get("driving_genes") or [])
        )
        chain = med.get("no_decision_chain") or []
        chain_text = " | ".join(str(s.get("text") or "") for s in chain)
        ai = med.get("ai") or {}
        ai_text = "AI invoked" if ai.get("invoked") else "no AI used"
        ws3.append([
            spec.get("specialty_name"),
            med.get("drug_name"),
            med.get("canonical_drug_id"),
            med.get("drug_class"),
            med.get("decision_key"),
            med.get("tier_raw"),
            med.get("provenance"),
            med.get("provenance_note"),
            ", ".join(str(r.get("id")) for r in (med.get("rules") or [])),
            genes,
            chain_text,
            ai_text,
        ])
    style_header(ws3, 12)
    for col, width in zip("ABCDEFGHIJKL", [20, 24, 14, 18, 16, 12, 24, 22, 14, 40, 60, 14]):
        ws3.column_dimensions[col].width = width

    # Genotype trace
    ws4 = wb.create_sheet("Genotype trace")
    ws4.append(["rsID", "Gene", "Master variant ID", "Sample variant calls ID", "Raw genotype", "Raw dosage", "Counted allele", "Elaborated alleles", "Call status", "Source encoding", "Encoding verified", "Counted-allele verification"])
    for g in trace.get("genotype") or []:
        svc = g.get("sample_variant_calls") or {}
        ver = g.get("counted_allele_verification") or {}
        ws4.append([
            g.get("rsid"), g.get("gene_symbol"), g.get("master_variant_id"), svc.get("row_id"),
            g.get("raw_genotype"), g.get("raw_dosage"), g.get("counted_allele"),
            "/".join(str(a) for a in (g.get("elaborated_alleles") or []) if a is not None),
            g.get("call_status"), g.get("source_encoding"),
            "yes" if g.get("encoding_verified") else "no",
            f"{ver.get('status')} (verified={ver.get('verified')})",
        ])
    style_header(ws4, 12)
    for col, width in zip("ABCDEFGHIJKL", [14, 16, 16, 18, 14, 12, 14, 18, 14, 18, 16, 34]):
        ws4.column_dimensions[col].width = width

    # Rules used
    ws5 = wb.create_sheet("Rules used")
    rule_cols = ["id", "gene_symbol", "drug_name", "canonical_drug_id", "allele_or_phenotype", "recommendation_key", "tier", "severity", "classification", "evidence_level", "source_authority", "source_version", "action", "dose_directive", "condition_spec", "approval_status", "release_id"]
    ws5.append(["Rule ID"] + rule_cols[1:])
    for rule_id_str, cited in sorted((trace.get("rules_used") or {}).items(), key=lambda kv: int(kv[0])):
        cols = cited.get("columns") or {}
        row = [int(rule_id_str)]
        for col in rule_cols[1:]:
            val = cols.get(col)
            if isinstance(val, (dict, list)):
                val = json.dumps(val, sort_keys=True)
            row.append(val)
        ws5.append(row)
    style_header(ws5, len(rule_cols))
    ws5.column_dimensions["A"].width = 10
    for col in range(2, len(rule_cols) + 1):
        ws5.column_dimensions[get_column_letter(col)].width = 22

    # AI usage
    ws6 = wb.create_sheet("AI usage")
    ws6.append(["Drug", "Invoked", "Log table", "Cache row ID", "Request/output ID", "Model", "Prompt version", "Evidence pack hash", "Input hash", "Created at", "Note"])
    ai = trace.get("ai") or {}
    if ai.get("items"):
        for item in ai["items"]:
            ws6.append([
                item.get("drug_name"), "yes", item.get("log_table"), item.get("cache_row_id"),
                item.get("request_id"), item.get("model_id"), item.get("prompt_version"),
                item.get("evidence_pack_hash"), item.get("input_hash"), item.get("created_at"),
                item.get("provenance"),
            ])
    else:
        ws6.append([
            "(none)", "no", ai.get("log_table"), None, None, None, None, None, None, None,
            "AI not invoked. Zero-row query: " + str(ai.get("zero_row_query") or ""),
        ])
    style_header(ws6, 11)
    for col, width in zip("ABCDEFGHIJK", [24, 10, 22, 12, 18, 18, 16, 24, 24, 20, 50]):
        ws6.column_dimensions[col].width = width

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_source_trace_pdf(report_id: str, trace: dict[str, Any]) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"Source trace {report_id}", author="PGx Audit")
    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("t_h1", parent=styles["Title"], fontSize=16, alignment=0)
    h2 = ParagraphStyle("t_h2", parent=styles["Heading2"], fontSize=12, spaceBefore=10)
    body = ParagraphStyle("t_body", parent=styles["BodyText"], fontSize=8.5, leading=11)
    cell = ParagraphStyle("t_cell", parent=body, fontSize=7.8, leading=10)

    def esc(s: Any) -> str:
        return str(s if s is not None else "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")

    story = [Paragraph(f"Source trace {report_id}", h1),
             Paragraph("Audit document — not part of the patient clinical report. Every value below was copied verbatim from database rows during the original engine run.", body),
             Spacer(1, 4)]

    summary = {str(s.get("specialty_id")): s for s in (trace.get("specialty_summary") or [])}
    medicines = sorted(trace.get("medicines") or [], key=_med_sort_key)
    current_spec = None
    rows: list[list[Any]] = []

    def flush(spec_key, spec_rows):
        if spec_key is None:
            return
        s = summary.get(str(spec_key), {})
        story.append(Paragraph(f"{esc(s.get('specialty_name') or spec_key)} — {s.get('screened', 0)} screened, {s.get('with_decision', 0)} with a decision", h2))
        if spec_rows:
            tbl = Table(spec_rows, colWidths=[38 * mm, 52 * mm, 30 * mm, 62 * mm], repeatRows=1)
            tbl.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F3864")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#B0B7C3")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F2F4F8")]),
            ]))
            story.append(tbl)

    header = [Paragraph("Drug", cell), Paragraph("Decision / provenance", cell), Paragraph("Rules", cell), Paragraph("Chain / genes", cell)]
    for med in medicines:
        spec = med.get("specialty") or {}
        key = spec.get("specialty_id")
        if key != current_spec:
            flush(current_spec, rows)
            current_spec = key
            rows = [header]
        genes = "; ".join(f"{g.get('gene_symbol')}: {g.get('genotype')}" for g in (med.get("driving_genes") or []))
        chain = " | ".join(str(s.get("text") or "") for s in (med.get("no_decision_chain") or []))
        detail = chain or genes
        rows.append([
            Paragraph(esc(med.get("drug_name")), cell),
            Paragraph(esc(f"{med.get('decision_key')} — {med.get('provenance')}"), cell),
            Paragraph(esc(", ".join(str(r.get("id")) for r in (med.get("rules") or [])) or "—"), cell),
            Paragraph(esc(detail), cell),
        ])
    flush(current_spec, rows)

    story.append(Paragraph("AI usage", h2))
    ai = trace.get("ai") or {}
    if ai.get("items"):
        for item in ai["items"]:
            story.append(Paragraph(esc(f"{item.get('drug_name')}: model {item.get('model_id')}, prompt {item.get('prompt_version')}, output {item.get('request_id')}, cache row {item.get('cache_row_id')} at {item.get('created_at')}."), body))
    else:
        story.append(Paragraph("AI not invoked. " + esc(ai.get("zero_row_query") or ""), body))

    story.append(Paragraph("Genotype trace (rsIDs)", h2))
    grows = [[Paragraph("rsID", cell), Paragraph("Gene", cell), Paragraph("Raw genotype / dosage", cell), Paragraph("Elaborated alleles / verification", cell)]]
    for g in trace.get("genotype") or []:
        ver = g.get("counted_allele_verification") or {}
        grows.append([
            Paragraph(esc(g.get("rsid")), cell),
            Paragraph(esc(g.get("gene_symbol")), cell),
            Paragraph(esc(f"{g.get('raw_genotype')} / dosage {g.get('raw_dosage')}"), cell),
            Paragraph(esc(f"{'/'.join(str(a) for a in (g.get('elaborated_alleles') or []) if a is not None)} — {ver.get('status')}"), cell),
        ])
    if len(grows) > 1:
        tbl = Table(grows, colWidths=[30 * mm, 30 * mm, 55 * mm, 67 * mm], repeatRows=1)
        tbl.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#B0B7C3")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story.append(tbl)

    doc.build(story)
    return buf.getvalue()
