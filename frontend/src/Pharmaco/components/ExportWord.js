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
  ImageRun,
} from "docx";
import { saveAs } from "file-saver";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, REPORT_DISCLAIMER } from "./reportContent";

const FONT_FAMILY = "Segoe UI";

// Theme Palette matching Pharmacogenomic_Report_chandra.docx
const COLORS = {
  purplePrimary: "5638B7",
  purpleDark: "4A2DA3",
  textDark: "0F172A",
  textMuted: "64748B",
  textSecondary: "475569",
  alertRed: "991B1B",
  alertOrange: "9A3412",
  standardGreen: "14532D",
  borderLight: "E2E8F0",
  bgSubtle: "F8FAFC",
  bgHeader: "F1F5F9",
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
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Unable to load report reference page: ${path}`);
  }
  return response.arrayBuffer();
}

function referencePage(data) {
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

function fieldCell(label, value, widthPct) {
  return createCell(
    [
      new Paragraph({
        children: [
          new TextRun({
            text: label,
            bold: true,
            size: 18, // 9pt
            color: COLORS.textMuted,
            font: FONT_FAMILY,
          }),
        ],
        spacing: { after: 30 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: value || "—",
            bold: true,
            size: 22, // 11pt
            color: COLORS.textDark,
            font: FONT_FAMILY,
          }),
        ],
      }),
    ],
    widthPct,
    { fill: COLORS.bgSubtle }
  );
}

// ── Table 0: Top Header Table ───────────────────────────────────────────────
function buildTopHeaderTable(patientName, centerInfo = {}) {
  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter
    ? centerInfo.name.trim().toUpperCase()
    : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT";
  const divisionText = hasCustomCenter
    ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
    : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division";
  const clinicianName = centerInfo?.clinicianName || "Clinician";
  const badgeText = hasCustomCenter
    ? "ACCREDITED CLINICAL LAB\nCPIC / DPWG Level A Protocol"
    : "ACCREDITED CLINICAL CDS\nCPIC / DPWG Level A Protocol";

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
                  size: 28, // 14pt
                  color: "064E3B",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\n${divisionText}`,
                  bold: true,
                  size: 19, // 9.5pt
                  color: "475569",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\nReporting Attending Clinician: Dr. ${clinicianName}`,
                  size: 20, // 10pt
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
                  text: badgeText,
                  bold: true,
                  size: 18, // 9pt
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
                  size: 38, // 19pt
                  color: COLORS.purplePrimary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "\nComprehensive Star-Allele Clinical Pharmacogenomic Evaluation",
                  size: 19, // 9.5pt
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
                  text: `PATIENT: ${patientName || "chandra"}\n74 Pharmacogenes Evaluated`,
                  bold: true,
                  size: 21, // 10.5pt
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

// ── Table 1: Demographics Information Table ─────────────────────────────────
function buildDemographicsTable(patientInfo, analysis) {
  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "10 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "120 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "13 kg";
  const dobStr = patientInfo?.dob || "2016-06-14";
  const snpsStr = `${analysis?.variants_detected || 99}/${analysis?.panel_size || 2501}`;
  const medsStr = patientInfo?.currentMedications || "None documented";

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
                  text: "1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS",
                  bold: true,
                  size: 26, // 13pt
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
          fieldCell("AGE", ageStr, 33),
          fieldCell("GENDER", genderStr, 33),
        ],
      }),
      // Row 2
      new TableRow({
        children: [
          fieldCell("HEIGHT", heightStr, 34),
          fieldCell("WEIGHT", weightStr, 33),
          fieldCell("DATE OF BIRTH", dobStr, 33),
        ],
      }),
      // Row 3
      new TableRow({
        children: [
          fieldCell("GENES ANALYZED", "74 Pharmacogenes Analyzed", 34),
          fieldCell("PANEL SNPS FOUND IN FILE", snpsStr, 33),
          fieldCell("CURRENT MEDICATIONS", medsStr, 33),
        ],
      }),
    ],
  });
}

// ── Table 2: Summary Stats Cards (2x2) ──────────────────────────────────────
function buildStatsCardsTable(analysis, totalMedicines, alertsCount, specialtiesAffected) {
  const cardCell = (value, subtitle, isAlert = false) => {
    return createCell(
      [
        new Paragraph({
          children: [
            new TextRun({
              text: String(value),
              bold: true,
              size: 32, // 16pt
              color: isAlert ? COLORS.alertRed : COLORS.textDark,
              font: FONT_FAMILY,
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: subtitle,
              bold: true,
              size: 20, // 10pt
              color: COLORS.textSecondary,
              font: FONT_FAMILY,
            }),
          ],
        }),
      ],
      50,
      { fill: COLORS.bgSubtle }
    );
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cardCell(analysis?.variants_detected || 628, "PATIENT VARIANTS"),
          cardCell(totalMedicines || 189, "MEDICINES MATCHED"),
        ],
      }),
      new TableRow({
        children: [
          cardCell(specialtiesAffected || 12, "SPECIALTIES AFFECTED"),
          cardCell(alertsCount, "NON-STANDARD ALERTS", alertsCount > 0),
        ],
      }),
    ],
  });
}

// ── Table 3: Recommendation Key Banner ──────────────────────────────────────
function buildKeyBannerTable() {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "RECOMMENDATION KEY:    ",
                  bold: true,
                  size: 20, // 10pt
                  color: COLORS.textSecondary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "STANDARD ★   ",
                  bold: true,
                  size: 20,
                  color: COLORS.standardGreen,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "LACK OF EFFICACY Ø   ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "TOXICITY ⚠   ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "REDUCE ↓   ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertOrange,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "INCREASE ↑",
                  bold: true,
                  size: 20,
                  color: COLORS.alertOrange,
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

// ── Specialty Tables (Section 2) ────────────────────────────────────────────
function buildSpecialtyBanner(specialtyIndex, specialtyName, medicineCount, alertCount) {
  const alertText = alertCount > 0 ? `, ${alertCount} alert${alertCount > 1 ? "s" : ""}` : "";
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: `${specialtyIndex}. ${specialtyName}`,
                  bold: true,
                  size: 28, // 14pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `  —  ${medicineCount} medicines${alertText}`,
                  size: 20, // 10pt
                  color: alertCount > 0 ? COLORS.alertRed : COLORS.textMuted,
                  bold: alertCount > 0,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            100,
            { fill: "F1F5F9" }
          ),
        ],
      }),
    ],
  });
}

function buildSpecialtyTable(rows) {
  const headerCell = (text, width) =>
    createCell(
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold: true,
            size: 18, // 9pt
            color: COLORS.textSecondary,
            font: FONT_FAMILY,
          }),
        ],
      }),
      width,
      { fill: COLORS.bgHeader }
    );

  const tableRows = [
    new TableRow({
      children: [
        headerCell("MEDICINE", 25),
        headerCell("DRUG CLASS", 25),
        headerCell("SEVERITY", 15),
        headerCell("RECOMMENDATION", 20),
        headerCell("TIER", 15),
      ],
    }),
  ];

  rows.forEach((r) => {
    const isMajor = r.severity === "Major";
    const isModerate = r.severity === "Moderate";
    const isAlert = isMajor || isModerate;

    const sevColor = isMajor ? COLORS.alertRed : isModerate ? COLORS.alertOrange : COLORS.textMuted;
    const recColor = isMajor ? COLORS.alertRed : isModerate ? COLORS.alertOrange : COLORS.standardGreen;
    const tierColor = isMajor ? COLORS.alertRed : isModerate ? COLORS.alertOrange : COLORS.standardGreen;

    tableRows.push(
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.medicine,
                  bold: true,
                  size: 20, // 10pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25,
            { fill: isAlert ? "FEF2F2" : undefined }
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.drug_class,
                  size: 19, // 9.5pt
                  color: COLORS.textSecondary,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25,
            { fill: isAlert ? "FEF2F2" : undefined }
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.severity || "Minimal",
                  bold: isAlert,
                  size: 19,
                  color: sevColor,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            15,
            { fill: isAlert ? "FEF2F2" : undefined }
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: formatRecommendation(r.recommendation),
                  bold: true,
                  size: 20, // 10pt bold
                  color: recColor,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            20,
            { fill: isAlert ? "FEF2F2" : undefined }
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.tier || "Preferred",
                  bold: isAlert,
                  size: 19,
                  color: tierColor,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            15,
            { fill: isAlert ? "FEF2F2" : undefined }
          ),
        ],
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: tableRows,
  });
}

// ── Table 28: Summary of Non-Standard Recommendations ───────────────────────
function buildNonStandardSummaryTable(alertRows) {
  const headerCell = (text, width) =>
    createCell(
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold: true,
            size: 20,
            color: COLORS.textSecondary,
            font: FONT_FAMILY,
          }),
        ],
      }),
      width,
      { fill: COLORS.bgHeader }
    );

  const rows = [
    new TableRow({
      children: [
        headerCell("SPECIALTY", 25),
        headerCell("MEDICINE", 25),
        headerCell("RECOMMENDATION", 25),
        headerCell("SEVERITY", 25),
      ],
    }),
  ];

  alertRows.forEach((r) => {
    const isMajor = r.severity === "Major";
    const color = isMajor ? COLORS.alertRed : COLORS.alertOrange;

    rows.push(
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.specialty,
                  bold: true,
                  size: 20,
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.medicine,
                  size: 20,
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: formatRecommendation(r.recommendation),
                  bold: true,
                  size: 20,
                  color: color,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: r.severity,
                  bold: true,
                  size: 20,
                  color: color,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            25
          ),
        ],
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

// ── Table 29: Key Message Callout Box ───────────────────────────────────────
function buildKeyMessageBox() {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "The Key Message",
                    bold: true,
                    size: 18, // 9pt
                    color: COLORS.purpleDark,
                    font: FONT_FAMILY,
                  }),
                ],
                spacing: { after: 60 },
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: "“Your DNA does not choose your medicine. It helps your doctor understand how your body may respond to different medicines and whether a different dose or extra care may be needed.” ",
                    bold: true,
                    size: 17,
                    color: COLORS.textDark,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    text: "This report should be viewed as a clinical decision-support tool, rather than a prescription or a diagnosis.",
                    size: 17,
                    color: COLORS.textSecondary,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
            100,
            {
              fill: "F5F3FF",
              borders: {
                top: LIGHT_BORDER,
                bottom: LIGHT_BORDER,
                right: LIGHT_BORDER,
                left: { style: BorderStyle.SINGLE, size: 24, color: COLORS.purplePrimary },
              },
            }
          ),
        ],
      }),
    ],
  });
}

// ── Table 30: Associated Gene List & Pharmacogene Panel ─────────────────────
function buildPharmacogenesTable() {
  const headerCell = (text, width) =>
    createCell(
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold: true,
            size: 19,
            color: COLORS.textSecondary,
            font: FONT_FAMILY,
          }),
        ],
      }),
      width,
      { fill: COLORS.bgHeader }
    );

  const rows = [
    new TableRow({
      children: [
        headerCell("GENE", 14),
        headerCell("FUNCTIONAL ROLE", 22),
        headerCell("SPECIALTIES & KEY MEDICATIONS", 24),
        headerCell("CLINICAL SIGNIFICANCE", 24),
        headerCell("GUIDELINES", 16),
      ],
    }),
  ];

  PHARMACOGENES_PANEL_TABLE.forEach((item) => {
    rows.push(
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.gene,
                  bold: true,
                  size: 20, // 10pt bold
                  color: COLORS.purpleDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            14
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.role,
                  size: 19, // 9.5pt
                  color: COLORS.textSecondary,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            22
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.medications,
                  size: 19, // 9.5pt
                  color: COLORS.purpleDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            24
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.significance,
                  size: 19, // 9.5pt
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            24
          ),
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.guidelines,
                  size: 19, // 9.5pt
                  color: COLORS.textMuted,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            16
          ),
        ],
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

// ── Main Word Document Exporter ─────────────────────────────────────────────
// ── Table 0: Disclaimer & Clinical Guidance (BEFORE Demographics, ZERO dots) ──
function buildDisclaimerParagraphs() {
  const paras = [];
  paras.push(
    new Paragraph({
      children: [
        new TextRun({
          text: REPORT_DISCLAIMER.title.toUpperCase(),
          bold: true,
          size: 32, // 16pt
          color: COLORS.emeraldPrimary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 100, after: 80 },
    })
  );

  REPORT_DISCLAIMER.sections.forEach((section) => {
    paras.push(
      new Paragraph({
        children: [
          new TextRun({ text: section.heading.toUpperCase(), bold: true, size: 26, color: COLORS.textDark, font: FONT_FAMILY }) // 13pt bold
        ],
        spacing: { before: 80, after: 40 },
      })
    );
    if (section.body) {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: section.body, size: 20, color: COLORS.textSecondary, font: FONT_FAMILY }) // 10pt
          ],
          spacing: { after: 40 },
        })
      );
    }
    (section.paragraphs || []).forEach((para) => {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: para, size: 20, color: COLORS.textSecondary, font: FONT_FAMILY }) // 10pt
          ],
          spacing: { after: 40 },
        })
      );
    });
  });
  return paras;
}

export async function exportReportToWord(analysis, patientInfo, fileName, centerInfo = {}) {
  const children = [];
  const pName = patientInfo?.patientName || "chandra";
  const referencePages = await Promise.all([
    loadReferencePage("/report-reference-page-1.jpg"),
    loadReferencePage("/report-reference-page-2.jpg"),
  ]);

  children.push(
    referencePage(referencePages[0]),
    new Paragraph({ children: [new PageBreak()] }),
    referencePage(referencePages[1]),
    new Paragraph({ children: [new PageBreak()] })
  );

  // 1. Top Header Table (Table 0), beginning on page 3 after the references.
  children.push(buildTopHeaderTable(pName, centerInfo));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // 1.5 Clinical Disclaimer & Information (BEFORE Demographics, ZERO dots)
  children.push(...buildDisclaimerParagraphs());

  // ── Fresh Page Break: Patient Demographics begins on a fresh page ─────────
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // 2. Demographic Information & File Analysis (Table 1)
  children.push(buildDemographicsTable(patientInfo, analysis));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // Group full recommendation table by specialty
  const fullRows = analysis.full_recommendation_table || [];
  const rowsBySpecialty = new Map();
  SPECIALTIES_ORDER.forEach((spec) => rowsBySpecialty.set(spec, []));

  fullRows.forEach((r) => {
    const spec = r.specialty || "Other";
    if (!rowsBySpecialty.has(spec)) {
      rowsBySpecialty.set(spec, []);
    }
    rowsBySpecialty.get(spec).push(r);
  });

  const alertRows = fullRows.filter((r) => r.severity && r.severity !== "Minimal");
  const specialtiesAffected = [...rowsBySpecialty.entries()].filter(
    ([, rows]) => rows.some((r) => r.severity && r.severity !== "Minimal")
  ).length;

  // 3. Stats Cards Table (Table 2)
  children.push(buildStatsCardsTable(analysis, fullRows.length, alertRows.length, specialtiesAffected));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  // 4. Recommendation Key Banner (Table 3)
  children.push(buildKeyBannerTable());
  children.push(new Paragraph({ text: "", spacing: { after: 200 } }));

  // 5. Section 2: Pharmacogenomics Clinical Report
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "2. Pharmacogenomics Clinical Report",
          bold: true,
          size: 40, // 20pt // 16pt
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "The pharmacogenomics clinical findings for all evaluated medications are detailed below. Every evaluated medicine is presented with its associated gene, clinical severity, tier recommendation, actionable guidance, and genomic evidence.",
          size: 22, // 11pt
          color: COLORS.textMuted,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 160 },
    })
  );

  // Render the 12 Specialties
  let specIndex = 1;
  SPECIALTIES_ORDER.forEach((specName) => {
    const specRows = rowsBySpecialty.get(specName) || [];
    if (specRows.length === 0) return;

    const alertCount = specRows.filter((r) => r.severity && r.severity !== "Minimal").length;
    if (specIndex > 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(buildSpecialtyBanner(specIndex, specName, specRows.length, alertCount));
    children.push(new Paragraph({ text: "", spacing: { after: 40 } }));
    children.push(buildSpecialtyTable(specRows));
    children.push(new Paragraph({ text: "", spacing: { after: 180 } }));
    specIndex++;
  });

  // 6. Section 3: Summary of Non-Standard Recommendations (Cross-Reference)
  if (alertRows.length > 0) {
    children.push(
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({
        children: [
          new TextRun({
            text: "3. Summary of Non-Standard Recommendations (Cross-Reference)",
            bold: true,
            size: 40, // 20pt
            color: COLORS.textDark,
            font: FONT_FAMILY,
          }),
        ],
        spacing: { after: 60 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: "The summary below lists only the medicines with non-standard recommendations, their severity, and clinical specialty for rapid review.",
            size: 22,
            color: COLORS.textMuted,
            font: FONT_FAMILY,
          }),
        ],
        spacing: { after: 100 },
      }),
      buildKeyBannerTable(),
      new Paragraph({ text: "", spacing: { after: 120 } }),
      buildNonStandardSummaryTable(alertRows),
      new Paragraph({ text: "", spacing: { after: 200 } })
    );
  }

  // 7. Section 4: Associated Gene List & Pharmacogene Panel
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "4. Associated Gene List & Pharmacogene Panel",
          bold: true,
          size: 40, // 20pt
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "The table below details the primary pharmacogenes evaluated on the comprehensive PGx panel, their functional metabolic roles, key drug associations, and established clinical guidelines.",
          size: 17,
          color: COLORS.textMuted,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 140 },
    }),
    buildPharmacogenesTable(),
    new Paragraph({ text: "", spacing: { after: 200 } })
  );

  // 8. Section 5: Patient guide and the final disclaimer
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "5. A Patient Guide to Your Personalized Medicine",
          bold: true,
          size: 40, // 20pt
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 100 },
    }),
    buildKeyMessageBox(),
    new Paragraph({ text: "", spacing: { after: 140 } }),
    new Paragraph({
      children: [
        new TextRun({
          text: "What Should the Patient Do With This Information?",
          bold: true,
          size: 26, // 13pt bold
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "Do not start, stop, or change a medicine solely on the basis of this report. Instead:",
          size: 20, // 10pt
          color: COLORS.textSecondary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 60 },
    })
  );

  const bulletPoints = [
    "Show the report to your treating doctor.",
    "Tell the doctor which medicines you are currently taking.",
    "The doctor can compare your genetic result with your medical condition and current treatment.",
    "For a medicine marked Toxicity, the doctor may consider an alternative, dose adjustment, or additional monitoring.",
    "For Lack of Efficacy, the doctor may consider whether another medicine would be more appropriate.",
    "For Increased/Reduced, the doctor can determine whether a dose adjustment is clinically appropriate.",
    "A Standard result means that no special PGx adjustment is identified — not that the medicine is necessarily appropriate for every patient.",
  ];

  bulletPoints.forEach((bp) => {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `•  ${bp}`, size: 20, color: COLORS.textDark, font: FONT_FAMILY })],
        spacing: { after: 40 },
      })
    );
  });

  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: "NOTE: “Standard” does not mean risk-free or guaranteed to work; it means no special genetic adjustment is indicated.",
          bold: true,
          size: 19, // 9.5pt bold
          color: COLORS.textSecondary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 80, after: 140 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "About Pharmacogenomics (PGx) & Key Benefits",
          bold: true,
          size: 26, // 13pt bold
          color: COLORS.purpleDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 100, after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "Pharmacogenomics (PGx) is the branch of precision medicine that studies how an individual's genetic makeup influences their response to medications. It uses genetic information to understand how a person may metabolize, respond to, or experience adverse reactions to different drugs.",
          size: 20, // 10pt
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "By analysing specific genes and genetic variations, pharmacogenomics helps healthcare professionals identify the most suitable medications, optimize dosages, reduce adverse drug reactions (ADRs), and improve treatment effectiveness.",
          size: 20, // 10pt
          color: COLORS.textDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 80 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "Key Benefits of Pharmacogenomics:",
          bold: true,
          size: 22, // 11pt bold
          color: COLORS.purpleDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 40 },
    }),
    ...[
      "1. Personalized Medication: Helps identify medicines that may be more suitable for an individual.",
      "2. Optimized Dosage: Supports appropriate medication dosing based on genetic variations.",
      "3. Improved Drug Safety: Helps identify potential risks of adverse drug reactions.",
      "4. Better Treatment Outcomes: Supports more effective and informed treatment decisions.",
      "5. Precision Healthcare: Moves healthcare from a one-size-fits-all approach towards personalized treatment.",
    ].map((b) => new Paragraph({
      children: [new TextRun({ text: b, size: 20, color: COLORS.textDark, font: FONT_FAMILY })],
      spacing: { after: 30 },
    })),
    new Paragraph({
      children: [
        new TextRun({
          text: "Technology & Clinical Intelligence Partner: Tectum Techno Space Pvt Ltd",
          bold: true,
          size: 26, // 13pt bold
          color: COLORS.purpleDark,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { before: 120, after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: "Tectum Techno Space is India’s leading provider of AI, IoT, ML, and IT & ITES services. We specialize in delivering innovative solutions for banking, finance, healthcare, surveillance, marketing, and customer support domains. Recognized for our quality and service excellence, we are certified by the International Trade Council and honored with prestigious awards like the Indian Achievers Award for Promising MSME and Startups. Partner with us to harness the power of cutting-edge technology and achieve transformative results for your business.",
          size: 20, // 10pt
          color: COLORS.textSecondary,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 120 },
    }),
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 600,
              bottom: 600,
              left: 600,
              right: 600,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = (patientInfo?.patientName || "patient").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  saveAs(blob, `Pharmacogenomic_Report_${safeName}.docx`);
}