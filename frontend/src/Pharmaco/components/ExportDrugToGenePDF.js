import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { REPORT_DISCLAIMER } from "./reportContent";

export async function exportDrugToGenePDF(reportData) {
  const {
    reportId = "TCT-PGX-2026-001",
    patientId = "PGX-2026-001 (Synthetic Demo)",
    testType = "Targeted Pharmacogenomic Assessment",
    reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
    centerName = "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName = "Dr. Harsha Vardhan",
    concomitantMeds = [],
    profile = {},
    statusAssessment = "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
    mechanismFinding = "The identified CYP2C19 genotype indicates reduced conversion of clopidogrel into its active metabolite, potentially resulting in reduced antiplatelet response.",
    clinicalRecommendation = "For patients with acute coronary syndrome or undergoing percutaneous coronary intervention (PCI), consider an alternative antiplatelet medication, such as prasugrel or ticagrelor, subject to clinical suitability, contraindications and treating clinician approval.",
  } = reportData;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 16;

  const checkPageBreak = (neededHeight) => {
    if (cursorY + neededHeight > pageHeight - 18) {
      doc.addPage();
      cursorY = 18;
      return true;
    }
    return false;
  };

  const pName = patientId.split("(")[0].trim() || "Aarav Mehta";

  // =========================================================================
  // PAGE 1: INSTITUTIONAL BRANDING, REPORT TITLE & CLINICAL DISCLAIMER
  // =========================================================================

  // Top Diagnostic Center Header Banner
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(marginX, cursorY, contentWidth, 20, 2, 2, "F");
  doc.setDrawColor(134, 239, 172);
  doc.setLineWidth(0.4);
  doc.roundedRect(marginX, cursorY, contentWidth, 20, 2, 2, "D");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(6, 78, 59); // Emerald dark
  doc.text(centerName || "TECTUM / VIJAYA DIAGNOSTIC CENTRE", marginX + 6, cursorY + 6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Clinical Pharmacogenomics Laboratory • Molecular Diagnostics Division", marginX + 6, cursorY + 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const cleanDoc = (clinicianName || "").replace(/^(dr\.?|doctor)\s+/gi, "").replace(/^(dr\.?|doctor)\s+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Dr. Harsha Vardhan";
  doc.text(`Reporting Attending Clinician: ${docDisplay}`, marginX + 6, cursorY + 16);

  // Accredited Lab Badge (Top Right)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(134, 239, 172);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - marginX - 48, cursorY + 4, 44, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 83, 45);
  doc.text("ACCREDITED CLINICAL LAB", pageWidth - marginX - 46, cursorY + 10.5);

  cursorY += 26;

  // Document Title Banner
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(86, 56, 183); // Purple #5638B7
  doc.text("PHARMACOGENOMICS REPORT", marginX, cursorY + 2);

  // Patient Pill (Top Right)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - marginX - 54, cursorY - 4, 54, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - marginX - 51, cursorY + 3);

  cursorY += 8;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Transforming Genetic Information into Personalised Medication Intelligence", marginX, cursorY);
  cursorY += 4;

  // Divider
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.8);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 8;

  // Clinical Disclaimer & Guidelines Information (Structured Sections matching Gene-to-Drug)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(6, 78, 59);
  doc.text(REPORT_DISCLAIMER.title, marginX, cursorY);
  cursorY += 7;

  REPORT_DISCLAIMER.sections.forEach((sec) => {
    checkPageBreak(25);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(sec.heading, marginX, cursorY);
    cursorY += 4.5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    if (sec.body) {
      const splitBody = doc.splitTextToSize(sec.body, contentWidth);
      doc.text(splitBody, marginX, cursorY);
      cursorY += splitBody.length * 3.8 + 3;
    }

    if (sec.paragraphs) {
      sec.paragraphs.forEach((p) => {
        const splitP = doc.splitTextToSize(p, contentWidth);
        doc.text(splitP, marginX, cursorY);
        cursorY += splitP.length * 3.8 + 2.5;
      });
      cursorY += 1.5;
    }
  });

  // =========================================================================
  // PAGE 2: FRESH PAGE FOR PATIENT DEMOGRAPHICS & CLINICAL PARAMETERS
  // =========================================================================
  doc.addPage();
  cursorY = 16;

  // Page 2 Heading
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text("1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS", marginX, cursorY + 2);

  // Patient badge
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - marginX - 54, cursorY - 4, 54, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PATIENT: ${pName.toUpperCase()}`, pageWidth - marginX - 51, cursorY + 3);

  cursorY += 8;

  // 3-Column Demographic Grid Table (matching Gene-to-Drug Table 1)
  const isApproved = reportData.caseStatus === "Approved";
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Patient Demographics", "Clinical Parameter", "Genomic Evaluation"]],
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
        `PRIMARY MEDICINE\n${profile.drug || "Clopidogrel"} (${profile.gene || "CYP2C19"})`,
        `REPORT ID & VERSION\n${reportId} (${isApproved ? "v1.0 Signed" : "v1.0 Draft"})`,
        `REPORT DATE\n${reportDate}`,
      ],
    ],
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontSize: 8.5,
      cellPadding: 3,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // 4 Summary Metric Cards (Matching Gene-to-Drug Table 2)
  const isRed = statusAssessment.includes("RED");
  const isOrange = statusAssessment.includes("ORANGE");

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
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

  cursorY = doc.lastAutoTable.finalY + 8;

  // Recommendation Key Banner (Matching Gene-to-Drug Table 3)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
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

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 2: Prescription Screening & Drug–Gene Matching
  checkPageBreak(35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("2. PRESCRIPTION SCREENING & DRUG–GENE MATCHING", marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const narrative1 =
    "The Tectum PGx Intelligence Engine screens prescribed medications against established pharmacogenomic drug–gene associations to identify medicines requiring genetic assessment.";
  const splitNarrative1 = doc.splitTextToSize(narrative1, contentWidth);
  doc.text(splitNarrative1, marginX, cursorY);
  cursorY += splitNarrative1.length * 3.8 + 3;

  const screeningBody = concomitantMeds.map((med) => [
    med.name,
    med.gene,
    med.assessment,
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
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
    },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: "bold" },
      1: { cellWidth: 65 },
      2: { fontStyle: "bold", cellWidth: "auto" },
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

  // Section 3: Genetic Variant & Star-Allele Profile
  checkPageBreak(55);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("3. GENETIC VARIANT & STAR-ALLELE PROFILE", marginX, cursorY);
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
    margin: { left: marginX, right: marginX },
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
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 65 },
      1: { cellWidth: "auto" },
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 4: Clinical Decision & Prescribing Guidance
  checkPageBreak(45);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("4. CLINICAL DECISION & PRESCRIBING GUIDANCE", marginX, cursorY);
  cursorY += 5;

  // Status Banner
  const assessColor = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...assessColor);
  doc.text(statusAssessment, marginX, cursorY);
  cursorY += 5.5;

  // Mechanism Finding Narrative
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  const splitMech = doc.splitTextToSize(mechanismFinding, contentWidth);
  doc.text(splitMech, marginX, cursorY);
  cursorY += splitMech.length * 4 + 4;

  // Recommendation Callout Box
  const splitRec = doc.splitTextToSize(clinicalRecommendation, contentWidth - 10);
  const recBoxHeight = splitRec.length * 4 + 8;
  checkPageBreak(recBoxHeight + 6);

  const calloutBg = isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : [240, 253, 244];
  const calloutLine = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];

  doc.setFillColor(...calloutBg);
  doc.roundedRect(marginX, cursorY, contentWidth, recBoxHeight, 1.5, 1.5, "F");
  doc.setFillColor(...calloutLine);
  doc.rect(marginX, cursorY, 2.5, recBoxHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...calloutLine);
  doc.text("Clinical Recommendation:", marginX + 6, cursorY + 5);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 41, 59);
  doc.text(splitRec, marginX + 6, cursorY + 9.5);
  cursorY += recBoxHeight + 8;

  // Section 5: Traffic-Light Clinical Decision Framework
  checkPageBreak(40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("5. TRAFFIC-LIGHT CLINICAL DECISION FRAMEWORK", marginX, cursorY);
  cursorY += 5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Status", "Interpretation", "System Action"]],
    body: [
      ["🟢 GREEN – Proceed", "No actionable PGx concern identified", "Standard prescribing pathway"],
      ["🔴 RED – Avoid / Alternative", "Clinically significant genetic concern", "Consider alternative medication"],
      ["🟠 ORANGE – Adjust", "Guideline-supported dose modification", "Review adjusted treatment regimen"],
    ],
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
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 55 },
      1: { cellWidth: 65 },
      2: { cellWidth: "auto" },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 0) {
        if (data.row.index === 0) data.cell.styles.textColor = [22, 101, 52];
        if (data.row.index === 1) data.cell.styles.textColor = [153, 27, 27];
        if (data.row.index === 2) data.cell.styles.textColor = [154, 52, 18];
      }
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 6: Scientific Evidence & Guideline Traceability
  checkPageBreak(50);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("6. SCIENTIFIC EVIDENCE, GUIDELINE TRACEABILITY & WORKFLOW", marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text("The interpretation framework incorporates peer-reviewed international guidelines:", marginX, cursorY);
  cursorY += 4.5;

  const evidencePoints = [
    "CPIC Guidelines: Clinical Pharmacogenetics Implementation Consortium peer-reviewed Level A guidance.",
    "PharmGKB: Curated pharmacogenomic knowledge base with variant-drug annotations.",
    "FDA Labeling: Pharmacogenetic information approved in FDA medication package inserts.",
    "Peer-Reviewed Research: Validated star-allele definitions and functional enzyme kinetic literature.",
  ];

  evidencePoints.forEach((pt) => {
    doc.text(`•  ${pt}`, marginX + 3, cursorY);
    cursorY += 4;
  });
  cursorY += 2;

  // Evidence Traceability Callout Box
  const traceText =
    "Evidence traceability: Each recommendation retains supporting guideline version (CPIC Level A), evidence classification (Level 1A), and algorithm version (v2.4-CDS).";
  const splitTrace = doc.splitTextToSize(traceText, contentWidth - 8);
  const traceHeight = splitTrace.length * 3.8 + 5;
  checkPageBreak(traceHeight + 4);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(marginX, cursorY, contentWidth, traceHeight, 1.5, 1.5, "F");
  doc.setFillColor(47, 84, 150);
  doc.rect(marginX, cursorY, 2.5, traceHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(47, 84, 150);
  doc.text("Evidence traceability:", marginX + 5, cursorY + 4.2);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 41, 59);
  doc.text(
    "Each recommendation retains supporting guideline version, evidence classification and algorithm version.",
    marginX + 40,
    cursorY + 4.2
  );
  cursorY += traceHeight + 8;

  // Workflow Banner
  checkPageBreak(30);
  const workflowText =
    "Prescription  →  Drug–Gene Mapping  →  Variant Identification  →  Genotype Interpretation  →  Clinical Decision  →  PGx Report";
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 7, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(47, 84, 150);
  doc.text(workflowText, pageWidth / 2, cursorY + 4.8, { align: "center" });
  cursorY += 10;

  // Tectum Delivers
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Tectum Delivers:", marginX, cursorY);
  cursorY += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const deliverables = [
    "Personalised medication assessment",
    "Potential adverse-response identification",
    "Alternative treatment insights",
    "Evidence-supported recommendations",
    "Auditable clinical reports",
  ];

  deliverables.forEach((item) => {
    doc.text(`•  ${item}`, marginX + 3, cursorY);
    cursorY += 4;
  });
  cursorY += 4;

  // Prescriber Sign-off Certificate Box (if approved)
  if (reportData.signoffInfo) {
    checkPageBreak(25);
    doc.setFillColor(240, 253, 244);
    doc.roundedRect(marginX, cursorY, contentWidth, 18, 1.5, 1.5, "F");
    doc.setDrawColor(134, 239, 172);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, cursorY, contentWidth, 18, 1.5, 1.5, "D");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(22, 101, 52);
    doc.text("Prescriber Sign-off & Digital Signature Certificate", marginX + 5, cursorY + 5.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(21, 128, 61);
    doc.text(`Approved by: ${reportData.signoffInfo.approverName} | Registration: ${reportData.signoffInfo.licenseNumber}`, marginX + 5, cursorY + 10.5);
    doc.text(`Date & Time: ${reportData.signoffInfo.timestamp} | Seal: ${reportData.signoffInfo.verificationHash}`, marginX + 5, cursorY + 15);
    cursorY += 24;
  }

  // Technology Partner Overview
  checkPageBreak(30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(6, 78, 59);
  doc.text("Technology & Clinical Intelligence Partner: Tectum Techno Space Pvt Ltd", marginX, cursorY);
  cursorY += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  const partnerDesc =
    "Tectum Techno Space is India’s leading provider of AI, IoT, ML, and healthcare technology solutions. Certified by the International Trade Council and honored with prestigious awards like the Indian Achievers Award for Promising Startups.";
  const splitPartner = doc.splitTextToSize(partnerDesc, contentWidth);
  doc.text(splitPartner, marginX, cursorY);
  cursorY += splitPartner.length * 3.5 + 4;

  // Important Notice Box
  const noticeText =
    "Important Notice: This is an illustrative synthetic report, not a real patient test result or prescription. Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.";
  const splitNotice = doc.splitTextToSize(noticeText, contentWidth - 10);
  const noticeHeight = splitNotice.length * 3.5 + 6;
  checkPageBreak(noticeHeight + 12);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(marginX, cursorY, contentWidth, noticeHeight, 1.5, 1.5, "F");
  doc.setFillColor(47, 84, 150);
  doc.rect(marginX, cursorY, 2.5, noticeHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(47, 84, 150);
  doc.text("Important Notice:", marginX + 5, cursorY + 4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  const splitNoticeBody = doc.splitTextToSize(
    "Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.",
    contentWidth - 10
  );
  doc.text(splitNoticeBody, marginX + 5, cursorY + 7.5);
  cursorY += noticeHeight + 5;

  // Company Signature
  checkPageBreak(8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(47, 84, 150);
  doc.text("TECTUM TECHNO SPACE PRIVATE LIMITED", pageWidth / 2, cursorY, { align: "center" });

  // Page Numbers Footer on All Pages
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    const isDraft = reportData.caseStatus !== "Approved";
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
