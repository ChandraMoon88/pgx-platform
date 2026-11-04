import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { REPORT_DISCLAIMER } from "./reportContent";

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
    reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
    centerName = "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName = "Dr. Harsha Vardhan",
    centerLogo = "/tectum-logo.png",
    concomitantMeds = [],
    profile = {},
    statusAssessment = "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
    mechanismFinding = "The identified CYP2C19 genotype indicates reduced conversion of clopidogrel into its active metabolite, potentially resulting in reduced antiplatelet response.",
    clinicalRecommendation = "For patients with acute coronary syndrome or undergoing percutaneous coronary intervention (PCI), consider an alternative antiplatelet medication, such as prasugrel or ticagrelor, subject to clinical suitability, contraindications and treating clinician approval.",
    caseStatus = "Draft",
    signoffInfo = null,
  } = reportData;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm

  // Clean patient name
  const pName = (patientId || "Aarav Mehta").split("(")[0].trim() || "Aarav Mehta";

  // Clean clinician name to avoid duplicate "Dr."
  const cleanDoc = (clinicianName || "").replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Dr. Harsha Vardhan";

  // =========================================================================
  // PAGES 1 & 2: FOUNDATIONAL REFERENCE GUIDES (FULL-BLEED A4)
  // =========================================================================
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

  // Ensure Page 3 begins fresh
  if (doc.internal.getNumberOfPages() < 3) {
    while (doc.internal.getNumberOfPages() < 3) {
      doc.addPage();
    }
  }

  // Set active page to 3 for Institutional Header & Disclaimer
  doc.setPage(3);

  // =========================================================================
  // PAGE 3: INSTITUTIONAL HEADER, DOCUMENT TITLE & CLINICAL DISCLAIMER
  // =========================================================================
  let headerY = 12;

  // Diagnostic Center Logo
  try {
    const logoUrl = centerLogo || "/tectum-logo.png";
    const logoDataUrl = logoUrl.startsWith("data:") ? logoUrl : await loadImageDataUrl(logoUrl);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, headerY - 1, 13, 13);
    }
  } catch (e) {
    // Graceful fallback
  }

  // Diagnostic Center Title & Clinical Division
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(6, 78, 59); // Emerald dark
  doc.text(centerName.toUpperCase(), margin + 16, headerY + 3.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Clinical Pharmacogenomics Laboratory • Molecular Diagnostics Division", margin + 16, headerY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Reporting Attending Clinician: ${docDisplay}`, margin + 16, headerY + 12);

  // Accredited Lab Badge (Top Right)
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 52, headerY - 1, 52, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 83, 45);
  doc.text("ACCREDITED CLINICAL LAB", pageWidth - margin - 49, headerY + 6);

  // Divider Line
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.6);
  doc.line(margin, headerY + 15, pageWidth - margin, headerY + 15);

  // Document Title Banner
  const docTitleY = headerY + 23;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(86, 56, 183); // Purple #5638B7
  doc.text("PHARMACOGENOMICS REPORT", margin, docTitleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Comprehensive Star-Allele Clinical Pharmacogenomic Evaluation", margin, docTitleY + 5.5);

  // Patient badge (top right of report title)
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

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, docTitleY + 9, pageWidth - margin, docTitleY + 9);

  // Table 0: Disclaimer & Clinical Reference Information (Matching ExportPDF.js)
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

  // =========================================================================
  // PAGE 4: PATIENT DEMOGRAPHICS, SUMMARY METRICS & RECOMMENDATION KEY
  // =========================================================================
  doc.addPage();
  const page4Start = 16;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("1. Demographic Information & Patient Profile", margin, page4Start + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Individual patient baseline data and genomic profile metrics.", margin, page4Start + 8.5);

  // Patient badge
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, page4Start - 3, pillW, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(patientText, pillX + 4, page4Start + 5);

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, page4Start + 12, pageWidth - margin, page4Start + 12);

  // Table 1: Demographics Information Table (3 columns grid)
  const isApproved = caseStatus === "Approved";
  autoTable(doc, {
    startY: page4Start + 15,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Patient Demographics", "Clinical Parameters", "Genomic Evaluation"]],
    body: [
      [
        `PATIENT / CLINIC NAME\n${pName}`,
        `AGE\n58 years`,
        `GENDER\nMale`,
      ],
      [
        `HEIGHT\n168 cm`,
        `WEIGHT\n72 kg`,
        `DATE OF BIRTH\n1968-04-12`,
      ],
      [
        `PRIMARY MEDICINE UNDER EVALUATION\n${profile.drug || "Clopidogrel"} (${profile.gene || "CYP2C19"})`,
        `REPORT ID & VERSION\n${reportId} (${isApproved ? "v1.0 Signed" : "v1.0 Draft"})`,
        `REPORT DATE\n${reportDate}`,
      ],
    ],
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 2.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontSize: 8.5,
      cellPadding: 3,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: "linebreak",
    },
    columnStyles: {
      0: { cellWidth: 62 },
      1: { cellWidth: 62 },
      2: { cellWidth: 62 },
    },
  });

  const demoBottomY = doc.lastAutoTable.finalY + 8;

  // Table 2: 4 Summary Metric Cards (Matching Gene-to-Drug Table 2)
  const isRed = (statusAssessment || "").includes("RED");
  const isOrange = (statusAssessment || "").includes("ORANGE");

  autoTable(doc, {
    startY: demoBottomY,
    margin: { left: margin, right: margin },
    theme: "plain",
    body: [
      [
        {
          content: `${profile.drug || "Clopidogrel"}\nEVALUATED TARGET MEDICATION`,
          styles: { fontStyle: "bold", fontSize: 10, textColor: [37, 99, 235], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${profile.gene || "CYP2C19"} ${profile.genotype || "*1/*2"}\nIDENTIFIED DIPLOTYPE`,
          styles: { fontStyle: "bold", fontSize: 10, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${profile.phenotype || "Intermediate Metabolizer"}\nMETABOLIZER PHENOTYPE`,
          styles: { fontStyle: "bold", fontSize: 9.5, textColor: [15, 23, 42], fillColor: [248, 250, 252], cellPadding: 3.5, lineColor: [203, 213, 225], lineWidth: 0.2 }
        },
        {
          content: `${isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED"}\nCLINICAL ACTION`,
          styles: {
            fontStyle: "bold",
            fontSize: 9.5,
            textColor: isRed ? [220, 38, 38] : isOrange ? [234, 88, 12] : [22, 163, 74],
            fillColor: isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : [240, 253, 244],
            cellPadding: 3.5,
            lineColor: isRed ? [254, 202, 202] : isOrange ? [254, 215, 170] : [187, 247, 208],
            lineWidth: 0.3
          }
        },
      ]
    ]
  });

  const cardsBottomY = doc.lastAutoTable.finalY + 8;

  // Table 3: Recommendation Key Banner (Matching Gene-to-Drug Table 3)
  autoTable(doc, {
    startY: cardsBottomY,
    margin: { left: margin, right: margin },
    theme: "plain",
    body: [
      [
        {
          content: "RECOMMENDATION KEY:   [STANDARD ★]   [LACK OF EFFICACY Ø]   [TOXICITY ⚠]   [REDUCE ↓]   [INCREASE ↑]",
          styles: {
            fontStyle: "bold",
            fontSize: 8,
            textColor: [15, 23, 42],
            fillColor: [248, 250, 252],
            cellPadding: 3,
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
            halign: "center"
          }
        }
      ]
    ]
  });

  // =========================================================================
  // PAGE 5: PRESCRIPTION SCREENING, GENETIC PROFILE & CLINICAL GUIDANCE
  // =========================================================================
  doc.addPage();
  let cursorY = 16;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("2. Prescription Screening & Clinical Evaluations", margin, cursorY + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Precision medication screening, star-allele findings, and actionable prescribing guidance.", margin, cursorY + 8.5);

  // Patient badge
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, cursorY - 3, pillW, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(patientText, pillX + 4, cursorY + 5);

  // Purple divider line
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(margin, cursorY + 12, pageWidth - margin, cursorY + 12);

  cursorY += 16;

  // Section 2: Prescription Screening Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text("2. PRESCRIPTION SCREENING & DRUG–GENE MATCHING", margin, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const narrative1 =
    "The Tectum PGx Intelligence Engine screens prescribed medications against established pharmacogenomic drug–gene associations to identify medicines requiring genetic assessment.";
  const splitNarrative1 = doc.splitTextToSize(narrative1, contentWidth);
  doc.text(splitNarrative1, margin, cursorY);
  cursorY += splitNarrative1.length * 3.8 + 3;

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
      0: { cellWidth: 62, fontStyle: "bold" },
      1: { cellWidth: 62 },
      2: { cellWidth: 62, fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 2) {
        const text = String(data.cell.raw || "");
        if (text.includes("🔴")) {
          data.cell.styles.textColor = [153, 27, 27];
        } else if (text.includes("🟠")) {
          data.cell.styles.textColor = [154, 52, 18];
        } else if (text.includes("🟢")) {
          data.cell.styles.textColor = [22, 101, 52];
        }
      }
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 3: Genetic Variant & Star-Allele Profile Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text("3. GENETIC VARIANT & STAR-ALLELE PROFILE", margin, cursorY);
  cursorY += 5;

  const variantBody = [
    ["Evaluated Medication", profile.drug || "Clopidogrel"],
    ["Target Pharmacogene", profile.gene || "CYP2C19"],
    ["Relevant Variant Marker", profile.variant || "rs4244285"],
    ["Detected Star-Allele", profile.allele || "*2"],
    ["Genotype / Diplotype", profile.genotype || "*1/*2"],
    ["Metabolizer Phenotype", profile.phenotype || "Intermediate Metabolizer"],
    ["Predicted Enzyme Activity", profile.activity || "Reduced"],
    ["Testing Laboratory & Assay Method", `${profile.labName || "Vijaya Diagnostics"} (${profile.labMethod || "Targeted Genotyping Real-Time PCR"})`],
    ["Sample Accession ID & Result Date", `${profile.sampleId || "DNA-2026-CYP-0881"} (Date: ${profile.resultDate || reportDate})`],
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

  // Section 4: Clinical Decision & Prescribing Guidance
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text("4. CLINICAL DECISION & PRESCRIBING GUIDANCE", margin, cursorY);
  cursorY += 5;

  // Status Banner
  const assessColor = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...assessColor);
  doc.text(statusAssessment, margin, cursorY);
  cursorY += 5;

  // Mechanism Finding Narrative
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const splitMech = doc.splitTextToSize(mechanismFinding, contentWidth);
  doc.text(splitMech, margin, cursorY);
  cursorY += splitMech.length * 3.8 + 4;

  // Recommendation Callout Box
  const splitRec = doc.splitTextToSize(clinicalRecommendation, contentWidth - 12);
  const recBoxHeight = splitRec.length * 3.8 + 10;

  // Check if callout box fits on page
  if (cursorY + recBoxHeight > pageHeight - 20) {
    doc.addPage();
    cursorY = 16;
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

  // Prescriber Sign-off Certificate Box (if approved)
  if (signoffInfo) {
    if (cursorY + 22 > pageHeight - 20) {
      doc.addPage();
      cursorY = 16;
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

  // Important Notice Box
  const noticeBodyText =
    "Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.";
  const splitNotice = doc.splitTextToSize(noticeBodyText, contentWidth - 12);
  const noticeHeight = splitNotice.length * 3.4 + 8;

  if (cursorY + noticeHeight > pageHeight - 16) {
    doc.addPage();
    cursorY = 16;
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

  // Running Footer on Pages 3 and later (skipping pages 1 & 2 full-bleed reference guides)
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    if (i <= 2) continue; // Skip reference pages 1 and 2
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
