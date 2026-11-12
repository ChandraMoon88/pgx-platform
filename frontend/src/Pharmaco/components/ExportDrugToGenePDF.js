import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";

function generateRecommendationKeyCanvasDataUrl() {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const scale = 3;
    const canvasWidth = 860 * scale;
    const canvasHeight = 44 * scale;
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.scale(scale, scale);

    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.roundRect(1, 1, 858, 42, 6);
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("RECOMMENDATION KEY:", 14, 22);

    const badges = [
      { text: "STANDARD ★", bg: "#DCFCE7", border: "#16A34A", color: "#14532D", width: 112 },
      { text: "LACK OF EFFICACY Ø", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 168 },
      { text: "TOXICITY ⚠", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 110 },
      { text: "REDUCE ↓", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 98 },
      { text: "INCREASE ↑", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 104 }
    ];

    let currentX = 188;
    badges.forEach((b) => {
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.roundRect(currentX, 8, b.width, 26, 5);
      ctx.fill();
      ctx.strokeStyle = b.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = b.color;
      ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.text, currentX + b.width / 2, 22);

      currentX += b.width + 10;
    });

    return canvas.toDataURL("image/png");
  } catch (err) {
    return null;
  }
}

const badgeCache = {};
function getRecommendationBadgeDataUrl(rawVal) {
  if (typeof document === "undefined") return null;
  const val = String(rawVal || "").trim().toUpperCase();
  let key = "STANDARD";
  let label = "STANDARD ★";
  let bg = "#DCFCE7";
  let border = "#16A34A";
  let color = "#14532D";
  let width = 120;

  if (val.includes("LACK") || val.includes("EFFICACY")) {
    key = "LACK_OF_EFFICACY";
    label = "LACK OF EFFICACY Ø";
    bg = "#FEE2E2";
    border = "#DC2626";
    color = "#991B1B";
    width = 168;
  } else if (val.includes("TOXIC") || val.includes("SAFETY")) {
    key = "TOXICITY";
    label = "TOXICITY ⚠";
    bg = "#FEE2E2";
    border = "#DC2626";
    color = "#991B1B";
    width = 110;
  } else if (val.includes("REDUC")) {
    key = "REDUCE";
    label = "REDUCE ↓";
    bg = "#FFEDD5";
    border = "#EA580C";
    color = "#9A3412";
    width = 98;
  } else if (val.includes("INCREAS")) {
    key = "INCREASE";
    label = "INCREASE ↑";
    bg = "#FFEDD5";
    border = "#EA580C";
    color = "#9A3412";
    width = 104;
  }

  if (badgeCache[key]) return badgeCache[key];

  try {
    const canvas = document.createElement("canvas");
    const scale = 3;
    canvas.width = width * scale;
    canvas.height = 28 * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.scale(scale, scale);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(1, 1, width - 2, 26, 5);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, width / 2, 14);

    const url = canvas.toDataURL("image/png");
    badgeCache[key] = { url, width, height: 28 };
    return badgeCache[key];
  } catch (err) {
    return null;
  }
}

async function loadImageDataUrl(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      console.warn(`Unable to load reference page: ${path}`);
      return null;
    }
    const blob = await response.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    console.warn(`Error loading image from ${path}:`, err);
    return null;
  }
}

