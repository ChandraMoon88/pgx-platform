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
import { getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";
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
            size: 16,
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
            size: 20,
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
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: centerName,
                  bold: true,
                  size: 26,
                  color: "064E3B",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\n${divisionText}`,
                  bold: true,
                  size: 18,
                  color: "475569",
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: `\nReporting Attending Clinician: ${docDisplay}`,
                  size: 18,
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
                  size: 17,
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
                  size: 36,
                  color: COLORS.purplePrimary,
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: "\nComprehensive Star-Allele Clinical Pharmacogenomic Evaluation",
                  size: 18,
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
                  size: 20,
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

function buildDisclaimerParagraphs() {
  const paras = [];
  paras.push(
    new Paragraph({
      children: [
        new TextRun({
          text: REPORT_DISCLAIMER.title.toUpperCase(),
          bold: true,
          size: 28,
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
            size: 22,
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

function buildDemographicsTable(pName, reportData) {
  const profile = reportData.profile || {};
  const isApproved = reportData.caseStatus === "Approved";
  const pAge = reportData.patientAge ? (String(reportData.patientAge).includes("year") ? reportData.patientAge : `${reportData.patientAge} years`) : "58 years";
  const pGender = reportData.patientGender || "Male";
  const pHeight = reportData.patientHeight ? (String(reportData.patientHeight).includes("cm") ? reportData.patientHeight : `${reportData.patientHeight} cm`) : "168 cm";
  const pWeight = reportData.patientWeight ? (String(reportData.patientWeight).includes("kg") ? reportData.patientWeight : `${reportData.patientWeight} kg`) : "72 kg";
  const pDob = reportData.patientDob || "1968-04-12";

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              children: [
                new TextRun({
                  text: "1. DEMOGRAPHIC INFORMATION & CLINICAL PARAMETERS",
                  bold: true,
                  size: 24,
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
          fieldCell("AGE", pAge, 33),
          fieldCell("GENDER", pGender, 33),
        ],
      }),
      new TableRow({
        children: [
          fieldCell("HEIGHT", pHeight, 34),
          fieldCell("WEIGHT", pWeight, 33),
          fieldCell("DATE OF BIRTH", pDob, 33),
        ],
      }),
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
              size: 26,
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
              size: 16,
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
        cantSplit: true,
        children: [
          cardCell(profile.drug || "Prescription Intake", "EVALUATED TARGET MEDICATION", "2563EB"),
          cardCell(`${profile.gene || "Standard"} ${profile.genotype || "*1/*1"}`, "IDENTIFIED DIPLOTYPE"),
          cardCell(profile.phenotype || "Normal Metabolizer", "METABOLIZER PHENOTYPE"),
          cardCell(actionText, "CLINICAL RECOMMENDATION ACTION", actionColor, actionBg),
        ],
      }),
    ],
  });
}

function buildKeyBannerTable() {
  const badgeCell = (label, symbol, bgColor, textColor, borderColor, widthPct) => {
    const border = { style: BorderStyle.SINGLE, size: 6, color: borderColor };
    return createCell(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: label + " ",
            bold: true,
            size: 14,
            color: textColor,
            font: FONT_FAMILY,
          }),
          new TextRun({
            text: symbol,
            bold: true,
            size: 14,
            color: textColor,
            font: "Segoe UI Symbol",
          }),
        ],
      }),
      widthPct,
      {
        fill: bgColor,
        borders: { top: border, bottom: border, left: border, right: border },
        paddingTop: 60,
        paddingBottom: 60,
        paddingLeft: 40,
        paddingRight: 40,
      }
    );
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          createCell(
            new Paragraph({
              alignment: AlignmentType.LEFT,
              children: [
                new TextRun({
                  text: "RECOMMENDATION KEY:",
                  bold: true,
                  size: 15,
                  color: COLORS.textDark,
                  font: FONT_FAMILY,
                }),
              ],
            }),
            22,
            { fill: "F8FAFC" }
          ),
          badgeCell("STANDARD", "★", "DCFCE7", "14532D", "16A34A", 15),
          badgeCell("LACK OF EFFICACY", "Ø", "FEE2E2", "991B1B", "DC2626", 21),
          badgeCell("TOXICITY", "▲", "FEE2E2", "991B1B", "DC2626", 14),
          badgeCell("REDUCE", "↓", "FFEDD5", "9A3412", "EA580C", 14),
          badgeCell("INCREASE", "↑", "FFEDD5", "9A3412", "EA580C", 14),
        ],
      }),
    ],
  });
}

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
    const details = getRecommendationDetails(m.assessment);
    const borderDef = { style: BorderStyle.SINGLE, size: 6, color: details.borderColor.replace("#", "") };

    rows.push(
      new TableRow({
        children: [
          createCell(new Paragraph({ children: [new TextRun({ text: m.name, bold: true, size: 18, font: FONT_FAMILY })] }), 34),
          createCell(new Paragraph({ children: [new TextRun({ text: m.gene, size: 18, font: FONT_FAMILY })] }), 36),
          createCell(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: details.label + " ",
                  bold: true,
                  size: 16,
                  color: details.textColor.replace("#", ""),
                  font: FONT_FAMILY,
                }),
                new TextRun({
                  text: details.symbol === "⚠" ? "▲" : details.symbol,
                  bold: true,
                  size: 16,
                  color: details.textColor.replace("#", ""),
                  font: "Segoe UI Symbol",
                }),
              ],
            }),
            30,
            {
              fill: details.bgColor.replace("#", ""),
              borders: { top: borderDef, bottom: borderDef, left: borderDef, right: borderDef },
            }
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

function buildGeneticVariantTable(reportData) {
  const profile = reportData.profile || {};
  const items = [
    ["Evaluated Medication", profile.drug || "Prescription Intake"],
    ["Target Pharmacogene", profile.gene || "No established actionable association"],
    ["Relevant Variant Marker", profile.variant || "None detected / Reference"],
    ["Detected Star-Allele", profile.allele || "*1 (Wild Type)"],
    ["Genotype / Diplotype", profile.genotype || "*1/*1 (Normal)"],
    ["Metabolizer Phenotype", profile.phenotype || "Normal Metabolizer"],
    ["Predicted Enzyme Activity", profile.activity || "Normal"],
    ["Testing Laboratory & Assay Method", `${profile.labName || "Vijaya Diagnostics Molecular Laboratory"} (${profile.labMethod || "Targeted Genotyping Real-Time PCR"})`],
    ["Sample Accession ID & Result Date", `${profile.sampleId || "DNA-2026-PGX-0101"} (Date: ${profile.resultDate || reportData.reportDate || "11 November 2026"})`],
  ];

  const rows = [
    new TableRow({
      cantSplit: true,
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
      cantSplit: true,
      children: [
        createCell(new Paragraph({ children: [new TextRun({ text: "Clinical Genomic Parameter", bold: true, size: 18, font: FONT_FAMILY })] }), 35, { fill: "F1F5F9" }),
        createCell(new Paragraph({ children: [new TextRun({ text: "Laboratory Assessment Finding", bold: true, size: 18, font: FONT_FAMILY })] }), 65, { fill: "F1F5F9" }),
      ],
    }),
  ];

  items.forEach(([param, finding]) => {
    rows.push(
      new TableRow({
        cantSplit: true,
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

  const cleanAssessment = (reportData.statusAssessment || "PGx Assessment: GREEN – PROCEED")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .replace(/[🔴🟠🟢]/g, "")
    .trim();

  paras.push(
    new Paragraph({
      children: [
        new TextRun({ text: cleanAssessment, bold: true, size: 22, color: calloutLineColor, font: FONT_FAMILY }),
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

export async function exportDrugToGeneWord(inputReportData) {
  const hasActionable = (inputReportData.concomitantMeds || []).some(
    (m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD"))
  );

  let reportData = { ...inputReportData };
  if (!hasActionable && (inputReportData.concomitantMeds || []).length > 0) {
    const firstMed = inputReportData.concomitantMeds[0]?.name || "Prescribed Regimen";
    reportData = {
      ...inputReportData,
      statusAssessment: "PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
      mechanismFinding:
        "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications.",
      clinicalRecommendation:
        "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required.",
      profile: {
        ...(inputReportData.profile || {}),
        drug: firstMed,
        gene: "No established actionable association",
        variant: "None detected / Reference standard",
        allele: "*1 (Wild Type)",
        genotype: "*1/*1 (Normal)",
        phenotype: "Normal Metabolizer",
        activity: "Normal",
      },
    };
  }

  const children = [];
  const pName = (reportData.patientId || "Aarav Mehta").split("(")[0].trim() || "Aarav Mehta";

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

  children.push(buildTopHeaderTable(pName, reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(...buildDisclaimerParagraphs());
  children.push(new Paragraph({ children: [new PageBreak()] }));

  children.push(buildDemographicsTable(pName, reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(buildStatsCardsTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  children.push(buildKeyBannerTable());
  children.push(new Paragraph({ text: "", spacing: { after: 160 } }));

  children.push(new Paragraph({ children: [new PageBreak()] }));

  children.push(buildPrescriptionScreeningTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 140 } }));

  children.push(buildGeneticVariantTable(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 140 } }));

  children.push(...buildClinicalGuidanceCallout(reportData));
  children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

  if (reportData.signoffInfo) {
    children.push(buildSignoffBox(reportData.signoffInfo));
    children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
  }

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
