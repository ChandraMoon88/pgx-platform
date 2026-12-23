import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { REPORT_DISCLAIMER } from "./reportContent";
import { decisionBadgeForValue, clinicalFieldLabel } from "../presentation/decisionDisplay";
import { fetchReferenceAssetDataUrl } from "../../data/catalogApi";

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 12;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const TABLE_MARGIN = { top: 18, right: MARGIN, bottom: 18, left: MARGIN };

function asciiClean(str) {
  // No glyph-to-bracket replacements (Round 5 Step 2): glyphs are dropped
  // and free text passes the single presentation sanitizer.
  return String(str ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .replace(/\u2192/g, "->")
    .replace(/\u2014|\u2013/g, "-")
    .replace(/\u2022|\u00B7/g, "*")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .trim();
}

function pdfBadgeColors(rawVal) {
  const badge = decisionBadgeForValue(rawVal);
  return { text: badge.label, fill: badge.fillRgb, col: badge.colRgb };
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

const SECTION_102_REASON_TEXT = {
  NO_MEDICATION_LIST: "No medication list was supplied; active prescription collisions and phenoconversion screening are not performed.",
  RULES_WITHHELD_DRAFT: "Guideline entries are not shown pending review in the active release.",
  RULES_WITHHELD_NO_TIER: "A CPIC draft recommendation is available but untiered; clinical action is not shown until tiered.",
  POPULATION_NOT_SPECIFIED: "Patient ancestry/population was not specified; population-specific allele frequencies cannot be applied.",
  GENE_NOT_ON_PANEL: "The requested gene is not included on the current genotyping panel.",
  REQUIRED_VARIANT_MISSING: "A required defining variant for this gene/diplotype was not detected in the upload.",
  LIMITED_ASSAY: "The assay covers only a subset of the panel loci; result is reported with explicit limitations.",
  NOT_ASSAYABLE_VARIANT: "The variant cannot be reliably assayed from the uploaded file format.",
  AMBIGUOUS_DIPLOTYPE: "Multiple diplotypes are consistent with the called genotype; phasing or additional testing is required.",
  NO_LINKED_CANONICAL_DRUG: "No canonical drug in the knowledge base is linked to this gene/variant combination.",
  DATA_NOT_LOADED: "Knowledge-base content for this section was not loaded at report generation time.",
  AI_NOT_ELIGIBLE: "AI supplementary interpretation is not eligible for this drug/gene combination.",
  CLINPGX_CONTENT_DISABLED: "ClinPGx-derived content is disabled for this release.",
};

function getSection102Text(code) {
  if (!code) return "";
  return SECTION_102_REASON_TEXT[code] || code;
}

export async function exportDrugToGenePDF(reportData = {}) {
  const {
    isDemoCase = false,
    reportId = "Not Recorded",
    patientId = "Not Recorded",
    patientName = "",
    patientMrn = "",
    patientAge = "Not Recorded",
    patientGender = "Not Specified",
    patientDob = "Not Recorded",
    patientHeight = "Not Recorded",
    patientWeight = "Not Recorded",
    patientAncestry = "Not Specified",
    patientSmoking = "Not Specified",
    patientHepatic = "Not Specified",
    patientEgfr = "Not Recorded",
    patientContextDisplay = null,
    reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
    centerName = "CLINICAL DECISION SUPPORT PLATFORM",
    clinicianName = "Not Specified",
    centerLogo = "/tectum-logo.png",
    concomitantMeds = [],
    profile = {},
    statusAssessment = "PGx Assessment: REVIEW REQUIRED / UNSUPPORTED",
    mechanismFinding = "Entered drug/gene/genotype status requires verification against curated pharmacogenomic guidance and validated laboratory assays.",
    clinicalRecommendation = "Consult full prescribing information and verified laboratory testing before therapy adjustments.",
    caseStatus = "Draft",
    signoffInfo = null,
    release = {},
    geneRows = [],
    executiveMetrics = {},
    aiPendingCount = 0,
    withheldSummary = {},
    reasonCodeCounts = reportData.reason_code_counts || {},
    noRelationshipFlag = Boolean(reportData.no_relationship_flag),
    clinpgxDisabled = Boolean(reportData.clinpgx_disabled),
    medicationSectionReasonCode = null,
    medicationSectionReasonText = null,
    medicationSectionReason = null,
    noApprovedRulesPanel = reportData.no_approved_rules_panel || null,
    contentHash = reportData.content_hash || release.content_hash || "",
    retrievedAtUtc = reportData.retrieved_at_utc || release.retrieved_at_utc || "",
  } = reportData;

  const contextObj =
    patientContextDisplay && typeof patientContextDisplay === "object" ? patientContextDisplay : {};
  const displayAncestry =
    patientAncestry !== "Not Specified"
      ? patientAncestry
      : contextObj.ancestry || contextObj.ethnicity || patientAncestry;
  const displaySmoking =
    patientSmoking !== "Not Specified"
      ? patientSmoking
      : contextObj.smokingStatus || contextObj.smoking || patientSmoking;
  const displayHepatic =
    patientHepatic !== "Not Specified"
      ? patientHepatic
      : contextObj.hepaticStatus || contextObj.hepatic || patientHepatic;
  const displayEgfr =
    patientEgfr !== "Not Recorded" ? patientEgfr : contextObj.egfr || contextObj.eGFR || patientEgfr;
  const effectiveMedReasonCode =
    medicationSectionReasonCode ||
    (typeof medicationSectionReason === "string" ? medicationSectionReason : null) ||
    medicationSectionReason?.code ||
    medicationSectionReason?.reason_code ||
    null;
  const effectiveMedReasonText =
    medicationSectionReasonText ||
    (typeof medicationSectionReason === "string" ? null : medicationSectionReason?.text || medicationSectionReason?.reason_text) ||
    (effectiveMedReasonCode ? getSection102Text(effectiveMedReasonCode) : null);

  const effectiveDrug = profile.drug || "No Medication Entered";
  const effectiveGene = profile.gene || "Not Selected";
  const effectiveVariant = profile.variant || "Pending Laboratory Entry";
  const effectiveAllele = clinicalFieldLabel(profile.allele || "Incomplete result");
  const effectiveGenotype = clinicalFieldLabel(profile.genotype || "Incomplete result");
  const effectivePhenotype = clinicalFieldLabel(profile.phenotype || "Incomplete result");
  const effectiveActivity = clinicalFieldLabel(profile.activity || "Incomplete result");

  const cleanStatus = asciiClean(statusAssessment);
  const isRed = cleanStatus.includes("RED");
  const isOrange = cleanStatus.includes("ORANGE");
  const isGreen = cleanStatus.includes("GREEN");

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const rawPatientId = String(patientId || "Not Recorded");
  const inferredMrnMatch = rawPatientId.match(/MRN:\s*([^)]+)/i);
  const resolvedMrn = patientMrn || inferredMrnMatch?.[1]?.trim() || rawPatientId;
  const pName = asciiClean(
    patientName || rawPatientId.split("(")[0].trim() || "Not Recorded"
  );
  const cleanDoc = asciiClean(clinicianName).replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Not Specified";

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
    doc.text("PHARMACOGENOMIC REPORT", MARGIN, 45);
  }
  doc.addPage();

  if (ref2) {
    doc.addImage(ref2, "JPEG", 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(86, 56, 183);
    doc.text("CLINICAL INTERPRETATION", MARGIN, 45);
  }
  doc.addPage();

  const headerY = 12;
  try {
    const logoUrl = centerLogo || "/tectum-logo.png";
    const logoDataUrl = logoUrl.startsWith("data:") ? logoUrl : await loadImageDataUrl(logoUrl);
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", MARGIN, headerY, 12, 12);
    }
  } catch {
    /* ignore center logo load failure */
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  const centerLines = doc.splitTextToSize(asciiClean(centerName).toUpperCase(), 106);
  doc.text(centerLines, MARGIN + 15, headerY + 4);
  const afterCenterY = headerY + 4 + centerLines.length * 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text("Drug-to-Gene Pharmacogenomic Clinical Decision Support", MARGIN + 15, afterCenterY);
  doc.text(asciiClean(`Reporting Clinician: ${docDisplay}`), MARGIN + 15, afterCenterY + 4);

  const isValidated =
    String(release.clinical_validation_status || "").toLowerCase() === "validated" ||
    reportData.is_validated === true;
  const isProvisional = !isValidated;
  const statusBannerText = isProvisional ? "PROVISIONAL - NOT FOR CLINICAL USE" : "VALIDATED CLINICAL RECORD";

  doc.setFillColor(isProvisional ? 255 : 240, isProvisional ? 251 : 253, isProvisional ? 235 : 244);
  doc.setDrawColor(isProvisional ? 245 : 22, isProvisional ? 158 : 163, isProvisional ? 11 : 74);
  doc.roundedRect(PAGE_WIDTH - MARGIN - 54, headerY, 54, 11, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(isProvisional ? 146 : 20, isProvisional ? 64 : 83, isProvisional ? 14 : 45);
  doc.text("CLINICAL DECISION SUPPORT", PAGE_WIDTH - MARGIN - 27, headerY + 4.4, { align: "center" });
  doc.setFontSize(6.1);
  doc.text(statusBannerText, PAGE_WIDTH - MARGIN - 27, headerY + 8.4, { align: "center" });

  const dividerY = Math.max(headerY + 15, afterCenterY + 7);
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, dividerY, PAGE_WIDTH - MARGIN, dividerY);

  const titleY = dividerY + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(86, 56, 183);
  doc.text("PHARMACOGENOMICS REPORT", MARGIN, titleY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text("Drug-to-Gene Screening & Clinical Evaluation Summary", MARGIN, titleY + 5);

  const pillW = 58;
  const pillX = PAGE_WIDTH - MARGIN - pillW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(pillX, titleY - 5, pillW, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(`PATIENT: ${pName.toUpperCase()}`, pillW - 4).slice(0, 2), pillX + 2.5, titleY);

  let nextY = titleY + 11;
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, nextY, PAGE_WIDTH - MARGIN, nextY);
  nextY += 3.5;

  if (isDemoCase) {
    autoTable(doc, {
      startY: nextY,
      theme: "plain",
      body: [[{ content: "DEMO EXAMPLE CASE ONLY - ILLUSTRATIVE DATA, NOT FOR CLINICAL USE", styles: { fontStyle: "bold", fontSize: 8.4, halign: "center", textColor: [153, 27, 27], fillColor: [254, 226, 226], cellPadding: 2.2 } }]],
      styles: { lineColor: [220, 38, 38], lineWidth: 0.3 },
      margin: TABLE_MARGIN,
    });
    nextY = doc.lastAutoTable.finalY + 3;
  }

  const disclaimerRows = [
    [{ content: asciiClean(REPORT_DISCLAIMER.title.toUpperCase()), styles: { fontStyle: "bold", fontSize: 9.8, textColor: [6, 78, 59], fillColor: [240, 253, 244], cellPadding: 2.2 } }],
  ];
  REPORT_DISCLAIMER.sections.forEach((sec) => {
    disclaimerRows.push([{ content: asciiClean(sec.heading.toUpperCase()), styles: { fontStyle: "bold", fontSize: 8.3, textColor: [15, 23, 42], fillColor: [240, 253, 244], cellPadding: { top: 1.5, bottom: 0.8, left: 2.5, right: 2.5 } } }]);
    disclaimerRows.push([{ content: asciiClean([sec.body, ...(sec.paragraphs || [])].filter(Boolean).join("\n")), styles: { fontSize: 7.5, textColor: [51, 65, 85], fillColor: [240, 253, 244], cellPadding: { top: 0.8, bottom: 1.5, left: 2.5, right: 2.5 } } }]);
  });
  autoTable(doc, {
    startY: nextY,
    theme: "plain",
    body: disclaimerRows,
    styles: { lineColor: [167, 243, 208], lineWidth: 0.2 },
    margin: TABLE_MARGIN,
  });

  doc.addPage();
  let curY = 20;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(86, 56, 183);
  doc.text("1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS", MARGIN, curY);
  doc.setDrawColor(86, 56, 183);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, curY + 2.5, PAGE_WIDTH - MARGIN, curY + 2.5);
  curY += 6;

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [
      [
        { content: `PATIENT NAME\n${pName}`, styles: { fillColor: [248, 250, 252], fontStyle: "bold" } },
        { content: `MRN\n${asciiClean(resolvedMrn)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `AGE / SEX\n${asciiClean(patientAge)} / ${asciiClean(patientGender)}`, styles: { fillColor: [248, 250, 252] } },
      ],
      [
        { content: `DATE OF BIRTH\n${asciiClean(patientDob)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `HEIGHT / WEIGHT\n${asciiClean(patientHeight)} / ${asciiClean(patientWeight)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `ANCESTRY / SMOKING\n${asciiClean(displayAncestry)} / ${asciiClean(displaySmoking)}`, styles: { fillColor: [248, 250, 252] } },
      ],
      [
        { content: `eGFR / HEPATIC\n${asciiClean(displayEgfr)} / ${asciiClean(displayHepatic)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `TARGET MEDICATION\n${asciiClean(effectiveDrug)} (${asciiClean(effectiveGene)})`, styles: { fillColor: [248, 250, 252] } },
        { content: `REPORT ID & STATUS\n${asciiClean(reportId)} (${isDemoCase ? "Demo Example" : caseStatus})`, styles: { fillColor: [248, 250, 252] } },
      ],
      [
        { content: `REPORT DATE\n${asciiClean(reportDate)}`, styles: { fillColor: [248, 250, 252] } },
        { content: `ORDERING PHYSICIAN\n${docDisplay}`, styles: { fillColor: [248, 250, 252] } },
        { content: `CONTENT HASH\n${asciiClean(contentHash || "").slice(0, 16)}...`, styles: { fillColor: [248, 250, 252] } },
      ],
    ],
    styles: { fontSize: 8.4, cellPadding: 2.5, lineColor: [226, 232, 240], lineWidth: 0.15, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.34 }, 1: { cellWidth: CONTENT_WIDTH * 0.33 }, 2: { cellWidth: CONTENT_WIDTH * 0.33 } },
    margin: TABLE_MARGIN,
  });

  const actionColor = isRed ? [153, 27, 27] : isOrange ? [154, 52, 18] : isGreen ? [20, 83, 45] : [51, 65, 85];
  const actionFill = isRed ? [254, 242, 242] : isOrange ? [255, 251, 235] : isGreen ? [240, 253, 244] : [248, 250, 252];
  const actionLabel = isRed ? "RED - AVOID" : isOrange ? "ORANGE - REVIEW" : isGreen ? "GREEN - TESTED NORMAL" : "REVIEW REQUIRED";

  const kpiBadgeRows = [
    [
      { content: `Toxicity [!]\n${executiveMetrics.Toxicity ?? 0}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [153, 27, 27], fillColor: [254, 226, 226], halign: "center" } },
      { content: `Lack of Efficacy [X]\n${executiveMetrics.Inefficacy ?? 0}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [153, 27, 27], fillColor: [254, 226, 226], halign: "center" } },
      { content: `Decreased Dose [v]\n${executiveMetrics["Reduced Dose"] ?? 0}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [154, 52, 18], fillColor: [255, 237, 213], halign: "center" } },
      { content: `Increased Dose [^]\n${executiveMetrics["Increased Dose"] ?? 0}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [154, 52, 18], fillColor: [255, 237, 213], halign: "center" } },
      { content: `Standard [*]\n${executiveMetrics["Standard (assessed alleles)"] ?? 0}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [20, 83, 45], fillColor: [220, 252, 231], halign: "center" } },
    ],
  ];

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 4,
    theme: "plain",
    body: kpiBadgeRows,
    styles: { cellPadding: 2.5, lineColor: [203, 213, 225], lineWidth: 0.2, overflow: "linebreak", halign: "center" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.2 }, 1: { cellWidth: CONTENT_WIDTH * 0.2 }, 2: { cellWidth: CONTENT_WIDTH * 0.2 }, 3: { cellWidth: CONTENT_WIDTH * 0.2 }, 4: { cellWidth: CONTENT_WIDTH * 0.2 } },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 6;
  if (curY + 28 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("2. GENE-TO-DRUG SECTION (Section 10.2 Reason Codes)", MARGIN, curY);
  curY += 5;

  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [[{ content: "EVALUATED MEDICATION", colSpan: 3, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } }]],
    body: [
      [
        { content: `${asciiClean(effectiveDrug)}\nEVALUATED MEDICATION`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [37, 99, 235], fillColor: [248, 250, 252] } },
        { content: `${asciiClean(effectiveGene)} ${asciiClean(effectiveGenotype)}\nIDENTIFIED DIPLOTYPE`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
        { content: `${asciiClean(effectivePhenotype)}\nPHENOTYPE`, styles: { fontStyle: "bold", fontSize: 8.2, textColor: [15, 23, 42], fillColor: [248, 250, 252] } },
      ],
    ],
    styles: { cellPadding: 2.5, lineColor: [203, 213, 225], lineWidth: 0.2, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: CONTENT_WIDTH * 0.34 }, 1: { cellWidth: CONTENT_WIDTH * 0.33 }, 2: { cellWidth: CONTENT_WIDTH * 0.33 } },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 4;
  if (curY + 40 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  const geneDrugRows = (Array.isArray(geneRows) ? geneRows : []).map((g) => {
    const geneSymbol = g.gene_symbol || g.gene || g.geneSymbol || "";
    const state = g.state || g.status || "";
    const phenotype =
      g.display_phenotype || g.displayPhenotype || g.phenotype || g.effective_phenotype || "";
    const diplotype = g.diplotype || "";
    const coverage = g.coverage_status || g.coverageStatus || "";
    const limitations = Array.isArray(g.limitations)
      ? g.limitations
      : g.limitations
        ? [g.limitations]
        : [];
    const supportingRaw = Array.isArray(g.supporting_variants)
      ? g.supporting_variants
      : Array.isArray(g.supportingVariants)
        ? g.supportingVariants
        : [];
    const supporting = supportingRaw
      .map((v) =>
        typeof v === "string"
          ? v
          : v?.label || v?.name || v?.allele || v?.variant || v?.rsid || v?.allele_name || ""
      )
      .filter(Boolean);
    const limitationCell = [
      diplotype ? `Diplotype: ${diplotype}` : "",
      coverage ? `Coverage: ${coverage}` : "",
      limitations.length ? limitations.join("; ") : "",
      supporting.length ? `Supporting variants: ${supporting.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const reasonCode = g.reason_code || g.reasonCode || "";
    const reason = reasonCode
      ? `[${reasonCode}] ${getSection102Text(reasonCode)}`
      : clinicalFieldLabel(g.reason_text || "");
    const drugs = Array.isArray(g.drugs)
      ? g.drugs
          .map((d) => (typeof d === "string" ? d : d?.drug_name || d?.name || ""))
          .filter(Boolean)
          .join(", ")
      : String(g.drugs || "");
    const mechanism = g.mechanism || g.cpic_level || g.cpicLevel || "";
    return [
      asciiClean(mechanism ? `${geneSymbol}\n${mechanism}` : geneSymbol),
      asciiClean(clinicalFieldLabel(state)),
      asciiClean(clinicalFieldLabel(phenotype)),
      asciiClean(limitationCell),
      asciiClean(reason),
      asciiClean(drugs),
    ];
  });

  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [[
      { content: "GENE", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
      { content: "STATE", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
      { content: "PHENOTYPE", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
      { content: "LIMITATIONS / COVERAGE", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
      { content: "REASON CODE", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
      { content: "DRUGS", styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } },
    ]],
    body: geneDrugRows.length ? geneDrugRows : [[{ content: "No gene-to-drug rows available", colSpan: 6, styles: { fontSize: 8, textColor: [100, 116, 139] } }]],
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 7.8, cellPadding: 2.2, overflow: "linebreak", lineColor: [203, 213, 225], lineWidth: 0.15 },
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH * 0.12, fontStyle: "bold" },
      1: { cellWidth: CONTENT_WIDTH * 0.15 },
      2: { cellWidth: CONTENT_WIDTH * 0.2 },
      3: { cellWidth: CONTENT_WIDTH * 0.22 },
      4: { cellWidth: CONTENT_WIDTH * 0.18 },
      5: { cellWidth: CONTENT_WIDTH * 0.13 },
    },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 6;
  if (curY + 35 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("3. PRESCRIPTION SCREENING & DRUG-GENE MATCHING", MARGIN, curY);
  curY += 5;

  const screeningRows = (concomitantMeds || []).map((med) => [
    asciiClean(med.name),
    asciiClean(med.gene),
    decisionBadgeForValue(med.assessment || med.recommendationKey).label,
  ]);

  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [[{ content: "PRESCRIBED MEDICATION", colSpan: 3, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } }]],
    body: screeningRows.length ? screeningRows : [[{ content: "No medications entered", colSpan: 3, styles: { fontSize: 8, textColor: [100, 116, 139] } }]],
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 8.0, cellPadding: 2.5, overflow: "linebreak", lineColor: [203, 213, 225], lineWidth: 0.15 },
    didParseCell: (cd) => {
      if (cd.section === "body" && cd.column.index === 2) {
        const st = pdfBadgeColors(cd.cell.raw);
        cd.cell.styles.fillColor = st.fill;
        cd.cell.styles.textColor = st.col;
      }
    },
    columnStyles: { 0: { cellWidth: 62, fontStyle: "bold" }, 1: { cellWidth: 62 }, 2: { cellWidth: 62, fontStyle: "bold" } },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 6;
  if (curY + 35 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("4. GENETIC VARIANT & STAR-ALLELE PROFILE", MARGIN, curY);
  curY += 5;

  autoTable(doc, {
    startY: curY,
    showHead: "everyPage",
    head: [[{ content: "CLINICAL GENOMIC PARAMETER", colSpan: 2, styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 } }]],
    body: [
      ["Evaluated Medication", asciiClean(effectiveDrug)],
      ["Target Pharmacogene", asciiClean(effectiveGene)],
      ["Relevant Variant Marker", asciiClean(effectiveVariant)],
      ["Detected Star-Allele", asciiClean(effectiveAllele)],
      ["Genotype / Diplotype", asciiClean(effectiveGenotype)],
      ["Metabolizer Phenotype", asciiClean(effectivePhenotype)],
      ["Predicted Enzyme Activity", asciiClean(effectiveActivity)],
      ["Testing Laboratory & Assay", asciiClean(`${profile.labName || "Not Recorded"} (${profile.labMethod || "Not Specified"})`)],
      ["Sample ID & Result Date", asciiClean(`${profile.sampleId || "Not Recorded"} (${profile.resultDate || "Pending"})`)],
    ],
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.2, overflow: "linebreak", lineColor: [203, 213, 225], lineWidth: 0.15 },
    columnStyles: { 0: { cellWidth: 65, fontStyle: "bold" }, 1: { cellWidth: 121 } },
    margin: TABLE_MARGIN,
  });

  curY = doc.lastAutoTable.finalY + 6;
  if (curY + 35 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("5. CLINICAL DECISION & PRESCRIBING GUIDANCE", MARGIN, curY);
  curY += 5;

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [
      [{ content: `CLINICAL ACTION: ${actionLabel}`, styles: { fontStyle: "bold", fontSize: 8.4, textColor: actionColor, fillColor: actionFill, cellPadding: 2.2 } }],
      [{ content: cleanStatus, styles: { fontStyle: "bold", fontSize: 9.0, textColor: actionColor, fillColor: actionFill, cellPadding: 2.5 } }],
      [{ content: asciiClean(mechanismFinding), styles: { fontSize: 8.2, textColor: [51, 65, 85], fillColor: [255, 255, 255], cellPadding: 2.4 } }],
      [{ content: `CLINICAL RECOMMENDATION:\n${asciiClean(clinicalRecommendation)}`, styles: { fontSize: 8.2, fontStyle: "bold", textColor: [30, 41, 59], fillColor: actionFill, cellPadding: 2.6 } }],
    ],
    styles: { lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: TABLE_MARGIN,
  });

  if (!isDemoCase && signoffInfo) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 4,
      theme: "plain",
      body: [[{
        content: asciiClean(`Prescriber Local Sign-off Record\nApproved by: ${signoffInfo.approverName} | Registration: ${signoffInfo.licenseNumber}\nDate: ${signoffInfo.timestamp} | Status: ${signoffInfo.verificationHash}`),
        styles: { fontSize: 8.0, textColor: [21, 128, 61], fillColor: [240, 253, 244], cellPadding: 2.5 },
      }]],
      styles: { lineColor: [134, 239, 172], lineWidth: 0.25 },
      margin: TABLE_MARGIN,
    });
  }

  curY = doc.lastAutoTable.finalY + 6;
  if (curY + 40 > PAGE_HEIGHT - 20) {
    doc.addPage();
    curY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text("6. GOVERNANCE, DATA PROVENANCE & LIMITATIONS", MARGIN, curY);
  curY += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    asciiClean(
      `Release: ${release.release_code || reportId} | Validation: ${
        release.clinical_validation_status || "unvalidated_provisional"
      } | Rule mode: ${release.rule_mode || "approved_only"} | Source: ${
        release.source_authority || "CPIC / DPWG / FDA"
      } | Retrieved: ${retrievedAtUtc || "Not Recorded"}`
    ),
    MARGIN,
    curY
  );
  curY += 5;

  if (noApprovedRulesPanel && typeof noApprovedRulesPanel === "object") {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(99, 24, 128);
    doc.text(
      asciiClean(noApprovedRulesPanel.title || "NO APPROVED ENTRIES AVAILABLE"),
      MARGIN,
      curY
    );
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const panelReasonCode = noApprovedRulesPanel.reason_code || noApprovedRulesPanel.reasonCode || null;
    const panelReasonText =
      noApprovedRulesPanel.reason_text ||
      noApprovedRulesPanel.reasonText ||
      (panelReasonCode ? getSection102Text(panelReasonCode) : "No approved entries are available.");
    const panelText = panelReasonCode
      ? `[${panelReasonCode}] ${panelReasonText}`
      : panelReasonText;
    doc.text(asciiClean(panelText), MARGIN, curY);
    curY += 4;
    if (
      noApprovedRulesPanel.drafts_awaiting_review != null ||
      noApprovedRulesPanel.drafts_awaiting_tier != null ||
      noApprovedRulesPanel.local_incomplete != null
    ) {
      doc.text(
        asciiClean(
          `Drafts awaiting review: ${noApprovedRulesPanel.drafts_awaiting_review ?? 0} | Drafts awaiting tier: ${
            noApprovedRulesPanel.drafts_awaiting_tier ?? 0
          } | Local incomplete: ${noApprovedRulesPanel.local_incomplete ?? 0}`
        ),
        MARGIN,
        curY
      );
      curY += 4;
    }
    if (noApprovedRulesPanel.action) {
      doc.text(asciiClean(noApprovedRulesPanel.action), MARGIN, curY);
      curY += 4;
    }
    curY += 1;
  }

  if (noRelationshipFlag) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(92, 40, 14);
    doc.text("NO RELATIONSHIP IN THIS KNOWLEDGE BASE FOR THE PANEL GENES", MARGIN, curY);
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text("No matching guidance in this knowledge base. Absence of guidance is not evidence that a drug has no pharmacogenomic relevance.", MARGIN, curY);
    curY += 5;
  }

  if (clinpgxDisabled) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(92, 40, 14);
    doc.text("CLINPGX EXCLUDED - CLINPGX-DERIVED CONTENT DISABLED", MARGIN, curY);
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text("ClinPGx excluded: ClinPGx-derived content is disabled for this release.", MARGIN, curY);
    curY += 5;
  }

  if (aiPendingCount > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(99, 24, 128);
    doc.text(`AI ITEMS PENDING CLINICIAN REVIEW: ${aiPendingCount}`, MARGIN, curY);
    curY += 5;
  }

  if (Object.keys(withheldSummary || {}).length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(92, 40, 14);
    doc.text("SUMMARY OF ENTRIES NOT SHOWN", MARGIN, curY);
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Draft awaiting review: ${withheldSummary.draft_awaiting_review ?? 0} · Draft no tier: ${withheldSummary.draft_no_tier ?? 0} · Local incomplete: ${withheldSummary.local_incomplete ?? 0} · Population not specified: ${withheldSummary.population_not_specified ?? 0}`, MARGIN, curY);
    curY += 5;
  }

  if (effectiveMedReasonCode || effectiveMedReasonText) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(92, 40, 14);
    doc.text("MEDICATION SECTION REASON", MARGIN, curY);
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const medReasonLine = effectiveMedReasonCode
      ? `[${effectiveMedReasonCode}] ${effectiveMedReasonText || getSection102Text(effectiveMedReasonCode)}`
      : effectiveMedReasonText;
    doc.text(asciiClean(medReasonLine || ""), MARGIN, curY);
    curY += 5;
  }

  if (Object.keys(reasonCodeCounts || {}).length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(92, 40, 14);
    doc.text("SECTION 10.2 REASON CODE COUNTS", MARGIN, curY);
    curY += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const rcText = Object.entries(reasonCodeCounts).map(([rc, cnt]) => `${rc}: ${cnt}`).join("  |  ");
    doc.text(rcText, MARGIN, curY);
    curY += 5;
  }

  autoTable(doc, {
    startY: curY,
    theme: "plain",
    body: [[{
      content: "IMPORTANT NOTICE: Clinical recommendations require verified laboratory genotype data, clinical correlation, and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence.",
      styles: { fontSize: 7.6, textColor: [51, 65, 85], fillColor: [241, 245, 249], cellPadding: 2.5 },
    }]],
    styles: { lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: TABLE_MARGIN,
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    if (i <= 2) continue;
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(MARGIN, 285, PAGE_WIDTH - MARGIN, 285);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    const statusLabel = isDemoCase
      ? "[DEMO EXAMPLE - NOT FOR CLINICAL USE]"
      : isProvisional
        ? "[PROVISIONAL - NOT FOR CLINICAL USE]"
        : caseStatus === "Approved"
          ? "[VALIDATED CLINICAL RECORD]"
          : "[DRAFT - UNVERIFIED]";
    doc.text(asciiClean(`PGx CDS * ${reportId} ${statusLabel} * CPIC (CC0 1.0) & ClinPGx/DPWG (CC BY-SA 4.0) 2026-12-08 UTC * Page ${i} of ${totalPages}`), PAGE_WIDTH / 2, 290, { align: "center" });
  }

  const safeId = asciiClean(reportId || "PGX-CDS").replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`Drug_Gene_CDS_Report_${safeId}.pdf`);
}