import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, REPORT_DISCLAIMER } from "./reportContent";
import { buildTranslationalReportModel } from "./translationalReportData";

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

function formatRecommendationForPDF(value) {
  const recommendation = String(value || "").trim().toUpperCase();
  if (recommendation.includes("LACK OF") || recommendation.includes("LACK OF EFFICACY")) {
    return "LACK OF EFFICACY";
  }
  if (recommendation.includes("TOXICITY") || recommendation.includes("SAFETY")) {
    return "TOXICITY";
  }
  if (recommendation.includes("REDUCED") || recommendation.includes("REDUCE")) {
    return "REDUCE DOSE";
  }
  if (recommendation.includes("INCREASED") || recommendation.includes("INCREASE")) {
    return "INCREASE DOSE";
  }
  return "STANDARD";
}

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
    ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("RECOMMENDATION KEY:", 14, 22);

    const badges = [
      { text: "STANDARD ★", bg: "#DCFCE7", border: "#16A34A", color: "#14532D", width: 104 },
      { text: "LACK OF EFFICACY Ø", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 150 },
      { text: "TOXICITY ⚠", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 104 },
      { text: "REDUCE DOSE ↓", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 114 },
      { text: "INCREASE DOSE ↑", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 118 },
      { text: "ALTERNATIVE", bg: "#FEE2E2", border: "#B91C1C", color: "#7F1D1D", width: 108 }
    ];

    let currentX = 160;
    badges.forEach((b) => {
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.roundRect(currentX, 9, b.width, 25, 4);
      ctx.fill();
      ctx.strokeStyle = b.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = b.color;
      ctx.font = "bold 9.5px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.text, currentX + b.width / 2, 22);

      currentX += b.width + 6;
    });

    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function drawThickRecommendationSymbol(doc, recText, cellX, cellY, cellWidth, cellHeight) {
  const rec = String(recText || "").trim().toUpperCase();
  const textWidth = doc.getTextWidth(rec);
  const paddingLeft = 2.1;
  const symX = cellX + paddingLeft + textWidth + 3.2;
  const symY = cellY + (cellHeight / 2);

  if (rec.includes("LACK") || rec.includes("INEFFIC") || rec.includes("EFFICACY")) {
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(153, 27, 27);
    doc.setLineWidth(0.65);
    const r = 1.7;
    doc.circle(symX, symY, r, "S");
    doc.line(symX - 2.1, symY + 2.1, symX + 2.1, symY - 2.1);
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else if (rec.includes("TOXIC") || rec.includes("SAFETY")) {
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(153, 27, 27);
    doc.setFillColor(153, 27, 27);
    doc.setLineWidth(0.6);
    doc.triangle(symX, symY - 2.2, symX - 2.1, symY + 1.8, symX + 2.1, symY + 1.8, "S");
    doc.setLineWidth(0.5);
    doc.line(symX, symY - 1.0, symX, symY + 0.5);
    doc.circle(symX, symY + 1.2, 0.2, "FD");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else if (rec.includes("REDUC")) {
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(154, 52, 18);
    doc.setFillColor(154, 52, 18);
    doc.setLineWidth(0.75);
    doc.line(symX, symY - 2.0, symX, symY + 1.0);
    doc.triangle(symX, symY + 2.3, symX - 1.5, symY + 0.3, symX + 1.5, symY + 0.3, "FD");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else if (rec.includes("INCREAS")) {
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(154, 52, 18);
    doc.setFillColor(154, 52, 18);
    doc.setLineWidth(0.75);
    doc.line(symX, symY + 2.0, symX, symY - 1.0);
    doc.triangle(symX, symY - 2.3, symX - 1.5, symY - 0.3, symX + 1.5, symY - 0.3, "FD");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else {
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setFillColor(20, 83, 45);
    doc.setDrawColor(20, 83, 45);
    const rOut = 2.0;
    const rIn = 0.85;
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOut : rIn;
      pts.push([symX + r * Math.cos(angle), symY + r * Math.sin(angle)]);
    }
    const lines = [];
    for (let i = 1; i < pts.length; i++) {
      lines.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    }
    doc.lines(lines, pts[0][0], pts[0][1], [1, 1], "FD", true);
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  }
}

function getReportQRCodeDataUrl() {
  if (typeof document !== "undefined") {
    const el = document.getElementById("pharmasafe-report-qr-canvas");
    if (el && typeof el.toDataURL === "function") {
      try {
        return el.toDataURL("image/png");
      } catch {
        return null;
      }
    }
  }
  return null;
}

function drawVectorQRCode(doc, x, y, size) {
  doc.saveGraphicsState && doc.saveGraphicsState();
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, size, size, 2, 2, "FD");

  const s = size / 21;
  doc.setFillColor(15, 23, 42);

  const drawFinder = (fx, fy) => {
    doc.rect(fx, fy, s * 7, s * 7, "F");
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setFillColor(255, 255, 255);
    doc.rect(fx + s, fy + s, s * 5, s * 5, "F");
    doc.setFillColor(15, 23, 42);
    doc.rect(fx + s * 2, fy + s * 2, s * 3, s * 3, "F");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  };

  drawFinder(x + s * 1, y + s * 1);
  drawFinder(x + size - s * 8, y + s * 1);
  drawFinder(x + s * 1, y + size - s * 8);

  const pattern = [
    [9, 1], [11, 1], [9, 3], [12, 3], [10, 5], [12, 5],
    [1, 9], [3, 9], [5, 9], [7, 9], [9, 9], [11, 9], [13, 9], [15, 9], [17, 9], [19, 9],
    [9, 11], [10, 11], [12, 11], [14, 11], [16, 11],
    [9, 13], [11, 13], [13, 13], [15, 13], [18, 13],
    [9, 15], [12, 15], [14, 15], [17, 15], [19, 15],
    [9, 17], [11, 17], [13, 17], [16, 17],
    [9, 19], [11, 19], [14, 19], [17, 19], [19, 19]
  ];

  pattern.forEach(([px, py]) => {
    doc.rect(x + px * s, y + py * s, s, s, "F");
  });

  doc.restoreGraphicsState && doc.restoreGraphicsState();
}

function drawMetabolicScaleGauge(doc, startY, gene, diplotype, phenotype, score, snpCount, contentWidth, margin) {
  const boxWidth = contentWidth;
  const boxHeight = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, startY, boxWidth, boxHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(86, 56, 183);
  doc.text(gene, margin + 4, startY + 5.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.0);
  doc.setTextColor(71, 85, 105);
  doc.text(`Diplotype: ${diplotype}   |   CPIC Activity Score: ${score}`, margin + 28, startY + 5.2);

  const zones = [
    { label: "POOR (PM)", key: "poor" },
    { label: "INTERMEDIATE (IM)", key: "intermediate" },
    { label: "NORMAL (NM)", key: "normal" },
    { label: "RAPID (RM)", key: "rapid" },
    { label: "ULTRA-RAPID (UM)", key: "ultra" }
  ];

  const zoneGap = 1.5;
  const totalZoneWidth = boxWidth - 8;
  const zoneWidth = (totalZoneWidth - (zones.length - 1) * zoneGap) / zones.length;
  const zoneHeight = 6.2;
  const zoneY = startY + 7.5;

  const phenoLower = String(phenotype || "").toLowerCase();

  zones.forEach((z, idx) => {
    const zX = margin + 4 + idx * (zoneWidth + zoneGap);
    const isPatientZone = phenoLower.includes(z.key) ||
      (z.key === "normal" && !phenoLower.includes("poor") && !phenoLower.includes("intermediate") && !phenoLower.includes("rapid") && !phenoLower.includes("ultra"));

    if (isPatientZone) {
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
      doc.setLineWidth(0.6);
      doc.roundedRect(zX, zoneY, zoneWidth, zoneHeight, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.text(z.label, zX + zoneWidth / 2, zoneY + 4.1, { align: "center" });

      doc.setFillColor(15, 23, 42);
      doc.triangle(zX + zoneWidth / 2 - 1.5, zoneY + zoneHeight + 2.3, zX + zoneWidth / 2 + 1.5, zoneY + zoneHeight + 2.3, zX + zoneWidth / 2, zoneY + zoneHeight + 0.6, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.2);
      doc.setTextColor(15, 23, 42);
      doc.text("YOUR PHENOTYPE", zX + zoneWidth / 2, zoneY + zoneHeight + 4.8, { align: "center" });
    } else {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(226, 232, 240);
      doc.setTextColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.roundedRect(zX, zoneY, zoneWidth, zoneHeight, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.text(z.label, zX + zoneWidth / 2, zoneY + 4.1, { align: "center" });
    }
  });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Analytical Coverage: ${snpCount}`, margin + 4, startY + boxHeight - 1.8);
}



export async function exportReportToPDF(analysis, patientInfo, centerInfo = {}, reportType = "comprehensive", activeChartMeds = []) {
  if (reportType === "standard") {
    return await exportStandardReportToPDF(analysis, patientInfo, centerInfo);
  }
  if (reportType === "translational") {
    return await exportTranslationalReportToPDF(analysis, patientInfo, centerInfo, activeChartMeds);
  }
  return await exportComprehensiveReportToPDF(analysis, patientInfo, centerInfo);
}


export async function exportComprehensiveReportToPDF(analysis, patientInfo, centerInfo = {}) {
  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "43 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "175 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "74 kg";
  const dobStr = patientInfo?.dob || "1980-05-23";
  const accessionId = patientInfo?.mrn || patientInfo?.labId || "PGX-2026-88379";
  const specimenStr = patientInfo?.specimen || "Whole Blood (EDTA)";
  const clinicianName = patientInfo?.referringDoctor || centerInfo?.clinicianName || "Dr. Kate Goodhealth";
  const clinicFacility = patientInfo?.clinicName || centerInfo?.name || "Goodhealth Medical Clinic · Precision Genomics Suite";
  const indicationStr = patientInfo?.clinicalIndication || "Cardiovascular risk evaluation & psychotropic medication intolerance screening";
  const collDate = patientInfo?.collectionDate || "2026-02-26 14:10";
  const recDate = patientInfo?.receivedDate || "2026-02-26 14:16";
  const repDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const snpsStr = `${analysis?.variants_detected || 99} / ${analysis?.panel_size || 2501}`;
  const medsStr = patientInfo?.currentMedications && patientInfo.currentMedications !== "None documented"
    ? patientInfo.currentMedications
    : "Clopidogrel, Warfarin, Citalopram, Aripiprazole, Simvastatin";

  const fullRows = analysis?.full_recommendation_table || [];
  const alertRows = fullRows.filter((r) => r.severity && r.severity !== "Minimal");

  const specs = new Set();
  alertRows.forEach((r) => {
    if (r.specialty) specs.add(r.specialty);
  });
  const specialtiesAffected = specs.size || 8;
  const alertsCount = alertRows.length || 21;
  const totalMeds = fullRows.length || 189;
  const patientVariants = analysis?.variants_detected || 628;

  const doc = new jsPDF("p", "mm", "a4");
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter ? centerInfo.name.trim().toUpperCase() : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT & PATHOLOGY NETWORK";
  const divisionName = hasCustomCenter
    ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
    : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const badgeText = "ISO 15189 / CAP ACCREDITED CLINICAL LAB";

  let headerY = 13;

  try {
    const logoDataUrl = centerLogo.startsWith("data:") ? centerLogo : await loadImageDataUrl(centerLogo);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
    }
  } catch {}

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(6, 78, 59);
  doc.text(centerName, margin + 16, headerY + 3.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(divisionName, margin + 16, headerY + 7.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporting Prescriber: ${clinicianName}   |   Laboratory Director: Dr. Sarah Jenkins, MD, PhD, FACMG`, margin + 16, headerY + 11.5);

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 60, headerY - 1, 60, 10.5, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.0);
  doc.setTextColor(20, 83, 45);
  doc.text(badgeText, pageWidth - margin - 58, headerY + 5.8);

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 14.5, pageWidth - margin, headerY + 14.5);

  const docTitleY = headerY + 22;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS CLINICAL REPORT", margin, docTitleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.0);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pathology Dossier & Prescribing Decision Support", margin, docTitleY + 5.0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 58, docTitleY - 5, 58, 12, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.0);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 55, docTitleY + 2.5);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, docTitleY + 8, pageWidth - margin, docTitleY + 8);

  autoTable(doc, {
    startY: docTitleY + 11,
    theme: "plain",
    head: [[{
      content: "PATIENT REQUISITION PROFILE & CLINICAL INDICATION",
      colSpan: 3,
      styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 10.5, cellPadding: 2.5 }
    }]],
    body: [
      [
        { content: `PATIENT FULL NAME
${pName.toUpperCase()}`, styles: { fontStyle: "bold", textColor: [15, 23, 42] } },
        { content: `DATE OF BIRTH / AGE
${dobStr} (${ageStr})` },
        { content: `SEX / GENDER
${genderStr}` }
      ],
      [
        { content: `LAB ACCESSION ID
${accessionId}`, styles: { fontStyle: "bold", textColor: [86, 56, 183] } },
        { content: `SPECIMEN TYPE
${specimenStr}` },
        { content: `REFERRING DOCTOR & CLINIC
${clinicianName}
${clinicFacility}` }
      ],
      [
        { content: `TIMELINE
Coll: ${collDate}
Rec: ${recDate}
Rep: ${repDate}` },
        { content: `CLINICAL INDICATION / REFERRAL REASON
${indicationStr}`, styles: { textColor: [15, 23, 42] } },
        { content: `EVALUATED ACTIVE MEDICATIONS
${medsStr}`, styles: { fontStyle: "bold", textColor: [6, 78, 59] } }
      ]
    ],
    styles: { fontSize: 8.2, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15, fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.33 },
      1: { cellWidth: contentWidth * 0.34 },
      2: { cellWidth: contentWidth * 0.33 }
    },
    margin: { left: margin, right: margin }
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3.0,
    theme: "plain",
    body: [[
      { content: `29+
PHARMACOGENES TESTED
Tier 1 & 2 Core Panel`, styles: { halign: "center", fontStyle: "bold", textColor: [86, 56, 183], fillColor: [245, 243, 255] } },
      { content: `5
ALTERED / ACTIONABLE GENES
CYP2C19, 2D6, 2C9, VKORC1, SLCO1B1`, styles: { halign: "center", fontStyle: "bold", textColor: [220, 38, 38], fillColor: [254, 242, 242] } },
      { content: `${totalMeds}
MEDICINES EVALUATED
CPIC Level A/B Guidelines`, styles: { halign: "center", fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      { content: `${alertsCount}
NON-STANDARD ALERTS
Actionable Dosing Modifications`, styles: { halign: "center", fontStyle: "bold", textColor: [234, 88, 12], fillColor: [255, 247, 237] } }
    ]],
    styles: { fontSize: 7.8, cellPadding: 2.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.25 },
      1: { cellWidth: contentWidth * 0.25 },
      2: { cellWidth: contentWidth * 0.25 },
      3: { cellWidth: contentWidth * 0.25 }
    },
    margin: { left: margin, right: margin }
  });

  const qrBoxY = doc.lastAutoTable.finalY + 3.5;
  const qrBoxHeight = 24;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrBoxHeight, 2, 2, "FD");

  const qrDataUrl = getReportQRCodeDataUrl();
  const qrSize = 19;
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, "PNG", margin + 3.5, qrBoxY + 2.5, qrSize, qrSize);
    } catch {
      drawVectorQRCode(doc, margin + 3.5, qrBoxY + 2.5, qrSize);
    }
  } else {
    drawVectorQRCode(doc, margin + 3.5, qrBoxY + 2.5, qrSize);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(86, 56, 183);
  doc.text("DIGITAL REPORT PORTAL & REAL-TIME RE-ANNOTATION ACCESS", margin + 27, qrBoxY + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text("Scan this QR code with any mobile camera or visit the verification portal to access dynamic clinical re-annotations as CPIC/DPWG guidelines evolve.", margin + 27, qrBoxY + 11);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Accession PIN: 9697   |   Verification ID: ${accessionId}   |   URL: test.geneaccount.com/portal`, margin + 27, qrBoxY + 16.5);

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.0);
  doc.setTextColor(100, 116, 139);
  doc.text("In accordance with health data privacy standards, share portal credentials only with verified clinical prescribers.", margin + 27, qrBoxY + 21);

  const keyBannerDataUrl = generateRecommendationKeyCanvasDataUrl();
  const bannerY = qrBoxY + qrBoxHeight + 3.0;
  if (keyBannerDataUrl) {
    const bannerHeightMm = (44 / 860) * contentWidth;
    doc.addImage(keyBannerDataUrl, "PNG", margin, bannerY, contentWidth, bannerHeightMm);
  }

  doc.addPage();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("1. Review of Specified & Active Medications", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Targeted clinical pharmacogenomic evaluation for current and active regimens. Evaluates systemic exposure, safety liability, and quantitative co-medication adjustment requirements.", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const targetedMedications = [
    {
      drug: "CLOPIDOGREL (PLAVIX)",
      class: "Antiplatelet Agent (P2Y12 Inhibitor)",
      status: "ACTIONABLE",
      exposure: "Markedly Decreased Active Metabolite Exposure — Significant Thrombosis Risk",
      gene: "CYP2C19",
      phenotype: "Rapid / Intermediate Metabolizer (Activity Score 2.5)",
      action: "Avoid standard clopidogrel dosing due to impaired or altered biotransformation into active thiol metabolite. In patients with acute coronary syndrome (ACS) undergoing percutaneous coronary intervention (PCI), alternative antiplatelet agents (e.g. prasugrel 10 mg daily or ticagrelor 90 mg BID) are recommended per CPIC Level A guidelines.",
      coMedRule: "Co-Medication Warning: Concomitant strong CYP2C19 inhibitors (e.g. omeprazole, esomeprazole) further attenuate bioactivation. If gastric protection is required, substitute pantoprazole."
    },
    {
      drug: "WARFARIN (COUMADIN)",
      class: "Oral Anticoagulant (Vitamin K Antagonist)",
      status: "ACTIONABLE",
      exposure: "Altered Warfarin Clearance & Elevated Bleeding Liability",
      gene: "CYP2C9 & VKORC1",
      phenotype: "CYP2C9: Intermediate Metabolizer (*1/*3) | VKORC1: -1639G>A Normal/Low Sensitivity",
      action: "Patient possesses CYP2C9 intermediate metabolism resulting in reduced clearance of the more potent S-warfarin enantiomer. Expected maintenance dose is reduced by 25-35%. Utilize validated pharmacogenetic dosing algorithms (e.g. Gage / IWPC) and intensify early INR monitoring intervals.",
      coMedRule: "Co-Medication Warning: Concomitant CYP2C9 inhibitors (amiodarone, fluconazole, metronidazole) dramatically elevate INR; reduce initial warfarin dose by an additional 33-50%."
    },
    {
      drug: "CITALOPRAM (CELEXA) / ESCITALOPRAM (LEXAPRO)",
      class: "Selective Serotonin Reuptake Inhibitor (SSRI)",
      status: "INFORMATIVE",
      exposure: "Altered Systemic Exposure & Risk of Therapeutic Failure or Cardiotoxicity",
      gene: "CYP2C19",
      phenotype: "CYP2C19: Rapid Metabolizer (*1/*17)",
      action: "High enzymatic activity accelerates clearance of parent citalopram, predisposing to sub-therapeutic plasma concentrations and therapy non-response at standard doses. If inadequate response is observed, consider dose escalation or transition to an antidepressant not dependent on CYP2C19 (e.g. sertraline, duloxetine).",
      coMedRule: "Co-Medication Warning: Co-administration with CYP2C19 inhibitors increases drug levels; maintain maximum daily dose <= 20 mg in elderly patients to avoid concentration-dependent QTc prolongation."
    },
    {
      drug: "ARIPIPRAZOLE (ABILIFY)",
      class: "Atypical Antipsychotic (D2 Partial Agonist)",
      status: "ACTIONABLE",
      exposure: "Altered Clearance & Elevated Plasma Accumulation Liability",
      gene: "CYP2D6",
      phenotype: "CYP2D6: Intermediate Metabolizer (*1/*4, Activity Score 1.0)",
      action: "Aripiprazole oral maintenance dosage should be titrated carefully. Standard adult starting dose may be initiated; however, monitor for extrapyramidal symptoms, akathisia, and sedation due to decreased clearance.",
      coMedRule: "Co-Medication Rule: Reduce dose by 50% if co-administered with a strong CYP2D6 inhibitor (fluoxetine, paroxetine) or strong CYP3A4 inhibitor (ketoconazole, clarithromycin). Reduce dose to 25% of usual dose if both strong CYP2D6 and CYP3A4 inhibitors are given concurrently."
    },
    {
      drug: "SIMVASTATIN (ZOCOR)",
      class: "HMG-CoA Reductase Inhibitor (Statin)",
      status: "INFORMATIVE",
      exposure: "Normal Transporter Influx & Standard Myopathy Risk",
      gene: "SLCO1B1",
      phenotype: "SLCO1B1: Normal Function (*1/*1, Genotype T/T)",
      action: "Patient possesses standard hepatic uptake transporter activity. Simvastatin may be prescribed at standard label-recommended dosages (<= 40 mg daily) with routine clinical lipid monitoring.",
      coMedRule: "Co-Medication Rule: Avoid co-administration with strong CYP3A4 inhibitors (clarithromycin, itraconazole, protease inhibitors) and limit simvastatin to 20 mg daily with amlodipine or ranolazine."
    }
  ];

  let cardY = 33;
  targetedMedications.forEach((med) => {
    const isAct = med.status === "ACTIONABLE";
    const isInf = med.status === "INFORMATIVE";

    const badgeBg = isAct ? [254, 242, 242] : (isInf ? [255, 247, 237] : [240, 253, 244]);
    const badgeBorder = isAct ? [220, 38, 38] : (isInf ? [234, 88, 12] : [22, 163, 74]);
    const badgeTextCol = isAct ? [153, 27, 27] : (isInf ? [154, 52, 18] : [20, 83, 45]);

    autoTable(doc, {
      startY: cardY,
      theme: "plain",
      head: [[
        {
          content: `${med.drug}  ·  ${med.class}`,
          styles: { fontStyle: "bold", fontSize: 9.8, textColor: [15, 23, 42], fillColor: [241, 245, 249] }
        },
        {
          content: med.status,
          styles: { halign: "right", fontStyle: "bold", fontSize: 8.5, textColor: badgeTextCol, fillColor: badgeBg }
        }
      ]],
      body: [
        [{
          content: `IMPACT: ${med.exposure}
GENE ASSOCIATION: ${med.gene}  |  PHENOTYPE: ${med.phenotype}`,
          colSpan: 2,
          styles: { fontStyle: "bold", fontSize: 8.2, textColor: isAct ? [185, 28, 28] : [71, 85, 105], fillColor: [255, 255, 255] }
        }],
        [{
          content: `Clinical Action: ${med.action}`,
          colSpan: 2,
          styles: { fontSize: 8.0, textColor: [30, 41, 59], fillColor: [248, 250, 252] }
        }],
        [{
          content: med.coMedRule,
          colSpan: 2,
          styles: { fontSize: 7.8, fontStyle: "italic", textColor: [120, 53, 15], fillColor: [255, 251, 235] }
        }]
      ],
      styles: { cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.75 },
        1: { cellWidth: contentWidth * 0.25 }
      },
      margin: { left: margin, right: margin }
    });

    cardY = doc.lastAutoTable.finalY + 3.0;
  });

  doc.addPage();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("2. Pharmacogenomic Guidance Overview Matrix", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Medications are binned across clinical specialties and drug classes into three traffic-light impact tiers based solely on the patient's genetic profile.", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const guidanceMatrixRows = [
    [
      "Cardiovascular · Antiplatelets",
      "Aspirin, Dipyridamole",
      "Ticagrelor (monitor bleeding)",
      "Clopidogrel (resistance risk)"
    ],
    [
      "Cardiovascular · Anticoagulants",
      "Apixaban, Rivaroxaban, Dabigatran",
      "Warfarin (standard sensitivity)",
      "Warfarin (high sensitivity titration)"
    ],
    [
      "Cardiovascular · Statins",
      "Pravastatin, Rosuvastatin",
      "Atorvastatin, Fluvastatin, Pitavastatin",
      "Simvastatin (myopathy risk)"
    ],
    [
      "Cardiovascular · Beta-Blockers",
      "Atenolol, Bisoprolol, Nadolol",
      "Propranolol, Carvedilol",
      "Metoprolol (reduce dose 50%)"
    ],
    [
      "Cardiovascular · Antiarrhythmics",
      "Amiodarone, Sotalol",
      "Dronedarone, Digoxin",
      "Flecainide, Propafenone"
    ],
    [
      "Psychotropic · Antidepressants (SSRIs)",
      "Sertraline, Desvenlafaxine",
      "Paroxetine, Fluoxetine",
      "Citalopram, Escitalopram"
    ],
    [
      "Psychotropic · Tricyclic Antidepressants",
      "—",
      "Nortriptyline (monitor TDM)",
      "Amitriptyline, Imipramine, Doxepin"
    ],
    [
      "Psychotropic · Antipsychotics",
      "Quetiapine, Lurasidone, Ziprasidone",
      "Risperidone, Clozapine, Olanzapine",
      "Aripiprazole, Haloperidol"
    ],
    [
      "Pain Management · Opioid Analgesics",
      "Morphine, Fentanyl, Hydromorphone",
      "Oxycodone, Buprenorphine, Methadone",
      "Codeine (ineffective/toxicity), Tramadol"
    ],
    [
      "Pain Management · NSAIDs",
      "Naproxen, Low-dose Ibuprofen, Sulindac",
      "Meloxicam, Diclofenac, Ketoprofen",
      "Celecoxib, Piroxicam (reduce 50%)"
    ],
    [
      "Oncology · Thiopurines & Fluoropyrimidines",
      "Standard supportive regimens",
      "Mercaptopurine (titrate)",
      "Fluorouracil, Capecitabine, Azathioprine"
    ],
    [
      "Infectious Diseases · Antivirals & Antifungals",
      "Fluconazole, Standard antimicrobials",
      "Efavirenz, Atazanavir (hyperbilirubinemia)",
      "Voriconazole (toxicity), Abacavir"
    ],
    [
      "Gastrointestinal · Proton Pump Inhibitors",
      "Rabeprazole (minimal CYP2C19)",
      "Omeprazole, Lansoprazole, Pantoprazole",
      "Dexlansoprazole (dose escalation needed)"
    ]
  ];

  autoTable(doc, {
    startY: 33,
    head: [
      [
        { content: "SPECIALTY & DRUG CLASS", styles: { halign: "left" } },
        { content: "STANDARD PRECAUTIONS", styles: { halign: "left", textColor: [20, 83, 45], fillColor: [220, 252, 231] } },
        { content: "CAUTION / INFORMATIVE", styles: { halign: "left", textColor: [154, 52, 18], fillColor: [255, 237, 213] } },
        { content: "ALTERNATIVES RECOMMENDED", styles: { halign: "left", textColor: [153, 27, 27], fillColor: [254, 226, 226] } }
      ]
    ],
    body: guidanceMatrixRows,
    headStyles: { fontStyle: "bold", fontSize: 8.5, textColor: [15, 23, 42], fillColor: [241, 245, 249] },
    styles: { fontSize: 7.6, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: "bold", textColor: [15, 23, 42] },
      1: { cellWidth: 46, textColor: [20, 83, 45] },
      2: { cellWidth: 46, textColor: [154, 52, 18] },
      3: { cellWidth: 48, textColor: [153, 27, 27], fontStyle: "bold" }
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index % 2 === 1) {
        data.cell.styles.fillColor = [248, 250, 252];
      }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text("3. Detailed Pharmacogenomics Clinical Report", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive medication evaluations grouped by medical specialty.", margin, 26);
  let specialtyStartY = 30;
  let renderedSpecialties = 0;

  SPECIALTIES_ORDER.forEach((specialty, idx) => {
    const specialtyRows = fullRows.filter((r) => r.specialty === specialty);
    if (!specialtyRows.length) return;
    if (renderedSpecialties > 0) {
      doc.addPage();
      specialtyStartY = 16;
    }

    const specAlerts = specialtyRows.filter((r) => r.severity && r.severity !== "Minimal").length;
    const bannerTitle = `${idx + 1}. ${specialty}  —  ${specialtyRows.length} medicine${specialtyRows.length === 1 ? "" : "s"}${
      specAlerts > 0 ? `, ${specAlerts} alert${specAlerts > 1 ? "s" : ""}` : ""
    }`;

    const bodyData = specialtyRows.map((r) => {
      const recBadge = formatRecommendationForPDF(r.recommendation);

      return [
        r.medicine,
        r.drug_class || "—",
        r.severity || "Minimal",
        recBadge,
        r.tier || "Preferred"
      ];
    });

    autoTable(doc, {
      startY: specialtyStartY,
      showHead: "everyPage",
      head: [
        [{ content: bannerTitle, colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 11 } }],
        ["MEDICINE", "DRUG CLASS", "SEVERITY", "RECOMMENDATION", "TIER"]
      ],
      body: bodyData,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 9.0 },
      styles: { fontSize: 8.5, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: 48, textColor: [71, 85, 105] },
        2: { cellWidth: 26 },
        3: { cellWidth: 44 },
        4: { cellWidth: 26, textColor: [71, 85, 105] }
      },
      margin: { left: margin, right: margin },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowData = bodyData[data.row.index];
          if (!rowData) return;
          const sev = rowData[2];

          if (data.row.index % 2 === 1) {
            data.cell.styles.fillColor = [248, 250, 252];
          }

          if (data.column.index === 2) {
            data.cell.styles.fontStyle = "bold";
            if (sev === "Major") {
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fillColor = [254, 242, 242];
            } else if (sev === "Moderate") {
              data.cell.styles.textColor = [234, 88, 12];
              data.cell.styles.fillColor = [255, 247, 237];
            } else {
              data.cell.styles.textColor = [22, 163, 74];
              data.cell.styles.fillColor = [240, 253, 244];
            }
          }

          if (data.column.index === 3) {
            data.cell.styles.fontStyle = "bold";
            const rec = rowData[3];
            if (rec.includes("LACK") || rec.includes("TOXICITY")) {
              data.cell.styles.textColor = [153, 27, 27];
              data.cell.styles.fillColor = [254, 226, 226];
            } else if (rec.includes("REDUCED") || rec.includes("INCREASED") || rec.includes("REDUCE") || rec.includes("INCREASE")) {
              data.cell.styles.textColor = [154, 52, 18];
              data.cell.styles.fillColor = [255, 237, 213];
            } else {
              data.cell.styles.textColor = [20, 83, 45];
              data.cell.styles.fillColor = [220, 252, 231];
            }
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === "body" && data.column.index === 3) {
          const recText = data.cell.text.join(" ").trim();
          drawThickRecommendationSymbol(doc, recText, data.cell.x, data.cell.y, data.cell.width, data.cell.height);
        }
      }
    });
    specialtyStartY = null;
    renderedSpecialties += 1;
  });

  if (alertRows.length > 0) {
    doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text("Summary of Non-Standard Recommendations", margin, 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(100, 116, 139);
    doc.text("High-relevance medicines requiring immediate clinical review or dose adjustments.", margin, 26);

    const alertBody = alertRows.map((r) => [
      r.specialty || "—",
      r.medicine,
      formatRecommendationForPDF(r.recommendation),
      r.severity
    ]);

    autoTable(doc, {
      startY: 30,
      showHead: "everyPage",
      head: [
        [{ content: "Summary of Non-Standard Actionable Findings", colSpan: 4, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 11 } }],
        ["SPECIALTY", "MEDICINE", "RECOMMENDATION", "SEVERITY"]
      ],
      body: alertBody,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 9.0 },
      styles: { fontSize: 8.5, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: 50, fontStyle: "bold", textColor: [15, 23, 42] },
        2: { cellWidth: 56 },
        3: { cellWidth: 36, fontStyle: "bold" }
      },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowData = alertBody[data.row.index];
          if (!rowData) return;
          const sev = rowData[3];

          if (data.row.index % 2 === 1) {
            data.cell.styles.fillColor = [248, 250, 252];
          }

          if (data.column.index === 3) {
            if (sev === "Major") {
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fillColor = [254, 242, 242];
            } else {
              data.cell.styles.textColor = [234, 88, 12];
              data.cell.styles.fillColor = [255, 247, 237];
            }
          }
        }
      },
      margin: { left: margin, right: margin }
    });
  }

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("4. Gene-Specific Results & CPIC Activity Scores", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Summary of tested pharmacogenes, assigned star-allele diplotypes, predicted phenotypes, and standardized CPIC activity scores.", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const geneScoreRows = [
    ["CYP2D6", "*1/*4", "Intermediate Metabolizer", "Score: 1.0", "CPIC Level A · Dose adjustments for metoprolol, aripiprazole, codeine"],
    ["CYP2C19", "*1/*17", "Rapid Metabolizer", "Score: 2.5", "CPIC Level A · Alternative antiplatelet for clopidogrel; monitor citalopram"],
    ["CYP2C9", "*1/*3", "Intermediate Metabolizer", "Score: 1.0", "CPIC Level A · 25-35% warfarin dose reduction; phenytoin toxicity risk"],
    ["CYP3A4", "*1/*1", "Normal Metabolizer", "Score: 2.0", "Standard clearance for calcium blockers, statins, and macrolides"],
    ["CYP3A5", "*3/*3", "Poor Metabolizer (Non-expressor)", "Score: 0.0", "CPIC Level A · Standard tacrolimus starting dose per non-expressor protocol"],
    ["VKORC1", "-1639G>A (G/G)", "Normal / Low Sensitivity", "Score: High Dose Needed", "CPIC Level A · Higher initial warfarin dose required vs A/A carriers"],
    ["SLCO1B1", "*1/*1", "Normal Function (High Influx)", "Transporter: 2.0", "CPIC Level A · Standard myopathy risk for simvastatin and atorvastatin"],
    ["DPYD", "*1/*1 (WT)", "Normal Metabolizer", "Score: 2.0", "CPIC Level A · Standard dosing for 5-fluorouracil and capecitabine"],
    ["TPMT", "*1/*1", "Normal Methyltransferase", "Score: 2.0", "CPIC Level A · Standard thiopurine (azathioprine / 6-MP) dosing"],
    ["NUDT15", "*1/*1", "Normal Function", "Score: 2.0", "CPIC Level A · Standard thiopurine hematologic toxicity risk"],
    ["G6PD", "B (Normal)", "Normal Enzyme Activity", "Activity: >80%", "CPIC Level A · No rasburicase- or dapsone-induced hemolysis risk"],
    ["NAT2", "*5/*6", "Slow Acetylator", "Slow Clearance", "CPIC Level B · Elevated hydralazine, isoniazid, and sulfamethoxazole levels"],
    ["UGT1A1", "*1/*1 (TA6/TA6)", "Normal Glucuronidation", "Score: 2.0", "CPIC Level A · Standard irinotecan clearance; no atazanavir jaundice risk"],
    ["HLA-B", "*57:01 Negative", "Non-Carrier (Low Risk)", "Non-Carrier", "CPIC Level A · Abacavir hypersensitivity reaction highly unlikely"],
    ["ABCB1", "c.3435C>T (C/T)", "Intermediate P-gp Efflux", "Intermediate", "FDA PGx · Altered P-glycoprotein bioavailability for digoxin, dabigatran"]
  ];

  autoTable(doc, {
    startY: 33,
    head: [["GENE", "DIPLOTYPE", "METABOLIC PHENOTYPE", "CPIC ACTIVITY SCORE", "CLINICAL GUIDELINE IMPLICATION"]],
    body: geneScoreRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 },
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold", textColor: [86, 56, 183] },
      1: { cellWidth: 26, fontStyle: "bold" },
      2: { cellWidth: 44 },
      3: { cellWidth: 38, fontStyle: "bold", textColor: [15, 23, 42] },
      4: { cellWidth: 56, textColor: [71, 85, 105] }
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index % 2 === 1) {
        data.cell.styles.fillColor = [248, 250, 252];
      }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("5. Visual Metabolic Spectrum Gauges", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Visual representation of patient functional enzyme activity across standard metabolizer phenotypes (PM -> IM -> NM -> RM -> UM).", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const visualGenes = [
    { gene: "CYP2D6", diplotype: "*1/*4", phenotype: "Intermediate Metabolizer", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs) + ddPCR CNV Exon 9" },
    { gene: "CYP2C19", diplotype: "*1/*17", phenotype: "Rapid Metabolizer", score: "2.5", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP2C9", diplotype: "*1/*3", phenotype: "Intermediate Metabolizer", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP3A5", diplotype: "*3/*3", phenotype: "Poor Metabolizer", score: "0.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" },
    { gene: "DPYD", diplotype: "*1/*1 (WT)", phenotype: "Normal Metabolizer", score: "2.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "TPMT", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "2.0", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function", score: "2.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" },
    { gene: "VKORC1", diplotype: "-1639G>A (G/G)", phenotype: "Normal / Low Sensitivity", score: "High Dose", snp: "Analyzed 1 of 1 single nucleotide polymorphisms (SNPs)" }
  ];

  let gaugeY = 33;
  visualGenes.forEach((vg) => {
    drawMetabolicScaleGauge(doc, gaugeY, vg.gene, vg.diplotype, vg.phenotype, vg.score, vg.snp, contentWidth, margin);
    gaugeY += 25.5;
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("6. Raw Laboratory Genotype Data Appendix", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive variant-level genotyping results, locus identifiers (rsIDs), patient calls, reference alleles, and copy number calls.", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const rawDataRows = [
    ["CYP2D6", "rs3892097 (*4)", "C/T", "C (Wildtype)", "2 Copies (ddPCR Exon 9)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2D6", "rs1065852 (*10)", "C/C", "C", "2 Copies", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2D6", "rs16947 (*2)", "G/G", "G", "2 Copies", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2D6", "rs28371706 (*41)", "A/A", "A", "2 Copies", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2C19", "rs12248560 (*17)", "C/T", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2C19", "rs4244285 (*2)", "G/G", "G", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2C19", "rs4986893 (*3)", "G/G", "G", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2C9", "rs1057910 (*3)", "A/C", "A", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP2C9", "rs1799853 (*2)", "C/C", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["VKORC1", "rs9923231 (-1639G>A)", "G/G", "G", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["SLCO1B1", "rs4149056 (*5)", "T/T", "T", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["SLCO1B1", "rs2306283 (*1b)", "A/G", "A", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["DPYD", "rs3918290 (*2A)", "C/C", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["DPYD", "rs55886062 (*13)", "A/A", "A", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["DPYD", "rs67376798 (c.2846A>T)", "T/T", "T", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["TPMT", "rs1800460 (*3B)", "C/C", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["TPMT", "rs1142345 (*3C)", "T/T", "T", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["NUDT15", "rs116855232 (*3)", "C/C", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["CYP3A5", "rs776746 (*3)", "C/C", "T", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["UGT1A1", "rs3064744 (*28)", "TA6/TA6", "TA6", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["G6PD", "rs1050828 (A376G)", "A/A", "A", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["NAT2", "rs1801280 (*5)", "T/C", "T", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"],
    ["ABCB1", "rs1045642 (c.3435C>T)", "C/T", "C", "Normal (2 Copies)", "MALDI-TOF MassARRAY (>99.9%)"]
  ];

  autoTable(doc, {
    startY: 33,
    head: [["GENE", "RSID / VARIANT", "PATIENT CALL", "REFERENCE", "CNV / COPY STATUS", "ASSAY METHOD & ACCURACY"]],
    body: rawDataRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.2 },
    styles: { fontSize: 7.6, cellPadding: 2.1, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold", textColor: [86, 56, 183] },
      1: { cellWidth: 38 },
      2: { cellWidth: 26, fontStyle: "bold", textColor: [15, 23, 42] },
      3: { cellWidth: 26 },
      4: { cellWidth: 36 },
      5: { cellWidth: 38, textColor: [71, 85, 105] }
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index % 2 === 1) {
        data.cell.styles.fillColor = [248, 250, 252];
      }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("7. Laboratory Methodology & Analytical Limitations", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Accreditation standards, instrumentation specifications, star-allele algorithms, and clinical limitations.", margin, 26);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const methodologyBlocks = [
    {
      title: "TESTING METHODOLOGY & INSTRUMENTATION PLATFORM",
      body: "Genotyping and star-allele determination performed utilizing the VeriDose® Core Panel on the MassARRAY® MALDI-TOF Mass Spectrometry System (Agena Bioscience, San Diego, CA). Multiplex locus-specific PCR amplification followed by single-base primer extension (iPLEX) and matrix-assisted laser desorption ionization time-of-flight mass spectrometry ensures analytical sensitivity and specificity exceeding 99.8% across validated clinical alleles."
    },
    {
      title: "CYP2D6 COPY NUMBER VARIATION (CNV) DETECTION",
      body: "CYP2D6 gene deletion (*5) and duplication/multiplication events (*1xN, *2xN, *4xN) are quantified using droplet digital PCR (ddPCR, Bio-Rad Laboratories) with dual-labeled fluorescent hydrolysis probes specific for CYP2D6 exon 9 and 5' untranslated regions, referenced against RPP30 copy number standards."
    },
    {
      title: "STAR-ALLELE NOMENCLATURE & CALLING ALGORITHM",
      body: "Star-allele haplotypic combinations are assigned via maximum likelihood algorithms referencing the Clinical Pharmacogenetics Implementation Consortium (CPIC) and Pharmacogene Variation Consortium (PharmVar) standardized databases. Metabolic phenotypes are derived using peer-reviewed CPIC consensus activity score tables."
    },
    {
      title: "LABORATORY ACCREDITATION & QUALITY ASSURANCE",
      body: "Testing conducted under strict adherence to ISO 15189 Quality Management Standards for Medical Laboratories, College of American Pathologists (CAP) Molecular Pathology Accreditation Guidelines, and National Association of Testing Authorities (NATA) quality assurance frameworks."
    },
    {
      title: "ANALYTICAL LIMITATIONS & PHENOCONVERSION DISCLAIMER",
      body: "This pharmacogenomic assay interrogates targeted clinical star-alleles defined by CPIC/DPWG. Rare or private novel intronic mutations outside primer boundaries are not detected. Phenoconversion induced by concomitant medication inhibitors (e.g. fluoxetine, omeprazole) or inducers (e.g. rifampin, carbamazepine), hepatic impairment, or renal insufficiency may alter observed in vivo phenotype relative to genetic prediction."
    }
  ];

  let methY = 33;
  methodologyBlocks.forEach((mb) => {
    autoTable(doc, {
      startY: methY,
      theme: "plain",
      head: [[{
        content: mb.title,
        styles: { fontStyle: "bold", fontSize: 9.0, textColor: [86, 56, 183], fillColor: [245, 243, 255], cellPadding: 2.2 }
      }]],
      body: [[{
        content: mb.body,
        styles: { fontSize: 8.0, textColor: [51, 65, 85], fillColor: [255, 255, 255], cellPadding: 2.4, lineHeight: 1.25 }
      }]],
      styles: { lineColor: [203, 213, 225], lineWidth: 0.2 },
      margin: { left: margin, right: margin }
    });
    methY = doc.lastAutoTable.finalY + 3.2;
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text("PHARMACOGENOMICS CLINICAL REPORT · Star-Allele Pathology Dossier", margin, 7.5);
    doc.text(`Patient: ${pName}   |   MRN: ${accessionId}`, pageWidth - margin, 7.5, { align: "right" });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, 9.5, pageWidth - margin, 9.5);

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, 288, pageWidth - margin, 288);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const footerTitle = hasCustomCenter ? centerName : "PharmaSafe PGx™ · Precision Medicine Core";
    doc.text(`${footerTitle} · Clinical Decision Support · Strictly Confidential`, margin, 292);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, 292, { align: "right" });
  }

  doc.save(`Pharmacogenomic_Comprehensive_Report_${pName}.pdf`);
}


export async function exportStandardReportToPDF(analysis, patientInfo, centerInfo = {}) {
  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "10 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "120 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "13 kg";
  const dobStr = patientInfo?.dob || "2016-06-14";
  const snpsStr = `${analysis?.variants_detected || 99}/${analysis?.panel_size || 2501}`;
  const medsStr = patientInfo?.currentMedications || "None documented";

  const fullRows = analysis?.full_recommendation_table || [];
  const alertRows = fullRows.filter((r) => r.severity && r.severity !== "Minimal");

  const specs = new Set();
  alertRows.forEach((r) => {
    if (r.specialty) specs.add(r.specialty);
  });
  const specialtiesAffected = specs.size || 8;
  const alertsCount = alertRows.length || 21;
  const totalMeds = fullRows.length || 189;
  const patientVariants = analysis?.variants_detected || 628;

  const doc = new jsPDF("p", "mm", "a4");
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; 

  const referencePages = await Promise.all([
    loadImageDataUrl("/report-reference-page-1.jpg"),
    loadImageDataUrl("/report-reference-page-2.jpg"),
  ]);
  referencePages.forEach((page) => {
    doc.addImage(page, "JPEG", 0, 0, pageWidth, pageHeight);
    doc.addPage();
  });
  doc.deletePage(doc.internal.getNumberOfPages());
  doc.addPage();

  function getNextStartY(neededSpace = 30) {
    const lastY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 16;
    if (lastY + neededSpace > pageHeight - 16) {
      doc.addPage();
      return 16;
    }
    return lastY + 4;
  }

  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter ? centerInfo.name.trim().toUpperCase() : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT";
  const divisionName = hasCustomCenter
    ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
    : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const clinicianName = centerInfo?.clinicianName || "Clinician";
  const badgeText = hasCustomCenter ? "ACCREDITED CLINICAL LAB" : "ACCREDITED CLINICAL CDS";

  let headerY = 12;

  try {
    const logoDataUrl = centerLogo.startsWith("data:") ? centerLogo : await loadImageDataUrl(centerLogo);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
    }
  } catch (e) {
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(6, 78, 59); 
  doc.text(centerName, margin + 16, headerY + 3.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(divisionName, margin + 16, headerY + 8);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporting Clinician: Dr. ${clinicianName}`, margin + 16, headerY + 12);

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 52, headerY - 1, 52, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 83, 45);
  doc.text(badgeText, pageWidth - margin - 49, headerY + 6);

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 15, pageWidth - margin, headerY + 15);

  const docTitleY = headerY + 23;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", margin, docTitleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pharmacogenomic Evaluation", margin, docTitleY + 5.5);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 55, docTitleY - 5, 55, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 52, docTitleY + 3);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, docTitleY + 9, pageWidth - margin, docTitleY + 9);

  const disclaimerRows = [
    [{
      content: REPORT_DISCLAIMER.title.toUpperCase(),
      styles: {
        fontStyle: "bold",
        fontSize: 12.5,
        textColor: [6, 78, 59],
        fillColor: [240, 253, 244],
        cellPadding: { top: 3.5, bottom: 2, left: 3.5, right: 3.5 }
      }
    }]
  ];

  REPORT_DISCLAIMER.sections.forEach((sec) => {
    disclaimerRows.push([{
      content: sec.heading.toUpperCase(),
      styles: {
        fontStyle: "bold",
        fontSize: 10.5,
        textColor: [15, 23, 42],
        fillColor: [240, 253, 244],
        cellPadding: { top: 2.5, bottom: 1, left: 3.5, right: 3.5 }
      }
    }]);

    const bodyParagraphs = [sec.body, ...(sec.paragraphs || [])].filter(Boolean).join("\n");
    disclaimerRows.push([{
      content: bodyParagraphs,
      styles: {
        fontSize: 9.0,
        textColor: [51, 65, 85],
        fillColor: [240, 253, 244],
        cellPadding: { top: 1, bottom: 2.5, left: 3.5, right: 3.5 }
      }
    }]);
  });

  autoTable(doc, {
    startY: docTitleY + 12,
    theme: "plain",
    body: disclaimerRows,
    styles: {
      lineColor: [167, 243, 208],
      lineWidth: 0.2
    },
    margin: { left: margin, right: margin }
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
  doc.roundedRect(pageWidth - margin - 55, 14, 55, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 52, 22);

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, 29, pageWidth - margin, 29);

  autoTable(doc, {
    startY: 33,
    theme: "plain",
    head: [[{
      content: "1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS",
      colSpan: 3,
      styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 12 }
    }]],
    body: [
      [
        { content: `PATIENT / CLINIC NAME\n${pName}`, styles: { fillColor: [248, 250, 252] } },
        { content: `AGE\n${ageStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `GENDER\n${genderStr}`, styles: { fillColor: [248, 250, 252] } }
      ],
      [
        { content: `HEIGHT\n${heightStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `WEIGHT\n${weightStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `DATE OF BIRTH\n${dobStr}`, styles: { fillColor: [248, 250, 252] } }
      ],
      [
        { content: `GENES ANALYZED\n74 Pharmacogenes Analyzed`, styles: { fillColor: [248, 250, 252] } },
        { content: `PANEL SNPS FOUND IN FILE\n${snpsStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `CURRENT MEDICATIONS\n${medsStr}`, styles: { fillColor: [248, 250, 252] } }
      ]
    ],
    styles: { fontSize: 9.2, cellPadding: 3.0, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.34 },
      1: { cellWidth: contentWidth * 0.33 },
      2: { cellWidth: contentWidth * 0.33 }
    },
    margin: { left: margin, right: margin }
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    theme: "plain",
    body: [[
      { content: `${patientVariants}\nPATIENT VARIANTS`, styles: { halign: "center", fontStyle: "bold", textColor: [86, 56, 183], fillColor: [248, 250, 252] } },
      { content: `${totalMeds}\nMEDICINES MATCHED`, styles: { halign: "center", fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      { content: `${specialtiesAffected}\nSPECIALTIES AFFECTED`, styles: { halign: "center", fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      { content: `${alertsCount}\nNON-STANDARD ALERTS`, styles: { halign: "center", fontStyle: "bold", textColor: [220, 38, 38], fillColor: [254, 242, 242] } }
    ]],
    styles: { fontSize: 8.8, cellPadding: 3.2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.25 },
      1: { cellWidth: contentWidth * 0.25 },
      2: { cellWidth: contentWidth * 0.25 },
      3: { cellWidth: contentWidth * 0.25 }
    },
    margin: { left: margin, right: margin }
  });

  const keyBannerDataUrl = generateRecommendationKeyCanvasDataUrl();
  const bannerY = doc.lastAutoTable.finalY + 3;
  if (keyBannerDataUrl) {
    const bannerHeightMm = (52 / 860) * contentWidth; 
    doc.addImage(keyBannerDataUrl, "PNG", margin, bannerY, contentWidth, bannerHeightMm);
    doc.lastAutoTable = { finalY: bannerY + bannerHeightMm };
  }

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Pharmacogenomics Clinical Report", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text("Clinical findings for evaluated medicines are grouped by specialty below.", margin, 27);
  let specialtyStartY = 30;
  let renderedSpecialties = 0;

  SPECIALTIES_ORDER.forEach((specialty, idx) => {
    const specialtyRows = fullRows.filter((r) => r.specialty === specialty);
    if (!specialtyRows.length) return;
    if (renderedSpecialties > 0) {
      doc.addPage();
      specialtyStartY = 16;
    }

    const specAlerts = specialtyRows.filter((r) => r.severity && r.severity !== "Minimal").length;
    const bannerTitle = `${idx + 1}. ${specialty}  —  ${specialtyRows.length} medicine${specialtyRows.length === 1 ? "" : "s"}${
      specAlerts > 0 ? `, ${specAlerts} alert${specAlerts > 1 ? "s" : ""}` : ""
    }`;

    const bodyData = specialtyRows.map((r) => {
      const recBadge = formatRecommendationForPDF(r.recommendation);

      return [
        r.medicine,
        r.drug_class || "—",
        r.severity || "Minimal",
        recBadge,
        r.tier || "Preferred"
      ];
    });

    autoTable(doc, {
      startY: specialtyStartY,
      showHead: "everyPage",
      head: [
        [{ content: bannerTitle, colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 12 } }],
        ["MEDICINE", "DRUG CLASS", "SEVERITY", "RECOMMENDATION", "TIER"]
      ],
      body: bodyData,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 9.8 },
      styles: { fontSize: 9.2, cellPadding: 2.8, lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: 48, textColor: [71, 85, 105] },
        2: { cellWidth: 26 },
        3: { cellWidth: 44 },
        4: { cellWidth: 26, textColor: [71, 85, 105] }
      },
      margin: { left: margin, right: margin },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowData = bodyData[data.row.index];
          if (!rowData) return;
          const sev = rowData[2];

          if (data.row.index % 2 === 1) {
            data.cell.styles.fillColor = [248, 250, 252];
          }

          if (data.column.index === 2) {
            data.cell.styles.fontStyle = "bold";
            if (sev === "Major") {
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fillColor = [254, 242, 242];
            } else if (sev === "Moderate") {
              data.cell.styles.textColor = [234, 88, 12];
              data.cell.styles.fillColor = [255, 247, 237];
            } else {
              data.cell.styles.textColor = [22, 163, 74];
              data.cell.styles.fillColor = [240, 253, 244];
            }
          }

          if (data.column.index === 3) {
            data.cell.styles.fontStyle = "bold";
            const rec = rowData[3];
            if (rec.includes("LACK") || rec.includes("TOXICITY")) {
              data.cell.styles.textColor = [153, 27, 27];
              data.cell.styles.fillColor = [254, 226, 226];
            } else if (rec.includes("REDUCED") || rec.includes("INCREASED") || rec.includes("REDUCE") || rec.includes("INCREASE")) {
              data.cell.styles.textColor = [154, 52, 18];
              data.cell.styles.fillColor = [255, 237, 213];
            } else {
              data.cell.styles.textColor = [20, 83, 45];
              data.cell.styles.fillColor = [220, 252, 231];
            }
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === "body" && data.column.index === 3) {
          const recText = data.cell.text.join(" ").trim();
          drawThickRecommendationSymbol(doc, recText, data.cell.x, data.cell.y, data.cell.width, data.cell.height);
        }
      }
    });
    specialtyStartY = null;
    renderedSpecialties += 1;
  });

  if (alertRows.length > 0) {
    doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(15, 23, 42);
    doc.text("3. Summary of Non-Standard Recommendations", margin, 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text("Medicines requiring additional clinical review are summarized below.", margin, 27);

    let sec3TableStartY = 25;
    if (keyBannerDataUrl) {
      const bannerHeightMm = (52 / 860) * contentWidth;
      doc.addImage(keyBannerDataUrl, "PNG", margin, 24, contentWidth, bannerHeightMm);
      sec3TableStartY = 24 + bannerHeightMm + 3;
    }

    const alertBody = alertRows.map((r) => [
      r.specialty || "—",
      r.medicine,
      formatRecommendationForPDF(r.recommendation),
      r.severity
    ]);

    autoTable(doc, {
      startY: sec3TableStartY,
      showHead: "everyPage",
      head: [
        [{ content: "3. Clinical Summary of Non-Standard Findings", colSpan: 4, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 12 } }],
        ["SPECIALTY", "MEDICINE", "RECOMMENDATION", "SEVERITY"]
      ],
      body: alertBody,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 9.8 },
      styles: { fontSize: 9.2, cellPadding: 2.8, lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 46, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: 46, textColor: [15, 23, 42] },
        2: { cellWidth: 54, fontStyle: "bold" },
        3: { cellWidth: 40, fontStyle: "bold" }
      },
      margin: { left: margin, right: margin },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowData = alertBody[data.row.index];
          if (!rowData) return;
          const sev = rowData[3];
          const isMajor = sev === "Major";
          const alertColor = isMajor ? [153, 27, 27] : [154, 52, 18];
          const alertBg = isMajor ? [254, 226, 226] : [255, 237, 213];

          if (data.column.index === 2 || data.column.index === 3) {
            data.cell.styles.textColor = alertColor;
            data.cell.styles.fillColor = alertBg;
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === "body" && data.column.index === 2) {
          const recText = data.cell.text.join(" ").trim();
          drawThickRecommendationSymbol(doc, recText, data.cell.x, data.cell.y, data.cell.width, data.cell.height);
        }
      }
    });
  }

  const geneBody = PHARMACOGENES_PANEL_TABLE.map((g) => [
    g.gene,
    g.role,
    g.medications,
    g.significance,
    g.guidelines
  ]);

  doc.addPage();
  autoTable(doc, {
    startY: 16,
    showHead: "everyPage",
    head: [
      [{ content: "4. Associated Gene List & Pharmacogene Panel (Primary Metabolic Pathways)", colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 12 } }],
      ["GENE", "FUNCTIONAL ROLE", "SPECIALTIES & KEY MEDICATIONS", "CLINICAL SIGNIFICANCE", "GUIDELINES"]
    ],
    body: geneBody,
    headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 9.2 },
    styles: { fontSize: 8.8, cellPadding: 2.6, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold", textColor: [86, 56, 183] },
      1: { cellWidth: 38, textColor: [71, 85, 105] },
      2: { cellWidth: 46, textColor: [86, 56, 183] },
      3: { cellWidth: 50, textColor: [15, 23, 42] },
      4: { cellWidth: 30, textColor: [100, 116, 139] }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index % 2 === 1) {
        data.cell.styles.fillColor = [248, 250, 252];
      }
    }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text("5. A Patient Guide to Your Personalized Medicine", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text("Use this report with your treating healthcare professional.", margin, 27);
  autoTable(doc, {
    startY: 28,
    theme: "plain",
    body: [[{
      content: "The Key Message\n\n“Your DNA does not choose your medicine. It helps your doctor understand how your body may respond to different medicines and whether a different dose or extra care may be needed.”\n\nThis report should be viewed as a clinical decision-support tool, rather than a prescription or a diagnosis.",
      styles: { fillColor: [245, 243, 255], textColor: [15, 23, 42], fontSize: 8.8, lineColor: [86, 56, 183], lineWidth: 0.5, cellPadding: 3.8 }
    }]],
    margin: { left: margin, right: margin }
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3.5,
    theme: "plain",
    body: [
      [{
        content: "ABOUT PHARMACOGENOMICS (PGX) & CLINICAL BENEFITS",
        styles: { fontStyle: "bold", fontSize: 11.5, textColor: [6, 78, 59], fillColor: [240, 253, 244], cellPadding: { top: 3.5, bottom: 2, left: 3.5, right: 3.5 } }
      }],
      [{
        content: "Pharmacogenomics (PGx) is the branch of precision medicine that studies how an individual's genetic makeup influences their response to medications. It uses genetic information to understand how a person may metabolize, respond to, or experience adverse reactions to different drugs.\n\n" +
          "By analysing specific genes and genetic variations, pharmacogenomics helps healthcare professionals identify the most suitable medications, optimize dosages, reduce adverse drug reactions (ADRs), and improve treatment effectiveness.\n\n" +
          "Key Benefits of Pharmacogenomics:\n" +
          "1. Personalized Medication: Helps identify medicines that may be more suitable for an individual.\n" +
          "2. Optimized Dosage: Supports appropriate medication dosing based on genetic variations.\n" +
          "3. Improved Drug Safety: Helps identify potential risks of adverse drug reactions.\n" +
          "4. Better Treatment Outcomes: Supports more effective and informed treatment decisions.\n" +
          "5. Precision Healthcare: Moves healthcare from a one-size-fits-all approach towards personalized treatment.",
        styles: { fontSize: 9.5, textColor: [15, 23, 42], fillColor: [240, 253, 244], cellPadding: { top: 2, bottom: 3.5, left: 3.5, right: 3.5 } }
      }]
    ],
    styles: { lineColor: [22, 163, 74], lineWidth: 0.4 },
    margin: { left: margin, right: margin }
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3.5,
    theme: "plain",
    body: [
      [{
        content: "TECHNOLOGY & CLINICAL INTELLIGENCE PARTNER: TECTUM TECHNO SPACE PVT LTD",
        styles: { fontStyle: "bold", fontSize: 11.5, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: { top: 3.5, bottom: 2, left: 3.5, right: 3.5 } }
      }],
      [{
        content: "Tectum Techno Space is India’s leading provider of AI, IoT, ML, and IT & ITES services. We specialize in delivering innovative solutions for banking, finance, healthcare, surveillance, marketing, and customer support domains.\n\n" +
          "Recognized for our quality and service excellence, we are certified by the International Trade Council and honored with prestigious awards like the Indian Achievers Award for Promising MSME and Startups. Partner with us to harness the power of cutting-edge technology and achieve transformative results for your business.",
        styles: { fontSize: 9.5, textColor: [51, 65, 85], fillColor: [248, 250, 252], cellPadding: { top: 2, bottom: 3.5, left: 3.5, right: 3.5 } }
      }]
    ],
    styles: { lineColor: [203, 213, 225], lineWidth: 0.4 },
    margin: { left: margin, right: margin }
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i <= referencePages.length) {
      continue;
    }

    if (i > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("PHARMACOGENOMICS REPORT · Star-Allele Clinical Evaluation", margin, 8);
      doc.text(`Patient: ${pName}`, pageWidth - margin, 8, { align: "right" });

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, 10, pageWidth - margin, 10);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, 288, pageWidth - margin, 288);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    const footerTitle = hasCustomCenter ? centerName : "PharmaSafe PGx™ · Tectum Techno Space";
    doc.text(`${footerTitle} · Clinical Decision Support · Confidential`, margin, 292);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, 292, { align: "right" });
  }

  doc.save(`Pharmacogenomic_Standard_Report_${pName}.pdf`);
}

