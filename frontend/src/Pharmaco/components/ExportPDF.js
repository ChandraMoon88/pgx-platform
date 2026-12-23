import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  REPORT_DISCLAIMER,
  getSection102ReasonText,
} from "./reportContent";
import { deriveClinicalReportData } from "./reportDataHelpers";
import { buildTranslationalReportModel } from "./translationalReportData";
import { sanitizeRawCodesForBody, sanitizePediatricText, STANDARD_NO_ADJUSTMENT_TEXT } from "./reportViewModel";
import { DECISION_KEYS, decisionBadgeForValue, clinicalFieldLabel } from "../presentation/decisionDisplay";
import { fetchReferenceAssetDataUrl } from "../../data/catalogApi";

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 12;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const TABLE_MARGIN = { top: 18, right: MARGIN, bottom: 18, left: MARGIN };

function asciiCleanForPDF(val) {
  return String(val ?? "")
    .replace(/\u2192/g, "->")
    .replace(/\u26A0/g, "")
    .replace(/\u2605/g, "")
    .replace(/\u00D8/g, "")
    .replace(/\u2193/g, "")
    .replace(/\u2191/g, "")
    .replace(/\u21C4/g, "<->")
    .replace(/\u25CB/g, "")
    .replace(/\u2014/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u00B7/g, "-")
    .replace(/\u2122/g, "(TM)")
    .replace(/\u00AE/g, "(R)")
    .replace(/\u03BC|\u00B5/g, "u")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/[\u201C\u201D]/g, "\"")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

async function loadImageDataUrl(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    const blob = await response.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// Labels/tiers come only from presentation/decisionDisplay (Round 5 Step 2):
// no local label maps and no glyph prefixes.
function formatRecommendationForPDF(value) {
  const badge = decisionBadgeForValue(value);
  return { label: badge.label, fill: badge.fillRgb, col: badge.colRgb };
}

function symbolBadgeForPDF(symbol) {
  const badge = decisionBadgeForValue(symbol);
  return { text: badge.label, fill: badge.fillRgb, col: badge.colRgb };
}

function getSeverityCellStylePDF(severity) {
  if (severity === "Critical") return { fill: [252, 165, 165], col: [127, 29, 29] };
  if (severity === "Major") return { fill: [254, 226, 226], col: [153, 27, 27] };
  if (severity === "Moderate") return { fill: [255, 237, 213], col: [154, 52, 18] };
  if (severity === "Minor") return { fill: [219, 234, 254], col: [30, 58, 138] };
  if (severity === "Minimal") return { fill: [220, 252, 231], col: [20, 83, 45] };
  return { fill: [241, 245, 249], col: [71, 85, 105] };
}

function ensureSpacePDF(doc, neededMm, currentY) {
  if (currentY + neededMm > PAGE_HEIGHT - 20) {
    doc.addPage();
    return 20;
  }
  return currentY;
}

function drawSectionBarPDF(doc, title, startY) {
  const y = ensureSpacePDF(doc, 18, startY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(86, 56, 183);
  const lines = doc.splitTextToSize(asciiCleanForPDF(title), CONTENT_WIDTH);
  doc.text(lines, MARGIN, y);
  const lineY = y + (lines.length - 1) * 5 + 2.2;
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, lineY, PAGE_WIDTH - MARGIN, lineY);
  return lineY + 4;
}

function drawRecommendationKeyTable(doc, startY) {
  const safeY = ensureSpacePDF(doc, 18, startY);
  const chunks = [];
  for (let i = 0; i < DECISION_KEYS.length; i += 5) {
    chunks.push(DECISION_KEYS.slice(i, i + 5));
  }
  const bodyRows = chunks.map((rowItems) => {
    const padded = [...rowItems];
    while (padded.length < 5) padded.push(null);
    return padded.map((item) => {
      if (!item) return { content: "", styles: { fillColor: [248, 250, 252] } };
      const st = symbolBadgeForPDF(item);
      return {
        content: asciiCleanForPDF(st.text),
        styles: { halign: "center", fontStyle: "bold", fontSize: 6.8, fillColor: st.fill, textColor: st.col },
      };
    });
  });

  autoTable(doc, {
    startY: safeY,
    theme: "plain",
    head: [[{ content: "RECOMMENDATION KEY (FAIL-CLOSED CLASSIFICATION)", colSpan: 5, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4, cellPadding: 1.8 } }]],
    body: bodyRows,
    styles: { cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH * 0.2 },
      1: { cellWidth: CONTENT_WIDTH * 0.2 },
      2: { cellWidth: CONTENT_WIDTH * 0.2 },
      3: { cellWidth: CONTENT_WIDTH * 0.2 },
      4: { cellWidth: CONTENT_WIDTH * 0.2 },
    },
    margin: TABLE_MARGIN,
  });
  return doc.lastAutoTable.finalY + 4;
}

function mapGaugeZone(row) {
  if (!row || !row.dataAvailable || row.coverageStatus !== "complete" || row.tier == null) {
    return null;
  }
  const low = String(row.phenotype || "").toLowerCase();
  if (low.includes("poor") || row.tier === 0) return "poor";
  if (low.includes("intermediate") || low.includes("decreased") || low.includes("slow") || row.tier === 1) return "intermediate";
  if (low.includes("ultrarapid") || low.includes("ultra") || row.tier === 4) return "ultra";
  if (low.includes("rapid") || low.includes("increased") || row.tier === 3) return "rapid";
  if (low.includes("normal") || low.includes("extensive") || low.includes("express") || row.tier === 2) return "normal";
  return null;
}

