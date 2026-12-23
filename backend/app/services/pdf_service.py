from __future__ import annotations

import io
import json
from typing import Any, Optional

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.config import get_settings


def render_clinical_report_pdf(
    report: dict[str, Any],
    *,
    is_provisional: bool = False,
    verify_url: Optional[str] = None,
) -> bytes:
    raw_payload = report.get("payload")
    parsed_payload = json.loads(raw_payload) if isinstance(raw_payload, str) else raw_payload
    if isinstance(parsed_payload, dict) and "executive_metrics" in parsed_payload and "drug_results" in parsed_payload:
        from app.services.pgx_pdf_report import render_pgx_clinical_pdf

        return render_pgx_clinical_pdf(
            {**report, "payload": parsed_payload},
            is_provisional=is_provisional,
            verify_url=verify_url,
        )

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    status_val = str(report.get("status") or "Draft")
    title = str(report.get("title") or "Clinical PGx Report")
    report_id = str(report.get("id") or "")
    version = str(report.get("version") or "v1.0")
    content_hash = str(report.get("content_sha256") or "")
    ver_hash = str(report.get("verification_hash") or "")
    is_signed_final = status_val == "Final" and not is_provisional

    c.setTitle(f"{title} ({report_id})")
    c.setAuthor(str(report.get("reviewing_clinician") or report.get("reporting_clinician") or "Clinical PGx Engine"))

    if not is_signed_final:
        c.saveState()
        c.setFont("Helvetica-Bold", 28)
        c.setFillColor(colors.Color(0.85, 0.35, 0.1, alpha=0.22))
        c.translate(width / 2, height / 2)
        c.rotate(35)
        wm_text = "PROVISIONAL - NOT FOR CLINICAL USE" if is_provisional else "DRAFT - UNSIGNED PREVIEW"
        c.drawCentredString(0, 0, wm_text)
        c.restoreState()

    y = height - 48
    c.setFillColor(colors.HexColor("#064e3b"))
    c.setFont("Helvetica-Bold", 15)
    c.drawString(44, y, "PHARMASAFE GLOBAL PGx - CLINICAL DECISION SUPPORT REPORT")

    y -= 20
    c.setFillColor(colors.HexColor("#334155"))
    c.setFont("Helvetica", 9.5)
    c.drawString(
        44,
        y,
        f"Report ID: {report_id}   |   Version: {version}   |   Status: {status_val}   |   "
        f"Validation: {'VALIDATED' if not is_provisional else 'PROVISIONAL - NOT FOR CLINICAL USE'}",
    )

    y -= 18
    c.setStrokeColor(colors.HexColor("#cbd5e1"))
    c.line(44, y, width - 44, y)

    y -= 22
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(44, y, f"Title: {title[:90]}")

    y -= 16
    c.setFont("Helvetica", 9.5)
    c.drawString(
        44,
        y,
        f"Patient: {report.get('patient_name') or 'Not specified'}   |   MRN: {report.get('patient_mrn') or 'N/A'}",
    )

    y -= 16
    c.drawString(
        44,
        y,
        f"Reporting Clinician: {report.get('reporting_clinician') or 'N/A'} ({report.get('reporting_clinician_reg') or 'Unregistered'})",
    )

    y -= 16
    c.drawString(
        44,
        y,
        f"Reviewing / Signing Clinician: {report.get('reviewing_clinician') or 'Pending'} "
        f"({report.get('reviewing_clinician_reg') or 'Pending'})",
    )

    if report.get("signed_at") or report.get("signature_meaning"):
        y -= 16
        c.drawString(
            44,
            y,
            f"Signed At: {report.get('signed_at') or 'N/A'}   |   Auth: {report.get('auth_method') or 'N/A'}   |   "
            f"Meaning: {report.get('signature_meaning') or 'Clinical Verification'}",
        )

    y -= 16
    c.setFont("Courier", 8)
    c.drawString(44, y, f"Content SHA-256: {content_hash or 'Uncomputed'}")
    y -= 12
    c.drawString(44, y, f"Verification Hash: {ver_hash or 'Unsigned'}")

    y -= 24
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(44, y, "Clinical Payload Summary:")
    y -= 14
    c.setFont("Helvetica", 8.8)

    raw_payload = report.get("payload")
    payload_dict = json.loads(raw_payload) if isinstance(raw_payload, str) else (raw_payload or {})
    summary_text = json.dumps(payload_dict, indent=2, default=str) if isinstance(payload_dict, dict) else str(payload_dict)
    for line in summary_text.splitlines()[:28]:
        if y < 130:
            break
        c.drawString(52, y, line[:95])
        y -= 11

    qr_target = verify_url or (get_settings().verify_url_for(ver_hash) if ver_hash else "") or report_id
    try:
        qr_widget = QrCodeWidget(qr_target)
        bounds = qr_widget.getBounds()
        qr_w = bounds[2] - bounds[0]
        qr_h = bounds[3] - bounds[1]
        size = 78
        drawing = Drawing(size, size, transform=[size / qr_w, 0, 0, size / qr_h, 0, 0])
        drawing.add(qr_widget)
        renderPDF.draw(drawing, c, width - 122, 42)
        c.setFont("Helvetica", 7)
        c.drawCentredString(width - 83, 32, "Server Verification QR")
    except Exception:
        pass

    c.setFont("Helvetica", 7.5)
    c.setFillColor(colors.HexColor("#64748b"))
    c.drawString(44, 34, "Server-rendered authoritative artifact generated by the clinical PGx engine.")
    c.showPage()
    c.save()
    return buf.getvalue()
