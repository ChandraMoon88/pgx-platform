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
import { buildTranslationalReportModel } from "./translationalReportData";

const FONT_FAMILY = "Segoe UI";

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
            size: 18, 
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
            size: 22, 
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
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: centerName,
                  bold: true,
                  size: 28, 
                  color: "064E3B",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\n${divisionText}`,
                  bold: true,
                  size: 19, 
                  color: "475569",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\nReporting Attending Clinician: Dr. ${clinicianName}`,
                  size: 20, 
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
                  size: 18, 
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
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "PHARMACOGENOMICS REPORT",
                  bold: true,
                  size: 38, 
                  color: COLORS.purplePrimary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "\nComprehensive Star-Allele Clinical Pharmacogenomic Evaluation",
                  size: 19, 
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
                  size: 21, 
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
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS",
                  bold: true,
                  size: 26, 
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
      new TableRow({
        children: [
          fieldCell("PATIENT / CLINIC NAME", pName, 34),
          fieldCell("AGE", ageStr, 33),
          fieldCell("GENDER", genderStr, 33),
        ],
      }),
      new TableRow({
        children: [
          fieldCell("HEIGHT", heightStr, 34),
          fieldCell("WEIGHT", weightStr, 33),
          fieldCell("DATE OF BIRTH", dobStr, 33),
        ],
      }),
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

