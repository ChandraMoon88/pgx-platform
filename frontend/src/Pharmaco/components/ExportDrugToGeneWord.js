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
  PageBreak,
  ImageRun,
} from "docx";
import fileSaver from "file-saver";
import { REPORT_DISCLAIMER } from "./reportContent";
const saveAs = (fileSaver && fileSaver.saveAs) ? fileSaver.saveAs : fileSaver;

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

async function loadReferencePage(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      console.warn(`Unable to load reference page: ${path}`);
      return null;
    }
    return await response.arrayBuffer();
  } catch (err) {
    console.warn(`Error loading reference image from ${path}:`, err);
    return null;
  }
}

function referencePage(data) {
  if (!data) return new Paragraph({ text: "" });
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [
      new ImageRun({
        data,
        transformation: { width: 500, height: 707 },
      }),
    ],
  });
}

function createCell(children, widthPct, opts = {}) {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    columnSpan: opts.columnSpan,
    margins: {
      top: opts.paddingTop ?? 100,
      bottom: opts.paddingBottom ?? 100,
      left: opts.paddingLeft ?? 140,
      right: opts.paddingRight ?? 140,
    },
    borders: opts.borders || ALL_LIGHT_BORDERS,
    children: Array.isArray(children) ? children : [children],
  });
}

function fieldCell(label, value, widthPct, valueColor = COLORS.textDark) {
  return createCell(
    [
      new Paragraph({
        children: [
          new TextRun({
            text: label,
            bold: true,
            size: 16, // 8pt
            color: COLORS.textMuted,
            font: FONT_FAMILY,
          }),
        ],
        spacing: { after: 20 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: String(value || "—"),
            bold: true,
            size: 20, // 10pt
            color: valueColor,
            font: FONT_FAMILY,
          }),
        ],
      }),
    ],
    widthPct,
    { fill: COLORS.bgSubtle }
  );
}

// ── Top Header Table (Page 3) ───────────────────────────────────────────────
function buildTopHeaderTable(patientName, reportData) {
  const centerName = (reportData.centerName || "TECTUM / VIJAYA DIAGNOSTIC CENTRE").toUpperCase();
  const divisionText = "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division";
  const rawDoc = reportData.clinicianName || "Dr. Harsha Vardhan";
  const cleanDoc = rawDoc.replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
  const docDisplay = cleanDoc ? `Dr. ${cleanDoc}` : "Dr. Harsha Vardhan";

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      bottom: { style: BorderStyle.SINGLE, size: 16, color: COLORS.purplePrimary },
    },
    rows: [
      // Row 1: Diagnostic Center Name & Accredited Lab
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: centerName,
                  bold: true,
                  size: 26, // 13pt
                  color: "064E3B",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\n${divisionText}`,
                  bold: true,
                  size: 18, // 9pt
                  color: "475569",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\nReporting Attending Clinician: ${docDisplay}`,
                  size: 18, // 9pt
                  color: "64748B",
                  font: FONT_FAMILY,
                }),
              ],
            }),
            65,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: "ACCREDITED CLINICAL LAB\nCPIC / DPWG Level A Protocol",
                  bold: true,
                  size: 17, // 8.5pt
                  color: "14532D",
                  font: FONT_FAMILY,
                }),
              ],
            }),
            35,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
          ),
        ],
      }),
      // Row 2: Document Title & Patient Badge
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "PHARMACOGENOMICS REPORT",
                  bold: true,
                  size: 36, // 18pt
                  color: COLORS.purplePrimary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "\nComprehensive Star-Allele Clinical Pharmacogenomic Evaluation",
                  size: 18, // 9pt
                  color: COLORS.textSecondary,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            55,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: `PATIENT: ${patientName.toUpperCase()}\nReport ID: ${reportData.reportId || "TCT-PGX-2026-001"}`,
                  bold: true,
                  size: 20, // 10pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            45,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
          ),
        ],
      }),
    ],
  });
}

