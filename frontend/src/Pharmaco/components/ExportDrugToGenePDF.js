import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export async function exportDrugToGenePDF(reportData) {
  const {
    reportId = "TCT-PGX-2026-001",
    patientId = "PGX-2026-001 (Synthetic Demo)",
    testType = "Targeted Pharmacogenomic Assessment",
    reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
    centerName = "TECTUM",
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

  // Header / Diagnostic Center Branding
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(47, 84, 150); // Primary clinical blue #2F5496
  doc.text(centerName || "TECTUM", pageWidth - marginX, cursorY, { align: "right" });

  cursorY += 5;
  if (clinicianName) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Reporting Attending Clinician: ${clinicianName}`, pageWidth - marginX, cursorY, { align: "right" });
    cursorY += 6;
  } else {
    cursorY += 3;
  }

  // Report Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(47, 84, 150);
  doc.text("Pharmacogenomic Drug–Gene Clinical Decision Support Report", marginX, cursorY);
  cursorY += 6;

  // Subtitle / Tagline
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Transforming Genetic Information into Personalised Medication Intelligence", marginX, cursorY);
  cursorY += 7;

  // Metadata Table (Table 0 - Step 9)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Clinical Parameter", "Assessment Record"]],
    body: [
      ["Report ID", reportId],
      ["Patient ID", patientId],
      ["Test Type", testType],
      ["Report Date", reportDate],
      ["Reporting Clinician", clinicianName || "Dr. Harsha Vardhan"],
    ],
    headStyles: {
      fillColor: [242, 242, 242],
      textColor: [30, 41, 59],
      fontStyle: "bold",
      fontSize: 9.5,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 9,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 55 },
      1: { cellWidth: "auto" },
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 1: Prescription Screening
  checkPageBreak(30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("1. Prescription Screening", marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const narrative1 =
    "The Tectum PGx Intelligence Engine screens prescribed medications against established pharmacogenomic drug–gene associations to identify medicines requiring genetic assessment.";
  const splitNarrative1 = doc.splitTextToSize(narrative1, contentWidth);
  doc.text(splitNarrative1, marginX, cursorY);
  cursorY += splitNarrative1.length * 4 + 3;

  const screeningBody = concomitantMeds.map((med) => [
    med.name,
    med.gene,
    med.assessment,
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Prescribed medication", "Associated gene", "PGx assessment"]],
    body: screeningBody,
    headStyles: {
      fillColor: [242, 242, 242],
      textColor: [30, 41, 59],
      fontStyle: "bold",
      fontSize: 9.5,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 8.8,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    columnStyles: {
      0: { cellWidth: 55 },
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

  // Section 2: Genetic Variant & Patient Profile
  checkPageBreak(50);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("2. Genetic Variant & Patient Profile", marginX, cursorY);
  cursorY += 5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Parameter", "Illustrative result"]],
    body: [
      ["Drug", profile.drug || "Clopidogrel"],
      ["Gene", profile.gene || "CYP2C19"],
      ["Relevant variant", profile.variant || "rs4244285"],
      ["Detected allele", profile.allele || "*2"],
      ["Genotype", profile.genotype || "*1/*2"],
      ["Metabolizer phenotype", profile.phenotype || "Intermediate Metabolizer"],
      ["Predicted enzyme activity", profile.activity || "Reduced"],
      ...(profile.labName ? [["Testing laboratory", `${profile.labName} (${profile.labMethod || "PCR"})`]] : []),
      ...(profile.sampleId ? [["Sample accession ID", `${profile.sampleId} (${profile.resultDate || reportDate})`]] : []),
    ],
    headStyles: {
      fillColor: [242, 242, 242],
      textColor: [30, 41, 59],
      fontStyle: "bold",
      fontSize: 9.5,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 9,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 55 },
      1: { cellWidth: "auto" },
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 3: Clinical Decision & Recommendation
  checkPageBreak(40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("3. Clinical Decision & Recommendation", marginX, cursorY);
  cursorY += 5.5;

  const isRed = statusAssessment.includes("RED");
  const isOrange = statusAssessment.includes("ORANGE");
  const headerColor = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : [22, 101, 52];
  const boxBg = isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : [240, 253, 244];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(headerColor[0], headerColor[1], headerColor[2]);
  doc.text(statusAssessment, marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const splitMechanism = doc.splitTextToSize(mechanismFinding, contentWidth);
  doc.text(splitMechanism, marginX, cursorY);
  cursorY += splitMechanism.length * 4.2 + 3;

  // Recommendation Callout Box
  const recFullText = `Clinical recommendation: ${clinicalRecommendation}`;
  const splitRec = doc.splitTextToSize(recFullText, contentWidth - 8);
  const recBoxHeight = splitRec.length * 4.2 + 6;
  checkPageBreak(recBoxHeight + 5);

  doc.setFillColor(boxBg[0], boxBg[1], boxBg[2]);
  doc.roundedRect(marginX, cursorY, contentWidth, recBoxHeight, 1.5, 1.5, "F");
  doc.setFillColor(headerColor[0], headerColor[1], headerColor[2]);
  doc.rect(marginX, cursorY, 2.5, recBoxHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(headerColor[0], headerColor[1], headerColor[2]);
  doc.text("Clinical recommendation:", marginX + 5, cursorY + 4.5);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 41, 59);
  const splitRecBody = doc.splitTextToSize(clinicalRecommendation, contentWidth - 10);
  doc.text(splitRecBody, marginX + 5, cursorY + 8.8);
  cursorY += recBoxHeight + 8;

  // Section 4: Traffic-Light Decision Framework
  checkPageBreak(40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("4. Traffic-Light Decision Framework", marginX, cursorY);
  cursorY += 5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    head: [["Status", "Interpretation", "System action"]],
    body: [
      ["🟢 GREEN – Proceed", "No actionable PGx concern identified", "Standard prescribing pathway"],
      ["🔴 RED – Avoid / Alternative", "Clinically significant genetic concern", "Consider alternative medication"],
      ["🟠 ORANGE – Adjust", "Guideline-supported dose modification", "Review adjusted treatment regimen"],
    ],
    headStyles: {
      fillColor: [242, 242, 242],
      textColor: [30, 41, 59],
      fontStyle: "bold",
      fontSize: 9.5,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 8.8,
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
        const text = String(data.cell.raw || "");
        if (text.includes("GREEN")) data.cell.styles.textColor = [22, 101, 52];
        if (text.includes("RED")) data.cell.styles.textColor = [153, 27, 27];
        if (text.includes("ORANGE")) data.cell.styles.textColor = [154, 52, 18];
      }
    },
  });

  cursorY = doc.lastAutoTable.finalY + 8;

  // Section 5: Scientific Evidence & Validation
  checkPageBreak(45);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("5. Scientific Evidence & Validation", marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text("The interpretation framework can incorporate:", marginX, cursorY);
  cursorY += 4.5;

  const evidenceBullets = [
    "CPIC clinical pharmacogenomic guidelines.",
    "PharmGKB drug–gene and variant evidence.",
    "FDA pharmacogenetic drug-label information.",
    "Published clinical research and validated allele definitions.",
  ];

  evidenceBullets.forEach((bullet) => {
    doc.text(`•  ${bullet}`, marginX + 3, cursorY);
    cursorY += 4.2;
  });
  cursorY += 2;

  // Evidence Traceability Callout Box
  const traceText =
    "Evidence traceability: Each recommendation should retain its supporting guideline, version, evidence classification and algorithm version.";
  const splitTrace = doc.splitTextToSize(traceText, contentWidth - 8);
  const traceHeight = splitTrace.length * 4.2 + 5;
  checkPageBreak(traceHeight + 4);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(marginX, cursorY, contentWidth, traceHeight, 1.5, 1.5, "F");
  doc.setFillColor(47, 84, 150);
  doc.rect(marginX, cursorY, 2.5, traceHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(47, 84, 150);
  doc.text("Evidence traceability:", marginX + 5, cursorY + 4.2);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 41, 59);
  doc.text(
    "Each recommendation should retain its supporting guideline, version, evidence classification and algorithm version.",
    marginX + 40,
    cursorY + 4.2
  );
  cursorY += traceHeight + 8;

  // Section 6: Final Clinical Summary
  checkPageBreak(75);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(47, 84, 150);
  doc.text("6. Final Clinical Summary", marginX, cursorY);
  cursorY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const summaryIntro =
    "The Tectum platform translates patient-specific genetic information into actionable medication intelligence through a structured workflow:";
  const splitSummaryIntro = doc.splitTextToSize(summaryIntro, contentWidth);
  doc.text(splitSummaryIntro, marginX, cursorY);
  cursorY += splitSummaryIntro.length * 4.2 + 3;

  // Workflow arrow box
  const workflowText =
    "Prescription  →  Drug–Gene Mapping  →  Variant Identification  →  Genotype Interpretation  →  Clinical Decision  →  PGx Report";
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 7, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(47, 84, 150);
  doc.text(workflowText, pageWidth / 2, cursorY + 4.8, { align: "center" });
  cursorY += 10;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text("Tectum delivers:", marginX, cursorY);
  cursorY += 4.5;

  const deliverables = [
    "Personalised medication assessment",
    "Potential adverse-response identification",
    "Alternative treatment insights",
    "Evidence-supported recommendations",
    "Auditable clinical reports",
  ];

  deliverables.forEach((item) => {
    doc.text(`•  ${item}`, marginX + 3, cursorY);
    cursorY += 4.2;
  });
  cursorY += 3;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "AI-Driven Pharmacogenomics | Precision Medicine | Clinical Decision Support",
    pageWidth / 2,
    cursorY,
    { align: "center" }
  );
  cursorY += 5;

  // Prescriber Sign-off Certificate Box if approved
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

  // Important Notice Box
  const noticeText =
    "Important Notice: This is an illustrative synthetic report, not a real patient test result or prescription. Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.";
  const splitNotice = doc.splitTextToSize(noticeText, contentWidth - 10);
  const noticeHeight = splitNotice.length * 3.8 + 6;
  checkPageBreak(noticeHeight + 12);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(marginX, cursorY, contentWidth, noticeHeight, 1.5, 1.5, "F");
  doc.setFillColor(47, 84, 150);
  doc.rect(marginX, cursorY, 2.5, noticeHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(47, 84, 150);
  doc.text("Important Notice:", marginX + 5, cursorY + 4.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const splitNoticeBody = doc.splitTextToSize(
    "This is an illustrative synthetic report, not a real patient test result or prescription. Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.",
    contentWidth - 10
  );
  doc.text(splitNoticeBody, marginX + 5, cursorY + 8);
  cursorY += noticeHeight + 6;

  // Step 11: Organization Signature
  checkPageBreak(8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(47, 84, 150);
  doc.text("TECTUM TECHNO SPACE PRIVATE LIMITED", pageWidth / 2, cursorY, { align: "center" });

  // Footer on all pages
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
