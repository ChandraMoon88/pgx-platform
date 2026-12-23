import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
  BorderStyle,
  AlignmentType,
  ImageRun,
  Footer,
  PageNumber,
} from "docx";
import fileSaver from "file-saver";
import { REPORT_DISCLAIMER } from "./reportContent";
import { DECISION_KEYS, decisionBadgeForValue, clinicalFieldLabel } from "../presentation/decisionDisplay";
import { fetchReferenceAssetDataUrl } from "../../data/catalogApi";

async function loadAssetBinaryFromApi(assetKey) {
  try {
    const dataUrl = await fetchReferenceAssetDataUrl(assetKey);
    if (!dataUrl || typeof dataUrl !== "string") return null;
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

const saveAs = fileSaver && fileSaver.saveAs ? fileSaver.saveAs : fileSaver;
const FONT_FAMILY = "Segoe UI";

const COLORS = {
  headerBlue: "2F5496",
  textDark: "1E293B",
  textMuted: "64748B",
  textSecondary: "475569",
  purplePrimary: "5638B7",
  emeraldPrimary: "064E3B",
  alertRed: "991B1B",
  alertOrange: "9A3412",
  standardGreen: "166534",
  borderLight: "CBD5E1",
  bgHeader: "F1F5F9",
  bgSubtle: "F8FAFC",
  bgCallout: "FEF2F2",
  bgCalloutOrange: "FFFBEB",
  bgCalloutGreen: "F0FDF4",
  bgNotice: "F1F5F9",
};

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" };
const LIGHT_BORDER = { style: BorderStyle.SINGLE, size: 4, color: COLORS.borderLight };
const ALL_LIGHT_BORDERS = { top: LIGHT_BORDER, bottom: LIGHT_BORDER, left: LIGHT_BORDER, right: LIGHT_BORDER };

function createCell(children, widthPct, opts = {}) {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    columnSpan: opts.columnSpan,
    margins: {
      top: opts.paddingTop ?? 90,
      bottom: opts.paddingBottom ?? 90,
      left: opts.paddingLeft ?? 130,
      right: opts.paddingRight ?? 130,
    },
    borders: opts.borders || ALL_LIGHT_BORDERS,
    children: Array.isArray(children) ? children : [children],
  });
}

function tableRow(cells, opts = {}) {
  return new TableRow({
    cantSplit: true,
    tableHeader: Boolean(opts.tableHeader),
    children: cells,
  });
}

function fieldCell(label, value, widthPct, valueColor = COLORS.textDark) {
  return createCell(
    [
      new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 16, color: COLORS.textMuted, font: FONT_FAMILY })], spacing: { after: 20 } }),
      new Paragraph({ children: [new TextRun({ text: String(value || "—"), bold: true, size: 19, color: valueColor, font: FONT_FAMILY })] }),
    ],
    widthPct,
    { fill: COLORS.bgSubtle }
  );
}

function wordBadgeColors(rawAssessment) {
  const badge = decisionBadgeForValue(rawAssessment);
  return { text: badge.label, fill: badge.fillHex, color: badge.colorHex };
}

function buildKeyBannerTable() {
  const chunks = [];
  for (let i = 0; i < DECISION_KEYS.length; i += 5) {
    const chunk = [...DECISION_KEYS.slice(i, i + 5)];
    while (chunk.length < 5) chunk.push(null);
    chunks.push(chunk);
  }

  const buildRow = (items) =>
    tableRow(
      items.map((label) => {
        if (!label) return createCell(new Paragraph({ text: "" }), 20, { fill: COLORS.bgSubtle });
        const badge = decisionBadgeForValue(label);
        return createCell(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: badge.label, bold: true, size: 15, color: badge.colorHex, font: FONT_FAMILY })],
          }),
          20,
          { fill: badge.fillHex }
        );
      })
    );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "RECOMMENDATION KEY", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 100, { columnSpan: 5, fill: COLORS.bgHeader })], { tableHeader: true }),
      ...chunks.map(buildRow),
    ],
  });
}