// ── Disclaimer Paragraphs (Page 3) ───────────────────────────────────────────
function buildDisclaimerParagraphs() {
  const paras = [];
  paras.push(
    new Paragraph({
      children: [
        new TextRun({
          text: REPORT_DISCLAIMER.title.toUpperCase(),
          bold: true,
          size: 28, // 14pt
          color: COLORS.emeraldPrimary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 100, after: 60 },
    })
  );

  REPORT_DISCLAIMER.sections.forEach((section) => {
    paras.push(
      new Paragraph({
        children: [
          new TextRun({
            text: section.heading.toUpperCase(),
            bold: true,
            size: 22, // 11pt
            color: COLORS.textDark,
            font: FONT_FAMILY,
          }),
        ],
        spacing: { before: 70, after: 30 },
      })
    );
    if (section.body) {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: section.body, size: 18, color: COLORS.textSecondary, font: FONT_FAMILY }),
          ],
          spacing: { after: 30 },
        })
      );
    }
    (section.paragraphs || []).forEach((para) => {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: para, size: 18, color: COLORS.textSecondary, font: FONT_FAMILY }),
          ],
          spacing: { after: 30 },
        })
      );
    });
  });
  return paras;
}

// ── Demographics Table (Page 4) ─────────────────────────────────────────────
function buildDemographicsTable(pName, reportData) {
  const profile = reportData.profile || {};
  const isApproved = reportData.caseStatus === "Approved";

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      // Row 0: Banner
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS",
                  bold: true,
                  size: 24, // 12pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            100,
            { columnSpan: 3, fill: "F1F5F9" }
          ),
        ],
      }),
      // Row 1
      new TableRow({
        children: [
          fieldCell("PATIENT / CLINIC NAME", pName, 34),
          fieldCell("AGE", "58 years", 33),
          fieldCell("GENDER", "Male", 33),
        ],
      }),
      // Row 2
      new TableRow({
        children: [
          fieldCell("HEIGHT", "168 cm", 34),
          fieldCell("WEIGHT", "72 kg", 33),
          fieldCell("DATE OF BIRTH", "1968-04-12", 33),
        ],
      }),
      // Row 3
      new TableRow({
        children: [
          fieldCell("PRIMARY MEDICINE UNDER EVALUATION", `${profile.drug || "Clopidogrel"} (${profile.gene || "CYP2C19"})`, 34, "2563EB"),
          fieldCell("REPORT ID & VERSION", `${reportData.reportId || "TCT-PGX-2026-001"} (${isApproved ? "v1.0 Signed" : "v1.0 Draft"})`, 33),
          fieldCell("REPORT DATE", reportData.reportDate || "04 November 2026", 33),
        ],
      }),
    ],
  });
}

// ── Summary Stats Cards (Page 4) ────────────────────────────────────────────
function buildStatsCardsTable(reportData) {
  const profile = reportData.profile || {};
  const isRed = (reportData.statusAssessment || "").includes("RED");
  const isOrange = (reportData.statusAssessment || "").includes("ORANGE");

  const cardCell = (value, subtitle, valColor = COLORS.textDark, bgColor = COLORS.bgSubtle) => {
    return createCell(
      [
        new Paragraph({
          children: [
            new TextRun({
              text: String(value),
              bold: true,
              size: 26, // 13pt
              color: valColor,
              font: FONT_FAMILY,
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: subtitle,
              bold: true,
              size: 16, // 8pt
              color: COLORS.textSecondary,
              font: FONT_FAMILY,
            }),
          ],
        }),
      ],
      25,
      { fill: bgColor }
    );
  };

  const actionText = isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED";
  const actionColor = isRed ? COLORS.alertRed : isOrange ? COLORS.alertOrange : COLORS.standardGreen;
  const actionBg = isRed ? COLORS.bgCallout : isOrange ? COLORS.bgCalloutOrange : COLORS.bgCalloutGreen;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cardCell(profile.drug || "Clopidogrel", "EVALUATED TARGET MEDICATION", "2563EB"),
          cardCell(`${profile.gene || "CYP2C19"} ${profile.genotype || "*1/*2"}`, "IDENTIFIED DIPLOTYPE"),
          cardCell(profile.phenotype || "Intermediate Metabolizer", "METABOLIZER PHENOTYPE"),
          cardCell(actionText, "CLINICAL RECOMMENDATION ACTION", actionColor, actionBg),
        ],
      }),
    ],
  });
}