function drawMetabolicScaleGauge(doc, startY, row) {
  const boxHeight = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN, startY, CONTENT_WIDTH, boxHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(86, 56, 183);
  doc.text(asciiCleanForPDF(row.gene), MARGIN + 4, startY + 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  const headerInfo = doc.splitTextToSize(
    asciiCleanForPDF(`Call: ${clinicalFieldLabel(row.diplotype)}  |  ${clinicalFieldLabel(row.score)}`),
    CONTENT_WIDTH - 36
  )[0];
  doc.text(headerInfo, MARGIN + 30, startY + 5);

  const activeKey = mapGaugeZone(row);
  if (!activeKey) {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.roundedRect(MARGIN + 4, startY + 7.5, CONTENT_WIDTH - 8, 8.5, 1.2, 1.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    const gaugeMsg = row.totalPanelSnps > 0
      ? `${clinicalFieldLabel(row.status)}: phenotype is provisional (${row.calledSnps}/${row.totalPanelSnps} SNPs called).`
      : `${clinicalFieldLabel(row.status)}: Not assayed by SNP panel.`;
    doc.text(
      asciiCleanForPDF(gaugeMsg),
      MARGIN + 7,
      startY + 12.8
    );
    return;
  }

  const isCyp3a5 = String(row.gene || "").toUpperCase() === "CYP3A5";
  const zones = [
    { label: isCyp3a5 ? "Non-expresser" : "POOR (PM)", key: "poor" },
    { label: "INTERMED (IM)", key: "intermediate" },
    { label: isCyp3a5 ? "Expresser" : "NORMAL (NM)", key: "normal" },
    { label: "RAPID (RM)", key: "rapid" },
    { label: "ULTRA (UM)", key: "ultra" },
  ];
  const zoneGap = 1.5;
  const totalZoneWidth = CONTENT_WIDTH - 8;
  const zoneWidth = (totalZoneWidth - (zones.length - 1) * zoneGap) / zones.length;
  const zoneHeight = 6.2;
  const zoneY = startY + 7.5;

  zones.forEach((z, idx) => {
    const zX = MARGIN + 4 + idx * (zoneWidth + zoneGap);
    const isActive = z.key === activeKey;
    if (isActive) {
      if (z.key === "poor" || z.key === "ultra") {
        doc.setFillColor(254, 226, 226);
        doc.setDrawColor(220, 38, 38);
        doc.setTextColor(153, 27, 27);
      } else if (z.key === "intermediate" || z.key === "rapid") {
        doc.setFillColor(255, 237, 213);
        doc.setDrawColor(234, 88, 12);
        doc.setTextColor(154, 52, 18);
      } else {
        doc.setFillColor(220, 252, 231);
        doc.setDrawColor(22, 163, 74);
        doc.setTextColor(20, 83, 45);
      }
      doc.setLineWidth(0.55);
      doc.roundedRect(zX, zoneY, zoneWidth, zoneHeight, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      doc.text(z.label, zX + zoneWidth / 2, zoneY + 4.1, { align: "center" });
      doc.setFontSize(6.0);
      doc.text("^ CALLED", zX + zoneWidth / 2, zoneY + zoneHeight + 3.8, { align: "center" });
    } else {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(226, 232, 240);
      doc.setTextColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.roundedRect(zX, zoneY, zoneWidth, zoneHeight, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.6);
      doc.text(z.label, zX + zoneWidth / 2, zoneY + 4.1, { align: "center" });
    }
  });
}

async function addUnifiedFrontPagesToPDF(doc, opts) {
  const {
    pName,
    centerName,
    divisionName,
    centerLogo,
    clinicianName,
    subtitle,
    releaseState,
  } = opts;
  const isProvisional = releaseState ? releaseState.provisional !== false : true;
  const releaseChipText = isProvisional ? "PROVISIONAL - NOT FOR CLINICAL USE" : "VALIDATED CLINICAL RELEASE";
  const releaseChipColors = isProvisional
    ? { fill: [255, 251, 235], draw: [245, 158, 11], text: [146, 64, 14] }
    : { fill: [240, 253, 244], draw: [22, 163, 74], text: [20, 83, 45] };

  const [ref1, ref2] = await Promise.all([
    fetchReferenceAssetDataUrl("report-reference-page-1.jpg").catch(() => null),
    fetchReferenceAssetDataUrl("report-reference-page-2.jpg").catch(() => null),
  ]);

  if (ref1) {
    doc.addImage(ref1, "JPEG", 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(86, 56, 183);
    doc.text("PHARMACOGENOMIC REPORT", MARGIN, 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    doc.text("Right Drug, Right Dose - Personalized Medicine Clinical Decision Support", MARGIN, 52);
  }
  doc.addPage();

  if (ref2) {
    doc.addImage(ref2, "JPEG", 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(86, 56, 183);
    doc.text("CLINICAL INTERPRETATION", MARGIN, 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      doc.splitTextToSize(
        "Interpretations support clinician review and must be considered with the patient's clinical context.",
        CONTENT_WIDTH
      ),
      MARGIN,
      54
    );
  }
  doc.addPage();

  const headerY = 12;
  try {
    const logoDataUrl = centerLogo?.startsWith("data:") ? centerLogo : await loadImageDataUrl(centerLogo || "/tectum-logo.png");
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", MARGIN, headerY, 12, 12);
    }
  } catch {
    /* ignore center logo load failure */
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  const centerLines = doc.splitTextToSize(asciiCleanForPDF(centerName), 104);
  doc.text(centerLines, MARGIN + 15, headerY + 4);

  const afterCenterY = headerY + 4 + centerLines.length * 4.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(asciiCleanForPDF(divisionName), MARGIN + 15, afterCenterY);
  doc.text(
    asciiCleanForPDF(`Reporting Clinician: ${clinicianName}`),
    MARGIN + 15,
    afterCenterY + 4
  );

  doc.setFillColor(...releaseChipColors.fill);
  doc.setDrawColor(...releaseChipColors.draw);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_WIDTH - MARGIN - 54, headerY, 54, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(...releaseChipColors.text);
  doc.text("CLINICAL DECISION SUPPORT", PAGE_WIDTH - MARGIN - 27, headerY + 4.4, { align: "center" });
  doc.setFontSize(6.1);
  doc.text(releaseChipText, PAGE_WIDTH - MARGIN - 27, headerY + 8.4, { align: "center" });

  const dividerY = Math.max(headerY + 15, afterCenterY + 11);
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, dividerY, PAGE_WIDTH - MARGIN, dividerY);

  const titleY = dividerY + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", MARGIN, titleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  const subLines = doc.splitTextToSize(asciiCleanForPDF(subtitle), 120);
  doc.text(subLines, MARGIN, titleY + 4.8);

  const pBoxWidth = 58;
  const pBoxX = PAGE_WIDTH - MARGIN - pBoxWidth;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(pBoxX, titleY - 5, pBoxWidth, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  const pTextLines = doc.splitTextToSize(asciiCleanForPDF(`PATIENT: ${pName.toUpperCase()}`), pBoxWidth - 4);
  doc.text(pTextLines.slice(0, 2), pBoxX + 2.5, titleY);

  let nextY = Math.max(titleY + 11, titleY + subLines.length * 3.8 + 4);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, nextY, PAGE_WIDTH - MARGIN, nextY);
  nextY += 3.5;

  const disclaimerRows = [
    [{
      content: asciiCleanForPDF(REPORT_DISCLAIMER.title.toUpperCase()),
      styles: { fontStyle: "bold", fontSize: 9.8, textColor: [6, 78, 59], fillColor: [240, 253, 244], cellPadding: { top: 2.5, bottom: 1.5, left: 3, right: 3 } },
    }],
  ];
  REPORT_DISCLAIMER.sections.forEach((sec) => {
    disclaimerRows.push([{
      content: asciiCleanForPDF(sec.heading.toUpperCase()),
      styles: { fontStyle: "bold", fontSize: 8.4, textColor: [15, 23, 42], fillColor: [240, 253, 244], cellPadding: { top: 1.8, bottom: 0.8, left: 3, right: 3 } },
    }]);
    const bodyText = [sec.body, ...(sec.paragraphs || [])].filter(Boolean).map(asciiCleanForPDF).join("\n");
    disclaimerRows.push([{
      content: bodyText,
      styles: { fontSize: 7.6, textColor: [51, 65, 85], fillColor: [240, 253, 244], cellPadding: { top: 0.8, bottom: 1.8, left: 3, right: 3 } },
    }]);
  });

  autoTable(doc, {
    startY: nextY,
    theme: "plain",
    body: disclaimerRows,
    styles: { lineColor: [167, 243, 208], lineWidth: 0.2 },
    margin: TABLE_MARGIN,
  });

  doc.addPage();
  return 20;
}

function applyHeaderAndFooterToPDF(doc, { pName, docTitle, footerBrand, attributionFooterText }) {
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i <= 2) continue;

    if (i >= 4) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(asciiCleanForPDF(docTitle).slice(0, 72), MARGIN, 8.5);
      doc.text(asciiCleanForPDF(`Patient: ${pName}`).slice(0, 40), PAGE_WIDTH - MARGIN, 8.5, { align: "right" });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(MARGIN, 11, PAGE_WIDTH - MARGIN, 11);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, 285, PAGE_WIDTH - MARGIN, 285);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    const attrText = attributionFooterText || "CPIC (CC0 1.0) & ClinPGx/DPWG (CC BY-SA 4.0) | Snapshot 2026-12-08 UTC";
    const footerSuffix = ` - ${asciiCleanForPDF(attrText)}`;
    const maxBrandLen = Math.max(12, 116 - footerSuffix.length);
    const footerName = asciiCleanForPDF(footerBrand).slice(0, maxBrandLen);
    doc.text(`${footerName}${footerSuffix}`, MARGIN, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - MARGIN, 290, { align: "right" });
  }
}

function appendSummariesAndNoticesToPDF(doc, vm, startY) {
  let curY = startY;
  const { patient, inputAndAssumptions, clinicianSummary, howToRead, releaseState } = vm;

  if (releaseState?.noApprovedRulesPanel?.visible) {
    const nap = releaseState.noApprovedRulesPanel;
    curY = ensureSpacePDF(doc, 18, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: asciiCleanForPDF(`${nap.title || "No approved entries in active release"} [${nap.reason_code || "RULES_WITHHELD_DRAFT"}]`), styles: { fillColor: [254, 243, 199], textColor: [146, 64, 14], fontStyle: "bold", fontSize: 7.8, cellPadding: 2 } }]],
      body: [[{ content: asciiCleanForPDF(`${nap.reason_text || getSection102ReasonText(nap.reason_code)} Drafts awaiting review: ${nap.drafts_awaiting_review ?? 0}; untiered drafts: ${nap.drafts_awaiting_tier ?? 0}. ${nap.action || ""}`), styles: { fontSize: 7.2, textColor: [120, 53, 15], fillColor: [255, 251, 235], cellPadding: 2.1 } }]],
      styles: { lineColor: [245, 158, 11], lineWidth: 0.25, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  if (releaseState?.clinpgxContentEnabled === false) {
    curY = ensureSpacePDF(doc, 14, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      body: [[{ content: asciiCleanForPDF(`[${releaseState.clinpgxReasonCode || "CLINPGX_CONTENT_DISABLED"}] ${releaseState.clinpgxReasonText || getSection102ReasonText("CLINPGX_CONTENT_DISABLED")}`), styles: { fontSize: 7.2, textColor: [120, 53, 15], fillColor: [255, 251, 235], cellPadding: 2 } }]],
      styles: { lineColor: [245, 158, 11], lineWidth: 0.2, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  if (releaseState?.withheldSummary && (releaseState.withheldSummary.total_withheld > 0 || releaseState.withheldSummary.population_not_specified > 0)) {
    const ws = releaseState.withheldSummary;
    const rcEntries = Object.entries(releaseState.reasonCodeCounts || {});
    const rcText = rcEntries.length
      ? "\nReason codes: " + rcEntries.map(([code, cnt]) => `${code} (${cnt}): ${getSection102ReasonText(code)}`).join(" | ")
      : "";
    curY = ensureSpacePDF(doc, 16, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: asciiCleanForPDF(`RELEASE GOVERNANCE SUMMARY (Release: ${releaseState.releaseCode} | Mode: ${releaseState.ruleMode})`), styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4, cellPadding: 2 } }]],
      body: [[{ content: asciiCleanForPDF(`Draft awaiting review: ${ws.draft_awaiting_review ?? 0} | Untiered CPIC drafts: ${ws.draft_no_tier ?? 0} | Local incomplete: ${ws.local_incomplete ?? 0} | Population not specified: ${ws.population_not_specified ?? 0}${rcText}`), styles: { fontSize: 7.0, textColor: [51, 65, 85], fillColor: [248, 250, 252], cellPadding: 2 } }]],
      styles: { lineColor: [203, 213, 225], lineWidth: 0.2, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  if (patient.isPediatric && patient.pediatricNotice) {
    curY = ensureSpacePDF(doc, 18, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: `PAEDIATRIC PATIENT NOTICE (Age: ${asciiCleanForPDF(patient.ageDisplay)})`, styles: { fillColor: [254, 243, 199], textColor: [146, 64, 14], fontStyle: "bold", fontSize: 7.8, cellPadding: 2 } }]],
      body: [[{ content: asciiCleanForPDF(sanitizeRawCodesForBody(patient.pediatricNotice)), styles: { fontSize: 7.3, textColor: [120, 53, 15], fillColor: [255, 251, 235], cellPadding: 2.2 } }]],
      styles: { lineColor: [245, 158, 11], lineWidth: 0.25, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  if (patient.anthropometricWarnings?.length) {
    curY = ensureSpacePDF(doc, 16, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: "PATIENT INPUT PLAUSIBILITY WARNING", styles: { fillColor: [254, 226, 226], textColor: [153, 27, 27], fontStyle: "bold", fontSize: 7.6, cellPadding: 2 } }]],
      body: [[{ content: asciiCleanForPDF(patient.anthropometricWarnings.join("\n")), styles: { fontSize: 7.2, textColor: [127, 29, 29], fillColor: [254, 242, 242], cellPadding: 2 } }]],
      styles: { lineColor: [220, 38, 38], lineWidth: 0.25, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  if (inputAndAssumptions.palindromicNotice) {
    curY = ensureSpacePDF(doc, 16, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: "PALINDROMIC STRAND AMBIGUITY NOTICE", styles: { fillColor: [254, 243, 199], textColor: [146, 64, 14], fontStyle: "bold", fontSize: 7.6, cellPadding: 2 } }]],
      body: [[{ content: asciiCleanForPDF(sanitizeRawCodesForBody(inputAndAssumptions.palindromicNotice)), styles: { fontSize: 7.2, textColor: [120, 53, 15], fillColor: [255, 251, 235], cellPadding: 2 } }]],
      styles: { lineColor: [245, 158, 11], lineWidth: 0.25, overflow: "linebreak" },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  }

  curY = ensureSpacePDF(doc, 26, curY);
  const highlightLines = clinicianSummary.actionableHighlights.length
    ? clinicianSummary.actionableHighlights.map((h) => `* ${h.medicine} (${h.key} | ${h.severity} | Driver: ${h.driverGene}): ${h.reason || ""}`).join("\n")
    : "No actionable medication alerts identified among fully assessed panel genes.";
  const gapLine = clinicianSummary.coverageGapGenes.length
    ? `Coverage / Verification Gaps (${clinicianSummary.coverageGapsCount} genes): ${clinicianSummary.coverageGapGenes.join(", ")}`
    : "No incomplete or orientation-unverified core genes.";
  const branchLine = clinicianSummary.branchNotes.length
    ? `Indication-Dependent / Special Notes: ${clinicianSummary.branchNotes.join(" | ")}`
    : "";
  const clinicianBody = [
    `Actionable Findings (${clinicianSummary.actionableCount}):\n${highlightLines}`,
    gapLine,
    `Assumptions: ${inputAndAssumptions.assumptionImpactText}`,
    branchLine,
  ].filter(Boolean).join("\n");

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    head: [[{ content: asciiCleanForPDF(clinicianSummary.title.toUpperCase()), styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.0, cellPadding: 2 } }]],
    body: [[{ content: asciiCleanForPDF(sanitizeRawCodesForBody(clinicianBody)), styles: { fontSize: 7.2, textColor: [30, 41, 59], fillColor: [248, 250, 252], cellPadding: 2.3 } }]],
    styles: { lineColor: [203, 213, 225], lineWidth: 0.2, overflow: "linebreak" },
    margin: TABLE_MARGIN,
  });
  curY = doc.lastAutoTable.finalY + 3;

  curY = ensureSpacePDF(doc, 22, curY);
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    head: [[{ content: asciiCleanForPDF(howToRead.title.toUpperCase()), styles: { fillColor: [237, 233, 254], textColor: [74, 45, 163], fontStyle: "bold", fontSize: 7.8, cellPadding: 2 } }]],
    body: [[{ content: asciiCleanForPDF(howToRead.points.map((p) => `* ${p}`).join("\n")), styles: { fontSize: 7.1, textColor: [51, 65, 85], fillColor: [250, 248, 255], cellPadding: 2.2 } }]],
    styles: { lineColor: [196, 181, 253], lineWidth: 0.2, overflow: "linebreak" },
    margin: TABLE_MARGIN,
  });
  return doc.lastAutoTable.finalY + 4;
}

