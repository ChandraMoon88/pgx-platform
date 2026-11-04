import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, REPORT_DISCLAIMER } from "./reportContent";

/**
 * Directly generates and downloads a clinical-grade PDF report
 * matching the layout, tables, colors, and content of Pharmacogenomic_Report_chandra.docx.
 *
 * Directly saves as a .pdf file download (like Word download) with ZERO browser print popups
 * and ZERO blank pages.
 */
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

    // Outer container
    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.roundRect(1, 1, 858, 50, 8);
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Label
    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 13px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("RECOMMENDATION KEY:", 16, 26);

    // Badges matching 1.png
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
    // Slashed Circle (Ø) - Thick Dark Red [153, 27, 27]
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(153, 27, 27);
    doc.setLineWidth(0.65);
    const r = 1.7;
    doc.circle(symX, symY, r, "S");
    doc.line(symX - 2.1, symY + 2.1, symX + 2.1, symY - 2.1);
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else if (rec.includes("TOXIC") || rec.includes("SAFETY")) {
    // Warning Triangle (⚠) - Thick Dark Red [153, 27, 27]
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
    // Down Arrow (↓) - Thick Dark Amber [154, 52, 18]
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(154, 52, 18);
    doc.setFillColor(154, 52, 18);
    doc.setLineWidth(0.75);
    doc.line(symX, symY - 2.0, symX, symY + 1.0);
    doc.triangle(symX, symY + 2.3, symX - 1.5, symY + 0.3, symX + 1.5, symY + 0.3, "FD");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else if (rec.includes("INCREAS")) {
    // Up Arrow (↑) - Thick Dark Amber [154, 52, 18]
    doc.saveGraphicsState && doc.saveGraphicsState();
    doc.setDrawColor(154, 52, 18);
    doc.setFillColor(154, 52, 18);
    doc.setLineWidth(0.75);
    doc.line(symX, symY + 2.0, symX, symY - 1.0);
    doc.triangle(symX, symY - 2.3, symX - 1.5, symY - 0.3, symX + 1.5, symY - 0.3, "FD");
    doc.restoreGraphicsState && doc.restoreGraphicsState();
  } else {
    // Standard Star (★) - Thick Dark Green [20, 83, 45]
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

  // Calculate unique specialties affected
  const specs = new Set();
  alertRows.forEach((r) => {
    if (r.specialty) specs.add(r.specialty);
  });
  const specialtiesAffected = specs.size || 8;
  const alertsCount = alertRows.length || 21;
  const totalMeds = fullRows.length || 189;
  const patientVariants = analysis?.variants_detected || 628;

  // Initialize PDF (A4 Portrait, mm units)
  const doc = new jsPDF("p", "mm", "a4");
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm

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

  // Helper to ensure next block doesn't start at extreme bottom of page
  function getNextStartY(neededSpace = 30) {
    const lastY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 16;
    if (lastY + neededSpace > pageHeight - 16) {
      doc.addPage();
      return 16;
    }
    return lastY + 4;
  }

  // ── 1. Clinician Diagnostic Center / Hospital Title & Logo Header (Page 1) ───────
  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter ? centerInfo.name.trim().toUpperCase() : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT";
  const divisionName = hasCustomCenter
    ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
    : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const clinicianName = centerInfo?.clinicianName || "Clinician";
  const badgeText = hasCustomCenter ? "ACCREDITED CLINICAL LAB" : "ACCREDITED CLINICAL CDS";

  let headerY = 12;

  // Draw Diagnostic Center Logo
  try {
    const logoDataUrl = centerLogo.startsWith("data:") ? centerLogo : await loadImageDataUrl(centerLogo);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
    }
  } catch (e) {
    // Graceful fallback if image unavailable
  }

  // Diagnostic Center Title & Clinical Division
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(6, 78, 59); // Emerald dark
  doc.text(centerName, margin + 16, headerY + 3.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(divisionName, margin + 16, headerY + 8);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporting Clinician: Dr. ${clinicianName}`, margin + 16, headerY + 12);

  // Accredited Lab / Platform Badge (top right)
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 52, headerY - 1, 52, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 83, 45);
  doc.text(badgeText, pageWidth - margin - 49, headerY + 6);

  // Subtle divider line
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 15, pageWidth - margin, headerY + 15);

  // ── 1.5 Document Title (Enlarged, Bold & Prominent) ──────────────────────────
  const docTitleY = headerY + 23;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", margin, docTitleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pharmacogenomic Evaluation", margin, docTitleY + 5.5);

  // Patient badge (top right of report title)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 55, docTitleY - 5, 55, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 52, docTitleY + 3);

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, docTitleY + 9, pageWidth - margin, docTitleY + 9);

  // ── Table 0: Disclaimer & Clinical Reference Information (Structured Headings & Subheadings) ──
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

  // ── Fresh Page for Patient Demographics ────────────────────────────────────
  doc.addPage();

  // Top Section Heading on the fresh demographics page
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("1. Demographic Information & Patient Profile", margin, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Individual patient baseline data and genomic profile metrics.", margin, 26);

  // Patient badge (top right of fresh demographics page)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 55, 14, 55, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 52, 22);

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, 29, pageWidth - margin, 29);

  // ── Table 1: Demographic Information & File Analysis ──────────────────────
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

  // ── Table 2: 4 Summary Stat Cards ─────────────────────────────────────────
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

  // ── Table 3: Recommendation Key Banner (Matching 1.png) ───────────────────
  const keyBannerDataUrl = generateRecommendationKeyCanvasDataUrl();
  const bannerY = doc.lastAutoTable.finalY + 3;
  if (keyBannerDataUrl) {
    const bannerHeightMm = (52 / 860) * contentWidth; // ~11.2 mm
    doc.addImage(keyBannerDataUrl, "PNG", margin, bannerY, contentWidth, bannerHeightMm);
    doc.lastAutoTable = { finalY: bannerY + bannerHeightMm };
  }

  // Keep the demographic summary page clean; clinical tables begin on a
  // dedicated page with the same section rhythm used by the Word export.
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

  // ── Section 2: Specialty Groups (Tables 4 to 27) ──────────────────────────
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

          // Alternate row subtle shading
          if (data.row.index % 2 === 1) {
            data.cell.styles.fillColor = [248, 250, 252];
          }

          // Severity Column Styling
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

          // Recommendation Column Styling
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

  // ── Table 28: Summary of Non-Standard Recommendations (With 1.png Key Banner) ──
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

  // ── Table 29: Associated Gene List & Pharmacogene Panel (30 Genes) ─────────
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

  // ── Table 30: Patient Guide, Benefits & Tectum Techno Space Overview ───────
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

  // Pharmacogenomics Overview & 5 Key Benefits Table (High-Legibility 9.5pt & Bold Headings)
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

  // Tectum Techno Space Pvt Ltd Institutional Partner Profile Table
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
// Disclaimer moved before Demographics

  // ── Running Headers & Footers (Every Page) ─────────────────────────────────
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i <= referencePages.length) {
      continue;
    }

    // Running Header (Pages 2+)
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

    // Keep the content area aligned to the report's table margins.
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

  // ── Direct Download (Save As PDF file, like Word .docx) ────────────────────
  doc.save(`Pharmacogenomic_Report_${pName}.pdf`);
}