export async function exportDrugToGeneWord(inputReportData = {}) {
  const reportData = {
    isDemoCase: false,
    reportId: "Not Recorded",
    patientId: "Not Recorded",
    patientName: "",
    patientMrn: "",
    patientContextDisplay: null,
    patientAge: "Not Recorded",
    patientGender: "Not Specified",
    patientDob: "Not Recorded",
    patientHeight: "Not Recorded",
    patientWeight: "Not Recorded",
    patientAncestry: "Not Specified",
    patientSmoking: "Not Specified",
    patientHepatic: "Not Specified",
    patientEgfr: "Not Recorded",
    centerName: "CLINICAL DECISION SUPPORT PLATFORM",
    clinicianName: "Not Specified",
    caseStatus: "Draft",
    ...inputReportData,
    profile: {
      drug: "No Medication Entered",
      gene: "Not Selected",
      variant: "Pending Laboratory Entry",
      allele: "Incomplete result",
      genotype: "Incomplete result",
      phenotype: "Incomplete result",
      activity: "Incomplete result",
      ...(inputReportData.profile || {}),
    },
  };

  const rawPatientId = String(reportData.patientId || "Not Recorded");
  const inferredMrnMatch = rawPatientId.match(/MRN:\s*([^)]+)/i);
  const resolvedMrn = reportData.patientMrn || inferredMrnMatch?.[1]?.trim() || rawPatientId;
  const pName = reportData.patientName || rawPatientId.split("(")[0].trim() || "Not Recorded";
  const contextObj =
    reportData.patientContextDisplay && typeof reportData.patientContextDisplay === "object"
      ? reportData.patientContextDisplay
      : {};
  const displayAncestry =
    reportData.patientAncestry !== "Not Specified"
      ? reportData.patientAncestry
      : contextObj.ancestry || contextObj.ethnicity || reportData.patientAncestry;
  const displaySmoking =
    reportData.patientSmoking !== "Not Specified"
      ? reportData.patientSmoking
      : contextObj.smokingStatus || contextObj.smoking || reportData.patientSmoking;
  const displayHepatic =
    reportData.patientHepatic !== "Not Specified"
      ? reportData.patientHepatic
      : contextObj.hepaticStatus || contextObj.hepatic || reportData.patientHepatic;
  const displayEgfr =
    reportData.patientEgfr !== "Not Recorded"
      ? reportData.patientEgfr
      : contextObj.egfr || contextObj.eGFR || reportData.patientEgfr;
  const wordValidated =
    reportData.is_validated === true ||
    String(reportData.release?.clinical_validation_status || "").toLowerCase() === "validated";
  const cleanDoc = String(reportData.clinicianName || "").replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Not Specified";

  const [ref1, ref2] = await Promise.all([
    loadAssetBinaryFromApi("report-reference-page-1.jpg"),
    loadAssetBinaryFromApi("report-reference-page-2.jpg"),
  ]);

  const page1Children = [];
  if (ref1) {
    page1Children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: ref1, type: "jpg", transformation: { width: 555, height: 785 } })] }));
  } else {
    page1Children.push(new Paragraph({ children: [new TextRun({ text: "PHARMACOGENOMIC REPORT", bold: true, size: 32, color: COLORS.purplePrimary, font: FONT_FAMILY })] }));
  }

  const page2Children = [];
  if (ref2) {
    page2Children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: ref2, type: "jpg", transformation: { width: 555, height: 785 } })] }));
  } else {
    page2Children.push(new Paragraph({ children: [new TextRun({ text: "CLINICAL INTERPRETATION", bold: true, size: 28, color: COLORS.purplePrimary, font: FONT_FAMILY })] }));
  }

  const page3Children = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(
            new Paragraph({
              children: [
                new TextRun({ text: String(reportData.centerName).toUpperCase(), bold: true, size: 24, color: COLORS.emeraldPrimary, font: FONT_FAMILY }),
                new TextRun({ text: `\nDrug-to-Gene Pharmacogenomic Clinical Decision Support\nReporting Clinician: ${docDisplay}`, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
              ],
            }),
            66,
            { fill: "F0FDF4" }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: wordValidated
                    ? "CLINICAL DECISION SUPPORT\nVALIDATED CLINICAL RECORD"
                    : "CLINICAL DECISION SUPPORT\nPROVISIONAL - NOT FOR CLINICAL USE",
                  bold: true,
                  size: 16,
                  color: wordValidated ? "14532D" : "92400E",
                  font: FONT_FAMILY,
                }),
              ],
            }),
            34,
            {
              fill: wordValidated ? "DCFCE7" : "FFFBEB",
            }
          ),
        ]),
        tableRow([
          createCell(
            new Paragraph({
              children: [
                new TextRun({ text: "PHARMACOGENOMICS REPORT", bold: true, size: 30, color: COLORS.purplePrimary, font: FONT_FAMILY }),
                new TextRun({ text: "\nDrug-to-Gene Screening & Clinical Evaluation Summary", size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
              ],
            }),
            66,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.purplePrimary } } }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: `PATIENT: ${pName.toUpperCase()}\nReport ID: ${reportData.reportId}`, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })],
            }),
            34,
            { fill: COLORS.bgSubtle, borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.purplePrimary } } }
          ),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),
  ];

  if (reportData.isDemoCase) {
    page3Children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [tableRow([createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "DEMO EXAMPLE CASE ONLY — ILLUSTRATIVE DATA, NOT FOR CLINICAL USE", bold: true, size: 18, color: "991B1B", font: FONT_FAMILY })] }), 100, { fill: "FEE2E2" })])],
      }),
      new Paragraph({ text: "", spacing: { after: 100 } })
    );
  }

  const disclaimerRows = [
    tableRow([createCell(new Paragraph({ children: [new TextRun({ text: REPORT_DISCLAIMER.title.toUpperCase(), bold: true, size: 21, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }), 100, { fill: "ECFDF5" })]),
  ];
  REPORT_DISCLAIMER.sections.forEach((sec) => {
    const body = [sec.body, ...(sec.paragraphs || [])].filter(Boolean).join("\n");
    disclaimerRows.push(
      tableRow([
        createCell([
          new Paragraph({ children: [new TextRun({ text: sec.heading.toUpperCase(), bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })], spacing: { after: 25 } }),
          new Paragraph({ children: [new TextRun({ text: body, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
        ], 100, { fill: "F0FDF4" }),
      ])
    );
  });
  page3Children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: disclaimerRows }));

  const statusText = String(reportData.statusAssessment || "⚪ PGx Assessment: REVIEW REQUIRED / UNSUPPORTED");
  const isRed = statusText.includes("RED");
  const isOrange = statusText.includes("ORANGE");
  const isGreen = statusText.includes("GREEN");
  const actionText = isRed ? "RED – AVOID" : isOrange ? "ORANGE – REVIEW" : isGreen ? "GREEN – TESTED NORMAL" : "REVIEW REQUIRED";
  const actionColor = isRed ? COLORS.alertRed : isOrange ? COLORS.alertOrange : isGreen ? COLORS.standardGreen : COLORS.textSecondary;
  const actionBg = isRed ? COLORS.bgCallout : isOrange ? COLORS.bgCalloutOrange : isGreen ? COLORS.bgCalloutGreen : COLORS.bgSubtle;

  const executiveMetrics = reportData.executiveMetrics || {};
  const geneRows = Array.isArray(reportData.geneRows) ? reportData.geneRows : [];
  const withheldSummary = reportData.withheldSummary || reportData.withheld_summary || {};
  const reasonCodeCounts = reportData.reasonCodeCounts || reportData.reason_code_counts || {};
  const contentHash = reportData.contentHash || reportData.content_hash || reportData.release?.content_hash || "";
  const retrievedAtUtc =
    reportData.retrievedAtUtc ||
    reportData.retrieved_at_utc ||
    reportData.release?.retrieved_at_utc ||
    "";
  const aiPendingCount = reportData.aiPendingCount || 0;
  const noRelationshipFlag = reportData.noRelationshipFlag || reportData.no_relationship_flag || false;
  const clinpgxDisabled = reportData.clinpgxDisabled || reportData.clinpgx_disabled || false;
  const medicationReasonObj =
    reportData.medicationSectionReason && typeof reportData.medicationSectionReason === "object"
      ? reportData.medicationSectionReason
      : null;
  const medicationSectionReasonCode =
    reportData.medicationSectionReasonCode ||
    (typeof reportData.medicationSectionReason === "string" ? reportData.medicationSectionReason : null) ||
    medicationReasonObj?.code ||
    medicationReasonObj?.reason_code ||
    null;
  const medicationSectionReasonText =
    reportData.medicationSectionReasonText ||
    (typeof reportData.medicationSectionReason === "string"
      ? null
      : medicationReasonObj?.text || medicationReasonObj?.reason_text) ||
    null;
  const noApprovedRulesPanel = reportData.noApprovedRulesPanel || reportData.no_approved_rules_panel || null;

  const bodyChildren = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS", bold: true, size: 21, color: COLORS.textDark, font: FONT_FAMILY })] }), 100, { columnSpan: 3, fill: COLORS.bgHeader })]),
        tableRow([fieldCell("PATIENT NAME", pName, 34), fieldCell("MRN", resolvedMrn, 33), fieldCell("AGE / SEX", `${reportData.patientAge} / ${reportData.patientGender}`, 33)]),
        tableRow([fieldCell("DATE OF BIRTH", reportData.patientDob, 34), fieldCell("HEIGHT / WEIGHT", `${reportData.patientHeight} / ${reportData.patientWeight}`, 33), fieldCell("ANCESTRY / SMOKING", `${displayAncestry} / ${displaySmoking}`, 33)]),
        tableRow([
          fieldCell("eGFR / HEPATIC", `${displayEgfr} / ${displayHepatic}`, 34),
          fieldCell("PRIMARY MEDICATION", `${reportData.profile.drug} (${reportData.profile.gene})`, 33, "2563EB"),
          fieldCell("REPORT ID & STATUS", `${reportData.reportId} (${reportData.isDemoCase ? "Demo Example" : reportData.caseStatus})`, 33),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "EXECUTIVE METRICS (5-TIER DECISION DISTRIBUTION)", bold: true, size: 20, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }), 100, { columnSpan: 5, fill: COLORS.bgHeader })], { tableHeader: true }),
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: `Toxicity`, bold: true, size: 16, color: COLORS.alertRed, font: FONT_FAMILY }), new TextRun({ text: `\n${executiveMetrics.Toxicity ?? 0}`, bold: true, size: 22, color: COLORS.alertRed, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgCallout, alignment: AlignmentType.CENTER }),
          createCell(new Paragraph({ children: [new TextRun({ text: `Lack of Efficacy`, bold: true, size: 16, color: COLORS.alertRed, font: FONT_FAMILY }), new TextRun({ text: `\n${executiveMetrics.Inefficacy ?? 0}`, bold: true, size: 22, color: COLORS.alertRed, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgCallout, alignment: AlignmentType.CENTER }),
          createCell(new Paragraph({ children: [new TextRun({ text: `Decreased Dose`, bold: true, size: 16, color: COLORS.alertOrange, font: FONT_FAMILY }), new TextRun({ text: `\n${executiveMetrics["Reduced Dose"] ?? 0}`, bold: true, size: 22, color: COLORS.alertOrange, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgCalloutOrange, alignment: AlignmentType.CENTER }),
          createCell(new Paragraph({ children: [new TextRun({ text: `Increased Dose`, bold: true, size: 16, color: COLORS.alertOrange, font: FONT_FAMILY }), new TextRun({ text: `\n${executiveMetrics["Increased Dose"] ?? 0}`, bold: true, size: 22, color: COLORS.alertOrange, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgCalloutOrange, alignment: AlignmentType.CENTER }),
          createCell(new Paragraph({ children: [new TextRun({ text: `Standard`, bold: true, size: 16, color: COLORS.standardGreen, font: FONT_FAMILY }), new TextRun({ text: `\n${executiveMetrics["Standard (assessed alleles)"] ?? 0}`, bold: true, size: 22, color: COLORS.standardGreen, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgCalloutGreen, alignment: AlignmentType.CENTER }),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 120 } }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          fieldCell("EVALUATED MEDICATION", reportData.profile.drug, 25, "2563EB"),
          fieldCell("IDENTIFIED DIPLOTYPE", `${reportData.profile.gene} ${clinicalFieldLabel(reportData.profile.genotype)}`, 25),
          fieldCell("PHENOTYPE", clinicalFieldLabel(reportData.profile.phenotype), 25),
          createCell([
            new Paragraph({ children: [new TextRun({ text: "CLINICAL ACTION", bold: true, size: 16, color: COLORS.textMuted, font: FONT_FAMILY })] }),
            new Paragraph({ children: [new TextRun({ text: actionText, bold: true, size: 19, color: actionColor, font: FONT_FAMILY })] }),
          ], 25, { fill: actionBg }),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 120 } }),
    buildKeyBannerTable(),
    new Paragraph({ text: "", spacing: { after: 120 } }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "2. GENE-TO-DRUG SECTION", bold: true, size: 20, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }), 100, { columnSpan: 6, fill: COLORS.bgHeader })], { tableHeader: true }),
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 17, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "STATE", bold: true, size: 17, font: FONT_FAMILY })] }), 15, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "PHENOTYPE", bold: true, size: 17, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "LIMITATIONS", bold: true, size: 17, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "SECTION 10.2 REASON CODE", bold: true, size: 17, font: FONT_FAMILY })] }), 18, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "LINKED DRUGS", bold: true, size: 17, font: FONT_FAMILY })] }), 13, { fill: COLORS.bgSubtle }),
        ], { tableHeader: true }),
        ...(geneRows.length
          ? geneRows.map((g) => {
            const geneSymbol = g.gene_symbol || g.gene || g.geneSymbol || "";
            const state = g.state || g.status || "";
            const phenotype =
              g.display_phenotype || g.displayPhenotype || g.phenotype || g.effective_phenotype || "";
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
              g.diplotype ? `Diplotype: ${g.diplotype}` : "",
              g.coverage_status || g.coverageStatus ? `Coverage: ${g.coverage_status || g.coverageStatus}` : "",
              limitations.join("; "),
              supporting.length ? `Supporting variants: ${supporting.join(", ")}` : "",
            ]
              .filter(Boolean)
              .join("; ");
            const reasonCode = g.reason_code || g.reasonCode || "";
            const reasonText = g.reason_text || "";
            const drugList = Array.isArray(g.drugs)
              ? g.drugs.map((d) => (typeof d === "string" ? d : d?.drug_name || d?.name || "")).filter(Boolean)
              : [];
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: geneSymbol, bold: true, size: 16, font: FONT_FAMILY })] }), 12),
              createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(state), size: 15, font: FONT_FAMILY })] }), 15),
              createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(phenotype), size: 15, font: FONT_FAMILY })] }), 20),
              createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(limitationCell || "—"), size: 15, font: FONT_FAMILY })] }), 22),
              createCell(new Paragraph({ children: [new TextRun({ text: reasonCode ? `[${reasonCode}] ${clinicalFieldLabel(reasonText)}` : "—", size: 15, font: FONT_FAMILY })] }), 18),
              createCell(new Paragraph({ children: [new TextRun({ text: drugList.join(", ") || "—", size: 15, font: FONT_FAMILY })] }), 13),
            ]);
          })
          : [tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "No gene-to-drug rows available", size: 16, color: COLORS.textMuted, font: FONT_FAMILY })] }), 100, { columnSpan: 6 })])]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 120 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "3. PRESCRIPTION SCREENING & DRUG–GENE MATCHING", bold: true, size: 20, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }), 100, { columnSpan: 3, fill: COLORS.bgHeader })], { tableHeader: true }),
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "Prescribed Medication", bold: true, size: 17, font: FONT_FAMILY })] }), 34, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "Associated Gene", bold: true, size: 17, font: FONT_FAMILY })] }), 34, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ children: [new TextRun({ text: "PGx Clinical Assessment", bold: true, size: 17, font: FONT_FAMILY })] }), 32, { fill: COLORS.bgSubtle }),
        ], { tableHeader: true }),
        ...((reportData.concomitantMeds || []).length
          ? reportData.concomitantMeds.map((med) => {
            const st = wordBadgeColors(med.assessment || med.recommendationKey);
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: med.name, bold: true, size: 17, font: FONT_FAMILY })] }), 34),
              createCell(new Paragraph({ children: [new TextRun({ text: med.gene, size: 16, font: FONT_FAMILY })] }), 34),
              createCell(new Paragraph({ children: [new TextRun({ text: st.text, bold: true, size: 16, color: st.color, font: FONT_FAMILY })] }), 32, { fill: st.fill }),
            ]);
          })
          : [tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "No prescribed medications entered.", size: 17, color: COLORS.textMuted, font: FONT_FAMILY })] }), 100, { columnSpan: 3 })])]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 120 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "4. GENETIC VARIANT & STAR-ALLELE PROFILE", bold: true, size: 20, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }), 100, { columnSpan: 2, fill: COLORS.bgHeader })], { tableHeader: true }),
        ...[
          ["Evaluated Medication", reportData.profile.drug],
          ["Target Pharmacogene", reportData.profile.gene],
          ["Relevant Variant Marker", reportData.profile.variant],
          ["Detected Star-Allele", reportData.profile.allele],
          ["Genotype / Diplotype", reportData.profile.genotype],
          ["Metabolizer Phenotype", reportData.profile.phenotype],
          ["Predicted Enzyme Activity", reportData.profile.activity],
          ["Laboratory & Assay", `${reportData.profile.labName || "Not Recorded"} (${reportData.profile.labMethod || "Not Specified"})`],
          ["Sample ID & Date", `${reportData.profile.sampleId || "Not Recorded"} (${reportData.profile.resultDate || "Pending"})`],
        ].map(([k, v]) =>
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: k, bold: true, size: 17, font: FONT_FAMILY })] }), 36),
            createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(String(v)), size: 17, font: FONT_FAMILY })] }), 64),
          ])
        ),
      ],
    }),
    new Paragraph({ keepNext: true, children: [new TextRun({ text: "5. CLINICAL DECISION & PRESCRIBING GUIDANCE", bold: true, size: 22, color: COLORS.emeraldPrimary, font: FONT_FAMILY })], spacing: { before: 160, after: 60 } }),
    new Paragraph({ children: [new TextRun({ text: statusText.replace(/[\u{1F300}-\u{1F9FF}]/gu, "").trim(), bold: true, size: 20, color: actionColor, font: FONT_FAMILY })], spacing: { after: 60 } }),
    new Paragraph({ children: [new TextRun({ text: reportData.mechanismFinding || "", size: 18, color: COLORS.textSecondary, font: FONT_FAMILY })], spacing: { after: 80 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell([
            new Paragraph({ children: [new TextRun({ text: "Clinical Recommendation:", bold: true, size: 18, color: actionColor, font: FONT_FAMILY })], spacing: { after: 30 } }),
            new Paragraph({ children: [new TextRun({ text: reportData.clinicalRecommendation || "", size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }),
          ], 100, { fill: actionBg }),
        ]),
      ],
    }),
  ];

  bodyChildren.push(
    new Paragraph({
      keepNext: true,
      children: [
        new TextRun({
          text: "6. GOVERNANCE, DATA PROVENANCE & LIMITATIONS",
          bold: true,
          size: 22,
          color: COLORS.emeraldPrimary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 160, after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Release: ${reportData.release?.release_code || reportData.reportId} | Validation: ${
            reportData.release?.clinical_validation_status || "unvalidated_provisional"
          } | Rule mode: ${reportData.release?.rule_mode || "approved_only"} | Source: ${
            reportData.release?.source_authority || "CPIC / DPWG / FDA"
          } | Retrieved: ${retrievedAtUtc || "Not Recorded"}${
            contentHash ? ` | Content Hash: ${contentHash.slice(0, 16)}...` : ""
          }`,
          size: 16,
          color: COLORS.textSecondary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 80 },
    })
  );

  const noteBlocks = [];
  if (noApprovedRulesPanel && typeof noApprovedRulesPanel === "object") {
    const panelCode = noApprovedRulesPanel.reason_code || noApprovedRulesPanel.reasonCode || null;
    const panelText =
      noApprovedRulesPanel.reason_text ||
      noApprovedRulesPanel.reasonText ||
      "No approved entries are available.";
    noteBlocks.push(
      `${noApprovedRulesPanel.title || "NO APPROVED ENTRIES AVAILABLE"}: ${
        panelCode ? `[${panelCode}] ` : ""
      }${panelText} | Drafts awaiting review: ${
        noApprovedRulesPanel.drafts_awaiting_review ?? 0
      } | Drafts awaiting tier: ${noApprovedRulesPanel.drafts_awaiting_tier ?? 0} | Local incomplete: ${
        noApprovedRulesPanel.local_incomplete ?? 0
      }.`
    );
  }
  if (noRelationshipFlag) {
    noteBlocks.push("NO MATCHING GUIDANCE IN THIS KNOWLEDGE BASE: Absence of guidance is not evidence that a drug has no pharmacogenomic relevance.");
  }
  if (clinpgxDisabled) {
    noteBlocks.push("CLINPGX EXCLUDED: ClinPGx excluded - ClinPGx-derived content is disabled for this release.");
  }
  if (aiPendingCount > 0) {
    noteBlocks.push(`AI ITEMS PENDING CLINICIAN REVIEW: ${aiPendingCount} AI item(s) await clinician review before finalization.`);
  }
  if (Object.keys(withheldSummary || {}).length > 0) {
    noteBlocks.push(`SUMMARY OF ENTRIES NOT SHOWN: Draft awaiting review: ${withheldSummary.draft_awaiting_review ?? 0} · Draft no tier: ${withheldSummary.draft_no_tier ?? 0} · Local incomplete: ${withheldSummary.local_incomplete ?? 0} · Population not specified: ${withheldSummary.population_not_specified ?? 0}.`);
  }
  if (medicationSectionReasonCode || medicationSectionReasonText) {
    noteBlocks.push(`MEDICATION SECTION REASON: ${medicationSectionReasonCode ? `[${medicationSectionReasonCode}] ` : ""}${medicationSectionReasonText || ""}.`);
  }
  if (Object.keys(reasonCodeCounts || {}).length > 0) {
    const rcText = Object.entries(reasonCodeCounts).map(([rc, cnt]) => `${rc}: ${cnt}`).join("  |  ");
    noteBlocks.push(`SECTION 10.2 REASON CODE COUNTS: ${rcText}.`);
  }

  if (noteBlocks.length > 0) {
    bodyChildren.push(
      new Paragraph({ text: "", spacing: { after: 80 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: noteBlocks.map((note) =>
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: note, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { fill: COLORS.bgNotice }),
          ])
        ),
      })
    );
  }

  if (!reportData.isDemoCase && reportData.signoffInfo) {
    bodyChildren.push(
      new Paragraph({ text: "", spacing: { after: 80 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell([
              new Paragraph({ children: [new TextRun({ text: "Prescriber Local Sign-off Record", bold: true, size: 18, color: COLORS.standardGreen, font: FONT_FAMILY })] }),
              new Paragraph({ children: [new TextRun({ text: `Approved by: ${reportData.signoffInfo.approverName} · Reg: ${reportData.signoffInfo.licenseNumber} · ${reportData.signoffInfo.timestamp} (${reportData.signoffInfo.verificationHash})`, size: 16, color: COLORS.standardGreen, font: FONT_FAMILY })] }),
            ], 100, { fill: COLORS.bgCalloutGreen }),
          ]),
        ],
      })
    );
  }

  bodyChildren.push(
    new Paragraph({ text: "", spacing: { after: 80 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(
            new Paragraph({
              children: [
                new TextRun({ text: "IMPORTANT NOTICE: ", bold: true, size: 16, color: COLORS.headerBlue, font: FONT_FAMILY }),
                new TextRun({ text: "Clinical recommendations require verified laboratory genotype data and review by the treating clinician. Uncurated or untested drugs must never be assumed risk-free.", size: 16, color: COLORS.textSecondary, font: FONT_FAMILY }),
              ],
            }),
            100,
            { fill: COLORS.bgNotice }
          ),
        ]),
      ],
    })
  );

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: `PGx CDS Report · ${reportData.reportId} ${reportData.isDemoCase ? "[DEMO EXAMPLE]" : ""} · CPIC (CC0 1.0) & ClinPGx/DPWG (CC BY-SA 4.0) 2026-12-08 UTC · Page `,
            size: 14,
            color: COLORS.textMuted,
            font: FONT_FAMILY,
          }),
          new TextRun({ children: [PageNumber.CURRENT], size: 15, color: COLORS.textMuted, font: FONT_FAMILY }),
          new TextRun({ text: " of ", size: 15, color: COLORS.textMuted, font: FONT_FAMILY }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: COLORS.textMuted, font: FONT_FAMILY }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      { properties: { page: { margin: { top: 200, bottom: 200, left: 200, right: 200 } } }, children: page1Children },
      { properties: { page: { margin: { top: 200, bottom: 200, left: 200, right: 200 } } }, children: page2Children },
      { properties: { page: { margin: { top: 550, bottom: 550, left: 550, right: 550 } } }, footers: { default: footer }, children: page3Children },
      { properties: { page: { margin: { top: 650, bottom: 650, left: 600, right: 600 } } }, footers: { default: footer }, children: bodyChildren },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeId = String(reportData.reportId || "PGX-CDS").replace(/[^a-zA-Z0-9_-]/g, "_");
  saveAs(blob, `Drug_Gene_CDS_Report_${safeId}.docx`);
}