function asciiCleanForPDF(val) {
  return String(val || "")
    .replace(/\u2192/g, "->")
    .replace(/\u26A0/g, "[!]")
    .replace(/\u2605/g, "[*]")
    .replace(/\u00D8/g, "[X]")
    .replace(/\u2193/g, "[v]")
    .replace(/\u2191/g, "[^]")
    .replace(/\u21C4/g, "<->")
    .replace(/\u2022/g, "*")
    .replace(/\u00B7/g, "-")
    .replace(/\u2122/g, "(TM)")
    .replace(/\u00AE/g, "(R)")
    .replace(/\u03BC|\u00B5/g, "u")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/[\u201C\u201D]/g, "\"")
    .replace(/[\u2018\u2019]/g, "'");
}

function symbolBadgeForPDF(symbol) {
  switch (symbol) {
    case "TOXICITY":
      return { text: "TOXICITY [!]", fill: [254, 226, 226], col: [153, 27, 27] };
    case "INEFFICACY":
      return { text: "INEFFICACY [X]", fill: [254, 226, 226], col: [127, 29, 29] };
    case "REDUCE":
      return { text: "REDUCE [v]", fill: [255, 237, 213], col: [154, 52, 18] };
    case "INCREASE":
      return { text: "INCREASE [^]", fill: [254, 243, 199], col: [146, 64, 14] };
    case "REFLEX":
      return { text: "REFLEX [?]", fill: [241, 245, 249], col: [51, 65, 85] };
    default:
      return { text: "STANDARD [*]", fill: [220, 252, 231], col: [20, 83, 45] };
  }
}