function appendInputAndAssumptionsToPDF(doc, vm, startY) {
  let curY = drawSectionBarPDF(doc, "Input File, Assumptions & Data Provenance", startY);
  const ia = vm.inputAndAssumptions;
  const prov = vm.provenance;
  const rows = [
    ["Input File Type", asciiCleanForPDF(ia.formatPlain)],
    ["Variants Processed", `Total Read: ${ia.variantsRead} | Panel Matched: ${ia.variantsMatchedPanel} | Non-Panel: ${ia.nonPanelCount} | No-Call: ${ia.noCallCount} | Incomplete: ${ia.indeterminateCount}`],
    ["Genome Build", asciiCleanForPDF(ia.dosageBuild === "unspecified" ? "Unspecified by upload" : ia.dosageBuild)],
    ["Counted Allele Convention", asciiCleanForPDF(`${ia.countedAllele} (${ia.dosageConventionAssumed ? "ASSUMED - ALL DERIVED CLINICAL ROWS PROVISIONAL" : "Verified"})`)],
    ["Assumption Impact", asciiCleanForPDF(sanitizeRawCodesForBody(ia.assumptionImpactText))],
    ["Palindromic Strand Check", asciiCleanForPDF(ia.palindromicNotice ? sanitizeRawCodesForBody(ia.palindromicNotice) : "No palindromic strand ambiguity detected.")],
    ["Medication Risk Score", asciiCleanForPDF(vm.mrs.applicable ? `${vm.mrs.riskLevel} (Score ${vm.mrs.score}) - ${vm.mrs.summary}` : `${vm.mrs.riskLevel} - ${vm.mrs.summary}`)],
    ["Guideline Snapshot & Attribution", asciiCleanForPDF(`SHA-256: ${prov.cpicSnapshotSha256 || "n/a"} | Retrieved: ${prov.cpicRetrievedAtUtc || "n/a"} | ${prov.attributionFooterText}`)],
  ];
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: rows,
    styles: { fontSize: 7.2, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: "bold", fillColor: [241, 245, 249], textColor: [15, 23, 42] },
      1: { cellWidth: CONTENT_WIDTH - 46, fillColor: [248, 250, 252], textColor: [51, 65, 85] },
    },
    margin: TABLE_MARGIN,
  });
  return doc.lastAutoTable.finalY + 4;
}

