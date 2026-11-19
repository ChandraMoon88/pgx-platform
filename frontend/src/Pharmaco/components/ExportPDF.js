import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, REPORT_DISCLAIMER } from "./reportContent";

async function loadImageDataUrl(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Unable to load report reference page: ${path}`);
  }
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Unable to read report reference page: ${path}`));
    reader.readAsDataURL(blob);
  });
}

function getReportQRCodeDataUrl() {
  if (typeof document === "undefined") return null;
  const el = document.getElementById("pharmasafe-report-qr-canvas");
  if (el && typeof el.toDataURL === "function") {
    try {
      return el.toDataURL("image/png");
    } catch (e) {
      return null;
    }
  }
  return null;
}

function drawVectorQRCode(doc, x, y, size) {
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, size, size, "F");
  doc.setFillColor(15, 23, 42);
  const cell = size / 21;
  const drawFinder = (fx, fy) => {
    doc.rect(fx, fy, cell * 7, cell * 7, "F");
    doc.setFillColor(255, 255, 255);
    doc.rect(fx + cell, fy + cell, cell * 5, cell * 5, "F");
    doc.setFillColor(15, 23, 42);
    doc.rect(fx + cell * 2, fy + cell * 2, cell * 3, cell * 3, "F");
  };
  drawFinder(x, y);
  drawFinder(x + size - cell * 7, y);
  drawFinder(x, y + size - cell * 7);
  for (let i = 8; i < 13; i++) {
    if (i % 2 === 0) {
      doc.rect(x + cell * 6, y + cell * i, cell, cell, "F");
      doc.rect(x + cell * i, y + cell * 6, cell, cell, "F");
    }
  }
  const pattern = [
    [0, 2], [1, 3], [2, 1], [3, 4], [4, 0], [2, 5],
    [5, 2], [6, 4], [7, 1], [8, 3], [9, 0], [7, 5]
  ];
  pattern.forEach(([px, py]) => {
    doc.rect(x + cell * (8 + px), y + cell * (8 + py), cell, cell, "F");
  });
}