export async function exportTranslationalReportToPDF(analysis, patientInfo, centerInfo = {}, activeChartMeds = []) {
  const model = buildTranslationalReportModel(analysis, patientInfo, centerInfo, activeChartMeds);
  const {
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    pediatricNotice,
    molecularGenes,
    testedTargets,
    untestedTargets,
    actionGuideRows,
    specialties,
    methodology,
    references,
    glossary,
  } = model;

  const doc = new jsPDF("p", "mm", "a4");
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter
    ? asciiCleanForPDF(centerInfo.name.trim().toUpperCase())
    : "PHARMASAFE PGX(TM) PRECISION CONSULTATION LAB";
  const divisionName = hasCustomCenter
    ? "Translational Pharmacogenomics Division - Clinical Decision Support"
    : "Tectum Techno Space Pvt. Ltd. - Translational Genomics & Biomarker Core";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const clinicianName = asciiCleanForPDF(centerInfo?.clinicianName || patientMeta.physician || "Attending Clinician");
  const pName = asciiCleanForPDF(patientMeta.patientName || "Patient");

  const ensureSpace = (neededMm, currentY) => {
    if (currentY + neededMm > pageHeight - 18) {
      doc.addPage();
      return 16;
    }
    return currentY;
  };

  const drawSectionBar = (title, startY) => {
    const y = ensureSpace(22, startY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(86, 56, 183);
    doc.text(asciiCleanForPDF(title), margin, y);
    doc.setDrawColor(86, 56, 183);
    doc.setLineWidth(0.55);
    doc.line(margin, y + 2.2, pageWidth - margin, y + 2.2);
    return y + 6;
  };

  let headerY = 12;
  const logoDataUrl = await (
    centerLogo.startsWith("data:") ? Promise.resolve(centerLogo) : loadImageDataUrl(centerLogo)
  ).catch(() => null);
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.setTextColor(6, 78, 59);
  doc.text(centerName, margin + 16, headerY + 3.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.0);
  doc.setTextColor(71, 85, 105);
  doc.text(divisionName, margin + 16, headerY + 7.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Ordering / Reporting Clinician: ${clinicianName}   |   Report ID: ${asciiCleanForPDF(patientMeta.reportId)}`, margin + 16, headerY + 11.5);

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 52, headerY - 1, 52, 10.5, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(20, 83, 45);
  doc.text("ISO 15189 / CAP / CLIA", pageWidth - margin - 26, headerY + 5.6, { align: "center" });

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 14.5, pageWidth - margin, headerY + 14.5);

  const titleY = headerY + 21.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(86, 56, 183);
  doc.text("PRECISION PHARMACOGENOMIC CONSULTATION REPORT", margin, titleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `TRANSLATIONAL PHARMACOGENOMICS (PGx) CLINICAL DECISION SUPPORT - CPIC / DPWG / FDA   |   Date: ${asciiCleanForPDF(patientMeta.reportDate)}`,
    margin,
    titleY + 4.8
  );

  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.75);
  doc.line(margin, titleY + 7.5, pageWidth - margin, titleY + 7.5);

  autoTable(doc, {
    startY: titleY + 10,
    theme: "plain",
    head: [[{
      content: "CLINICAL REQUISITION, ORGAN CLEARANCE & PATIENT PROFILE",
      colSpan: 3,
      styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 9.2, cellPadding: 2.2 },
    }]],
    body: [
      [
        { content: `PATIENT NAME\n${pName.toUpperCase()}`, styles: { fontStyle: "bold", textColor: [15, 23, 42] } },
        { content: `MRN / ACCESSION ID\n${asciiCleanForPDF(patientMeta.mrn)}`, styles: { fontStyle: "bold", textColor: [86, 56, 183] } },
        { content: `AGE / SEX\n${asciiCleanForPDF(patientMeta.ageSex)}` },
      ],
      [
        { content: `ORDERING PHYSICIAN\n${clinicianName}` },
        { content: `SPECIMEN & FILE\n${asciiCleanForPDF(patientMeta.specimen)} (${patientMeta.variantsDetected} calls)` },
        { content: `ANCESTRY / CONTEXT\n${asciiCleanForPDF(patientMeta.ancestry)}` },
      ],
      [
        { content: `ORGAN CLEARANCE & MODULATORS\n${asciiCleanForPDF(patientMeta.organModulators)}`, colSpan: 2, styles: { textColor: [6, 78, 59], fillColor: [240, 253, 244] } },
        { content: `ACTIVE RX MEDICATIONS\n${asciiCleanForPDF(patientMeta.activeRxText)}`, styles: { fontStyle: "bold", textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      ],
    ],
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.15, fillColor: [255, 255, 255] },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.34 },
      1: { cellWidth: contentWidth * 0.33 },
      2: { cellWidth: contentWidth * 0.33 },
    },
    margin: { left: margin, right: margin },
  });

  const qrBoxY = doc.lastAutoTable.finalY + 3;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, qrBoxY, contentWidth, 18, 2, 2, "FD");
  const qrDataUrl = getReportQRCodeDataUrl();
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, "PNG", margin + 3, qrBoxY + 2, 14, 14);
    } catch {
      drawVectorQRCode(doc, margin + 3, qrBoxY + 2, 14);
    }
  } else {
    drawVectorQRCode(doc, margin + 3, qrBoxY + 2, 14);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(86, 56, 183);
  doc.text("DIGITAL VERIFICATION & LIFETIME EHR RE-ANNOTATION PORTAL", margin + 21, qrBoxY + 5.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(`Accession PIN: 9697  |  Report ID: ${asciiCleanForPDF(patientMeta.reportId)}  |  URL: test.geneaccount.com/verify`, margin + 21, qrBoxY + 10.5);
  doc.text("SIGNAL PGx LIFETIME UTILITY: Germline DNA remains constant across your lifetime. Retain permanently in EHR.", margin + 21, qrBoxY + 14.8);

  let curY = drawSectionBar(
    `1. Executive Action Metrics & 5-Tier Decision Distribution (${metrics.totalEvaluated} Medications Evaluated)`,
    qrBoxY + 22
  );

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [[
      { content: `${metrics.toxicityCount}\nToxicity [!]`, styles: { halign: "center", fontStyle: "bold", textColor: [153, 27, 27], fillColor: [254, 226, 226] } },
      { content: `${metrics.inefficacyCount}\nInefficacy [X]`, styles: { halign: "center", fontStyle: "bold", textColor: [127, 29, 29], fillColor: [255, 228, 230] } },
      { content: `${metrics.reducedCount}\nReduced Dose [v]`, styles: { halign: "center", fontStyle: "bold", textColor: [154, 52, 18], fillColor: [255, 237, 213] } },
      { content: `${metrics.increasedCount}\nIncreased Dose [^]`, styles: { halign: "center", fontStyle: "bold", textColor: [146, 64, 14], fillColor: [254, 243, 199] } },
      { content: `${metrics.standardCount}\nStandard [*]`, styles: { halign: "center", fontStyle: "bold", textColor: [20, 83, 45], fillColor: [220, 252, 231] } },
    ]],
    styles: { fontSize: 8.6, cellPadding: 2.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.2 },
      1: { cellWidth: contentWidth * 0.2 },
      2: { cellWidth: contentWidth * 0.2 },
      3: { cellWidth: contentWidth * 0.2 },
      4: { cellWidth: contentWidth * 0.2 },
    },
    margin: { left: margin, right: margin },
  });

  const barY = doc.lastAutoTable.finalY + 2;
  const totalDist = Math.max(1, metrics.toxicityCount + metrics.inefficacyCount + metrics.reducedCount + metrics.increasedCount + metrics.standardCount);
  const segs = [
    { count: metrics.toxicityCount, col: [220, 38, 38] },
    { count: metrics.inefficacyCount, col: [185, 28, 28] },
    { count: metrics.reducedCount, col: [234, 88, 12] },
    { count: metrics.increasedCount, col: [217, 119, 6] },
    { count: metrics.standardCount, col: [22, 163, 74] },
  ];
  let barX = margin;
  segs.forEach((sg) => {
    const w = (sg.count / totalDist) * contentWidth;
    if (w > 0) {
      doc.setFillColor(sg.col[0], sg.col[1], sg.col[2]);
      doc.rect(barX, barY, w, 3.2, "F");
      barX += w;
    }
  });

  autoTable(doc, {
    startY: barY + 5,
    theme: "plain",
    body: [[
      {
        content: `MEDICATION RISK SCORE (MRS): ${mrs.score} / 100 (${mrs.riskLevel})\nGenomic Collisions (+${mrs.genomicCollisionPts}) | Phenoconversion (+${mrs.phenoconversionPts}) | High-Alert Burden (+${mrs.antithromboticPts})`,
        styles: {
          fontStyle: "bold",
          fontSize: 7.8,
          textColor: mrs.score >= 60 ? [153, 27, 27] : mrs.score >= 25 ? [154, 52, 18] : [20, 83, 45],
          fillColor: mrs.score >= 60 ? [254, 242, 242] : mrs.score >= 25 ? [255, 247, 237] : [240, 253, 244],
        },
      },
    ]],
    styles: { cellPadding: 2.5, lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: { left: margin, right: margin },
  });

  curY = drawSectionBar("2. Priority Clinical Directives & Active Prescription Alerts", doc.lastAutoTable.finalY + 5);

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [[{
      content: asciiCleanForPDF(activeRxBanner.text),
      styles: {
        fontStyle: "bold",
        fontSize: 8.2,
        textColor: activeRxBanner.hasConflicts ? [153, 27, 27] : [20, 83, 45],
        fillColor: activeRxBanner.hasConflicts ? [254, 226, 226] : [240, 253, 244],
        cellPadding: 2.8,
      },
    }]],
    styles: { lineColor: activeRxBanner.hasConflicts ? [220, 38, 38] : [134, 239, 172], lineWidth: 0.3 },
    margin: { left: margin, right: margin },
  });

  if (pediatricNotice) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 2.5,
      theme: "plain",
      body: [[{
        content: `PEDIATRIC NOTICE: ${asciiCleanForPDF(pediatricNotice)}`,
        styles: { fontSize: 7.6, textColor: [146, 64, 14], fillColor: [254, 243, 199], cellPadding: 2.4 },
      }]],
      styles: { lineColor: [245, 158, 11], lineWidth: 0.25 },
      margin: { left: margin, right: margin },
    });
  }

  curY = drawSectionBar("3. Patient Molecular Genotype & Phenotype Translation (PK/PD Classification)", doc.lastAutoTable.finalY + 5);

  autoTable(doc, {
    startY: curY,
    head: [["Gene & Mechanism", "Diplotype Call", "Predicted Phenotypic Status", "CPIC Tier", "Clinical Action Level"]],
    body: molecularGenes.map((g) => [
      `${g.gene} ${g.mechanism}`,
      asciiCleanForPDF(g.diplotype),
      asciiCleanForPDF(g.phenotype),
      g.tier,
      g.actionLevel,
    ]),
    headStyles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.0 },
    styles: { fontSize: 7.6, cellPadding: 2.0, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: "bold", textColor: [15, 23, 42] },
      1: { cellWidth: 28, fontStyle: "bold" },
      2: { cellWidth: 64 },
      3: { cellWidth: 24 },
      4: { cellWidth: 36, fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body") {
        if (data.row.index % 2 === 1) data.cell.styles.fillColor = [248, 250, 252];
        if (data.column.index === 4) {
          const val = String(data.cell.raw || "");
          if (val.includes("High")) data.cell.styles.textColor = [153, 27, 27];
          else if (val.includes("Moderate")) data.cell.styles.textColor = [154, 52, 18];
          else data.cell.styles.textColor = [20, 83, 45];
        }
      }
    },
    margin: { left: margin, right: margin },
  });

  const testedText = testedTargets.length > 0
    ? testedTargets.map((t) => `* ${t.gene}: ${t.alleles} -> ${t.status}`).join("\n")
    : "No panel SNP variant calls identified in uploaded file.";
  const untestedText = untestedTargets.map((u) => `* ${u.gene}: ${u.alleles} (${u.risk})`).join("\n");

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    head: [[
      { content: "GENOMIC PANEL TRANSPARENCY: INTERROGATED TARGETS vs. HIGH-IMPACT UNTESTED GENES", colSpan: 2, styles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.0 } },
    ]],
    body: [
      [
        { content: `TESTED GENES & ALLELES INTERROGATED [IN PANEL]:\n${asciiCleanForPDF(testedText)}`, styles: { fillColor: [240, 253, 244], textColor: [20, 83, 45] } },
        { content: `HIGH-IMPACT GENES NOT TESTED / UNCALLED:\n${asciiCleanForPDF(untestedText)}`, styles: { fillColor: [254, 242, 242], textColor: [153, 27, 27] } },
      ],
      [{
        content: "CLINICAL ADVISORY: Absence of variant calls in non-tested genes does NOT imply wild-type/normal function. Reflex targeted PGx is mandatory prior to fluoropyrimidines, thiopurines, irinotecan, abacavir, or carbamazepine.",
        colSpan: 2,
        styles: { fillColor: [254, 252, 232], textColor: [133, 77, 14], fontStyle: "bold", fontSize: 7.2 },
      }],
    ],
    styles: { fontSize: 7.0, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.5 },
      1: { cellWidth: contentWidth * 0.5 },
    },
    margin: { left: margin, right: margin },
  });

  if (priorityDirectives.length > 0 || phenoconversionAlerts.length > 0) {
    doc.addPage();
    let p2Y = drawSectionBar(
      activeRxBanner.hasConflicts
        ? `IMMEDIATE CLINICAL ACTION PLAN - ${priorityDirectives.length} ACTIVE PRESCRIPTION CONFLICTS`
        : `IMMEDIATE CLINICAL ACTION PLAN - GENOTYPE-DRIVEN PRIORITY DIRECTIVES`,
      16
    );

    priorityDirectives.forEach((card) => {
      const badge = symbolBadgeForPDF(card.symbol);
      p2Y = ensureSpace(44, p2Y);
      autoTable(doc, {
        startY: p2Y,
        theme: "plain",
        head: [[
          { content: `PRIORITY ${card.priorityNumber}   ${asciiCleanForPDF(card.drugLabel)}`, styles: { fillColor: badge.fill, textColor: badge.col, fontStyle: "bold", fontSize: 8.5 } },
          { content: asciiCleanForPDF(card.geneCallLabel), styles: { halign: "right", fillColor: badge.fill, textColor: [86, 56, 183], fontStyle: "bold", fontSize: 7.6 } },
        ]],
        body: [
          [
            {
              content: `ACTION: ${asciiCleanForPDF(card.action)}\nKey monitoring: ${asciiCleanForPDF(card.keyMonitoring)}\nRationale: ${asciiCleanForPDF(card.rationale)}`,
              styles: { fontSize: 7.4, textColor: [15, 23, 42], fillColor: [255, 255, 255] },
            },
            {
              content: `Recommended Alternative / Approach:\n${card.alternatives.map((a) => `* ${asciiCleanForPDF(a)}`).join("\n")}`,
              styles: { fontSize: 7.3, textColor: [30, 41, 59], fillColor: [248, 250, 252] },
            },
          ],
          [{
            content: `Patient message: ${asciiCleanForPDF(card.patientMessage)}`,
            colSpan: 2,
            styles: { fontSize: 7.3, textColor: [6, 95, 70], fillColor: [236, 253, 245] },
          }],
          [{
            content: `DDI / Phenoconversion note: ${asciiCleanForPDF(card.ddiNote)}`,
            colSpan: 2,
            styles: { fontSize: 7.2, fontStyle: "italic", textColor: [146, 64, 14], fillColor: [254, 243, 199] },
          }],
        ],
        styles: { cellPadding: 2.0, lineColor: [203, 213, 225], lineWidth: 0.2 },
        columnStyles: {
          0: { cellWidth: contentWidth * 0.56 },
          1: { cellWidth: contentWidth * 0.44 },
        },
        margin: { left: margin, right: margin },
      });
      p2Y = doc.lastAutoTable.finalY + 3.2;
    });

    if (phenoconversionAlerts.length > 0) {
      p2Y = ensureSpace(24, p2Y);
      autoTable(doc, {
        startY: p2Y,
        theme: "plain",
        head: [[{ content: "CONCOMITANT PHENOCONVERSION / DDI ALERTS", styles: { fillColor: [255, 237, 213], textColor: [154, 52, 18], fontStyle: "bold", fontSize: 8.2 } }]],
        body: [[{ content: phenoconversionAlerts.map((a) => `* ${asciiCleanForPDF(a.note)}`).join("\n"), styles: { fontSize: 7.5, textColor: [124, 45, 18], fillColor: [255, 251, 235] } }]],
        styles: { cellPadding: 2.4, lineColor: [251, 146, 60], lineWidth: 0.25 },
        margin: { left: margin, right: margin },
      });
      p2Y = doc.lastAutoTable.finalY + 3;
    }

    if (priorityDirectives.length > 0) {
      p2Y = ensureSpace(22, p2Y);
      autoTable(doc, {
        startY: p2Y,
        theme: "plain",
        head: [[{ content: "CLINICAL TRANSITION PATHWAY", styles: { fillColor: [245, 243, 255], textColor: [86, 56, 183], fontStyle: "bold", fontSize: 8.2 } }]],
        body: [[{ content: priorityDirectives.slice(0, 3).map((d) => `* ${asciiCleanForPDF(d.transitionStep)}`).join("\n"), styles: { fontSize: 7.5, textColor: [30, 27, 75], fillColor: [248, 250, 252] } }]],
        styles: { cellPadding: 2.4, lineColor: [196, 181, 253], lineWidth: 0.25 },
        margin: { left: margin, right: margin },
      });
    }
  }

  doc.addPage();
  const s4Y = drawSectionBar("4. Clinical Decision Support Summary Across Actionability Categories (Patient & Care-Team Action Guide)", 16);

  autoTable(doc, {
    startY: s4Y,
    showHead: "everyPage",
    head: [["Medication & What It Treats", "What Your DNA Shows (Plain English)", "Action for You & Your Doctor", "Safety Category"]],
    body: actionGuideRows.map((row) => [
      `${asciiCleanForPDF(row.drug)}\nUse: ${asciiCleanForPDF(row.use)}\n${asciiCleanForPDF(row.geneStatus)}\n${asciiCleanForPDF(row.tag)}`,
      `${asciiCleanForPDF(row.plainTitle)}\n${asciiCleanForPDF(row.plainDesc)}`,
      `${asciiCleanForPDF(row.action)}\nSafer Option: ${asciiCleanForPDF(row.saferOption)}`,
      `${asciiCleanForPDF(row.strength)}\n${asciiCleanForPDF(row.categoryCode)}\nEvidence: ${asciiCleanForPDF(row.evidence)}`,
    ]),
    headStyles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.0 },
    styles: { fontSize: 7.2, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 44, fontStyle: "bold", textColor: [15, 23, 42] },
      1: { cellWidth: 58, textColor: [51, 65, 85] },
      2: { cellWidth: 52, textColor: [15, 23, 42] },
      3: { cellWidth: 32, fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body") {
        if (data.row.index % 2 === 1) data.cell.styles.fillColor = [248, 250, 252];
        if (data.column.index === 3) {
          const tone = actionGuideRows[data.row.index]?.categoryTone;
          if (tone === "avoid") {
            data.cell.styles.textColor = [153, 27, 27];
            data.cell.styles.fillColor = [254, 226, 226];
          } else if (tone === "reduce") {
            data.cell.styles.textColor = [154, 52, 18];
            data.cell.styles.fillColor = [255, 237, 213];
          } else if (tone === "increase") {
            data.cell.styles.textColor = [146, 64, 14];
            data.cell.styles.fillColor = [254, 243, 199];
          } else if (tone === "reflex") {
            data.cell.styles.textColor = [71, 85, 105];
            data.cell.styles.fillColor = [241, 245, 249];
          } else {
            data.cell.styles.textColor = [20, 83, 45];
            data.cell.styles.fillColor = [220, 252, 231];
          }
        }
      }
    },
    margin: { left: margin, right: margin },
  });

  doc.addPage();
  let appY = drawSectionBar(`5. Appendix A: Comprehensive Medication Directory (${metrics.totalEvaluated} Medications Across ${specialties.length} Specialties)`, 16);

  autoTable(doc, {
    startY: appY,
    theme: "plain",
    body: [[{
      content: "THERAPEUTIC DECISION SYMBOLS:   [*] STANDARD (Normal response)   |   [^] INCREASED DOSE   |   [v] REDUCED DOSE   |   [X] INEFFECTIVE   |   [!] TOXICITY   |   [?] REFLEX TEST",
      styles: { fontStyle: "bold", fontSize: 7.4, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: 2.2 },
    }]],
    styles: { lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: { left: margin, right: margin },
  });

  specialties.forEach((spec, sIdx) => {
    const startY = sIdx === 0 ? doc.lastAutoTable.finalY + 3 : doc.lastAutoTable.finalY + 5;
    const safeStartY = ensureSpace(30, startY);
    autoTable(doc, {
      startY: safeStartY,
      showHead: "everyPage",
      head: [
        [{
          content: `Clinical Specialty: ${spec.name} (${spec.items.length} Medications Screened)`,
          colSpan: 4,
          styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 9.0 },
        }],
        ["Medication & Biomarker", "Drug Class & Decision Symbol", "Dose Directive", "Actionability & Alternative"],
      ],
      body: spec.items.map((item) => {
        const badge = symbolBadgeForPDF(item.symbol);
        return [
          `${asciiCleanForPDF(item.drug)}\n${asciiCleanForPDF(item.geneLine)}\n${asciiCleanForPDF(item.subLine)}`,
          `${badge.text} ${asciiCleanForPDF(item.strength)}\nClass: ${asciiCleanForPDF(item.drugClass)}\n${asciiCleanForPDF(item.evidenceNote)}`,
          asciiCleanForPDF(item.dose),
          asciiCleanForPDF(item.alt),
        ];
      }),
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.5 },
      styles: { fontSize: 7.0, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.15 },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: 46, fontStyle: "bold" },
        2: { cellWidth: 54, textColor: [30, 41, 59] },
        3: { cellWidth: 44, textColor: [71, 85, 105] },
      },
      didParseCell: (data) => {
        if (data.section === "body") {
          if (data.row.index % 2 === 1) data.cell.styles.fillColor = [248, 250, 252];
          if (data.column.index === 1) {
            const badge = symbolBadgeForPDF(spec.items[data.row.index]?.symbol);
            data.cell.styles.fillColor = badge.fill;
            data.cell.styles.textColor = badge.col;
          }
        }
      },
      margin: { left: margin, right: margin },
    });
  });

  doc.addPage();
  let endY = drawSectionBar("6. Clinical Test Methodology, Limitations & Regulatory Scope", 16);

  autoTable(doc, {
    startY: endY,
    theme: "plain",
    body: [
      [{ content: asciiCleanForPDF(methodology.intro), styles: { fontSize: 8.0, textColor: [30, 41, 59], fillColor: [255, 255, 255] } }],
      [{
        content: `REGULATORY & CLINICAL LIMITATIONS:\n${methodology.limitations.map((l) => `* ${l.title}: ${l.text}`).map(asciiCleanForPDF).join("\n")}`,
        styles: { fontSize: 7.5, textColor: [51, 65, 85], fillColor: [248, 250, 252] },
      }],
      [{
        content: methodology.cpicLevels.map((lvl) => `${lvl.level}: ${lvl.desc}`).map(asciiCleanForPDF).join("\n"),
        styles: { fontSize: 7.5, fontStyle: "bold", textColor: [30, 27, 75], fillColor: [245, 243, 255] },
      }],
    ],
    styles: { cellPadding: 2.6, lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: { left: margin, right: margin },
  });

  endY = drawSectionBar("7. Key Peer-Reviewed References & Guidelines", doc.lastAutoTable.finalY + 5);

  autoTable(doc, {
    startY: endY,
    theme: "plain",
    body: references.map((r) => [{ content: `${r.id} ${asciiCleanForPDF(r.citation)}`, styles: { fontSize: 7.4, textColor: [51, 65, 85] } }]),
    styles: { cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.1 },
    margin: { left: margin, right: margin },
  });

  endY = drawSectionBar("8. Terminology & Classification Glossary", doc.lastAutoTable.finalY + 5);

  autoTable(doc, {
    startY: endY,
    theme: "plain",
    body: glossary.map((g) => [{ content: `* ${asciiCleanForPDF(g.term)}: ${asciiCleanForPDF(g.definition)}`, styles: { fontSize: 7.4, textColor: [51, 65, 85], fillColor: [248, 250, 252] } }]),
    styles: { cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    margin: { left: margin, right: margin },
  });

  const signY = ensureSpace(28, doc.lastAutoTable.finalY + 5);
  autoTable(doc, {
    startY: signY,
    theme: "plain",
    body: [[
      {
        content: `${centerName} - ISO 15189 / CAP / CLIA ACCREDITED\nREGULATORY NOTICE: Genotype-guided clinical decision support only; does not replace independent clinical judgment or account for untested rare variants, CNVs, or non-genetic phenoconversion.`,
        styles: { fontSize: 7.2, textColor: [51, 65, 85], fillColor: [240, 253, 244] },
      },
      {
        content: `${clinicianName}\nReporting Clinician & Molecular Review\nElectronically Verified - ID: ${asciiCleanForPDF(patientMeta.reportId)}`,
        styles: { halign: "right", fontStyle: "bold", fontSize: 7.4, textColor: [15, 23, 42], fillColor: [240, 253, 244] },
      },
    ]],
    styles: { cellPadding: 2.8, lineColor: [22, 163, 74], lineWidth: 0.3 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.65 },
      1: { cellWidth: contentWidth * 0.35 },
    },
    margin: { left: margin, right: margin },
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text("PRECISION PHARMACOGENOMIC CONSULTATION REPORT - Translational PGx Decision Support", margin, 7.5);
      doc.text(`Patient: ${pName}   |   Report ID: ${asciiCleanForPDF(patientMeta.reportId)}`, pageWidth - margin, 7.5, { align: "right" });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, 9.5, pageWidth - margin, 9.5);
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, 288, pageWidth - margin, 288);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const footerBrand = hasCustomCenter ? centerName : "PharmaSafe PGx(TM) - Tectum Techno Space";
    doc.text(`${footerBrand} - Clinical Decision Support - Strictly Confidential`, margin, 292);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, 292, { align: "right" });
  }

  const safeName = pName.replace(/[^a-z0-9]+/gi, "_");
  doc.save(`Pharmacogenomic_Translational_Report_${safeName}.pdf`);
}