function appendGeneResultsSummaryToPDF(doc, vm, startY, title = "Gene Results Summary") {
  let curY = drawSectionBarPDF(doc, title, startY);
  const body = vm.genes.rows.map((r) => {
    const covLabel = r.gene.startsWith("HLA") ? "Not assayed by SNP panel" : r.coverageDisplay;
    const phaseNote = r.phaseStatus === "phase_required" && r.candidatePhenotypes?.length
      ? `Candidates: ${r.candidatePhenotypes.join(" / ")}${r.mostCautiousPhenotype ? ` (Most cautious: ${r.mostCautiousPhenotype})` : ""}`
      : "";
    const phenoText = [clinicalFieldLabel(r.phenotype), phaseNote, clinicalFieldLabel(r.plainNote)].filter(Boolean).join(" | ");
    const statusText = r.reviewRequired ? `${r.status} [REVIEW REQUIRED]` : r.status;
    return [
      asciiCleanForPDF(r.gene),
      asciiCleanForPDF(sanitizeRawCodesForBody(clinicalFieldLabel(r.diplotype))),
      asciiCleanForPDF(sanitizeRawCodesForBody(phenoText)),
      asciiCleanForPDF(r.activityScoreDisplay),
      asciiCleanForPDF(sanitizeRawCodesForBody(clinicalFieldLabel(covLabel))),
      asciiCleanForPDF(clinicalFieldLabel(statusText)),
    ];
  });
  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [["Gene", "Diplotype / Marker", "Phenotype / Modifier Role", "Activity Score", "Coverage", "Status"]],
    body,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.3 },
    styles: { fontSize: 6.9, cellPadding: 1.7, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: "bold" },
      1: { cellWidth: 26, fontStyle: "bold" },
      2: { cellWidth: 66 },
      3: { cellWidth: 24 },
      4: { cellWidth: 26 },
      5: { cellWidth: 24, fontStyle: "bold" },
    },
    margin: TABLE_MARGIN,
  });
  return doc.lastAutoTable.finalY + 4;
}

function appendWithheldAndCompleteToPDF(doc, vm, startY) {
  let curY = startY;
  if (vm.catalog.withheldGroups.length) {
    curY = drawSectionBarPDF(doc, `Medicines without a decision (${vm.counts.withheld} of ${vm.counts.catalogTotal} in catalog)`, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [["Status", "Count", "Plain-Language Reason & Sample Medicines"]],
      body: vm.catalog.withheldGroups.map((grp) => {
        const examples = Array.isArray(grp.examples) ? grp.examples : [];
        return [
          asciiCleanForPDF(decisionBadgeForValue(grp.statusKey).label),
          String(grp.count),
          asciiCleanForPDF(sanitizeRawCodesForBody(`${grp.plainStatus}. Examples: ${examples.join(", ")}${grp.count > examples.length ? ` (+${grp.count - examples.length} more in Appendix)` : ""}`)),
        ];
      }),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
      styles: { fontSize: 7.0, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: "bold" },
        1: { cellWidth: 16, halign: "center", fontStyle: "bold" },
        2: { cellWidth: CONTENT_WIDTH - 60 },
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }

  if (vm.whatWouldComplete.length) {
    curY = drawSectionBarPDF(doc, `What Would Complete This Report (${vm.whatWouldComplete.length} genes)`, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [["Gene", "Issue", "Missing / Unresolved Loci", "Blocked Medicines", "Recommended Action"]],
      body: vm.whatWouldComplete.map((item) => [
        asciiCleanForPDF(item.gene),
        asciiCleanForPDF(clinicalFieldLabel(item.status)),
        asciiCleanForPDF(sanitizeRawCodesForBody(item.missingOrUnresolvedPlain)),
        asciiCleanForPDF(item.blockedDrugs.join(", ") || "Multi-gene / panel dependency"),
        asciiCleanForPDF(sanitizeRawCodesForBody(item.actionNeeded)),
      ]),
      headStyles: { fillColor: [254, 243, 199], textColor: [146, 64, 14], fontStyle: "bold", fontSize: 7.3 },
      styles: { fontSize: 6.9, cellPadding: 1.7, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 22, fontStyle: "bold" },
        1: { cellWidth: 28, fontStyle: "bold" },
        2: { cellWidth: 48 },
        3: { cellWidth: 44 },
        4: { cellWidth: 44 },
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }
  return curY;
}

function appendTechnicalAppendixToPDF(doc, vm, startY) {
  const ta = vm.technicalAppendix;
  let curY = drawSectionBarPDF(doc, "Technical Appendix: Raw Parser Format & Reason Codes", startY);
  const reasonCountStr = Array.isArray(ta.countsByReason)
    ? ta.countsByReason.map((c) => `${c.status}: ${c.count}`).join(" | ")
    : Object.entries(ta.countsByReason || {}).map(([k, v]) => `${k}: ${v}`).join(" | ");
  const summaryRows = [
    ["Raw Parser Format Identifier", asciiCleanForPDF(ta.rawFormatLabel || "Unspecified")],
    ["Counts by Reason Code", asciiCleanForPDF(reasonCountStr || "None")],
    ["Raw Validation Messages", asciiCleanForPDF((ta.validationErrors || []).join(" | ") || "None")],
  ];
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: summaryRows,
    styles: { fontSize: 6.8, cellPadding: 1.6, lineColor: [226, 232, 240], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: "bold", fillColor: [241, 245, 249] },
      1: { cellWidth: CONTENT_WIDTH - 52, fillColor: [248, 250, 252] },
    },
    margin: TABLE_MARGIN,
  });
  curY = doc.lastAutoTable.finalY + 3;

  if (ta.rawGeneCodes?.length) {
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [["Gene", "Missing Loci", "Incomplete Loci", "Locus notes"]],
      body: ta.rawGeneCodes.map((g) => [
        asciiCleanForPDF(g.gene),
        asciiCleanForPDF((g.missingLoci || []).join(", ") || "None"),
        asciiCleanForPDF((g.indeterminateLoci || []).join(", ") || "None"),
        asciiCleanForPDF(Object.entries(g.locusReasons || {}).map(([k, v]) => `${k}=${v}`).join(", ") || "None"),
      ]),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.0 },
      styles: { fontSize: 6.6, cellPadding: 1.5, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: { 0: { cellWidth: 22, fontStyle: "bold" }, 1: { cellWidth: 46 }, 2: { cellWidth: 46 }, 3: { cellWidth: CONTENT_WIDTH - 114 } },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }
  return curY;
}

export async function exportReportToPDF(analysis, patientInfo, centerInfo = {}, reportType = "comprehensive", activeChartMeds = []) {
  if (reportType === "standard") {
    return await exportStandardReportToPDF(analysis, patientInfo, centerInfo, activeChartMeds);
  }
  if (reportType === "translational") {
    return await exportTranslationalReportToPDF(analysis, patientInfo, centerInfo, activeChartMeds);
  }
  return await exportComprehensiveReportToPDF(analysis, patientInfo, centerInfo, activeChartMeds);
}