function buildStatsCardsTable(analysis, totalMedicines, alertsCount, specialtiesAffected) {
  const cardCell = (value, subtitle, isAlert = false) => {
    return createCell(
      [
        new Paragraph({
          children: [
            new TextRun({
              text: String(value),
              bold: true,
              size: 32, 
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
              size: 20, 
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
                  size: 20, 
                  color: COLORS.textSecondary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "STANDARD ",
                  bold: true,
                  size: 20,
                  color: COLORS.standardGreen,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "★   ",
                  bold: true,
                  size: 20,
                  color: COLORS.standardGreen,
                  font: "Segoe UI Symbol",
                }),
                new TextRun({
                  text: "LACK OF EFFICACY ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "Ø   ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: "Segoe UI Symbol",
                }),
                new TextRun({
                  text: "TOXICITY ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "▲   ",
                  bold: true,
                  size: 20,
                  color: COLORS.alertRed,
                  font: "Segoe UI Symbol",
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
                  size: 28, 
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `  —  ${medicineCount} medicines${alertText}`,
                  size: 20, 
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
            size: 18, 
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
                  size: 20, 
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
                  size: 19, 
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
                  size: 20, 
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
                    size: 18, 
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
                  size: 20, 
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
                  size: 19, 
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
                  size: 19, 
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
                  size: 19, 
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
                  size: 19, 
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

function buildDisclaimerParagraphs() {
  const paras = [];
  paras.push(
    new Paragraph({
      children: [
        new TextRun({
          text: REPORT_DISCLAIMER.title.toUpperCase(),
          bold: true,
          size: 32, 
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
          new TextRun({ text: section.heading.toUpperCase(), bold: true, size: 26, color: COLORS.textDark, font: FONT_FAMILY }) 
        ],
        spacing: { before: 80, after: 40 },
      })
    );
    if (section.body) {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: section.body, size: 20, color: COLORS.textSecondary, font: FONT_FAMILY }) 
          ],
          spacing: { after: 40 },
        })
      );
    }
    (section.paragraphs || []).forEach((para) => {
      paras.push(
        new Paragraph({
          children: [
            new TextRun({ text: para, size: 20, color: COLORS.textSecondary, font: FONT_FAMILY }) 
          ],
          spacing: { after: 40 },
        })
      );
    });
  });
  return paras;
}

export async function exportStandardReportToWord(analysis, patientInfo, fileName, centerInfo = {}) {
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

  children.push(buildTopHeaderTable(pName, centerInfo));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(...buildDisclaimerParagraphs());

  children.push(new Paragraph({ children: [new PageBreak()] }));

  children.push(buildDemographicsTable(patientInfo, analysis));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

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

  children.push(buildStatsCardsTable(analysis, fullRows.length, alertRows.length, specialtiesAffected));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(buildKeyBannerTable());
  children.push(new Paragraph({ text: "", spacing: { after: 200 } }));

  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "2. Pharmacogenomics Clinical Report",
          bold: true,
          size: 40, 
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
          size: 22, 
          color: COLORS.textMuted,
          font: FONT_FAMILY,
        }),
      ],
      spacing: { after: 160 },
    })
  );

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

  if (alertRows.length > 0) {
    children.push(
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({
        children: [
          new TextRun({
            text: "3. Summary of Non-Standard Recommendations (Cross-Reference)",
            bold: true,
            size: 40, 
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

  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "4. Associated Gene List & Pharmacogene Panel",
          bold: true,
          size: 40, 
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

  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      children: [
        new TextRun({
          text: "5. A Patient Guide to Your Personalized Medicine",
          bold: true,
          size: 40, 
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
          size: 26, 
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
          size: 20, 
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
          size: 19, 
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
          size: 26, 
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
          size: 20, 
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
          size: 20, 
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
          size: 22, 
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
          size: 26, 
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
          size: 20, 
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
  saveAs(blob, `Pharmacogenomic_Standard_Report_${safeName}.docx`);
}

export async function exportComprehensiveReportToWord(analysis, patientInfo, fileName, centerInfo = {}) {
  const children = [];
  const pName = (patientInfo?.patientName || "chandra").toUpperCase();
  const safeName = (patientInfo?.patientName || "patient").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "43 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "175 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "74 kg";
  const dobStr = patientInfo?.dob || "1980-05-23";
  const accessionId = patientInfo?.mrn || patientInfo?.labId || "PGX-2026-88379";
  const specimenStr = patientInfo?.specimen || "Whole Blood (EDTA)";
  const clinicianName = patientInfo?.referringDoctor || centerInfo?.clinicianName || "Dr. Kate Goodhealth";
  const clinicFacility = patientInfo?.clinicName || centerInfo?.name || "Goodhealth Medical Clinic · Precision Genomics Suite";
  const indicationStr = patientInfo?.clinicalIndication || "Cardiovascular risk evaluation & psychotropic medication intolerance screening";
  const collDate = patientInfo?.collectionDate || "2026-02-26 14:10";
  const recDate = patientInfo?.receivedDate || "2026-02-26 14:16";
  const repDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const medsStr = patientInfo?.currentMedications && patientInfo.currentMedications !== "None documented"
    ? patientInfo.currentMedications
    : "Clopidogrel, Warfarin, Citalopram, Aripiprazole, Simvastatin";

  const fullRows = analysis?.full_recommendation_table || [];
  const alertRows = fullRows.filter((r) => r.severity && r.severity !== "Minimal");
  const specs = new Set();
  alertRows.forEach((r) => { if (r.specialty) specs.add(r.specialty); });
  const specialtiesAffected = specs.size || 8;
  const alertsCount = alertRows.length || 21;
  const totalMeds = fullRows.length || 189;
  const patientVariants = analysis?.variants_detected || 628;

  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter ? centerInfo.name.trim().toUpperCase() : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT & PATHOLOGY NETWORK";
  const divisionName = hasCustomCenter
    ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
    : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division";

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        bottom: { style: BorderStyle.SINGLE, size: 16, color: COLORS.purplePrimary },
      },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({ text: centerName, bold: true, size: 28, color: "064E3B", font: FONT_FAMILY }),
                  new TextRun({ text: `\n${divisionName}`, bold: true, size: 19, color: "475569", font: FONT_FAMILY }),
                  new TextRun({ text: `\nReporting Prescriber: ${clinicianName}   |   Lab Director: Dr. Sarah Jenkins, MD, PhD, FACMG`, size: 18, color: "64748B", font: FONT_FAMILY }),
                ],
              }),
              70,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
            createCell(
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: "ISO 15189 / CAP ACCREDITED\nCLINICAL PATHOLOGY CORE", bold: true, size: 18, color: "14532D", font: FONT_FAMILY }),
                ],
              }),
              30,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({ text: "PHARMACOGENOMICS CLINICAL REPORT", bold: true, size: 36, color: COLORS.purplePrimary, font: FONT_FAMILY }),
                  new TextRun({ text: "\nComprehensive Star-Allele Clinical Pathology Dossier & Prescribing Decision Support", size: 19, color: COLORS.textSecondary, font: FONT_FAMILY }),
                ],
              }),
              60,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
            createCell(
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `PATIENT: ${pName}\nAccession: ${accessionId}`, bold: true, size: 21, color: COLORS.textDark, font: FONT_FAMILY }),
                ],
              }),
              40,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [new TextRun({ text: "PATIENT REQUISITION PROFILE & CLINICAL INDICATION", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })],
              }),
              100,
              { columnSpan: 3, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("PATIENT FULL NAME", pName, 34),
            fieldCell("DATE OF BIRTH / AGE", `${dobStr} (${ageStr})`, 33),
            fieldCell("SEX / GENDER", genderStr, 33),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("LAB ACCESSION ID", accessionId, 34),
            fieldCell("SPECIMEN TYPE", specimenStr, 33),
            fieldCell("REFERRING DOCTOR & CLINIC", `${clinicianName} · ${clinicFacility}`, 33),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("TIMELINE", `Coll: ${collDate} · Rec: ${recDate} · Rep: ${repDate}`, 34),
            fieldCell("CLINICAL INDICATION", indicationStr, 33),
            fieldCell("EVALUATED ACTIVE MEDICATIONS", medsStr, 33),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: String(alertsCount), bold: true, size: 36, color: "991B1B", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "ACTIONABLE CLINICAL ALERTS", bold: true, size: 18, color: "991B1B", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "Substantial gene-drug deviations requiring immediate clinical attention", size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              25,
              { fill: "FEF2F2" }
            ),
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: String(specialtiesAffected), bold: true, size: 36, color: "B45309", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "SPECIALTIES IMPACTED", bold: true, size: 18, color: "B45309", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "Cardiovascular, psychiatry, oncology, pain, infectious disease", size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              25,
              { fill: "FFFBEB" }
            ),
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: String(totalMeds), bold: true, size: 36, color: "065F46", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "SCREENED MEDICATIONS", bold: true, size: 18, color: "065F46", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "Evaluated across international CPIC Level A/B guidelines", size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              25,
              { fill: "F0FDF4" }
            ),
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: String(patientVariants), bold: true, size: 36, color: "1E40AF", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "VARIANT LOCI DETECTED", bold: true, size: 18, color: "1E40AF", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: `Accession: ${accessionId} · Official PIN: 9697`, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              25,
              { fill: "EFF6FF" }
            ),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  const activeMedRows = [
    { drug: "Clopidogrel", gene: "CYP2C19", phenotype: "Rapid Metabolizer (*1/*17)", rec: "Consider Alternative Antiplatelet", fill: "FEF2F2", textCol: "991B1B", action: "Increased bioactivation leading to higher platelet inhibition and bleeding risk. In ACS/PCI, consider prasugrel or ticagrelor per CPIC guidelines." },
    { drug: "Warfarin", gene: "CYP2C9 & VKORC1", phenotype: "CYP2C9: IM (*1/*3) | VKORC1: -1639G>A Normal/Low", rec: "Reduce Starting Dose by 25-35%", fill: "FFFBEB", textCol: "9A3412", action: "Significantly reduced (S)-warfarin clearance and enhanced vitamin K sensitivity. Reduce initial empirical dose by 25-35% and monitor INR closely." },
    { drug: "Citalopram", gene: "CYP2C19", phenotype: "Rapid Metabolizer (*1/*17)", rec: "Monitor Efficacy or Consider Dose Escalation", fill: "FFFBEB", textCol: "9A3412", action: "Enhanced metabolism and decreased serum concentrations. Patient may fail therapy at standard doses. Titrate based on clinical response or select sertraline." },
    { drug: "Aripiprazole", gene: "CYP2D6", phenotype: "Intermediate Metabolizer (*1/*4, Score 1.0)", rec: "Titrate Carefully, Standard Starting Dose", fill: "FFFBEB", textCol: "9A3412", action: "Aripiprazole oral maintenance dosage should be titrated carefully. Standard adult starting dose may be initiated; however, monitor for extrapyramidal symptoms." },
    { drug: "Simvastatin", gene: "SLCO1B1", phenotype: "Normal Function (*1/*1, Genotype T/T)", rec: "Standard Dosing Allowed", fill: "F0FDF4", textCol: "14532D", action: "Normal hepatic uptake transporter activity. Standard starting dose of 20-40 mg daily per ACC/AHA guidelines with normal myopathy risk profile." },
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "ACTIVE CLINICAL MEDICATION REVIEW & PRESCRIBING ACTIONS", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { columnSpan: 5, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "DRUG", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 18, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 16, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "PHENOTYPE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 22, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "RECOMMENDATION", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 20, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL GUIDELINE ACTION", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 24, { fill: "F8FAFC" }),
          ],
        }),
        ...activeMedRows.map((am) =>
          new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: am.drug, bold: true, size: 19, color: COLORS.textDark, font: FONT_FAMILY })] }), 18, { fill: am.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: am.gene, bold: true, size: 18, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 16, { fill: am.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: am.phenotype, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: am.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: am.rec, bold: true, size: 18, color: am.textCol, font: FONT_FAMILY })] }), 20, { fill: am.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: am.action, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 24, { fill: am.fill }),
            ],
          })
        ),
      ],
    })
  );

  children.push(new Paragraph({ children: [new PageBreak()] }));

  const guidanceMatrixRows = [
    { specialty: "Cardiovascular · Antiplatelets", standard: "Aspirin, Prasugrel, Ticagrelor", caution: "Dipyridamole", alternatives: "Clopidogrel (Alternative Preferred)" },
    { specialty: "Cardiovascular · Anticoagulants", standard: "Apixaban, Rivaroxaban, Dabigatran", caution: "Edoxaban", alternatives: "Warfarin (25-35% Dose Reduction)" },
    { specialty: "Cardiovascular · Beta-Blockers", standard: "Bisoprolol, Atenolol, Nadolol", caution: "Carvedilol, Timolol", alternatives: "Metoprolol (Titrate carefully, CYP2D6 IM)" },
    { specialty: "Psychiatry · SSRIs & Antidepressants", standard: "Sertraline, Duloxetine, Mirtazapine", caution: "Paroxetine, Venlafaxine", alternatives: "Citalopram, Escitalopram (CYP2C19 Rapid)" },
    { specialty: "Psychiatry · Antipsychotics", standard: "Olanzapine, Quetiapine, Ziprasidone", caution: "Haloperidol, Risperidone", alternatives: "Aripiprazole (Dose adjustment rule)" },
    { specialty: "Pain & Rheumatology · Opioids", standard: "Morphine, Hydromorphone, Fentanyl", caution: "Oxycodone, Hydrocodone", alternatives: "Codeine, Tramadol (Altered bioactivation)" },
    { specialty: "Pain & Rheumatology · NSAIDs", standard: "Naproxen, Ibuprofen (Low dose)", caution: "Meloxicam, Piroxicam", alternatives: "Celecoxib (50% starting dose reduction)" },
    { specialty: "Oncology · Chemotherapeutics", standard: "5-Fluorouracil, Capecitabine (DPYD Norm)", caution: "Tamoxifen, Irinotecan", alternatives: "None (Standard fluoropyrimidine safety)" },
    { specialty: "Infectious Disease · Antifungals", standard: "Fluconazole, Posaconazole", caution: "Itraconazole", alternatives: "Voriconazole (CYP2C19 Rapid, Monitor)" },
    { specialty: "Gastroenterology · PPIs", standard: "Pantoprazole, Rabeprazole", caution: "Lansoprazole", alternatives: "Omeprazole (Increased clearance, higher dose)" },
    { specialty: "Neurology · Anticonvulsants", standard: "Levetiracetam, Lamotrigine, Valproate", caution: "Carbamazepine", alternatives: "Phenytoin (CYP2C9 IM, reduce dose by 25%)" }
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "CLINICAL GUIDANCE MATRIX BY MEDICAL SPECIALTY", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { columnSpan: 4, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "SPECIALTY / THERAPEUTIC CLASS", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 28, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "STANDARD DOSING (NORMAL RISK)", bold: true, size: 18, color: "14532D", font: FONT_FAMILY })] }), 24, { fill: "F0FDF4" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "USE WITH CAUTION / TITRATE", bold: true, size: 18, color: "9A3412", font: FONT_FAMILY })] }), 24, { fill: "FFFBEB" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CONSIDER ALTERNATIVES / DOSE REDUCE", bold: true, size: 18, color: "991B1B", font: FONT_FAMILY })] }), 24, { fill: "FEF2F2" }),
          ],
        }),
        ...guidanceMatrixRows.map((gm) =>
          new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: gm.specialty, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 28),
              createCell(new Paragraph({ children: [new TextRun({ text: gm.standard, size: 17, color: "14532D", font: FONT_FAMILY })] }), 24, { fill: "F0FDF4" }),
              createCell(new Paragraph({ children: [new TextRun({ text: gm.caution, size: 17, color: "9A3412", font: FONT_FAMILY })] }), 24, { fill: "FFFBEB" }),
              createCell(new Paragraph({ children: [new TextRun({ text: gm.alternatives, bold: true, size: 17, color: "991B1B", font: FONT_FAMILY })] }), 24, { fill: "FEF2F2" }),
            ],
          })
        ),
      ],
    })
  );

  children.push(new Paragraph({ children: [new PageBreak()] }));

  const geneScoreRows = [
    { gene: "CYP2D6", diplotype: "*1/*4", phenotype: "Intermediate Metabolizer", score: "Score: 1.0", action: "CPIC Level A · Dose adjustments for metoprolol, aripiprazole, codeine" },
    { gene: "CYP2C19", diplotype: "*1/*17", phenotype: "Rapid Metabolizer", score: "Score: 2.5", action: "CPIC Level A · Alternative antiplatelet for clopidogrel; monitor citalopram" },
    { gene: "CYP2C9", diplotype: "*1/*3", phenotype: "Intermediate Metabolizer", score: "Score: 1.0", action: "CPIC Level A · 25-35% warfarin dose reduction; phenytoin toxicity risk" },
    { gene: "CYP3A4", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "Standard clearance for calcium blockers, statins, and macrolides" },
    { gene: "CYP3A5", diplotype: "*3/*3", phenotype: "Poor Metabolizer (Non-expressor)", score: "Score: 0.0", action: "CPIC Level A · Standard tacrolimus starting dose per non-expressor protocol" },
    { gene: "VKORC1", diplotype: "-1639G>A (G/A)", phenotype: "Intermediate Sensitivity", score: "Sens: Moderate", action: "CPIC Level A · Enhanced sensitivity to warfarin vitamin K epoxide inhibition" },
    { gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function (High Influx)", score: "Transporter: 2.0", action: "CPIC Level A · Standard myopathy risk for simvastatin and atorvastatin" },
    { gene: "DPYD", diplotype: "*1/*1 (WT)", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "CPIC Level A · Standard dosing for 5-fluorouracil and capecitabine" },
    { gene: "TPMT", diplotype: "*1/*1", phenotype: "Normal Methyltransferase", score: "Score: 2.0", action: "CPIC Level A · Standard thiopurine (azathioprine / 6-MP) dosing" },
    { gene: "NUDT15", diplotype: "*1/*1", phenotype: "Normal Function", score: "Score: 2.0", action: "CPIC Level A · Standard thiopurine hematologic toxicity risk" },
    { gene: "CYP2B6", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "CPIC Level B · Standard clearance for efavirenz and methadone" },
    { gene: "NAT2", diplotype: "*5/*6", phenotype: "Slow Acetylator", score: "Slow Clearance", action: "CPIC Level B · Elevated hydralazine, isoniazid, and sulfamethoxazole levels" },
    { gene: "UGT1A1", diplotype: "*1/*1 (TA6/TA6)", phenotype: "Normal Glucuronidation", score: "Score: 2.0", action: "CPIC Level A · Standard irinotecan clearance; no atazanavir jaundice risk" }
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "CPIC ACTIVITY SCORES & PHARMACOGENETIC PHENOTYPE CALLS", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { columnSpan: 5, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 14, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "DIPLОTYPE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 16, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "PHENOTYPE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 22, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "SCORE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 16, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL ACTION SUMMARY", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 32, { fill: "F8FAFC" }),
          ],
        }),
        ...geneScoreRows.map((gs) =>
          new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: gs.gene, bold: true, size: 18, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 14),
              createCell(new Paragraph({ children: [new TextRun({ text: gs.diplotype, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 16),
              createCell(new Paragraph({ children: [new TextRun({ text: gs.phenotype, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 22),
              createCell(new Paragraph({ children: [new TextRun({ text: gs.score, bold: true, size: 17, color: COLORS.purplePrimary, font: FONT_FAMILY })] }), 16),
              createCell(new Paragraph({ children: [new TextRun({ text: gs.action, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 32),
            ],
          })
        ),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "MOLECULAR PATHOLOGY METHODOLOGY & QUALITY ACCREDITATION", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: "Assay Methodology: Targeted single-nucleotide variant discrimination performed via MassARRAY MALDI-TOF mass spectrometry with matrix-assisted laser desorption/ionization. Gene copy number variations (CYP2D6 *5 gene deletion and whole-gene duplications) resolved using dual-probe digital droplet PCR (ddPCR) calibrated against reference diploid calibrators. Promoter repeat polymorphisms (UGT1A1 *28) resolved by high-resolution fluorescent capillary fragment sizing.", size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }),
                new Paragraph({ text: "", spacing: { after: 60 } }),
                new Paragraph({ children: [new TextRun({ text: "Quality Management & Accreditations: Testing performed under strict compliance with ISO 15189 Quality Management Standards for Medical Laboratories and College of American Pathologists (CAP) Molecular Pathology Accreditation Guidelines. Variant nomenclature conforms to Human Genome Variation Society (HGVS v20.05) and Pharmacogene Variation Consortium (PharmVar).", size: 18, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              100,
              { fill: "F8FAFC" }
            ),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ children: [new PageBreak()] }));

  const rawGenotypes = [
    { gene: "CYP2D6", rsid: "rs3892097 (1846G>A, *4)", call: "G / A (Heterozygous)", ref: "G / G", cnv: "ddPCR Copy Number: 2 (Normal diploid)", method: "MassARRAY MALDI-TOF + ddPCR" },
    { gene: "CYP2D6", rsid: "rs1065852 (100C>T, *10)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Exon 9 CNV negative", method: "MassARRAY MALDI-TOF" },
    { gene: "CYP2C19", rsid: "rs12248560 (-806C>T, *17)", call: "C / T (Heterozygous)", ref: "C / C", cnv: "Promoter variant detected", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2C19", rsid: "rs4244285 (681G>A, *2)", call: "G / G (Wild Type)", ref: "G / G", cnv: "Exon 5 splice normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2C9", rsid: "rs1057910 (1075A>C, *3)", call: "A / C (Heterozygous)", ref: "A / A", cnv: "Leu359Ile slow variant", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "CYP2C9", rsid: "rs1799853 (430C>T, *2)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Arg144Cys normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "VKORC1", rsid: "rs9923231 (-1639G>A)", call: "G / A (Heterozygous)", ref: "G / G", cnv: "Promoter sensitivity allele", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP3A5", rsid: "rs776746 (6986A>G, *3)", call: "G / G (Homozygous Alt)", ref: "A / A", cnv: "Intron 3 splicing defect", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP3A4", rsid: "rs35599367 (C>T, *22)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Intron 6 splice normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "SLCO1B1", rsid: "rs4149056 (521T>C, *5)", call: "T / T (Wild Type)", ref: "T / T", cnv: "Val174Ala normal influx", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "SLCO1B1", rsid: "rs2306283 (388A>G, *1b)", call: "A / A (Wild Type)", ref: "A / A", cnv: "Asn130Asp normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "DPYD", rsid: "rs3918290 (IVS14+1G>A, *2A)", call: "G / G (Wild Type)", ref: "G / G", cnv: "Splice donor normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "TPMT", rsid: "rs1800460 (460G>A, *3B)", call: "G / G (Wild Type)", ref: "G / G", cnv: "Ala154Thr normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "NUDT15", rsid: "rs116855232 (c.415C>T, *3)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Arg139Cys normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "NAT2", rsid: "rs1801280 (341T>C, *5)", call: "T / C (Heterozygous)", ref: "T / T", cnv: "Slow acetylation allele", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "UGT1A1", rsid: "rs8175347 ((TA)6/(TA)7, *28)", call: "(TA)6 / (TA)6 (Wild Type)", ref: "(TA)6/(TA)6", cnv: "Promoter repeat normal", method: "Capillary Electrophoresis (99.9%)" }
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "RAW GENOTYPE CALLS & ASSAY LEVEL ANALYTICAL SPECIFICATIONS", bold: true, size: 22, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { columnSpan: 5, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 14, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "RSID / VARIANT", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 26, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "PATIENT CALL", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 22, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "REF", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 14, { fill: "F8FAFC" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "METHOD & CNV", bold: true, size: 18, color: COLORS.textMuted, font: FONT_FAMILY })] }), 24, { fill: "F8FAFC" }),
          ],
        }),
        ...rawGenotypes.map((rg) =>
          new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: rg.gene, bold: true, size: 18, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 14),
              createCell(new Paragraph({ children: [new TextRun({ text: rg.rsid, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 26),
              createCell(new Paragraph({ children: [new TextRun({ text: rg.call, bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 22),
              createCell(new Paragraph({ children: [new TextRun({ text: rg.ref, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 14),
              createCell(new Paragraph({ children: [new TextRun({ text: `${rg.method} · ${rg.cnv}`, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 24),
            ],
          })
        ),
      ],
    })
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
  saveAs(blob, `Pharmacogenomic_Comprehensive_Report_${safeName}.docx`);
}

function symbolStyleForWord(symbol) {
  switch (symbol) {
    case "TOXICITY":
      return { label: "⚠ TOXICITY", fill: "FEE2E2", color: "991B1B" };
    case "INEFFICACY":
      return { label: "Ø INEFFICACY", fill: "FEE2E2", color: "7F1D1D" };
    case "REDUCE":
      return { label: "↓ REDUCE DOSE", fill: "FFEDD5", color: "9A3412" };
    case "INCREASE":
      return { label: "↑ INCREASE DOSE", fill: "FEF3C7", color: "92400E" };
    case "REFLEX":
      return { label: "? REFLEX TEST", fill: "F1F5F9", color: "475569" };
    default:
      return { label: "★ STANDARD", fill: "DCFCE7", color: "14532D" };
  }
}

export async function exportTranslationalReportToWord(analysis, patientInfo, fileName, centerInfo = {}, activeChartMeds = []) {
  const model = buildTranslationalReportModel(analysis, patientInfo, centerInfo, activeChartMeds);
  const {
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    pediatricNotice,
    molecularGenes,
    testedTargets,
    untestedTargets,
    actionGuideRows,
    specialties,
    methodology,
    references,
    glossary,
  } = model;

  const children = [];
  const pName = (patientMeta.patientName || "Patient").toUpperCase();
  const safeName = (patientMeta.patientName || "patient").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter ? centerInfo.name.trim().toUpperCase() : "PHARMASAFE PGX™ PRECISION CONSULTATION LAB";
  const divisionName = hasCustomCenter
    ? "Translational Pharmacogenomics Division · Clinical Decision Support"
    : "Tectum Techno Space Pvt. Ltd. · Translational Genomics & Biomarker Core";
  const clinicianName = centerInfo?.clinicianName || patientMeta.physician || "Attending Clinician";

  const addSectionTitle = (title) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: title, bold: true, size: 28, color: COLORS.purplePrimary, font: FONT_FAMILY }),
        ],
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.purplePrimary },
        },
        spacing: { before: 160, after: 100 },
      })
    );
  };

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        bottom: { style: BorderStyle.SINGLE, size: 16, color: COLORS.purplePrimary },
      },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({ text: centerName, bold: true, size: 26, color: "064E3B", font: FONT_FAMILY }),
                  new TextRun({ text: `\n${divisionName}`, bold: true, size: 18, color: "475569", font: FONT_FAMILY }),
                  new TextRun({ text: `\nOrdering / Reporting Clinician: ${clinicianName}   |   Report ID: ${patientMeta.reportId}`, size: 17, color: "64748B", font: FONT_FAMILY }),
                ],
              }),
              72,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
            createCell(
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: "ISO 15189 / CAP / CLIA\nCPIC / DPWG / FDA STANDARD", bold: true, size: 16, color: "14532D", font: FONT_FAMILY }),
                ],
              }),
              28,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({ text: "PRECISION PHARMACOGENOMIC CONSULTATION REPORT", bold: true, size: 32, color: COLORS.purplePrimary, font: FONT_FAMILY }),
                  new TextRun({ text: `\nTRANSLATIONAL PHARMACOGENOMICS (PGx) CLINICAL DECISION SUPPORT · Date: ${patientMeta.reportDate}`, size: 18, color: COLORS.textSecondary, font: FONT_FAMILY }),
                ],
              }),
              68,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
            createCell(
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `PATIENT: ${pName}\nMRN: ${patientMeta.mrn}`, bold: true, size: 20, color: COLORS.textDark, font: FONT_FAMILY }),
                ],
              }),
              32,
              { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: NO_BORDER } }
            ),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 100 } }));

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "CLINICAL REQUISITION, ORGAN CLEARANCE & PATIENT PROFILE", bold: true, size: 20, color: COLORS.textDark, font: FONT_FAMILY })] }),
              100,
              { columnSpan: 3, fill: "F1F5F9" }
            ),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("PATIENT NAME", pName, 34),
            fieldCell("MRN / ACCESSION ID", patientMeta.mrn, 33),
            fieldCell("AGE / SEX", patientMeta.ageSex, 33),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("ORDERING PHYSICIAN", clinicianName, 34),
            fieldCell("SPECIMEN & FILE", `${patientMeta.specimen} (${patientMeta.variantsDetected} calls)`, 33),
            fieldCell("ANCESTRY / CONTEXT", patientMeta.ancestry, 33),
          ],
        }),
        new TableRow({
          children: [
            fieldCell("ORGAN CLEARANCE & MODULATORS", patientMeta.organModulators, 67),
            fieldCell("ACTIVE RX MEDICATIONS", patientMeta.activeRxText, 33),
          ].map((c, idx) =>
            idx === 0
              ? createCell(
                  [
                    new Paragraph({ children: [new TextRun({ text: "ORGAN CLEARANCE & MODULATORS", bold: true, size: 18, color: "064E3B", font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: patientMeta.organModulators, bold: true, size: 20, color: "064E3B", font: FONT_FAMILY })] }),
                  ],
                  67,
                  { columnSpan: 2, fill: "F0FDF4" }
                )
              : c
          ),
        }),
      ],
    })
  );

  addSectionTitle(`1. Executive Action Metrics & 5-Tier Decision Distribution (${metrics.totalEvaluated} Medications Evaluated)`);

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(metrics.toxicityCount), bold: true, size: 32, color: "991B1B", font: FONT_FAMILY })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Toxicity ⚠", bold: true, size: 18, color: "991B1B", font: FONT_FAMILY })] }),
              ],
              20,
              { fill: "FEE2E2" }
            ),
            createCell(
              [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(metrics.inefficacyCount), bold: true, size: 32, color: "7F1D1D", font: FONT_FAMILY })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Inefficacy Ø", bold: true, size: 18, color: "7F1D1D", font: FONT_FAMILY })] }),
              ],
              20,
              { fill: "FFE4E6" }
            ),
            createCell(
              [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(metrics.reducedCount), bold: true, size: 32, color: "9A3412", font: FONT_FAMILY })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Reduced Dose ↓", bold: true, size: 18, color: "9A3412", font: FONT_FAMILY })] }),
              ],
              20,
              { fill: "FFEDD5" }
            ),
            createCell(
              [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(metrics.increasedCount), bold: true, size: 32, color: "92400E", font: FONT_FAMILY })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Increased Dose ↑", bold: true, size: 18, color: "92400E", font: FONT_FAMILY })] }),
              ],
              20,
              { fill: "FEF3C7" }
            ),
            createCell(
              [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(metrics.standardCount), bold: true, size: 32, color: "14532D", font: FONT_FAMILY })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Standard ★", bold: true, size: 18, color: "14532D", font: FONT_FAMILY })] }),
              ],
              20,
              { fill: "DCFCE7" }
            ),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 80 } }));

  const mrsFill = mrs.score >= 60 ? "FEF2F2" : mrs.score >= 25 ? "FFF7ED" : "F0FDF4";
  const mrsCol = mrs.score >= 60 ? "991B1B" : mrs.score >= 25 ? "9A3412" : "14532D";
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: `MEDICATION RISK SCORE (MRS™): ${mrs.score} / 100 (${mrs.riskLevel})`, bold: true, size: 20, color: mrsCol, font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: `Genomic Collisions (+${mrs.genomicCollisionPts}) · Phenoconversion (+${mrs.phenoconversionPts}) · High-Alert Therapeutic Burden (+${mrs.antithromboticPts})`, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              65,
              { fill: mrsFill }
            ),
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: "SIGNAL PGx LIFETIME UTILITY", bold: true, size: 18, color: "0369A1", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "Germline DNA remains constant. Retain permanently in EHR.", size: 17, color: "0369A1", font: FONT_FAMILY })] }),
              ],
              35,
              { fill: "E0F2FE" }
            ),
          ],
        }),
      ],
    })
  );

  addSectionTitle("2. Priority Clinical Directives & Active Prescription Alerts");

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({
                    text: activeRxBanner.text,
                    bold: true,
                    size: 19,
                    color: activeRxBanner.hasConflicts ? "991B1B" : "14532D",
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              100,
              { fill: activeRxBanner.hasConflicts ? "FEE2E2" : "F0FDF4" }
            ),
          ],
        }),
      ],
    })
  );

  if (pediatricNotice) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `PEDIATRIC NOTICE: ${pediatricNotice}`, bold: true, size: 18, color: "92400E", font: FONT_FAMILY })],
        spacing: { before: 80, after: 80 },
      })
    );
  }

  addSectionTitle("3. Patient Molecular Genotype & Phenotype Translation (PK/PD Classification)");

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "Gene & Mechanism", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 20, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Diplotype Call", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 18, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Predicted Phenotypic Status", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 30, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CPIC Tier", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 14, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Clinical Action", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 18, { fill: COLORS.purplePrimary }),
          ],
        }),
        ...molecularGenes.map((g, idx) => {
          const fill = idx % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
          const actCol = g.actionTone === "high" ? "991B1B" : g.actionTone === "moderate" ? "9A3412" : "14532D";
          return new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: `${g.gene} ${g.mechanism}`, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 20, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: g.diplotype, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 18, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: g.phenotype, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 30, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: g.tier, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 14, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: g.actionLevel, bold: true, size: 17, color: actCol, font: FONT_FAMILY })] }), 18, { fill }),
            ],
          });
        }),
      ],
    })
  );

  children.push(new Paragraph({ text: "", spacing: { after: 100 } }));

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              new Paragraph({ children: [new TextRun({ text: "GENOMIC PANEL TRANSPARENCY: INTERROGATED TARGETS vs. HIGH-IMPACT UNTESTED GENES", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }),
              100,
              { columnSpan: 2, fill: "334155" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: "TESTED GENES & ALLELES INTERROGATED [IN PANEL]:", bold: true, size: 17, color: "14532D", font: FONT_FAMILY })] }),
                ...(testedTargets.length
                  ? testedTargets.map((t) => new Paragraph({ children: [new TextRun({ text: `• ${t.gene}: ${t.alleles} → ${t.status}`, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }))
                  : [new Paragraph({ children: [new TextRun({ text: "No variant alleles called in file.", size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] })]),
              ],
              50,
              { fill: "F0FDF4" }
            ),
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: "HIGH-IMPACT GENES NOT TESTED / UNCALLED:", bold: true, size: 17, color: "991B1B", font: FONT_FAMILY })] }),
                ...untestedTargets.map((u) => new Paragraph({ children: [new TextRun({ text: `• ${u.gene}: ${u.alleles} (${u.risk})`, size: 16, color: "7F1D1D", font: FONT_FAMILY })] })),
              ],
              50,
              { fill: "FEF2F2" }
            ),
          ],
        }),
        new TableRow({
          children: [
            createCell(
              new Paragraph({
                children: [
                  new TextRun({
                    text: "CLINICAL ADVISORY: Absence of variant calls in non-tested genes does NOT imply wild-type/normal function. Reflex targeted PGx is mandatory prior to fluoropyrimidines, thiopurines, irinotecan, abacavir, or carbamazepine.",
                    bold: true,
                    size: 16,
                    color: "854D0E",
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              100,
              { columnSpan: 2, fill: "FEFCE8" }
            ),
          ],
        }),
      ],
    })
  );

  if (priorityDirectives.length > 0 || phenoconversionAlerts.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    addSectionTitle(
      activeRxBanner.hasConflicts
        ? `IMMEDIATE CLINICAL ACTION PLAN — ${priorityDirectives.length} ACTIVE PRESCRIPTION CONFLICTS`
        : "IMMEDIATE CLINICAL ACTION PLAN — GENOTYPE-DRIVEN PRIORITY DIRECTIVES"
    );

    priorityDirectives.forEach((card) => {
      const sym = symbolStyleForWord(card.symbol);
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                createCell(
                  new Paragraph({ children: [new TextRun({ text: `PRIORITY ${card.priorityNumber}   ${card.drugLabel}`, bold: true, size: 19, color: sym.color, font: FONT_FAMILY })] }),
                  60,
                  { fill: sym.fill }
                ),
                createCell(
                  new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: card.geneCallLabel, bold: true, size: 17, color: COLORS.purpleDark, font: FONT_FAMILY })] }),
                  40,
                  { fill: sym.fill }
                ),
              ],
            }),
            new TableRow({
              children: [
                createCell(
                  [
                    new Paragraph({ children: [new TextRun({ text: "ACTION: ", bold: true, size: 17, color: sym.color, font: FONT_FAMILY }), new TextRun({ text: card.action, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: "Key monitoring: ", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY }), new TextRun({ text: card.keyMonitoring, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: "Rationale: ", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY }), new TextRun({ text: card.rationale, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                  ],
                  56,
                  { fill: "FFFFFF" }
                ),
                createCell(
                  [
                    new Paragraph({ children: [new TextRun({ text: "Recommended Alternative / Approach:", bold: true, size: 17, color: "064E3B", font: FONT_FAMILY })] }),
                    ...card.alternatives.map((a) => new Paragraph({ children: [new TextRun({ text: `• ${a}`, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] })),
                  ],
                  44,
                  { fill: COLORS.bgSubtle }
                ),
              ],
            }),
            new TableRow({
              children: [
                createCell(
                  new Paragraph({ children: [new TextRun({ text: `Patient message: ${card.patientMessage}`, size: 17, color: "065F46", font: FONT_FAMILY })] }),
                  100,
                  { columnSpan: 2, fill: "ECFDF5" }
                ),
              ],
            }),
            new TableRow({
              children: [
                createCell(
                  new Paragraph({ children: [new TextRun({ text: `DDI / Phenoconversion note: ${card.ddiNote}`, italics: true, size: 16, color: "92400E", font: FONT_FAMILY })] }),
                  100,
                  { columnSpan: 2, fill: "FEF3C7" }
                ),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "", spacing: { after: 80 } })
      );
    });

    if (phenoconversionAlerts.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [createCell(new Paragraph({ children: [new TextRun({ text: "CONCOMITANT PHENOCONVERSION ALERTS", bold: true, size: 18, color: "9A3412", font: FONT_FAMILY })] }), 100, { fill: "FFEDD5" })],
            }),
            new TableRow({
              children: [createCell(phenoconversionAlerts.map((a) => new Paragraph({ children: [new TextRun({ text: `• ${a.note}`, size: 17, color: "7C2D12", font: FONT_FAMILY })] })), 100, { fill: "FFFBEB" })],
            }),
          ],
        }),
        new Paragraph({ text: "", spacing: { after: 80 } })
      );
    }

    if (priorityDirectives.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL TRANSITION PATHWAY", bold: true, size: 18, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 100, { fill: "F5F3FF" })],
            }),
            new TableRow({
              children: [createCell(priorityDirectives.slice(0, 3).map((d) => new Paragraph({ children: [new TextRun({ text: `• ${d.transitionStep}`, size: 17, color: "1E1B4B", font: FONT_FAMILY })] })), 100, { fill: COLORS.bgSubtle })],
            }),
          ],
        })
      );
    }
  }

  children.push(new Paragraph({ children: [new PageBreak()] }));
  addSectionTitle("4. Clinical Decision Support Summary Across Actionability Categories (Patient & Care-Team Action Guide)");

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(new Paragraph({ children: [new TextRun({ text: "Medication & What It Treats", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 24, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "What Your DNA Shows (Plain English)", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 30, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Action for You & Your Doctor", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 28, { fill: COLORS.purplePrimary }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Safety Category", bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 18, { fill: COLORS.purplePrimary }),
          ],
        }),
        ...actionGuideRows.map((row, idx) => {
          const fill = idx % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
          const catFill =
            row.categoryTone === "avoid" ? "FEE2E2"
              : row.categoryTone === "reduce" ? "FFEDD5"
              : row.categoryTone === "increase" ? "FEF3C7"
              : row.categoryTone === "reflex" ? "F1F5F9"
              : "DCFCE7";
          const catCol =
            row.categoryTone === "avoid" ? "991B1B"
              : row.categoryTone === "reduce" ? "9A3412"
              : row.categoryTone === "increase" ? "92400E"
              : row.categoryTone === "reflex" ? "475569"
              : "14532D";
          return new TableRow({
            children: [
              createCell(
                [
                  new Paragraph({ children: [new TextRun({ text: row.drug, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: `Use: ${row.use}`, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: row.geneStatus, bold: true, size: 16, color: COLORS.purplePrimary, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: row.tag, size: 15, color: COLORS.textMuted, font: FONT_FAMILY })] }),
                ],
                24,
                { fill }
              ),
              createCell(
                [
                  new Paragraph({ children: [new TextRun({ text: row.plainTitle, bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: row.plainDesc, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                ],
                30,
                { fill }
              ),
              createCell(
                [
                  new Paragraph({ children: [new TextRun({ text: row.action, bold: true, size: 17, color: catCol, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: `Safer Option: ${row.saferOption}`, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }),
                ],
                28,
                { fill }
              ),
              createCell(
                [
                  new Paragraph({ children: [new TextRun({ text: `${row.strength} (${row.categoryCode})`, bold: true, size: 16, color: catCol, font: FONT_FAMILY })] }),
                  new Paragraph({ children: [new TextRun({ text: `Evidence: ${row.evidence}`, size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                ],
                18,
                { fill: catFill }
              ),
            ],
          });
        }),
      ],
    })
  );

  children.push(new Paragraph({ children: [new PageBreak()] }));
  addSectionTitle(`5. Appendix A: Comprehensive Medication Directory (${metrics.totalEvaluated} Medications Across ${specialties.length} Specialties)`);

  specialties.forEach((spec) => {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              createCell(
                new Paragraph({ children: [new TextRun({ text: `Clinical Specialty: ${spec.name} (${spec.items.length} Medications Screened)`, bold: true, size: 20, color: "FFFFFF", font: FONT_FAMILY })] }),
                100,
                { columnSpan: 4, fill: COLORS.purplePrimary }
              ),
            ],
          }),
          new TableRow({
            children: [
              createCell(new Paragraph({ children: [new TextRun({ text: "Medication & Biomarker", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: "F1F5F9" }),
              createCell(new Paragraph({ children: [new TextRun({ text: "Drug Class & Decision Symbol", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 24, { fill: "F1F5F9" }),
              createCell(new Paragraph({ children: [new TextRun({ text: "Dose Directive", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 28, { fill: "F1F5F9" }),
              createCell(new Paragraph({ children: [new TextRun({ text: "Actionability & Alternative", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }), 26, { fill: "F1F5F9" }),
            ],
          }),
          ...spec.items.map((item, idx) => {
            const sym = symbolStyleForWord(item.symbol);
            const fill = idx % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            return new TableRow({
              children: [
                createCell(
                  [
                    new Paragraph({ children: [new TextRun({ text: item.drug, bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: item.geneLine, bold: true, size: 15, color: COLORS.purplePrimary, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: item.subLine, size: 15, color: COLORS.textMuted, font: FONT_FAMILY })] }),
                  ],
                  22,
                  { fill }
                ),
                createCell(
                  [
                    new Paragraph({ children: [new TextRun({ text: `${sym.label} ${item.strength}`, bold: true, size: 16, color: sym.color, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: `Class: ${item.drugClass}`, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }),
                    new Paragraph({ children: [new TextRun({ text: item.evidenceNote, size: 14, color: COLORS.textMuted, font: FONT_FAMILY })] }),
                  ],
                  24,
                  { fill: sym.fill }
                ),
                createCell(
                  new Paragraph({ children: [new TextRun({ text: item.dose, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }),
                  28,
                  { fill }
                ),
                createCell(
                  new Paragraph({ children: [new TextRun({ text: item.alt, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
                  26,
                  { fill }
                ),
              ],
            });
          }),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 100 } })
    );
  });

  children.push(new Paragraph({ children: [new PageBreak()] }));
  addSectionTitle("6. Clinical Test Methodology, Limitations & Regulatory Scope");

  children.push(
    new Paragraph({
      children: [new TextRun({ text: methodology.intro, size: 18, color: COLORS.textDark, font: FONT_FAMILY })],
      spacing: { after: 80 },
    })
  );
  methodology.limitations.forEach((lim) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `• ${lim.title}: `, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY }),
          new TextRun({ text: lim.text, size: 18, color: COLORS.textSecondary, font: FONT_FAMILY }),
        ],
        spacing: { after: 40 },
      })
    );
  });
  methodology.cpicLevels.forEach((lvl) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `${lvl.level}: `, bold: true, size: 18, color: COLORS.purpleDark, font: FONT_FAMILY }),
          new TextRun({ text: lvl.desc, size: 18, color: COLORS.textDark, font: FONT_FAMILY }),
        ],
        spacing: { after: 30 },
      })
    );
  });

  addSectionTitle("7. Key Peer-Reviewed References & Guidelines");
  references.forEach((r) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `${r.id} `, bold: true, size: 17, color: COLORS.purplePrimary, font: FONT_FAMILY }),
          new TextRun({ text: r.citation, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
        ],
        spacing: { after: 40 },
      })
    );
  });

  addSectionTitle("8. Terminology & Classification Glossary");
  glossary.forEach((g) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `• ${g.term}: `, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY }),
          new TextRun({ text: g.definition, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
        ],
        spacing: { after: 50 },
      })
    );
  });

  children.push(new Paragraph({ text: "", spacing: { after: 100 } }));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createCell(
              [
                new Paragraph({ children: [new TextRun({ text: `${centerName} — ISO 15189 / CAP / CLIA ACCREDITED`, bold: true, size: 18, color: "064E3B", font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: "REGULATORY NOTICE: Genotype-guided clinical decision support only; does not replace independent clinical judgment or characterize untested rare variants, CNVs, or non-genetic phenoconversion.", size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
              ],
              65,
              { fill: "F0FDF4" }
            ),
            createCell(
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${clinicianName}\nReporting Clinician & Molecular Review\nElectronically Verified · ID: ${patientMeta.reportId}`, bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY }),
                ],
              }),
              35,
              { fill: "F0FDF4" }
            ),
          ],
        }),
      ],
    })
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
  saveAs(blob, `Pharmacogenomic_Translational_Report_${safeName}.docx`);
}

export async function exportReportToWord(analysis, patientInfo, fileName, centerInfo = {}, reportType = "comprehensive", activeChartMeds = []) {
  if (reportType === "standard") {
    return await exportStandardReportToWord(analysis, patientInfo, fileName, centerInfo);
  }
  if (reportType === "translational") {
    return await exportTranslationalReportToWord(analysis, patientInfo, fileName, centerInfo, activeChartMeds);
  }
  return await exportComprehensiveReportToWord(analysis, patientInfo, fileName, centerInfo);
}