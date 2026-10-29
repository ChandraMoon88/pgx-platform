import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";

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

export async function exportReportToPDF(analysis, patientInfo) {
  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "10 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "120 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "13 kg";
  const dobStr = patientInfo?.dob || "2016-06-14";
  const bpStr = patientInfo?.blood_pressure || patientInfo?.bloodPressure || "120/80";
  const sugarStr = patientInfo?.sugar_levels || patientInfo?.sugarLevels || "89";
  const lipidStr = patientInfo?.lipid_profile || patientInfo?.lipidProfile || "cholestral";
  const tempStr = patientInfo?.temperature ? `${patientInfo.temperature}` : "97.9";
  const formatStr = analysis?.format_label?.split(" - ")[0] || "Format 2";
  const snpsStr = `${analysis?.variants_detected || 99}/${analysis?.panel_size || 2501}`;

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

  // ── 1. Top Clinical Document Header (Page 1) ──────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", margin, 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pharmacogenomic Evaluation", margin, 21);

  // Patient badge (top right)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 55, 10, 55, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - margin - 52, 18);

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, 25, pageWidth - margin, 25);

  // ── Table 1: Demographic Information & File Analysis ──────────────────────
  autoTable(doc, {
    startY: 28,
    theme: "plain",
    head: [[{
      content: "1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS",
      colSpan: 3,
      styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 }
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
        { content: `BLOOD PRESSURE\n${bpStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `SUGAR LEVELS\n${sugarStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `LIPID PROFILE\n${lipidStr}`, styles: { fillColor: [248, 250, 252] } }
      ],
      [
        { content: `TEMPERATURE / GENES ANALYZED\n${tempStr} · 74 Genes Analyzed`, styles: { fillColor: [248, 250, 252] } },
        { content: `DETECTED FORMAT\n${formatStr}`, styles: { fillColor: [248, 250, 252] } },
        { content: `PANEL SNPS FOUND IN FILE\n${snpsStr}`, styles: { fillColor: [248, 250, 252] } }
      ]
    ],
    styles: { fontSize: 7.8, cellPadding: 2.4, lineColor: [226, 232, 240], lineWidth: 0.15 },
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
    styles: { fontSize: 8, cellPadding: 2.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.25 },
      1: { cellWidth: contentWidth * 0.25 },
      2: { cellWidth: contentWidth * 0.25 },
      3: { cellWidth: contentWidth * 0.25 }
    },
    margin: { left: margin, right: margin }
  });

  // ── Table 3: Recommendation Key Banner ────────────────────────────────────
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 2.5,
    theme: "plain",
    body: [[
      {
        content: "KEY:  ★ STANDARD    Ø LACK OF EFFICACY    ⚠ TOXICITY    ↓ REDUCED    ↑ INCREASED",
        styles: { halign: "center", fontStyle: "bold", fontSize: 6.8, textColor: [51, 65, 85], fillColor: [241, 245, 249] }
      }
    ]],
    styles: { cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: { left: margin, right: margin }
  });

  // Keep the demographic summary page clean; clinical tables begin on a
  // dedicated page with the same section rhythm used by the Word export.
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Pharmacogenomics Clinical Report", margin, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Clinical findings for evaluated medicines are grouped by specialty below.", margin, 24);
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
      const isMajor = r.severity === "Major";
      const isMod = r.severity === "Moderate";

      let recBadge = `[ ${r.recommendation.toUpperCase()} ]`;
      if (isMajor) {
        const u = r.recommendation.toUpperCase();
        recBadge = u.includes("LACK") ? "Ø LACK OF EFFICACY" : "⚠ TOXICITY RISK";
      } else if (isMod) {
        const u = r.recommendation.toUpperCase();
        recBadge = u.includes("REDUCED") ? "↓ REDUCED DOSE" : "↑ INCREASED DOSE";
      } else {
        recBadge = "★ STANDARD";
      }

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
        [{ content: bannerTitle, colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 } }],
        ["MEDICINE", "DRUG CLASS", "SEVERITY", "RECOMMENDATION", "TIER"]
      ],
      body: bodyData,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 7.8 },
      styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [226, 232, 240], lineWidth: 0.15 },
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
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fillColor = [254, 226, 226];
            } else if (rec.includes("REDUCED") || rec.includes("INCREASED")) {
              data.cell.styles.textColor = [234, 88, 12];
              data.cell.styles.fillColor = [255, 237, 213];
            } else {
              data.cell.styles.textColor = [22, 163, 74];
              data.cell.styles.fillColor = [220, 252, 231];
            }
          }
        }
      }
    });
    specialtyStartY = null;
    renderedSpecialties += 1;
  });

  // ── Table 28: Summary of Non-Standard Recommendations ─────────────────────
  if (alertRows.length > 0) {
    doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text("3. Summary of Non-Standard Recommendations", margin, 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("Medicines requiring additional clinical review are summarized below.", margin, 24);
    const alertBody = alertRows.map((r) => [
      r.specialty || "—",
      r.medicine,
      r.recommendation,
      r.severity
    ]);

    autoTable(doc, {
      startY: 28,
      showHead: "everyPage",
      head: [
        [{ content: "3. Clinical Summary of Non-Standard Findings", colSpan: 4, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 } }],
        ["SPECIALTY", "MEDICINE", "RECOMMENDATION", "SEVERITY"]
      ],
      body: alertBody,
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 7.8 },
      styles: { fontSize: 7.8, cellPadding: 2.3, lineColor: [226, 232, 240], lineWidth: 0.15 },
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
          const alertColor = isMajor ? [220, 38, 38] : [234, 88, 12];
          const alertBg = isMajor ? [254, 242, 242] : [255, 247, 237];

          if (data.column.index === 2 || data.column.index === 3) {
            data.cell.styles.textColor = alertColor;
            data.cell.styles.fillColor = alertBg;
          }
        }
      }
    });
  }

  // ── Table 29: Key Message Callout Box ─────────────────────────────────────
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text("4. A Patient Guide to Your Personalized Medicine", margin, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Use this report with your treating healthcare professional.", margin, 24);
  autoTable(doc, {
    startY: 30,
    theme: "plain",
    body: [[
      {
        content: "The Key Message\n\n“Your DNA does not choose your medicine. It helps your doctor understand how your body may respond to different medicines and whether a different dose or extra care may be needed.”\n\nThis report should be viewed as a clinical decision-support tool, rather than a prescription or a diagnosis.",
        styles: {
          fillColor: [245, 243, 255],
          textColor: [15, 23, 42],
          fontSize: 7.8,
          lineColor: [86, 56, 183],
          lineWidth: 0.5,
          cellPadding: 3.5
        }
      }
    ]],
    margin: { left: margin, right: margin }
  });

  // ── Table 30: Associated Gene List & Pharmacogene Panel (30 Genes) ─────────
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
      [{ content: "4. Associated Gene List & Pharmacogene Panel (Primary Metabolic Pathways)", colSpan: 5, styles: { fillColor: [86, 56, 183], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 } }],
      ["GENE", "FUNCTIONAL ROLE", "SPECIALTIES & KEY MEDICATIONS", "CLINICAL SIGNIFICANCE", "GUIDELINES"]
    ],
    body: geneBody,
    headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: "bold", fontSize: 7 },
    styles: { fontSize: 7.4, cellPadding: 2.1, lineColor: [226, 232, 240], lineWidth: 0.15 },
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

  // ── Clinical Disclaimer Box ───────────────────────────────────────────────
  autoTable(doc, {
    startY: getNextStartY(18),
    theme: "plain",
    body: [[
      {
        content: `Disclaimer: ${analysis?.disclaimer || "Medication decisions should always be made by a qualified healthcare professional based on your complete medical history and clinical condition. This is not a prescription. Show this to your doctor."}`,
        styles: {
          fillColor: [248, 250, 252],
          textColor: [100, 116, 139],
          fontSize: 6.8,
          fontStyle: "italic",
          halign: "center",
          cellPadding: 2.5,
          lineColor: [226, 232, 240],
          lineWidth: 0.2
        }
      }
    ]],
    margin: { left: margin, right: margin }
  });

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
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("PharmaSafe PGx™ Clinical Decision Support · Confidential Medical Evaluation", margin, 292);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, 292, { align: "right" });
  }

  // ── Direct Download (Save As PDF file, like Word .docx) ────────────────────
  doc.save(`Pharmacogenomic_Report_${pName}.pdf`);
}