export async function exportComprehensiveReportToPDF(analysis, patientInfo, centerInfo = {}, activeChartMeds = []) {
  const data = deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds);
  const vm = data.vm;
  const doc = new jsPDF("p", "mm", "a4");
  const safeName = vm.patient.name.replace(/[^a-z0-9]+/gi, "_");

  let curY = await addUnifiedFrontPagesToPDF(doc, {
    pName: vm.patient.name,
    centerName: vm.patient.centerName,
    divisionName: "Clinical Pharmacogenomics Division",
    centerLogo: vm.patient.centerLogo,
    clinicianName: vm.patient.clinicianName,
    subtitle: `Comprehensive Pharmacogenomics Report - File: ${vm.inputAndAssumptions.formatPlain} - Generated ${vm.patient.repDate}`,
    releaseState: vm.releaseState,
  });

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    head: [[{ content: "PATIENT & CLINICAL INFORMATION", colSpan: 3, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 9.0, cellPadding: 2.2 } }]],
    body: [
      [
        { content: `PATIENT NAME\n${asciiCleanForPDF(vm.patient.name.toUpperCase())}`, styles: { fontStyle: "bold" } },
        { content: `DOB / AGE / SEX\n${asciiCleanForPDF(vm.patient.dob)} | ${asciiCleanForPDF(vm.patient.ageDisplay)} | ${asciiCleanForPDF(vm.patient.gender)}` },
        { content: `HEIGHT / WEIGHT / SAMPLE ID\n${asciiCleanForPDF(vm.patient.heightDisplay)} | ${asciiCleanForPDF(vm.patient.weightDisplay)} | ${asciiCleanForPDF(vm.patient.accessionId)}`, styles: { fontStyle: "bold", textColor: [86, 56, 183] } },
      ],
      [
        { content: `CLINICIAN & FACILITY\n${asciiCleanForPDF(vm.patient.clinicianName)} - ${asciiCleanForPDF(vm.patient.clinicFacility)}` },
        { content: `ACTIVE MEDICATIONS\n${asciiCleanForPDF(vm.patient.activeRxText)}`, colSpan: 2 },
      ],
    ],
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.34 }, 1: { cellWidth: CONTENT_WIDTH * 0.33 }, 2: { cellWidth: CONTENT_WIDTH * 0.33 } },
    margin: TABLE_MARGIN,
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    theme: "plain",
    body: [[
      { content: `${vm.genes.genesWithCalls} / ${vm.genes.totalCoreGenes}\nGENES WITH CALLS`, styles: { halign: "center", fontStyle: "bold", textColor: [86, 56, 183], fillColor: [248, 250, 252] } },
      { content: `${vm.counts.assessed} / ${vm.counts.catalogTotal}\nASSESSED IN CATALOG`, styles: { halign: "center", fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      { content: `${vm.counts.standard}\nSTANDARD (NO ADJ.)`, styles: { halign: "center", fontStyle: "bold", textColor: [22, 163, 74], fillColor: [240, 253, 244] } },
      { content: `${vm.counts.actionable}\nACTIONABLE ALERTS`, styles: { halign: "center", fontStyle: "bold", textColor: [220, 38, 38], fillColor: [254, 242, 242] } },
    ]],
    styles: { fontSize: 8.1, cellPadding: 2.4, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH * 0.25 },
      1: { cellWidth: CONTENT_WIDTH * 0.25 },
      2: { cellWidth: CONTENT_WIDTH * 0.25 },
      3: { cellWidth: CONTENT_WIDTH * 0.25 },
    },
    margin: TABLE_MARGIN,
  });

  curY = appendSummariesAndNoticesToPDF(doc, vm, doc.lastAutoTable.finalY + 3);
  curY = appendInputAndAssumptionsToPDF(doc, vm, curY);
  curY = drawRecommendationKeyTable(doc, curY);

  curY = drawSectionBarPDF(doc, "1. Review of Active / Specified Medications", curY);
  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [["Medication", "Target Gene & Call", "Key / Status", "Clinical Decision Summary"]],
    body: vm.patient.activeMedEvaluations.length
      ? vm.patient.activeMedEvaluations.map((m) => [
        asciiCleanForPDF(m.drug),
        asciiCleanForPDF(`${m.gene}\n${sanitizeRawCodesForBody(clinicalFieldLabel(m.genotype))}\n${sanitizeRawCodesForBody(clinicalFieldLabel(m.phenotype))}`),
        formatRecommendationForPDF(m.recommendation).label,
        asciiCleanForPDF(sanitizeRawCodesForBody(sanitizePediatricText(m.summary, vm.patient.isPediatric))),
      ])
      : [["None Documented", "-", "NOT APPLICABLE", asciiCleanForPDF(`MRS: ${vm.mrs.riskLevel}. ${vm.mrs.summary}`)]],
    headStyles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.8 },
    styles: { fontSize: 7.3, cellPadding: 2, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: "bold" },
      1: { cellWidth: 42 },
      2: { cellWidth: 34, fontStyle: "bold" },
      3: { cellWidth: 76 },
    },
    margin: TABLE_MARGIN,
  });

  curY = drawSectionBarPDF(
    doc,
    `2. Detailed Specialty Prescribing Guidance (${vm.catalog.countsSummaryLine})`,
    doc.lastAutoTable.finalY + 5
  );

  vm.catalog.specialtyNames.forEach((specialty) => {
    const specRows = vm.catalog.assessedRows.filter((r) => r.specialty === specialty);
    curY = ensureSpacePDF(doc, 24, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [
        [{ content: `${asciiCleanForPDF(specialty)} (${specRows.length} assessed medicines)`, colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 } }],
        ["Medicine & Driver", "Drug Class", "Severity", "Recommendation Key", "Clinical Rationale & Provenance"],
      ],
      body: specRows.length
        ? specRows.map((r) => {
          const recLbl = formatRecommendationForPDF(r.recommendation_key).label;
          const recCell = r.provisional ? `${recLbl}\n[PROVISIONAL]` : recLbl;
          const basis = r.isStandard
            ? `${STANDARD_NO_ADJUSTMENT_TEXT}${r.recommendation ? ` | ${r.recommendation}` : ""}`
            : r.displayBasis;
          const pedSafeBasis = sanitizePediatricText(basis, vm.patient.isPediatric);
          const srcLabel = [r.sourceAuthority, r.sourceVersion].filter(Boolean).join(" ");
          const fullBasis = srcLabel ? `${pedSafeBasis} (${srcLabel})` : pedSafeBasis;
          return [
            asciiCleanForPDF(`${r.medicine}\nDriver: ${r.driverGene}`),
            asciiCleanForPDF(r.drug_class || "-"),
            asciiCleanForPDF(r.severity),
            asciiCleanForPDF(recCell),
            asciiCleanForPDF(sanitizeRawCodesForBody(fullBasis)),
          ];
        })
        : [[{
          content: "No medicines evaluated (see summary of medicines without a decision below).",
          colSpan: 5,
          styles: { fontSize: 7.0, textColor: [100, 116, 139], fillColor: [248, 250, 252] },
        }]],
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
      styles: { fontSize: 7.0, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 36, fontStyle: "bold" },
        1: { cellWidth: 30 },
        2: { cellWidth: 20, fontStyle: "bold", halign: "center" },
        3: { cellWidth: 34, fontStyle: "bold" },
        4: { cellWidth: 66 },
      },
      didParseCell: (cd) => {
        if (cd.section === "body") {
          const row = specRows[cd.row.index];
          if (!row) return;
          if (cd.column.index === 2) {
            const sevSt = getSeverityCellStylePDF(row.severity);
            cd.cell.styles.fillColor = sevSt.fill;
            cd.cell.styles.textColor = sevSt.col;
          } else if (cd.column.index === 3) {
            const st = formatRecommendationForPDF(row.recommendation_key);
            cd.cell.styles.fillColor = st.fill;
            cd.cell.styles.textColor = st.col;
          }
        }
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3.5;
  });

  if (vm.catalog.actionableRows.length) {
    curY = drawSectionBarPDF(doc, `3. Actionable 5-Key Medications Cross-Reference (${vm.catalog.actionableRows.length})`, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [["Specialty & Driver", "Medicine", "Key & Provisional Status", "Severity"]],
      body: vm.catalog.actionableRows.map((r) => {
        const recLbl = formatRecommendationForPDF(r.recommendation_key).label;
        return [
          asciiCleanForPDF(`${r.specialty}\nDriver: ${r.driverGene}`),
          asciiCleanForPDF(r.medicine),
          asciiCleanForPDF(r.provisional ? `${recLbl} [PROVISIONAL]` : recLbl),
          asciiCleanForPDF(r.severity),
        ];
      }),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.5 },
      styles: { fontSize: 7.1, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 42, fontStyle: "bold" }, 2: { cellWidth: 60, fontStyle: "bold" }, 3: { cellWidth: 40, fontStyle: "bold" } },
      didParseCell: (cd) => {
        if (cd.section === "body") {
          const row = vm.catalog.actionableRows[cd.row.index];
          if (!row) return;
          if (cd.column.index === 2) {
            const st = formatRecommendationForPDF(row.recommendation_key);
            cd.cell.styles.fillColor = st.fill;
            cd.cell.styles.textColor = st.col;
          } else if (cd.column.index === 3) {
            const sevSt = getSeverityCellStylePDF(row.severity);
            cd.cell.styles.textColor = sevSt.col;
          }
        }
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }

  curY = appendGeneResultsSummaryToPDF(doc, vm, curY, "4. Gene Results Table with Coverage & CPIC Activity Scores");

  curY = drawSectionBarPDF(doc, "5. Visual Metabolic Spectrum Gauges (Metabolizer Genes Only)", curY);
  vm.genes.coreRows
    .filter((row) => row.isMetabolizerForGauge)
    .forEach((row) => {
      curY = ensureSpacePDF(doc, 26, curY);
      drawMetabolicScaleGauge(doc, curY, {
        ...row,
        score: row.coverageDisplay,
      });
      curY += 25;
    });

  curY = appendWithheldAndCompleteToPDF(doc, vm, curY);
  curY = appendTechnicalAppendixToPDF(doc, vm, curY);

  applyHeaderAndFooterToPDF(doc, {
    pName: vm.patient.name,
    docTitle: "PHARMACOGENOMICS CLINICAL REPORT - Comprehensive Dossier",
    footerBrand: vm.patient.centerName,
    attributionFooterText: vm.provenance.attributionFooterText,
  });
  doc.save(`Pharmacogenomic_Comprehensive_Report_${safeName}.pdf`);
}