export async function exportDrugToGenePDF(reportData) {
  const {
    reportId = "TCT-PGX-2026-001",
    patientId = "Aarav Mehta (MRN: PGX-2026-001)",
    patientAge = "58 years",
    patientGender = "Male",
    patientDob = "1968-04-12",
    patientHeight = "168 cm",
    patientWeight = "72 kg",
    reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
    centerName = "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName = "Dr. Harsha Vardhan",
    centerLogo = "/tectum-logo.png",
    concomitantMeds = [],
    profile = {},
    statusAssessment = "PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
    mechanismFinding = "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications.",
    clinicalRecommendation = "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required.",
    caseStatus = "Draft",
    signoffInfo = null,
  } = reportData;

  const stripEmoji = (str) =>
    String(str || "")
      .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
      .replace(/[🔴🟠🟢]/g, "")
      .trim();

  const hasActionableMed = (concomitantMeds || []).some(
    (m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD"))
  );

  const effectiveStatusAssessment = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "PGx Assessment: GREEN – PROCEED AT STANDARD DOSE"
    : stripEmoji(statusAssessment);

  const effectiveMechanism = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications."
    : mechanismFinding;

  const effectiveRecommendation = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required."
    : clinicalRecommendation;

  const effectiveDrug = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? ((concomitantMeds[0]?.name) || "Prescribed Regimen")
    : (profile.drug || "Prescription Intake");

  const effectiveGene = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "No established actionable association"
    : (profile.gene || "No established actionable association");

  const effectiveVariant = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "None detected / Reference standard"
    : (profile.variant || "None detected / Reference");

  const effectiveAllele = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "*1 (Wild Type)"
    : (profile.allele || "*1 (Wild Type)");

  const effectiveGenotype = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "*1/*1 (Normal)"
    : (profile.genotype || "*1/*1 (Normal)");

  const effectivePhenotype = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "Normal Metabolizer"
    : (profile.phenotype || "Normal Metabolizer");

  const effectiveActivity = (!hasActionableMed && (concomitantMeds || []).length > 0)
    ? "Normal"
    : (profile.activity || "Normal");

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const pName = (patientId || "Aarav Mehta").split("(")[0].trim() || "Aarav Mehta";
  const cleanDoc = (clinicianName || "").replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Dr. Harsha Vardhan";

  try {
    const referencePages = await Promise.all([
      loadImageDataUrl("/report-reference-page-1.jpg"),
      loadImageDataUrl("/report-reference-page-2.jpg"),
    ]);

    if (referencePages[0]) {
      doc.addImage(referencePages[0], "JPEG", 0, 0, pageWidth, pageHeight);
      doc.addPage();
    }
    if (referencePages[1]) {
      doc.addImage(referencePages[1], "JPEG", 0, 0, pageWidth, pageHeight);
      doc.addPage();
    }
  } catch (e) {
    console.warn("Reference pages could not be embedded:", e);
  }

  if (doc.internal.getNumberOfPages() < 3) {
    while (doc.internal.getNumberOfPages() < 3) {
      doc.addPage();
    }
  }

  doc.setPage(3);

  let headerY = 12;

  try {
    const logoUrl = centerLogo || "/tectum-logo.png";
    const logoDataUrl = logoUrl.startsWith("data:") ? logoUrl : await loadImageDataUrl(logoUrl);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
    }
  } catch (e) {
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(6, 78, 59);
  doc.text(centerName.toUpperCase(), margin + 16, headerY + 3.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Clinical Pharmacogenomics Laboratory • Molecular Diagnostics Division", margin + 16, headerY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Reporting Attending Clinician: ${docDisplay}`, margin + 16, headerY + 12);

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 52, headerY - 1, 52, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 83, 45);
  doc.text("ACCREDITED CLINICAL LAB", pageWidth - margin - 49, headerY + 6);

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 15, pageWidth - margin, headerY + 15);

  const docTitleY = headerY + 23;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", margin, docTitleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pharmacogenomic Evaluation", margin, docTitleY + 5.5);

  const patientText = `PATIENT: ${pName.toUpperCase()}`;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  const pTextWidth = doc.getTextWidth(patientText);
  const pillW = Math.max(54, pTextWidth + 8);
  const pillX = pageWidth - margin - pillW;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, docTitleY - 5, pillW, 13, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.text(patientText, pillX + 4, docTitleY + 3);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, docTitleY + 9, pageWidth - margin, docTitleY + 9);

  const disclaimerRows = [
    [
      {
        content: REPORT_DISCLAIMER.title.toUpperCase(),
        styles: {
          fontStyle: "bold",
          fontSize: 12,
          textColor: [6, 78, 59],
          fillColor: [240, 253, 244],
          cellPadding: { top: 3.5, bottom: 2, left: 3.5, right: 3.5 },
        },
      },
    ],
  ];

  REPORT_DISCLAIMER.sections.forEach((sec) => {
    disclaimerRows.push([
      {
        content: sec.heading.toUpperCase(),
        styles: {
          fontStyle: "bold",
          fontSize: 10,
          textColor: [15, 23, 42],
          fillColor: [240, 253, 244],
          cellPadding: { top: 2.5, bottom: 1, left: 3.5, right: 3.5 },
        },
      },
    ]);

    const bodyParagraphs = [sec.body, ...(sec.paragraphs || [])].filter(Boolean).join("\n");
    disclaimerRows.push([
      {
        content: bodyParagraphs,
        styles: {
          fontSize: 8.5,
          textColor: [51, 65, 85],
          fillColor: [240, 253, 244],
          cellPadding: { top: 1, bottom: 2.5, left: 3.5, right: 3.5 },
        },
      },
    ]);
  });

  autoTable(doc, {
    startY: docTitleY + 12,
    theme: "plain",
    body: disclaimerRows,
    styles: {
      lineColor: [167, 243, 208],
      lineWidth: 0.2,
    },
    margin: { left: margin, right: margin },
  });

  doc.addPage();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("1. Demographic Information & Patient Profile", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Individual patient baseline data and genomic profile metrics.", margin, 26);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, 14, pillW, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(patientText, pillX + 4, 21.5);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, 29, pageWidth - margin, 29);

  const isApproved = caseStatus === "Approved";
  autoTable(doc, {
    startY: 34,
    theme: "plain",
    head: [[{
      content: "1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS",
      colSpan: 3,
      styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 11.5, cellPadding: 3.2 }
    }]],
    body: [
      [
        { content: `PATIENT / CLINIC NAME\n${pName}`, styles: { fillColor: [248, 250, 252] } },
        { content: `AGE\n${String(patientAge).includes("year") ? patientAge : `${patientAge} years`}`, styles: { fillColor: [248, 250, 252] } },
        { content: `GENDER\n${patientGender}`, styles: { fillColor: [248, 250, 252] } }
      ],
      [
        { content: `HEIGHT\n${String(patientHeight).includes("cm") ? patientHeight : `${patientHeight} cm`}`, styles: { fillColor: [248, 250, 252] } },
        { content: `WEIGHT\n${String(patientWeight).includes("kg") ? patientWeight : `${patientWeight} kg`}`, styles: { fillColor: [248, 250, 252] } },
        { content: `DATE OF BIRTH\n${patientDob}`, styles: { fillColor: [248, 250, 252] } }
      ],
      [
        { content: `PRIMARY MEDICINE UNDER EVALUATION\n${effectiveDrug} (${effectiveGene})`, styles: { fillColor: [248, 250, 252] } },
        { content: `REPORT ID & VERSION\n${reportId} (${isApproved ? "v1.0 Signed" : "v1.0 Draft"})`, styles: { fillColor: [248, 250, 252] } },
        { content: `REPORT DATE\n${reportDate}`, styles: { fillColor: [248, 250, 252] } }
      ]
    ],
    styles: { fontSize: 9.0, cellPadding: 3.0, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.34 },
      1: { cellWidth: contentWidth * 0.33 },
      2: { cellWidth: contentWidth * 0.33 }
    },
    margin: { left: margin, right: margin }
  });

  const demoBottomY = doc.lastAutoTable.finalY + 6;
  const isRed = effectiveStatusAssessment.includes("RED");
  const isOrange = effectiveStatusAssessment.includes("ORANGE");

  autoTable(doc, {
    startY: demoBottomY,
    margin: { left: margin, right: margin },
    theme: "plain",
    body: [
      [
        {
          content: `${effectiveDrug}\nEVALUATED TARGET MEDICATION`,
          styles: { fontStyle: "bold", fontSize: 9.5, textColor: [37, 99, 235], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${effectiveGene} ${effectiveGenotype}\nIDENTIFIED DIPLOTYPE`,
          styles: { fontStyle: "bold", fontSize: 9.5, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${effectivePhenotype}\nMETABOLIZER PHENOTYPE`,
          styles: { fontStyle: "bold", fontSize: 9, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED"}\nCLINICAL ACTION`,
          styles: {
            fontStyle: "bold",
            fontSize: 9,
            textColor: isRed ? [220, 38, 38] : isOrange ? [234, 88, 12] : [22, 163, 74],
            fillColor: isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : [240, 253, 244],
            cellPadding: 3.5,
            lineColor: isRed ? [254, 202, 202] : isOrange ? [254, 215, 170] : [187, 247, 208],
            lineWidth: 0.3
          }
        },
      ]
    ],
    columnStyles: {
      0: { cellWidth: contentWidth * 0.25 },
      1: { cellWidth: contentWidth * 0.25 },
      2: { cellWidth: contentWidth * 0.25 },
      3: { cellWidth: contentWidth * 0.25 }
    }
  });

  const cardsBottomY = doc.lastAutoTable.finalY + 6;

  const keyBannerDataUrl = generateRecommendationKeyCanvasDataUrl();
  if (keyBannerDataUrl) {
    doc.addImage(keyBannerDataUrl, "PNG", margin, cardsBottomY, contentWidth, 12);
  }

  doc.addPage();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("2. Prescription Screening & Clinical Evaluations", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Precision medication screening, star-allele findings, and actionable prescribing guidance.", margin, 26);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, 14, pillW, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(patientText, pillX + 4, 21.5);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, 29, pageWidth - margin, 29);

  let cursorY = 35;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const narrative1 =
    "The Tectum PGx Intelligence Engine screens prescribed medications against established pharmacogenomic drug–gene associations to identify medicines requiring genetic assessment.";
  const splitNarrative1 = doc.splitTextToSize(narrative1, contentWidth);
  doc.text(splitNarrative1, margin, cursorY);
  cursorY += splitNarrative1.length * 3.8 + 4;

  const screeningBody = (concomitantMeds || []).map((med) => [
    med.name,
    med.gene,
    med.assessment,
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Prescribed Medication", "Associated Gene", "PGx Clinical Assessment"]],
    body: screeningBody,
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 2.8,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 8.5,
      cellPadding: 3.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      overflow: "linebreak",
    },
    columnStyles: {
      0: { cellWidth: 62, fontStyle: "bold" },
      1: { cellWidth: 62 },
      2: { cellWidth: 62, halign: "center" },
    },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === 2) {
        const rawVal = String(data.cell.raw || "");
        const badge = getRecommendationBadgeDataUrl(rawVal);
        if (badge) {
          const ratio = badge.width / badge.height;
          const bH = 6.8;
          const bW = Math.min(bH * ratio, data.cell.width - 4);
          const bX = data.cell.x + (data.cell.width - bW) / 2;
          const bY = data.cell.y + (data.cell.height - bH) / 2;
          doc.addImage(badge.url, "PNG", bX, bY, bW, bH);
        }
      }
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 2) {
        data.cell.text = [];
      }
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  if (cursorY + 68 > pageHeight - 20) {
    doc.addPage();
    cursorY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text("3. GENETIC VARIANT & STAR-ALLELE PROFILE", margin, cursorY);
  cursorY += 5;

  const variantBody = [
    ["Evaluated Medication", effectiveDrug],
    ["Target Pharmacogene", effectiveGene],
    ["Relevant Variant Marker", effectiveVariant],
    ["Detected Star-Allele", effectiveAllele],
    ["Genotype / Diplotype", effectiveGenotype],
    ["Metabolizer Phenotype", effectivePhenotype],
    ["Predicted Enzyme Activity", effectiveActivity],
    ["Testing Laboratory & Assay Method", `${profile.labName || "Vijaya Diagnostics Molecular Laboratory"} (${profile.labMethod || "Targeted Genotyping Real-Time PCR"})`],
    ["Sample Accession ID & Result Date", `${profile.sampleId || "DNA-2026-PGX-0101"} (Date: ${profile.resultDate || reportDate})`],
  ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Clinical Genomic Parameter", "Laboratory Assessment Finding"]],
    body: variantBody,
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 8.5,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      overflow: "linebreak",
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 65 },
      1: { cellWidth: 121 },
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  const splitMech = doc.splitTextToSize(effectiveMechanism, contentWidth);
  const splitRec = doc.splitTextToSize(effectiveRecommendation, contentWidth - 12);
  const recBoxHeight = splitRec.length * 3.8 + 10;
  const section4TotalHeight = 6 + 9 + (splitMech.length * 3.8 + 4) + recBoxHeight;

  if (cursorY + section4TotalHeight > pageHeight - 20) {
    doc.addPage();
    cursorY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text("4. CLINICAL DECISION & PRESCRIBING GUIDANCE", margin, cursorY);
  cursorY += 5;

  const assessColor = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];
  doc.setFillColor(...assessColor);
  doc.circle(margin + 2.5, cursorY + 3.2, 2.0, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...assessColor);
  const cleanAction = isRed
    ? "RED – CONSIDER ALTERNATIVE"
    : isOrange
    ? "ORANGE – ADJUST DOSAGE"
    : "GREEN – PROCEED AT STANDARD DOSE";
  doc.text(`PGx Assessment: ${cleanAction}`, margin + 7, cursorY + 4);
  cursorY += 9;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(splitMech, margin, cursorY);
  cursorY += splitMech.length * 3.8 + 4;

  if (cursorY + recBoxHeight > pageHeight - 20) {
    doc.addPage();
    cursorY = 20;
  }

  const calloutBg = isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : [240, 253, 244];
  const calloutLine = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];

  doc.setFillColor(...calloutBg);
  doc.roundedRect(margin, cursorY, contentWidth, recBoxHeight, 1.5, 1.5, "F");
  doc.setFillColor(...calloutLine);
  doc.rect(margin, cursorY, 2.5, recBoxHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...calloutLine);
  doc.text("Clinical Recommendation:", margin + 6, cursorY + 5);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 41, 59);
  doc.text(splitRec, margin + 6, cursorY + 9.5);
  cursorY += recBoxHeight + 6;

  if (signoffInfo) {
    if (cursorY + 26 > pageHeight - 20) {
      doc.addPage();
      cursorY = 20;
    }

    doc.setFillColor(240, 253, 244);
    doc.roundedRect(margin, cursorY, contentWidth, 18, 1.5, 1.5, "F");
    doc.setDrawColor(134, 239, 172);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, contentWidth, 18, 1.5, 1.5, "D");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(22, 101, 52);
    doc.text("Prescriber Sign-off & Digital Signature Certificate", margin + 5, cursorY + 5.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(21, 128, 61);
    doc.text(`Approved by: ${signoffInfo.approverName} | Registration: ${signoffInfo.licenseNumber}`, margin + 5, cursorY + 10.5);
    doc.text(`Date & Time: ${signoffInfo.timestamp} | Seal: ${signoffInfo.verificationHash}`, margin + 5, cursorY + 15);
    cursorY += 24;
  }

  const noticeBodyText =
    "Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.";
  const splitNotice = doc.splitTextToSize(noticeBodyText, contentWidth - 12);
  const noticeHeight = splitNotice.length * 3.4 + 8;

  if (cursorY + noticeHeight > pageHeight - 18) {
    doc.addPage();
    cursorY = 20;
  }

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, cursorY, contentWidth, noticeHeight, 1.5, 1.5, "F");
  doc.setFillColor(47, 84, 150);
  doc.rect(margin, cursorY, 2.5, noticeHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(47, 84, 150);
  doc.text("Important Notice:", margin + 5, cursorY + 4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(splitNotice, margin + 5, cursorY + 7.5);

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    if (i <= 2) continue;
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    const isDraft = caseStatus !== "Approved";
    doc.text(
      `Pharmacogenomic CDS Report • ${reportId}${isDraft ? " [DRAFT - UNVERIFIED]" : " [VERIFIED & SIGNED]"} • Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: "center" }
    );
  }

  const safeId = (reportId || "PGX-CDS").replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`Drug_Gene_CDS_Report_${safeId}.pdf`);
}