// ── Recommendation Key Banner Table (Page 4) ────────────────────────────────
function buildKeyBannerTable() {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: "RECOMMENDATION KEY:   [STANDARD ★]   [LACK OF EFFICACY Ø]   [TOXICITY ⚠]   [REDUCE ↓]   [INCREASE ↑]",
                  bold: true,
                  size: 16, // 8pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            100,
            { fill: COLORS.bgSubtle }
          ),
        ],
      }),
    ],
  });
}

// ── Prescription Screening Table (Page 5) ───────────────────────────────────
function buildPrescriptionScreeningTable(reportData) {
  const meds = reportData.concomitantMeds || [];

  const rows = [
    new TableRow({
      children: [
        createCell(
          new Paragraph({
            children: [
              new TextRun({ text: "2. PRESCRIPTION SCREENING & DRUG–GENE MATCHING", bold: true, size: 24, color: COLORS.emeraldPrimary, font: FONT_FAMILY }),
            ],
          }),
          100,
          { columnSpan: 3, fill: "F1F5F9" }
        ),
      ],
    }),
    new TableRow({
      children: [
        createCell(new Paragraph({ children: [new TextRun({ text: "Prescribed Medication", bold: true, size: 18, font: FONT_FAMILY })] }), 34, { fill: "F1F5F9" }),
        createCell(new Paragraph({ children: [new TextRun({ text: "Associated Gene", bold: true, size: 18, font: FONT_FAMILY })] }), 36, { fill: "F1F5F9" }),
        createCell(new Paragraph({ children: [new TextRun({ text: "PGx Clinical Assessment", bold: true, size: 18, font: FONT_FAMILY })] }), 30, { fill: "F1F5F9" }),
      ],
    }),
  ];

  meds.forEach((m) => {
    const isAssessRed = (m.assessment || "").includes("🔴") || m.status === "RED";
    const isAssessOrange = (m.assessment || "").includes("🟠") || m.status === "ORANGE";
    const assessColor = isAssessRed ? COLORS.alertRed : isAssessOrange ? COLORS.alertOrange : COLORS.standardGreen;
    const assessBg = isAssessRed ? COLORS.bgCallout : isAssessOrange ? COLORS.bgCalloutOrange : COLORS.bgCalloutGreen;

    rows.push(
      new TableRow({
        children: [
          createCell(new Paragraph({ children: [new TextRun({ text: m.name, bold: true, size: 18, font: FONT_FAMILY })] }), 34),
          createCell(new Paragraph({ children: [new TextRun({ text: m.gene, size: 18, font: FONT_FAMILY })] }), 36),
          createCell(new Paragraph({ children: [new TextRun({ text: m.assessment, bold: true, size: 18, color: assessColor, font: FONT_FAMILY })] }), 30, { fill: assessBg }),
        ],
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

// ── Genetic Variant Table (Page 5) ──────────────────────────────────────────
function buildGeneticVariantTable(reportData) {
  const profile = reportData.profile || {};
  const items = [
    ["Evaluated Medication", profile.drug || "Clopidogrel"],
    ["Target Pharmacogene", profile.gene || "CYP2C19"],
    ["Relevant Variant Marker", profile.variant || "rs4244285"],
    ["Detected Star-Allele", profile.allele || "*2"],
    ["Genotype / Diplotype", profile.genotype || "*1/*2"],
    ["Metabolizer Phenotype", profile.phenotype || "Intermediate Metabolizer"],
    ["Predicted Enzyme Activity", profile.activity || "Reduced"],
    ["Testing Laboratory & Assay Method", `${profile.labName || "Vijaya Diagnostics"} (${profile.labMethod || "Targeted Genotyping Real-Time PCR"})`],
    ["Sample Accession ID & Result Date", `${profile.sampleId || "DNA-2026-CYP-0881"} (Date: ${profile.resultDate || reportData.reportDate || "04 November 2026"})`],
  ];

  const rows = [
    new TableRow({
      children: [
        createCell(
          new Paragraph({
            children: [
              new TextRun({ text: "3. GENETIC VARIANT & STAR-ALLELE PROFILE", bold: true, size: 24, color: COLORS.emeraldPrimary, font: FONT_FAMILY }),
            ],
          }),
          100,
          { columnSpan: 2, fill: "F1F5F9" }
        ),
      ],
    }),
    new TableRow({
      children: [
        createCell(new Paragraph({ children: [new TextRun({ text: "Clinical Genomic Parameter", bold: true, size: 18, font: FONT_FAMILY })] }), 35, { fill: "F1F5F9" }),
        createCell(new Paragraph({ children: [new TextRun({ text: "Laboratory Assessment Finding", bold: true, size: 18, font: FONT_FAMILY })] }), 65, { fill: "F1F5F9" }),
      ],
    }),
  ];

  items.forEach(([param, finding]) => {
    rows.push(
      new TableRow({
        children: [
          createCell(new Paragraph({ children: [new TextRun({ text: param, bold: true, size: 18, font: FONT_FAMILY })] }), 35),
          createCell(new Paragraph({ children: [new TextRun({ text: finding, size: 18, font: FONT_FAMILY })] }), 65),
        ],
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

// ── Section 4: Clinical Guidance Callout (Page 5) ────────────────────────────
function buildClinicalGuidanceCallout(reportData) {
  const isRed = (reportData.statusAssessment || "").includes("RED");
  const isOrange = (reportData.statusAssessment || "").includes("ORANGE");
  const calloutLineColor = isRed ? COLORS.alertRed : isOrange ? COLORS.alertOrange : COLORS.standardGreen;
  const calloutBgColor = isRed ? COLORS.bgCallout : isOrange ? COLORS.bgCalloutOrange : COLORS.bgCalloutGreen;

  const leftBorder = { style: BorderStyle.SINGLE, size: 24, color: calloutLineColor };

  const paras = [];

  paras.push(
    new Paragraph({
      children: [
        new TextRun({ text: "4. CLINICAL DECISION & PRESCRIBING GUIDANCE", bold: true, size: 24, color: COLORS.emeraldPrimary, font: FONT_FAMILY }),
      ],
      spacing: { before: 140, after: 60 },
    })
  );

  paras.push(
    new Paragraph({
      children: [
        new TextRun({ text: reportData.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED", bold: true, size: 22, color: calloutLineColor, font: FONT_FAMILY }),
      ],
      spacing: { after: 60 },
    })
  );

  paras.push(
    new Paragraph({
      children: [
        new TextRun({ text: reportData.mechanismFinding || "", size: 19, color: COLORS.textDark, font: FONT_FAMILY }),
      ],
      spacing: { after: 100 },
    })
  );

  const calloutTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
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
            width: { size: 100, type: WidthType.PERCENTAGE },
            shading: { fill: calloutBgColor, type: ShadingType.CLEAR },
            margins: { top: 140, bottom: 140, left: 180, right: 140 },
            borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: "Clinical Recommendation:", bold: true, size: 20, color: calloutLineColor, font: FONT_FAMILY }),
                ],
                spacing: { after: 40 },
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: reportData.clinicalRecommendation || "", size: 19, color: COLORS.textDark, font: FONT_FAMILY }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  paras.push(calloutTable);
  return paras;
}

// ── Sign-off Box (Page 5) ───────────────────────────────────────────────────
function buildSignoffBox(signoffInfo) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: ALL_LIGHT_BORDERS,
    rows: [
      new TableRow({
        children: [
          createCell(
            [
              new Paragraph({
                children: [
                  new TextRun({ text: "Prescriber Sign-off & Digital Signature Certificate", bold: true, size: 20, color: COLORS.standardGreen, font: FONT_FAMILY }),
                ],
                spacing: { after: 40 },
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: `Approved by: ${signoffInfo.approverName} | Registration: ${signoffInfo.licenseNumber}\nDate & Time: ${signoffInfo.timestamp} | Seal: ${signoffInfo.verificationHash}`, size: 17, color: "15803D", font: FONT_FAMILY }),
                ],
              }),
            ],
            100,
            { fill: COLORS.bgCalloutGreen }
          ),
        ],
      }),
    ],
  });
}

// ── Notice Box (Page 5) ─────────────────────────────────────────────────────
function buildNoticeBox() {
  const leftBorder = { style: BorderStyle.SINGLE, size: 24, color: COLORS.headerBlue };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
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
            width: { size: 100, type: WidthType.PERCENTAGE },
            shading: { fill: COLORS.bgNotice, type: ShadingType.CLEAR },
            margins: { top: 120, bottom: 120, left: 160, right: 120 },
            borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: "Important Notice: ", bold: true, size: 17, color: COLORS.headerBlue, font: FONT_FAMILY }),
                  new TextRun({
                    text: "Clinical recommendations require verified laboratory genotype data, relevant clinical information and review by the treating clinician. A drug without an established PGx association is not necessarily free of genetic influence. The traffic-light categories are decision-support indicators, not autonomous prescribing instructions.",
                    size: 16,
                    color: COLORS.textSecondary,
                    font: FONT_FAMILY,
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

// ── Main Word Export Entry Point ─────────────────────────────────────────────
export async function exportDrugToGeneWord(reportData) {
  const children = [];
  const pName = (reportData.patientId || "Aarav Mehta").split("(")[0].trim() || "Aarav Mehta";

  // Preload Page 1 & Page 2 reference images
  try {
    const referencePages = await Promise.all([
      loadReferencePage("/report-reference-page-1.jpg"),
      loadReferencePage("/report-reference-page-2.jpg"),
    ]);

    if (referencePages[0]) {
      children.push(referencePage(referencePages[0]));
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (referencePages[1]) {
      children.push(referencePage(referencePages[1]));
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  } catch (err) {
    console.warn("Could not attach reference pages to Word doc:", err);
  }

  // 1. Top Header Table (Page 3)
  children.push(buildTopHeaderTable(pName, reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // 1.5 Clinical Disclaimer & Information (Page 3)
  children.push(...buildDisclaimerParagraphs());

  // PageBreak -> Page 4
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // 2. Demographic Information & Patient Profile (Table 1)
  children.push(buildDemographicsTable(pName, reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // 3. Stats Cards Table (Table 2)
  children.push(buildStatsCardsTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // 4. Recommendation Key Banner (Table 3)
  children.push(buildKeyBannerTable());
  children.push(new Paragraph({ text: "", spacing: { after: 160 } }));

  // PageBreak -> Page 5
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // Section 2: Prescription Screening Table
  children.push(buildPrescriptionScreeningTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 140 } }));

  // Section 3: Genetic Variant Table
  children.push(buildGeneticVariantTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 140 } }));

  // Section 4: Clinical Guidance Callout
  children.push(...buildClinicalGuidanceCallout(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // Sign-off Box (if approved)
  if (reportData.signoffInfo) {
    children.push(buildSignoffBox(reportData.signoffInfo));
    children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
  }

  // Important Notice Box
  children.push(buildNoticeBox());

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1000,
              bottom: 1000,
              left: 1000,
              right: 1000,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeId = (reportData.reportId || "PGX-CDS").replace(/[^a-zA-Z0-9_-]/g, "_");
  saveAs(blob, `Drug_Gene_CDS_Report_${safeId}.docx`);
}
