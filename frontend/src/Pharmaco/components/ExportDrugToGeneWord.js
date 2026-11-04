import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  WidthType,
  ShadingType,
  BorderStyle,
  AlignmentType,
  PageBreak,
} from "docx";
import fileSaver from "file-saver";
import { REPORT_DISCLAIMER } from "./reportContent";
const saveAs = (fileSaver && fileSaver.saveAs) ? fileSaver.saveAs : fileSaver;

const FONT_FAMILY = "Segoe UI";

const COLORS = {
  headerBlue: "2F5496",
  textDark: "1E293B",
  textMuted: "64748B",
  alertRed: "991B1B",
  alertOrange: "9A3412",
  standardGreen: "166534",
  borderLight: "CBD5E1",
  bgHeader: "F2F2F2",
  bgSubtle: "F8FAFC",
  bgCallout: "FEF2F2",
  bgCalloutOrange: "FFFBEB",
  bgCalloutGreen: "F0FDF4",
  bgNotice: "F1F5F9",
};

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" };
const LIGHT_BORDER = { style: BorderStyle.SINGLE, size: 4, color: COLORS.borderLight };
const ALL_LIGHT_BORDERS = {
  top: LIGHT_BORDER,
  bottom: LIGHT_BORDER,
  left: LIGHT_BORDER,
  right: LIGHT_BORDER,
};

function createCell(text, options = {}) {
  const {
    bold = false,
    color = COLORS.textDark,
    size = 20, // 10pt
    shading = null,
    width = null,
    align = AlignmentType.LEFT,
    italic = false,
  } = options;

  return new TableCell({
    width: width ? { size: width, type: WidthType.DXA } : undefined,
    shading: shading ? { fill: shading, type: ShadingType.CLEAR } : undefined,
    margins: { top: 120, bottom: 120, left: 160, right: 160 },
    borders: ALL_LIGHT_BORDERS,
    children: [
      new Paragraph({
        alignment: align,
        spacing: { before: 0, after: 0, line: 260 },
        children: [
          new TextRun({
            text: String(text != null ? text : ""),
            bold,
            italic,
            color,
            size,
            font: FONT_FAMILY,
          }),
        ],
      }),
    ],
  });
}