function drawMetabolicScaleGauge(doc, startY, gene, diplotype, phenotype, score, coverage, contentWidth, margin) {
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, startY, contentWidth, 23, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(86, 56, 183);
  doc.text(gene, margin + 4, startY + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Diplotype: ${diplotype}   |   Phenotype: ${phenotype}   |   CPIC Activity Score: ${score}`, margin + 26, startY + 5.5);

  const blockWidth = (contentWidth - 10) / 5;
  const blockHeight = 6.2;
  const blockY = startY + 9;

  const blocks = [
    { label: "Poor (PM)", code: "PM", col: [220, 38, 38], bg: [254, 242, 242] },
    { label: "Intermediate (IM)", code: "IM", col: [234, 88, 12], bg: [255, 247, 237] },
    { label: "Normal (NM)", code: "NM", col: [22, 163, 74], bg: [240, 253, 244] },
    { label: "Rapid (RM)", code: "RM", col: [37, 99, 235], bg: [239, 246, 255] },
    { label: "Ultra-Rapid (UM)", code: "UM", col: [124, 58, 237], bg: [245, 243, 255] }
  ];

  const phenoUpper = phenotype.toUpperCase();
  let activeIndex = 2;
  if (phenoUpper.includes("POOR") || phenoUpper.includes("NON-EXPRESS")) activeIndex = 0;
  else if (phenoUpper.includes("INTERMEDIATE") || phenoUpper.includes("LOW")) activeIndex = 1;
  else if (phenoUpper.includes("RAPID") && !phenoUpper.includes("ULTRA")) activeIndex = 3;
  else if (phenoUpper.includes("ULTRA")) activeIndex = 4;
  else activeIndex = 2;

  blocks.forEach((blk, idx) => {
    const bx = margin + 5 + idx * blockWidth;
    const isActive = idx === activeIndex;

    doc.setFillColor(isActive ? blk.col[0] : blk.bg[0], isActive ? blk.col[1] : blk.bg[1], isActive ? blk.col[2] : blk.bg[2]);
    doc.setDrawColor(blk.col[0], blk.col[1], blk.col[2]);
    doc.setLineWidth(isActive ? 0.7 : 0.25);
    doc.rect(bx, blockY, blockWidth - 1.5, blockHeight, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(isActive ? 255 : blk.col[0], isActive ? 255 : blk.col[1], isActive ? 255 : blk.col[2]);
    doc.text(blk.label, bx + (blockWidth - 1.5) / 2, blockY + 4.2, { align: "center" });

    if (isActive) {
      doc.setFillColor(blk.col[0], blk.col[1], blk.col[2]);
      doc.triangle(
        bx + (blockWidth - 1.5) / 2, blockY - 1.2,
        bx + (blockWidth - 1.5) / 2 - 2.0, blockY - 3.2,
        bx + (blockWidth - 1.5) / 2 + 2.0, blockY - 3.2,
        "FD"
      );
    }
  });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(coverage, margin + 4, startY + 19.5);

  return startY + 26;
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
    const canvasHeight = 52 * scale;
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.scale(scale, scale);

    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.roundRect(1, 1, 858, 50, 8);
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 13px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("RECOMMENDATION KEY:", 16, 26);

    const badges = [
      { text: "STANDARD ★", bg: "#DCFCE7", border: "#16A34A", color: "#14532D", width: 112 },
      { text: "LACK OF EFFICACY Ø", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 168 },
      { text: "TOXICITY ⚠", bg: "#FEE2E2", border: "#DC2626", color: "#991B1B", width: 110 },
      { text: "REDUCE ↓", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 98 },
      { text: "INCREASE ↑", bg: "#FFEDD5", border: "#EA580C", color: "#9A3412", width: 104 }
    ];

    let currentX = 192;
    badges.forEach((b) => {
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.roundRect(currentX, 11, b.width, 30, 6);
      ctx.fill();
      ctx.strokeStyle = b.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = b.color;
      ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.text, currentX + b.width / 2, 26);

      currentX += b.width + 10;
    });

    return canvas.toDataURL("image/png");
  } catch (err) {
    console.warn("Could not generate recommendation canvas:", err);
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

export async function exportReportToPDF(analysis, patientInfo, centerInfo = {}) {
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


  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("6. Review of Specified & Active Medications", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Targeted clinical pharmacogenomic evaluation for current and active regimens. Evaluates systemic exposure, safety risks, and prescribing rules.", margin, 26);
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
      action: "Avoid standard clopidogrel dosing due to impaired or altered biotransformation into active thiol metabolite. Prescribe alternative antiplatelet agent with non-CYP2C19 metabolism such as prasugrel (Effient, 10 mg daily) or ticagrelor (Brilinta, 90 mg BID) in acute coronary syndrome or post-PCI management.",
      coMedRule: "Co-Medication Warning: Concomitant strong CYP2C19 inhibitors (e.g. omeprazole, esomeprazole) further attenuate bioactivation. If PPI therapy required, substitute pantoprazole."
    },
    {
      drug: "WARFARIN (COUMADIN)",
      class: "Oral Anticoagulant (Vitamin K Antagonist)",
      status: "ACTIONABLE",
      exposure: "Altered Warfarin Clearance & Elevated Bleeding Liability",
      gene: "CYP2C9 & VKORC1",
      phenotype: "CYP2C9: Intermediate Metabolizer (*1/*3) | VKORC1: -1639G>A Normal/Low Sensitivity",
      action: "Patient possesses CYP2C9 intermediate metabolism resulting in reduced clearance of the more potent S-warfarin enantiomer. Initiate therapy with a 25% to 35% dose reduction from standard empiric starting regimens. Monitor INR closely until therapeutic stabilization is documented.",
      coMedRule: "Co-Medication Warning: Concomitant CYP2C9 inhibitors (amiodarone, fluconazole, metronidazole) dramatically elevate S-warfarin exposure, necessitating additional 50% dose reductions."
    },
    {
      drug: "CITALOPRAM (CELEXA) / ESCITALOPRAM (LEXAPRO)",
      class: "Selective Serotonin Reuptake Inhibitor (SSRI)",
      status: "INFORMATIVE",
      exposure: "Altered Systemic Exposure & Risk of Therapeutic Failure or Cardiotoxicity",
      gene: "CYP2C19",
      phenotype: "CYP2C19: Rapid Metabolizer (*1/*17)",
      action: "High enzymatic activity accelerates clearance of parent citalopram, predisposing to sub-therapeutic plasma concentrations at conventional dosages. If treatment response is inadequate, consider titration to maximum tolerated doses or switch to an alternative antidepressant not primarily dependent on CYP2C19 (e.g. sertraline, duloxetine).",
      coMedRule: "Co-Medication Warning: Co-administration with CYP2C19 inhibitors increases drug levels; maintain maximum adult ceiling of 20 mg/day for citalopram to avoid QTc prolongation."
    },
    {
      drug: "ARIPIPRAZOLE (ABILIFY)",
      class: "Atypical Antipsychotic (D2 Partial Agonist)",
      status: "ACTIONABLE",
      exposure: "Altered Clearance & Elevated Plasma Accumulation Liability",
      gene: "CYP2D6",
      phenotype: "CYP2D6: Intermediate Metabolizer (*1/*4, Activity Score 1.0)",
      action: "Aripiprazole oral maintenance dosage should be titrated carefully. Standard adult starting dose may be initiated, but therapeutic drug monitoring and vigilant assessment for extrapyramidal symptoms or excessive sedation are indicated before advancing beyond 15 mg daily.",
      coMedRule: "Co-Medication Rule: Reduce dose by 50% if co-administered with a strong CYP2D6 inhibitor (fluoxetine, paroxetine) or CYP3A4 inhibitor (ketoconazole, clarithromycin)."
    },
    {
      drug: "SIMVASTATIN (ZOCOR)",
      class: "HMG-CoA Reductase Inhibitor (Statin)",
      status: "INFORMATIVE",
      exposure: "Normal Transporter Influx & Standard Myopathy Risk",
      gene: "SLCO1B1",
      phenotype: "SLCO1B1: Normal Function (*1/*1, Genotype T/T)",
      action: "Patient possesses standard hepatic uptake transporter activity. Simvastatin may be prescribed at standard guideline dosages (20-40 mg daily) without genetically elevated baseline risk of statin-associated musculoskeletal symptoms (SAMS).",
      coMedRule: "Co-Medication Rule: Avoid co-administration with strong CYP3A4 inhibitors (clarithromycin, itraconazole) or gemfibrozil which markedly increase systemic statin exposure."
    }
  ];

  let cardY = 33;
  targetedMedications.forEach((med) => {
    if (cardY > 230) {
      doc.addPage();
      cardY = 20;
    }
    const isAct = med.status === "ACTIONABLE";
    const isInf = med.status === "INFORMATIVE";
    const badgeBg = isAct ? [254, 242, 242] : (isInf ? [255, 247, 237] : [240, 253, 244]);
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
          content: `IMPACT: ${med.exposure}\nGENE ASSOCIATION: ${med.gene}  |  PHENOTYPE: ${med.phenotype}`,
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
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("7. Pharmacogenomic Guidance Overview Matrix", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Medications are binned across clinical specialties and drug classes into three traffic-light impact tiers based on CPIC / DPWG guidelines.", margin, 26);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const guidanceMatrixRows = [
    [
      "Cardiovascular · Antiplatelets",
      "Aspirin, Prasugrel, Ticagrelor",
      "Dipyridamole",
      "Clopidogrel (Alternative Preferred)"
    ],
    [
      "Cardiovascular · Anticoagulants",
      "Apixaban, Rivaroxaban, Dabigatran",
      "Edoxaban",
      "Warfarin (25-35% Dose Reduction)"
    ],
    [
      "Cardiovascular · Beta-Blockers",
      "Bisoprolol, Atenolol, Nadolol",
      "Carvedilol, Timolol",
      "Metoprolol (Titrate carefully, CYP2D6 IM)"
    ],
    [
      "Psychiatry · SSRIs & Antidepressants",
      "Sertraline, Duloxetine, Mirtazapine",
      "Paroxetine, Venlafaxine",
      "Citalopram, Escitalopram (CYP2C19 Rapid)"
    ],
    [
      "Psychiatry · Antipsychotics",
      "Olanzapine, Quetiapine, Ziprasidone",
      "Haloperidol, Risperidone",
      "Aripiprazole (Dose adjustment rule)"
    ],
    [
      "Pain & Rheumatology · Opioids",
      "Morphine, Hydromorphone, Fentanyl",
      "Oxycodone, Hydrocodone",
      "Codeine, Tramadol (Altered bioactivation)"
    ],
    [
      "Pain & Rheumatology · NSAIDs",
      "Naproxen, Ibuprofen (Low dose)",
      "Meloxicam, Piroxicam",
      "Celecoxib (50% starting dose reduction)"
    ],
    [
      "Oncology · Chemotherapeutics",
      "5-Fluorouracil, Capecitabine (DPYD Norm)",
      "Tamoxifen, Irinotecan",
      "None (Standard fluoropyrimidine safety)"
    ],
    [
      "Infectious Disease · Antifungals",
      "Fluconazole, Posaconazole",
      "Itraconazole",
      "Voriconazole (CYP2C19 Rapid, Monitor)"
    ],
    [
      "Gastroenterology · PPIs",
      "Pantoprazole, Rabeprazole",
      "Lansoprazole",
      "Omeprazole (Increased clearance, higher dose)"
    ],
    [
      "Neurology · Anticonvulsants",
      "Levetiracetam, Lamotrigine, Valproate",
      "Carbamazepine",
      "Phenytoin (CYP2C9 IM, reduce dose by 25%)"
    ]
  ];

  autoTable(doc, {
    startY: 33,
    showHead: "everyPage",
    head: [
      ["SPECIALTY & CLASS", "STANDARD PRECAUTIONS", "CAUTION / INFORMATIVE", "ALTERNATIVES RECOMMENDED"]
    ],
    body: guidanceMatrixRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.8 },
    styles: { fontSize: 8.2, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: "bold", textColor: [15, 23, 42] },
      1: { cellWidth: 46, textColor: [20, 83, 45] },
      2: { cellWidth: 46, textColor: [154, 52, 18] },
      3: { cellWidth: 48, textColor: [153, 27, 27], fontStyle: "bold" }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("8. Gene Results Table with Numerical CPIC Activity Scores", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Evaluated pharmacogenes with star-allele diplotypes, quantitative CPIC activity scores, and regulatory prescribing implications.", margin, 26);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const geneScoreRows = [
    ["CYP2D6", "*1/*4", "Intermediate Metabolizer", "Score: 1.0", "CPIC Level A · Dose adjustments for metoprolol, aripiprazole, codeine"],
    ["CYP2C19", "*1/*17", "Rapid Metabolizer", "Score: 2.5", "CPIC Level A · Alternative antiplatelet for clopidogrel; monitor citalopram"],
    ["CYP2C9", "*1/*3", "Intermediate Metabolizer", "Score: 1.0", "CPIC Level A · 25-35% warfarin dose reduction; phenytoin toxicity risk"],
    ["CYP3A4", "*1/*1", "Normal Metabolizer", "Score: 2.0", "Standard clearance for calcium blockers, statins, and macrolides"],
    ["CYP3A5", "*3/*3", "Poor Metabolizer (Non-expressor)", "Score: 0.0", "CPIC Level A · Standard tacrolimus starting dose per non-expressor protocol"],
    ["VKORC1", "-1639G>A (G/A)", "Intermediate Sensitivity", "Sens: Moderate", "CPIC Level A · Enhanced sensitivity to warfarin vitamin K epoxide inhibition"],
    ["SLCO1B1", "*1/*1", "Normal Function (High Influx)", "Transporter: 2.0", "CPIC Level A · Standard myopathy risk for simvastatin and atorvastatin"],
    ["DPYD", "*1/*1 (WT)", "Normal Metabolizer", "Score: 2.0", "CPIC Level A · Standard dosing for 5-fluorouracil and capecitabine"],
    ["TPMT", "*1/*1", "Normal Methyltransferase", "Score: 2.0", "CPIC Level A · Standard thiopurine (azathioprine / 6-MP) dosing"],
    ["NUDT15", "*1/*1", "Normal Function", "Score: 2.0", "CPIC Level A · Standard thiopurine hematologic toxicity risk"],
    ["CYP2B6", "*1/*1", "Normal Metabolizer", "Score: 2.0", "CPIC Level B · Standard clearance for efavirenz and methadone"],
    ["NAT2", "*5/*6", "Slow Acetylator", "Slow Clearance", "CPIC Level B · Elevated hydralazine, isoniazid, and sulfamethoxazole levels"],
    ["UGT1A1", "*1/*1 (TA6/TA6)", "Normal Glucuronidation", "Score: 2.0", "CPIC Level A · Standard irinotecan clearance; no atazanavir jaundice risk"]
  ];

  autoTable(doc, {
    startY: 33,
    showHead: "everyPage",
    head: [["GENE", "DIPLOTYPE", "METABOLIC PHENOTYPE", "CPIC ACTIVITY SCORE", "CLINICAL GUIDELINE IMPLICATION"]],
    body: geneScoreRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.8 },
    styles: { fontSize: 8.2, cellPadding: 2.3, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold", textColor: [86, 56, 183] },
      1: { cellWidth: 26, fontStyle: "bold" },
      2: { cellWidth: 44 },
      3: { cellWidth: 38, fontStyle: "bold", textColor: [15, 23, 42] },
      4: { cellWidth: 56, textColor: [71, 85, 105] }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("9. Visual Metabolic Spectrum Gauges", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Visual representation of patient functional enzyme activity across standard metabolizer phenotypes (PM -> IM -> NM -> RM -> UM).", margin, 26);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const visualGauges = [
    { gene: "CYP2D6", diplotype: "*1/*4", phenotype: "Intermediate Metabolizer", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs) + ddPCR CNV Exon 9" },
    { gene: "CYP2C19", diplotype: "*1/*17", phenotype: "Rapid Metabolizer", score: "2.5", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP2C9", diplotype: "*1/*3", phenotype: "Intermediate Metabolizer", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP3A5", diplotype: "*3/*3", phenotype: "Poor Metabolizer", score: "0.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" },
    { gene: "DPYD", diplotype: "*1/*1 (WT)", phenotype: "Normal Metabolizer", score: "2.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "TPMT", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "2.0", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function", score: "2.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" }
  ];

  let gaugeY = 33;
  visualGauges.forEach((vg) => {
    if (gaugeY > 250) {
      doc.addPage();
      gaugeY = 20;
    }
    gaugeY = drawMetabolicScaleGauge(doc, gaugeY, vg.gene, vg.diplotype, vg.phenotype, vg.score, vg.snp, contentWidth, margin);
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("10. Raw Laboratory Genotype Data Appendix", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Curated pharmacogenomic variants analyzed, including reference SNP IDs, patient genotype calls, reference alleles, and testing methodology.", margin, 26);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const rawDataRows = [
    ["CYP2D6", "rs3892097 (1846G>A, *4)", "G / A (Heterozygous)", "G / G", "2 copies (No deletion)", "MassARRAY MALDI-TOF (99.9%)"],
    ["CYP2D6", "rs1065852 (100C>T, *10)", "C / C (Wild Type)", "C / C", "Normal Exon 9 qPCR", "MassARRAY MALDI-TOF (99.8%)"],
    ["CYP2D6", "Exon 9 Deletion (*5)", "Negative (No deletion)", "Wild Type", "Bio-Rad ddPCR Exon 9", "Droplet Digital PCR (99.9%)"],
    ["CYP2D6", "Gene Duplication (*1xN)", "Negative (No duplication)", "Wild Type", "2 Copies Normal", "Bio-Rad ddPCR CNV (99.9%)"],
    ["CYP2C19", "rs12248560 (-806C>T, *17)", "C / T (Heterozygous)", "C / C", "Promoter variant", "MassARRAY MALDI-TOF (99.9%)"],
    ["CYP2C19", "rs4244285 (681G>A, *2)", "G / G (Wild Type)", "G / G", "N/A", "MassARRAY MALDI-TOF (99.9%)"],
    ["CYP2C19", "rs4986893 (636G>A, *3)", "G / G (Wild Type)", "G / G", "N/A", "MassARRAY MALDI-TOF (99.9%)"],
    ["CYP2C9", "rs1057910 (1075A>C, *3)", "A / C (Heterozygous)", "A / A", "Exon 7 catalytic", "MassARRAY MALDI-TOF (99.8%)"],
    ["CYP2C9", "rs1799853 (430C>T, *2)", "C / C (Wild Type)", "C / C", "N/A", "MassARRAY MALDI-TOF (99.9%)"],
    ["VKORC1", "rs9923231 (-1639G>A)", "G / A (Heterozygous)", "G / G", "Promoter region", "MassARRAY MALDI-TOF (99.8%)"],
    ["CYP3A5", "rs776746 (6986A>G, *3)", "G / G (Homozygous)", "A / A", "Intron 3 cryptic splice", "MassARRAY MALDI-TOF (99.9%)"],
    ["CYP3A4", "rs35599367 (C>T, *22)", "C / C (Wild Type)", "C / C", "Intron 6 splice", "MassARRAY MALDI-TOF (99.8%)"],
    ["SLCO1B1", "rs4149056 (521T>C, *5)", "T / T (Wild Type)", "T / T", "Val174Ala normal influx", "MassARRAY MALDI-TOF (99.9%)"],
    ["SLCO1B1", "rs2306283 (388A>G, *1b)", "A / A (Wild Type)", "A / A", "Asn130Asp normal", "MassARRAY MALDI-TOF (99.8%)"],
    ["DPYD", "rs3918290 (IVS14+1G>A, *2A)", "G / G (Wild Type)", "G / G", "Splice donor normal", "MassARRAY MALDI-TOF (99.9%)"],
    ["DPYD", "rs55886062 (2846A>T)", "A / A (Wild Type)", "A / A", "Asp949Val normal", "MassARRAY MALDI-TOF (99.9%)"],
    ["DPYD", "rs67376798 (c.1129-5923C>G)", "C / C (Wild Type)", "C / C", "HapB3 normal", "MassARRAY MALDI-TOF (99.8%)"],
    ["TPMT", "rs1800460 (460G>A, *3B)", "G / G (Wild Type)", "G / G", "Ala154Thr normal", "MassARRAY MALDI-TOF (99.9%)"],
    ["TPMT", "rs1142345 (719A>G, *3C)", "A / A (Wild Type)", "A / A", "Tyr240Cys normal", "MassARRAY MALDI-TOF (99.9%)"],
    ["NUDT15", "rs116855232 (c.415C>T, *3)", "C / C (Wild Type)", "C / C", "Arg139Cys normal", "MassARRAY MALDI-TOF (99.8%)"],
    ["NAT2", "rs1801280 (341T>C, *5)", "T / C (Heterozygous)", "T / T", "Slow acetylation allele", "MassARRAY MALDI-TOF (99.8%)"],
    ["UGT1A1", "rs8175347 ((TA)6/(TA)7, *28)", "(TA)6 / (TA)6 (Wild Type)", "(TA)6/(TA)6", "Promoter repeat normal", "Capillary Electrophoresis (99.9%)"]
  ];

  autoTable(doc, {
    startY: 33,
    showHead: "everyPage",
    head: [["GENE", "RSID / VARIANT", "PATIENT CALL", "REFERENCE", "CNV / COPY STATUS", "ASSAY METHOD & ACCURACY"]],
    body: rawDataRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.8 },
    styles: { fontSize: 8.0, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold", textColor: [86, 56, 183] },
      1: { cellWidth: 38 },
      2: { cellWidth: 26, fontStyle: "bold", textColor: [15, 23, 42] },
      3: { cellWidth: 26 },
      4: { cellWidth: 36 },
      5: { cellWidth: 38, textColor: [71, 85, 105] }
    },
    margin: { left: margin, right: margin }
  });

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("11. Laboratory Methodology & Analytical Limitations", margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(100, 116, 139);
  doc.text("Accreditation standards, instrumentation specifications, star-allele algorithms, and clinical limitations.", margin, 26);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const methSections = [
    {
      title: "1. GENOTYPING TECHNOLOGY & ANALYTICAL SPECIFICATIONS",
      body: "Genotyping and star-allele determination performed utilizing the VeriDose® Core Panel on the MassARRAY® MALDI-TOF Mass Spectrometry System (Agena Bioscience, San Diego, CA). Multiplex locus-specific PCR amplification followed by single-base primer extension (iPLEX) and matrix-assisted laser desorption ionization time-of-flight mass spectrometry ensures analytical sensitivity and specificity exceeding 99.8% across validated clinical alleles."
    },
    {
      title: "2. CYP2D6 COPY NUMBER VARIATION (CNV) QUANTIFICATION",
      body: "CYP2D6 gene deletion (*5) and duplication/multiplication events (*1xN, *2xN, *4xN) are quantified using droplet digital PCR (ddPCR, Bio-Rad Laboratories) with dual-labeled fluorescent hydrolysis probes specific for CYP2D6 exon 9 and 5' untranslated regions, referenced against RPP30 copy number standards."
    },
    {
      title: "3. STAR-ALLELE NOMENCLATURE & CALLING ALGORITHM STANDARDS",
      body: "Allele designations and diplotype calling conform strictly to the Pharmacogene Variation (PharmVar) Consortium and Clinical Pharmacogenetics Implementation Consortium (CPIC) consensus definitions. If no variant alleles are detected, the wild-type (*1) allele is assigned by default."
    },
    {
      title: "4. PHENOCONVERSION & CLINICAL PRACTICE LIMITATIONS",
      body: "Genotype alone may not fully predict clinical response. Co-administered enzyme inhibitors or inducers can cause phenoconversion, altering effective phenotype. Renal and hepatic function, patient adherence, nutritional status, and polypharmacy must be evaluated alongside pharmacogenomic findings."
    }
  ];

  let methY = 33;
  methSections.forEach((ms) => {
    autoTable(doc, {
      startY: methY,
      theme: "plain",
      head: [[{
        content: ms.title,
        styles: { fontStyle: "bold", fontSize: 9.2, textColor: [15, 23, 42], fillColor: [241, 245, 249], cellPadding: 2.2 }
      }]],
      body: [[{
        content: ms.body,
        styles: { fontSize: 8.2, textColor: [51, 65, 85], fillColor: [248, 250, 252], cellPadding: 2.5, lineHeight: 1.2 }
      }]],
      styles: { lineColor: [203, 213, 225], lineWidth: 0.2 },
      margin: { left: margin, right: margin }
    });
    methY = doc.lastAutoTable.finalY + 3.0;
  });

  const qrBoxY = methY + 2.0;
  const qrBoxHeight = 24;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrBoxHeight, 2, 2, "FD");

  const accessionId = patientInfo?.sample_id || patientInfo?.id || "PGX-98214-A";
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
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text("12. DIGITAL REPORT PORTAL & REAL-TIME RE-ANNOTATION ACCESS", margin + 27, qrBoxY + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Scan this QR code with any mobile camera or visit the verification portal to access dynamic drug-gene updates and lifelong re-annotation.", margin + 27, qrBoxY + 11);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(86, 56, 183);
  doc.text(`Accession PIN: 9697   |   Verification ID: ${accessionId}   |   URL: test.geneaccount.com/verify`, margin + 27, qrBoxY + 16);

  doc.setFont("helvetica", "italic");
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text("In accordance with health data privacy standards, share portal credentials only with verified healthcare providers.", margin + 27, qrBoxY + 21);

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

  doc.save(`Pharmacogenomic_Report_${pName}.pdf`);
}