export async function exportStandardReportToPDF(analysis, patientInfo, centerInfo = {}, activeChartMeds = []) {
  const data = deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds);
  const vm = data.vm;
  const doc = new jsPDF("p", "mm", "a4");
  const safeName = vm.patient.name.replace(/[^a-z0-9]+/gi, "_");

  let curY = await addUnifiedFrontPagesToPDF(doc, {
    pName: vm.patient.name,
    centerName: vm.patient.centerName,
    divisionName: "Clinical Pharmacogenomics Division",
    centerLogo: vm.patient.centerLogo,
    clinicianName: vm.patient.clinicianName,
    subtitle: `Standard Reference Report - File: ${vm.inputAndAssumptions.formatPlain} - Generated ${vm.patient.repDate}`,
    releaseState: vm.releaseState,
  });

  curY = drawSectionBarPDF(doc, "1. Patient & Clinical Information", curY);
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [
      [
        { content: `PATIENT NAME\n${asciiCleanForPDF(vm.patient.name)}`, styles: { fillColor: [248, 250, 252], fontStyle: "bold" } },
        { content: `AGE / GENDER\n${asciiCleanForPDF(vm.patient.ageDisplay)} | ${asciiCleanForPDF(vm.patient.gender)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `HEIGHT / WEIGHT / DOB\n${asciiCleanForPDF(vm.patient.heightDisplay)} | ${asciiCleanForPDF(vm.patient.weightDisplay)} | ${asciiCleanForPDF(vm.patient.dob)}`, styles: { fillColor: [248, 250, 252] } },
      ],
      [
        { content: `CORE GENES WITH CALLS\n${vm.genes.genesWithCalls} of ${vm.genes.totalCoreGenes} Core Panel Genes`, styles: { fillColor: [248, 250, 252] } },
        { content: `CATALOG SUMMARY\n${asciiCleanForPDF(vm.catalog.countsSummaryLine)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `CURRENT MEDICATIONS\n${asciiCleanForPDF(vm.patient.activeRxText)}`, styles: { fillColor: [248, 250, 252] } },
      ],
    ],
    styles: { fontSize: 8.1, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.34 }, 1: { cellWidth: CONTENT_WIDTH * 0.33 }, 2: { cellWidth: CONTENT_WIDTH * 0.33 } },
    margin: TABLE_MARGIN,
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    theme: "plain",
    body: [[
      { content: `${vm.genes.genesWithCalls}/${vm.genes.totalCoreGenes}\nGENES WITH CALLS`, styles: { halign: "center", fontStyle: "bold", textColor: [86, 56, 183], fillColor: [248, 250, 252] } },
      { content: `${vm.counts.assessed}/${vm.counts.catalogTotal}\nASSESSED IN CATALOG`, styles: { halign: "center", fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      { content: `${vm.counts.standard}\nSTANDARD (NO ADJ.)`, styles: { halign: "center", fontStyle: "bold", textColor: [20, 83, 45], fillColor: [240, 253, 244] } },
      { content: `${vm.counts.actionable}\nACTIONABLE ALERTS`, styles: { halign: "center", fontStyle: "bold", textColor: [220, 38, 38], fillColor: [254, 242, 242] } },
    ]],
    styles: { fontSize: 8.1, cellPadding: 2.4, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH * 0.25 },
      1: { cellWidth: CONTENT_WIDTH * 0.25 },
      2: { cellWidth: CONTENT_WIDTH * 0.25 },
      3: { cellWidth: CONTENT_WIDTH * 0.25 },
    },
    margin: TABLE_MARGIN,
  });

  curY = appendSummariesAndNoticesToPDF(doc, vm, doc.lastAutoTable.finalY + 3);
  curY = appendInputAndAssumptionsToPDF(doc, vm, curY);
  curY = appendGeneResultsSummaryToPDF(doc, vm, curY, "2. Gene Results Summary");

  curY = drawRecommendationKeyTable(doc, curY);
  curY = drawSectionBarPDF(
    doc,
    `3. Specialty-Wise Assessed Pharmacogenomic Guidance (${vm.catalog.countsSummaryLine})`,
    curY
  );

  vm.catalog.specialtyNames.forEach((specialty, idx) => {
    const specialtyRows = vm.catalog.assessedRows.filter((r) => r.specialty === specialty);
    const specAlerts = specialtyRows.filter((r) => r.isActionable).length;
    curY = ensureSpacePDF(doc, 22, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [
        [{ content: `${idx + 1}. ${asciiCleanForPDF(specialty)} (${specialtyRows.length} assessed medicines, ${specAlerts} actionable alerts)`, colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.4 } }],
        ["Medicine & Driver", "Drug Class", "Severity", "Recommendation Key", "Clinical Rationale & Provenance"],
      ],
      body: specialtyRows.length
        ? specialtyRows.map((r) => {
          const recBadge = formatRecommendationForPDF(r.recommendation_key).label;
          const badgeText = r.provisional ? `${recBadge}\n[PROVISIONAL]` : recBadge;
          const basis = r.isStandard
            ? `${STANDARD_NO_ADJUSTMENT_TEXT}${r.recommendation ? ` | ${r.recommendation}` : ""}`
            : r.displayBasis;
          const pedSafeBasis = sanitizePediatricText(basis, vm.patient.isPediatric);
          const srcLabel = [r.sourceAuthority, r.sourceVersion].filter(Boolean).join(" ");
          const fullBasis = srcLabel ? `${pedSafeBasis} (${srcLabel})` : pedSafeBasis;
          return [
            asciiCleanForPDF(`${r.medicine}\nDriver: ${r.driverGene}`),
            asciiCleanForPDF(r.drug_class || "-"),
            asciiCleanForPDF(r.severity),
            badgeText,
            asciiCleanForPDF(sanitizeRawCodesForBody(fullBasis)),
          ];
        })
        : [[{
          content: "No medicines evaluated (targets without a decision are summarized in Section 5).",
          colSpan: 5,
          styles: { fontSize: 7.3, textColor: [100, 116, 139], fillColor: [248, 250, 252] },
        }]],
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
      styles: { fontSize: 7.0, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 36, fontStyle: "bold" },
        1: { cellWidth: 30 },
        2: { cellWidth: 20, fontStyle: "bold", halign: "center" },
        3: { cellWidth: 34, fontStyle: "bold" },
        4: { cellWidth: 66 },
      },
      didParseCell: (cd) => {
        if (cd.section === "body") {
          const row = specialtyRows[cd.row.index];
          if (!row) return;
          if (cd.column.index === 2) {
            const sevSt = getSeverityCellStylePDF(row.severity);
            cd.cell.styles.fillColor = sevSt.fill;
            cd.cell.styles.textColor = sevSt.col;
          } else if (cd.column.index === 3) {
            const st = formatRecommendationForPDF(row.recommendation_key);
            cd.cell.styles.fillColor = st.fill;
            cd.cell.styles.textColor = st.col;
          }
        }
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3.5;
  });

  if (vm.catalog.actionableRows.length) {
    curY = drawSectionBarPDF(doc, `4. Actionable Highlights & Safe Alternatives (${vm.catalog.actionableRows.length})`, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [["Medicine (Driver)", "Key & Provisional Status", "Severity", "Rationale & Verified Alternatives"]],
      body: vm.catalog.actionableRows.map((r) => {
        const altStr = r.safeAlternatives?.length
          ? ` Verified alternatives: ${r.safeAlternatives.map((a) => `${a.medicine} (${a.recommendation_key})`).join(", ")}.`
          : "";
        const basis = sanitizePediatricText(r.displayBasis, vm.patient.isPediatric);
        const recLabel = formatRecommendationForPDF(r.recommendation_key).label;
        return [
          asciiCleanForPDF(`${r.medicine}\nDriver: ${r.driverGene}`),
          asciiCleanForPDF(r.provisional ? `${recLabel} [PROVISIONAL]` : recLabel),
          asciiCleanForPDF(r.severity),
          asciiCleanForPDF(sanitizeRawCodesForBody(`${basis}${altStr}`)),
        ];
      }),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
      styles: { fontSize: 7.0, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: { 0: { cellWidth: 36, fontStyle: "bold" }, 1: { cellWidth: 38, fontStyle: "bold" }, 2: { cellWidth: 22, fontStyle: "bold" }, 3: { cellWidth: 90 } },
      didParseCell: (cd) => {
        if (cd.section === "body") {
          const row = vm.catalog.actionableRows[cd.row.index];
          if (!row) return;
          if (cd.column.index === 1) {
            const st = formatRecommendationForPDF(row.recommendation_key);
            cd.cell.styles.fillColor = st.fill;
            cd.cell.styles.textColor = st.col;
          } else if (cd.column.index === 2) {
            const sevSt = getSeverityCellStylePDF(row.severity);
            cd.cell.styles.textColor = sevSt.col;
          }
        }
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }

  curY = appendWithheldAndCompleteToPDF(doc, vm, curY);

  curY = drawSectionBarPDF(doc, "6. Associated Gene List & Panel Scope", curY);
  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [["Gene", "Functional Role", "Key Medications", "Clinical Significance", "Guidelines"]],
    body: vm.genePanelMetadata.map((item) => [
      asciiCleanForPDF(item.gene),
      asciiCleanForPDF(item.role),
      asciiCleanForPDF(item.medications),
      asciiCleanForPDF(item.significance),
      asciiCleanForPDF(item.guidelines),
    ]),
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
    styles: { fontSize: 6.9, cellPadding: 1.7, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: { 0: { cellWidth: 22, fontStyle: "bold" }, 1: { cellWidth: 42 }, 2: { cellWidth: 44 }, 3: { cellWidth: 46 }, 4: { cellWidth: 32 } },
    margin: TABLE_MARGIN,
  });

  curY = appendTechnicalAppendixToPDF(doc, vm, doc.lastAutoTable.finalY + 4);

  applyHeaderAndFooterToPDF(doc, {
    pName: vm.patient.name,
    docTitle: "PHARMACOGENOMICS REPORT - Standard Reference Format",
    footerBrand: vm.patient.centerName,
    attributionFooterText: vm.provenance.attributionFooterText,
  });
  doc.save(`Pharmacogenomic_Standard_Report_${safeName}.pdf`);
}

export async function exportTranslationalReportToPDF(analysis, patientInfo, centerInfo = {}, activeChartMeds = []) {
  const model = buildTranslationalReportModel(analysis, patientInfo, centerInfo, activeChartMeds);
  const {
    vm,
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    actionGuideRows,
    specialties,
    references,
  } = model;

  const doc = new jsPDF("p", "mm", "a4");
  const pName = asciiCleanForPDF(vm.patient.name);
  const safeName = pName.replace(/[^a-z0-9]+/gi, "_");

  let curY = await addUnifiedFrontPagesToPDF(doc, {
    pName,
    centerName: vm.patient.centerName,
    divisionName: "Translational Pharmacogenomics Division",
    centerLogo: vm.patient.centerLogo,
    clinicianName: vm.patient.clinicianName,
    subtitle: `Translational Pharmacogenomics Report - ID: ${asciiCleanForPDF(patientMeta.reportId)} - Date: ${asciiCleanForPDF(patientMeta.reportDate)}`,
    releaseState: vm.releaseState,
  });

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    head: [[{ content: "PATIENT & CLINICAL INFORMATION", colSpan: 3, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.8, cellPadding: 2.2 } }]],
    body: [
      [
        { content: `PATIENT NAME\n${pName.toUpperCase()}`, styles: { fontStyle: "bold" } },
        { content: `MRN / SAMPLE ID\n${asciiCleanForPDF(patientMeta.mrn)}`, styles: { fontStyle: "bold", textColor: [86, 56, 183] } },
        { content: `DOB / AGE / SEX\n${asciiCleanForPDF(patientMeta.dob)} | ${asciiCleanForPDF(patientMeta.ageSex)}` },
      ],
      [
        { content: `HEIGHT / WEIGHT\n${asciiCleanForPDF(patientMeta.heightDisplay)} | ${asciiCleanForPDF(patientMeta.weightDisplay)}` },
        { content: `ORDERING CLINICIAN\n${asciiCleanForPDF(vm.patient.clinicianName)}` },
        { content: `ACTIVE RX MEDICATIONS\n${asciiCleanForPDF(patientMeta.activeRxText)}` },
      ],
    ],
    styles: { fontSize: 7.6, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.34 }, 1: { cellWidth: CONTENT_WIDTH * 0.33 }, 2: { cellWidth: CONTENT_WIDTH * 0.33 } },
    margin: TABLE_MARGIN,
  });

  curY = appendSummariesAndNoticesToPDF(doc, vm, doc.lastAutoTable.finalY + 3);
  curY = appendInputAndAssumptionsToPDF(doc, vm, curY);

  curY = drawSectionBarPDF(doc, `1. Executive Action Metrics & 5-Tier Decision Distribution (${metrics.countsSummaryLine})`, curY);
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [[
      { content: `${metrics.inefficacyCount}\nLack of Efficacy`, styles: { halign: "center", fontStyle: "bold", textColor: [153, 27, 27], fillColor: [254, 226, 226] } },
      { content: `${metrics.toxicityCount}\nToxicity`, styles: { halign: "center", fontStyle: "bold", textColor: [153, 27, 27], fillColor: [254, 226, 226] } },
      { content: `${metrics.increasedCount}\nIncreased Dose`, styles: { halign: "center", fontStyle: "bold", textColor: [154, 52, 18], fillColor: [255, 237, 213] } },
      { content: `${metrics.reducedCount}\nDecreased Dose`, styles: { halign: "center", fontStyle: "bold", textColor: [154, 52, 18], fillColor: [255, 237, 213] } },
      { content: `${metrics.standardCount}\nStandard`, styles: { halign: "center", fontStyle: "bold", textColor: [20, 83, 45], fillColor: [220, 252, 231] } },
    ]],
    styles: { fontSize: 7.8, cellPadding: 2.4, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH / 5 },
      1: { cellWidth: CONTENT_WIDTH / 5 },
      2: { cellWidth: CONTENT_WIDTH / 5 },
      3: { cellWidth: CONTENT_WIDTH / 5 },
      4: { cellWidth: CONTENT_WIDTH / 5 },
    },
    margin: TABLE_MARGIN,
  });

  const mrsHeader = mrs.applicable
    ? `MEDICATION RISK SCORE (MRS): ${mrs.score} / 100 (${mrs.riskLevel})\n${mrs.componentsText}`
    : `MEDICATION RISK SCORE (MRS): ${mrs.riskLevel}\n${mrs.summary}`;
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    theme: "plain",
    body: [[{
      content: asciiCleanForPDF(mrsHeader),
      styles: {
        fontStyle: "bold",
        fontSize: 7.5,
        textColor: mrs.applicable && mrs.score >= 60 ? [153, 27, 27] : mrs.applicable && mrs.score >= 25 ? [154, 52, 18] : [51, 65, 85],
        fillColor: mrs.applicable && mrs.score >= 60 ? [254, 242, 242] : mrs.applicable && mrs.score >= 25 ? [255, 247, 237] : [248, 250, 252],
      },
    }]],
    styles: { cellPadding: 2.3, lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: TABLE_MARGIN,
  });

  curY = drawSectionBarPDF(doc, "2. Priority Clinical Directives & Active Prescription Alerts", doc.lastAutoTable.finalY + 5);
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [[{
      content: asciiCleanForPDF(activeRxBanner.text),
      styles: {
        fontStyle: "bold",
        fontSize: 8.0,
        textColor: activeRxBanner.hasConflicts ? [153, 27, 27] : [51, 65, 85],
        fillColor: activeRxBanner.hasConflicts ? [254, 226, 226] : [248, 250, 252],
        cellPadding: 2.6,
      },
    }]],
    styles: { lineColor: activeRxBanner.hasConflicts ? [220, 38, 38] : [203, 213, 225], lineWidth: 0.25 },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 4;
  priorityDirectives.forEach((card) => {
    const badge = symbolBadgeForPDF(card.symbol);
    curY = ensureSpacePDF(doc, 32, curY);
    const provTag = card.provisional ? " [PROVISIONAL]" : "";
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[
        { content: `${badge.text} | ${asciiCleanForPDF(card.severity)}${provTag} - ${asciiCleanForPDF(card.drugLabel)}`, styles: { fillColor: badge.fill, textColor: badge.col, fontStyle: "bold", fontSize: 8.0 } },
        { content: asciiCleanForPDF(card.geneCallLabel), styles: { halign: "right", fillColor: badge.fill, textColor: [86, 56, 183], fontStyle: "bold", fontSize: 7.2 } },
      ]],
      body: [[
        { content: `Rationale: ${asciiCleanForPDF(sanitizeRawCodesForBody(card.rationale))}`, styles: { fontSize: 7.1 } },
        {
          content: card.alternatives?.length
            ? `Verified In-Class Alternatives:\n${card.alternatives.map((a) => `* ${asciiCleanForPDF(a)}`).join("\n")}`
            : "Verified In-Class Alternatives:\nNone listed in approved guidance",
          styles: { fontSize: 7.0, fillColor: [248, 250, 252] },
        },
      ]],
      styles: { cellPadding: 2, overflow: "linebreak", lineColor: [203, 213, 225], lineWidth: 0.2 },
      columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.56 }, 1: { cellWidth: CONTENT_WIDTH * 0.44 } },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3;
  });

  if (phenoconversionAlerts.length) {
    curY = ensureSpacePDF(doc, 22, curY);
    autoTable(doc, {
      startY: curY,
      theme: "plain",
      head: [[{ content: "CONCOMITANT PHENOCONVERSION ALERTS", styles: { fillColor: [255, 237, 213], textColor: [154, 52, 18], fontStyle: "bold", fontSize: 8.0 } }]],
      body: [[{ content: phenoconversionAlerts.map((a) => `* ${asciiCleanForPDF(a.note)}`).join("\n"), styles: { fontSize: 7.3, fillColor: [255, 251, 235] } }]],
      styles: { cellPadding: 2.2, lineColor: [251, 146, 60], lineWidth: 0.2 },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 4;
  }

  curY = appendGeneResultsSummaryToPDF(doc, vm, curY, "3. Patient Molecular Genotype & Phenotype Translation");

  curY = drawSectionBarPDF(doc, `4. Clinical Decision Support Action Guide (${actionGuideRows.length} Assessed Medicines)`, curY);
  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [["Medication & Driver", "Genotype Finding & Guidance", "Verified Alternatives", "Key & Severity"]],
    body: actionGuideRows.length
      ? actionGuideRows.map((row) => [
          asciiCleanForPDF(`${row.drug}\nClass: ${row.use}\n${row.geneStatus}`),
          asciiCleanForPDF(sanitizeRawCodesForBody(`${row.plainTitle}\n${row.plainDesc}${row.sourceLabel ? `\nSource: ${row.sourceLabel}` : ""}`)),
          asciiCleanForPDF(row.alternativesList?.length ? row.alternativesList.join(", ") : "None listed in approved guidance"),
          asciiCleanForPDF(`${row.action}${row.provisional ? " [PROVISIONAL]" : ""}\nSeverity: ${row.severity}`),
        ])
      : [[{ content: "No assessed PGx recommendations available.", colSpan: 4, styles: { textColor: [100, 116, 139] } }]],
    headStyles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
    styles: { fontSize: 6.9, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" }, 1: { cellWidth: 66 }, 2: { cellWidth: 42 }, 3: { cellWidth: 36, fontStyle: "bold" } },
    margin: TABLE_MARGIN,
  });

  curY = drawSectionBarPDF(doc, `5. Assessed Catalog Directory (${metrics.countsSummaryLine})`, doc.lastAutoTable.finalY + 5);
  curY = drawRecommendationKeyTable(doc, curY);

  specialties.forEach((spec) => {
    curY = ensureSpacePDF(doc, 24, curY);
    autoTable(doc, {
      startY: curY,
      showHead: "everyPage",
      head: [
        [{ content: `Specialty: ${asciiCleanForPDF(spec.name)} (${spec.items.length} Assessed Medications)`, colSpan: 4, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 } }],
        ["Medication & Driver", "Key, Severity & Class", "Clinical Basis & Provenance", "Verified Alternatives"],
      ],
      body: spec.items.map((item) => {
        const badge = symbolBadgeForPDF(item.symbol);
        const keyCell = `${badge.text}${item.provisional ? " [PROVISIONAL]" : ""} | Severity: ${item.severity}\nClass: ${item.drugClass}`;
        return [
          asciiCleanForPDF(`${item.drug}\n${item.geneLine}`),
          asciiCleanForPDF(keyCell),
          asciiCleanForPDF(sanitizeRawCodesForBody(`${item.basis}${item.sourceLabel ? ` (${item.sourceLabel})` : ""}`)),
          asciiCleanForPDF(item.alternativesList?.length ? item.alternativesList.join(", ") : "None listed in approved guidance"),
        ];
      }),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.4 },
      styles: { fontSize: 6.9, cellPadding: 1.8, overflow: "linebreak", lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: { 0: { cellWidth: 38, fontStyle: "bold" }, 1: { cellWidth: 46, fontStyle: "bold" }, 2: { cellWidth: 62 }, 3: { cellWidth: 40 } },
      didParseCell: (cd) => {
        if (cd.section === "body" && cd.column.index === 1) {
          const item = spec.items[cd.row.index];
          const badge = symbolBadgeForPDF(item?.symbol);
          cd.cell.styles.fillColor = badge.fill;
          cd.cell.styles.textColor = badge.col;
        }
      },
      margin: TABLE_MARGIN,
    });
    curY = doc.lastAutoTable.finalY + 3.5;
  });

  curY = appendWithheldAndCompleteToPDF(doc, vm, curY);

  curY = drawSectionBarPDF(doc, "6. Guideline References", curY);
  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: references.slice(0, 6).map((r) => [{ content: `${r.id} ${asciiCleanForPDF(r.citation)}`, styles: { fontSize: 7.0, textColor: [71, 85, 105] } }]),
    styles: { cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    margin: TABLE_MARGIN,
  });

  curY = appendTechnicalAppendixToPDF(doc, vm, doc.lastAutoTable.finalY + 4);

  applyHeaderAndFooterToPDF(doc, {
    pName,
    docTitle: "PRECISION PHARMACOGENOMIC CONSULTATION REPORT - Translational Dossier",
    footerBrand: vm.patient.centerName,
    attributionFooterText: vm.provenance.attributionFooterText,
  });
  doc.save(`Pharmacogenomic_Translational_Report_${safeName}.pdf`);
}