function createCalloutBox(boldPrefix, content, accentColor = COLORS.alertRed, bgColor = COLORS.bgCallout) {
  const leftBorder = { style: BorderStyle.SINGLE, size: 24, color: accentColor };
  return new Table({
    width: { size: 9360, type: WidthType.DXA },
    borders: {
      top: NO_BORDER,
      bottom: NO_BORDER,
      left: leftBorder,
      right: NO_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 9360, type: WidthType.DXA },
            shading: { fill: bgColor, type: ShadingType.CLEAR },
            margins: { top: 180, bottom: 180, left: 240, right: 200 },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: leftBorder,
              right: NO_BORDER,
            },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 280 },
                children: [
                  ...(boldPrefix
                    ? [
                        new TextRun({
                          text: boldPrefix + " ",
                          bold: true,
                          size: 21,
                          font: FONT_FAMILY,
                          color: accentColor,
                        }),
                      ]
                    : []),
                  new TextRun({
                    text: content,
                    size: 20,
                    font: FONT_FAMILY,
                    color: COLORS.textDark,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function exportDrugToGeneWord(reportData) {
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

  const isRed = statusAssessment.includes("RED");
  const isOrange = statusAssessment.includes("ORANGE");
  const calloutAccent = isRed ? COLORS.alertRed : isOrange ? COLORS.alertOrange : COLORS.standardGreen;
  const calloutBg = isRed ? COLORS.bgCallout : isOrange ? COLORS.bgCalloutOrange : COLORS.bgCalloutGreen;

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1000,
              bottom: 1000,
              left: 1200,
              right: 1200,
            },
          },
        },
        children: [
          // Header / Center Name
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { before: 0, after: 120 },
            children: [
              new TextRun({
                text: centerName || "TECTUM",
                bold: true,
                size: 28, // 14pt
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          ...(clinicianName
            ? [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { before: 0, after: 200 },
                  children: [
                    new TextRun({
                      text: `Reporting Attending Clinician: ${("Dr. " + (clinicianName || "").replace(/^(dr\.?|doctor)\s+/gi, "").replace(/^(dr\.?|doctor)\s+/gi, "").trim()).trim()}`, 
                      italic: true,
                      size: 18,
                      font: FONT_FAMILY,
                      color: COLORS.textMuted,
                    }),
                  ],
                }),
              ]
            : []),

          // Title
          new Paragraph({
            spacing: { before: 100, after: 80 },
            children: [
              new TextRun({
                text: "Pharmacogenomic Drug–Gene Clinical Decision Support Report",
                bold: true,
                size: 30, // 15pt
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),

          // Subtitle / Tagline
          new Paragraph({
            spacing: { before: 0, after: 260 },
            children: [
              new TextRun({
                text: "Transforming Genetic Information into Personalised Medication Intelligence",
                italic: true,
                size: 20, // 10pt
                font: FONT_FAMILY,
                color: COLORS.textMuted,
              }),
            ],
          }),

          // Clinical Disclaimer & Guidelines Information (Page 1)
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 120 },
            children: [
              new TextRun({
                text: REPORT_DISCLAIMER.title,
                bold: true,
                size: 26,
                font: FONT_FAMILY,
                color: "064E3B",
              }),
            ],
          }),
          ...REPORT_DISCLAIMER.sections.flatMap((sec) => [
            new Paragraph({
              spacing: { before: 120, after: 40 },
              children: [
                new TextRun({
                  text: sec.heading,
                  bold: true,
                  size: 20,
                  font: FONT_FAMILY,
                  color: COLORS.textDark,
                }),
              ],
            }),
            ...(sec.body
              ? [
                  new Paragraph({
                    spacing: { before: 0, after: 60, line: 260 },
                    children: [
                      new TextRun({
                        text: sec.body,
                        size: 18,
                        font: FONT_FAMILY,
                        color: COLORS.textDark,
                      }),
                    ],
                  }),
                ]
              : []),
            ...(sec.paragraphs || []).map(
              (p) =>
                new Paragraph({
                  spacing: { before: 0, after: 40, line: 260 },
                  children: [
                    new TextRun({
                      text: p,
                      size: 18,
                      font: FONT_FAMILY,
                      color: COLORS.textDark,
                    }),
                  ],
                })
            ),
          ]),

          // Fresh Page Break for Patient Demographics & Baseline Profile
          new Paragraph({
            children: [new PageBreak()],
          }),

          // Section 1: Demographic Information & Clinical Parameters
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 120 },
            children: [
              new TextRun({
                text: "1. Demographic Information & Clinical Parameters",
                bold: true,
                size: 26,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),

          // 3-Column Demographic Grid Table (Matching Gene-to-Drug Table 1 Style)
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell("PATIENT / CLINIC NAME\n" + (patientId.split("(")[0].trim() || "Aarav Mehta"), { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                  createCell("AGE\n58 years", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                  createCell("GENDER\nMale", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("HEIGHT\n168 cm", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                  createCell("WEIGHT\n72 kg", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                  createCell("DATE OF BIRTH\n1968-04-12", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("PRIMARY MEDICINE\n" + (profile.drug || "Clopidogrel") + " (" + (profile.gene || "CYP2C19") + ")", { bold: true, shading: COLORS.bgSubtle, color: COLORS.headerBlue, width: 3120 }),
                  createCell("REPORT ID & VERSION\n" + reportId + " (" + (reportData.caseStatus === "Approved" ? "v1.0 Signed" : "v1.0 Draft") + ")", { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                  createCell("REPORT DATE\n" + reportDate, { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
                ],
              }),
            ],
          }),

          // 4 Summary Metric Cards (Matching Gene-to-Drug Table 2 Style)
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell((profile.drug || "Clopidogrel") + "\nEVALUATED TARGET MEDICATION", { bold: true, size: 20, color: COLORS.headerBlue, shading: COLORS.bgSubtle, width: 2340 }),
                  createCell((profile.gene || "CYP2C19") + " " + (profile.genotype || "*1/*2") + "\nIDENTIFIED DIPLOTYPE", { bold: true, size: 20, shading: COLORS.bgSubtle, width: 2340 }),
                  createCell((profile.phenotype || "Intermediate Metabolizer") + "\nMETABOLIZER PHENOTYPE", { bold: true, size: 20, shading: COLORS.bgSubtle, width: 2340 }),
                  createCell((isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED") + "\nCLINICAL ACTION", { bold: true, size: 20, color: calloutAccent, shading: calloutBg, width: 2340 }),
                ],
              }),
            ],
          }),

          // Recommendation Key Banner (Matching Gene-to-Drug Table 3 Style)
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell("RECOMMENDATION KEY:   [STANDARD ★]   [LACK OF EFFICACY Ø]   [TOXICITY ⚠]   [REDUCE ↓]   [INCREASE ↑]", { bold: true, align: AlignmentType.CENTER, shading: COLORS.bgSubtle, width: 9360 }),
                ],
              }),
            ],
          }),

          // Section 2: Prescription Screening
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 120 },
            children: [
              new TextRun({
                text: "2. Prescription Screening & Drug–Gene Matching",
                bold: true,
                size: 24, // 12pt
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 0, after: 180, line: 260 },
            children: [
              new TextRun({
                text: "The Tectum PGx Intelligence Engine screens prescribed medications against established pharmacogenomic drug–gene associations to identify medicines requiring genetic assessment.",
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textDark,
              }),
            ],
          }),

          // Table 1: Prescription Screening Table
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell("Prescribed medication", { bold: true, shading: COLORS.bgHeader, width: 3200 }),
                  createCell("Associated gene", { bold: true, shading: COLORS.bgHeader, width: 3200 }),
                  createCell("PGx assessment", { bold: true, shading: COLORS.bgHeader, width: 2960 }),
                ],
              }),
              ...concomitantMeds.map((med) => {
                const isAssessRed = (med.assessment || "").includes("🔴") || med.status === "RED";
                const isAssessOrange = (med.assessment || "").includes("🟠") || med.status === "ORANGE";
                const badgeColor = isAssessRed ? COLORS.alertRed : isAssessOrange ? COLORS.alertOrange : COLORS.standardGreen;
                return new TableRow({
                  children: [
                    createCell(med.name, { bold: isAssessRed || isAssessOrange, width: 3200 }),
                    createCell(med.gene, { width: 3200 }),
                    createCell(med.assessment, { bold: true, color: badgeColor, width: 2960 }),
                  ],
                });
              }),
            ],
          }),

          // Section 3: Genetic Variant & Star-Allele Profile
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 140 },
            children: [
              new TextRun({
                text: "3. Genetic Variant & Star-Allele Profile",
                bold: true,
                size: 24,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),

          // Table 2: Genetic Variant Table
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell("Parameter", { bold: true, shading: COLORS.bgHeader, width: 3600 }),
                  createCell("Illustrative result", { bold: true, shading: COLORS.bgHeader, width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Drug", { bold: true, width: 3600 }),
                  createCell(profile.drug || "Clopidogrel", { width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Gene", { bold: true, width: 3600 }),
                  createCell(profile.gene || "CYP2C19", { bold: true, color: COLORS.headerBlue, width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Relevant variant", { bold: true, width: 3600 }),
                  createCell(profile.variant || "rs4244285", { width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Detected allele", { bold: true, width: 3600 }),
                  createCell(profile.allele || "*2", { width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Genotype", { bold: true, width: 3600 }),
                  createCell(profile.genotype || "*1/*2", { bold: true, width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Metabolizer phenotype", { bold: true, width: 3600 }),
                  createCell(profile.phenotype || "Intermediate Metabolizer", { bold: true, width: 5760 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("Predicted enzyme activity", { bold: true, width: 3600 }),
                  createCell(profile.activity || "Reduced", { width: 5760 }),
                ],
              }),
              ...(profile.labName
                ? [
                    new TableRow({
                      children: [
                        createCell("Testing laboratory", { bold: true, width: 3600 }),
                        createCell(`${profile.labName} (${profile.labMethod || "PCR"})`, { width: 5760 }),
                      ],
                    }),
                  ]
                : []),
              ...(profile.sampleId
                ? [
                    new TableRow({
                      children: [
                        createCell("Sample accession ID", { bold: true, width: 3600 }),
                        createCell(`${profile.sampleId} (Result Date: ${profile.resultDate || reportDate})`, { width: 5760 }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),

          // Section 4: Clinical Decision & Prescribing Guidance
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 120 },
            children: [
              new TextRun({
                text: "4. Clinical Decision & Prescribing Guidance",
                bold: true,
                size: 24,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            spacing: { before: 60, after: 120 },
            children: [
              new TextRun({
                text: statusAssessment,
                bold: true,
                size: 22,
                font: FONT_FAMILY,
                color: calloutAccent,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 0, after: 160, line: 260 },
            children: [
              new TextRun({
                text: mechanismFinding,
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textDark,
              }),
            ],
          }),
          createCalloutBox("Clinical recommendation:", clinicalRecommendation, calloutAccent, calloutBg),

          // Section 5: Traffic-Light Clinical Decision Framework
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 140 },
            children: [
              new TextRun({
                text: "5. Traffic-Light Clinical Decision Framework",
                bold: true,
                size: 24,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),

          // Table 3: Traffic Light Table
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            borders: ALL_LIGHT_BORDERS,
            rows: [
              new TableRow({
                children: [
                  createCell("Status", { bold: true, shading: COLORS.bgHeader, width: 2800 }),
                  createCell("Interpretation", { bold: true, shading: COLORS.bgHeader, width: 3600 }),
                  createCell("System action", { bold: true, shading: COLORS.bgHeader, width: 2960 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("🟢 GREEN – Proceed", { bold: true, color: COLORS.standardGreen, width: 2800 }),
                  createCell("No actionable PGx concern identified", { width: 3600 }),
                  createCell("Standard prescribing pathway", { width: 2960 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("🔴 RED – Avoid / Alternative", { bold: true, color: COLORS.alertRed, width: 2800 }),
                  createCell("Clinically significant genetic concern", { width: 3600 }),
                  createCell("Consider alternative medication", { width: 2960 }),
                ],
              }),
              new TableRow({
                children: [
                  createCell("🟠 ORANGE – Adjust", { bold: true, color: COLORS.alertOrange, width: 2800 }),
                  createCell("Guideline-supported dose modification", { width: 3600 }),
                  createCell("Review adjusted treatment regimen", { width: 2960 }),
                ],
              }),
            ],
          }),

          // Section 6: Scientific Evidence & Guideline Traceability
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 100 },
            children: [
              new TextRun({
                text: "6. Scientific Evidence, Guideline Traceability & Workflow",
                bold: true,
                size: 24,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 0, after: 80, line: 260 },
            children: [
              new TextRun({
                text: "The interpretation framework can incorporate:",
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textDark,
              }),
            ],
          }),
          ...[
            "CPIC clinical pharmacogenomic guidelines.",
            "PharmGKB drug–gene and variant evidence.",
            "FDA pharmacogenetic drug-label information.",
            "Published clinical research and validated allele definitions.",
          ].map(
            (item) =>
              new Paragraph({
                bullet: { level: 0 },
                spacing: { before: 40, after: 40, line: 240 },
                children: [
                  new TextRun({
                    text: item,
                    size: 20,
                    font: FONT_FAMILY,
                    color: COLORS.textDark,
                  }),
                ],
              })
          ),
          new Paragraph({ spacing: { before: 100, after: 100 }, children: [] }),
          createCalloutBox(
            "Evidence traceability:",
            "Each recommendation should retain its supporting guideline, version, evidence classification and algorithm version.",
            COLORS.headerBlue,
            COLORS.bgNotice
          ),

          // Section 6: Final Clinical Summary
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 360, after: 100 },
            children: [
              new TextRun({
                text: "6. Final Clinical Summary",
                bold: true,
                size: 24,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 0, after: 100, line: 260 },
            children: [
              new TextRun({
                text: "The Tectum platform translates patient-specific genetic information into actionable medication intelligence through a structured workflow:",
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textDark,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 60, after: 140 },
            children: [
              new TextRun({
                text: "Prescription → Drug–Gene Mapping → Variant Identification → Genotype Interpretation → Clinical Decision → PGx Report",
                bold: true,
                size: 19,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 40, after: 60 },
            children: [
              new TextRun({
                text: "Tectum delivers:",
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textDark,
              }),
            ],
          }),
          ...[
            "Personalised medication assessment",
            "Potential adverse-response identification",
            "Alternative treatment insights",
            "Evidence-supported recommendations",
            "Auditable clinical reports",
          ].map(
            (item) =>
              new Paragraph({
                bullet: { level: 0 },
                spacing: { before: 30, after: 30, line: 240 },
                children: [
                  new TextRun({
                    text: item,
                    size: 20,
                    font: FONT_FAMILY,
                    color: COLORS.textDark,
                  }),
                ],
              })
          ),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 180, after: 140 },
            children: [
              new TextRun({
                text: "AI-Driven Pharmacogenomics | Precision Medicine | Clinical Decision Support",
                bold: true,
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.textMuted,
              }),
            ],
          }),
          ...(reportData.signoffInfo
            ? [
                createCalloutBox(
                  "Prescriber Sign-off & Verification Certificate:",
                  `Approved by: ${reportData.signoffInfo.approverName} | Medical License: ${reportData.signoffInfo.licenseNumber} | Timestamp: ${reportData.signoffInfo.timestamp} | Seal: ${reportData.signoffInfo.verificationHash}`,
                  COLORS.standardGreen,
                  COLORS.bgCalloutGreen
                ),
              ]
            : []),
          createCalloutBox(
            "Important Notice:",
            "This is an illustrative synthetic report, not a real patient test result or prescription. Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.",
            COLORS.headerBlue,
            COLORS.bgNotice
          ),

          // Footer Organization Signature (Step 11)
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 100 },
            children: [
              new TextRun({
                text: "TECTUM TECHNO SPACE PRIVATE LIMITED",
                bold: true,
                size: 20,
                font: FONT_FAMILY,
                color: COLORS.headerBlue,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeId = (reportId || "PGX-CDS").replace(/[^a-zA-Z0-9_-]/g, "_");
  saveAs(blob, `Drug_Gene_CDS_Report_${safeId}.docx`);
}
