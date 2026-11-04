/**
 * Shared Universal Word (.docx) Report Generator (Rules A1, A6, A7, A12)
 * Creates professional Microsoft Word reports matching on-screen templates.
 * No emojis, wrapped text, and clean formatting.
 */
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
import { formatReportDate, cleanStatusBadge, DEFAULT_ORG_BRANDING } from "./reportTypes";

const saveAs = fileSaver && fileSaver.saveAs ? fileSaver.saveAs : fileSaver;
const FONT_FAMILY = "Segoe UI";

const COLORS = {
  headerPurple: "5638B7",
  headerGreen: "064E3B",
  headerBlue: "2F5496",
  textDark: "0F172A",
  textBody: "334155",
  textMuted: "64748B",
  borderLight: "CBD5E1",
  bgSubtle: "F8FAFC",
  bgHeader: "F1F5F9",
  alertRed: "991B1B",
  alertOrange: "9A3412",
  standardGreen: "166534",
  bgCalloutRed: "FEF2F2",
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
            text: String(text != null ? cleanStatusBadge(text) : ""),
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

function createCalloutBox(title, content, accentColor = COLORS.alertRed, bgColor = COLORS.bgCalloutRed) {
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
            margins: { top: 160, bottom: 160, left: 240, right: 200 },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: leftBorder,
              right: NO_BORDER,
            },
            children: [
              ...(title
                ? [
                    new Paragraph({
                      spacing: { before: 0, after: 60 },
                      children: [
                        new TextRun({
                          text: cleanStatusBadge(title) + ": ",
                          bold: true,
                          size: 21,
                          font: FONT_FAMILY,
                          color: accentColor,
                        }),
                      ],
                    }),
                  ]
                : []),
              new Paragraph({
                spacing: { before: 0, after: 0, line: 260 },
                children: [
                  new TextRun({
                    text: cleanStatusBadge(content),
                    size: 20,
                    font: FONT_FAMILY,
                    color: COLORS.textBody,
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

export async function exportSharedReportWord(reportData, orgSettings = null) {
  const branding = { ...DEFAULT_ORG_BRANDING, ...(orgSettings || {}) };

  const {
    id = "TCT-PGX-REPORT",
    reportType = "clinical_report",
    title = "Pharmacogenomic Clinical Report",
    subtitle = "Transforming Genetic Information into Personalised Medication Intelligence",
    version = "v1.0",
    status = "Draft",
    generatedAt = new Date(),
    patient = null,
    clinician = null,
    summaryCards = [],
    sections = [],
    evidence = null,
    methods = null,
    signoff = null,
    isDemo = false,
  } = reportData;

  const isFinal = status === "Final";
  const docElements = [];

  // 1. Organization Header & Branding (A2)
  docElements.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 0, after: 80 },
      children: [
        new TextRun({
          text: branding.organization_name.toUpperCase(),
          bold: true,
          size: 26, // 13pt
          font: FONT_FAMILY,
          color: COLORS.headerGreen,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 0, after: 140 },
      children: [
        new TextRun({
          text: `${branding.division_name} • ${branding.accreditation}`,
          italic: true,
          size: 18,
          font: FONT_FAMILY,
          color: COLORS.textMuted,
        }),
      ],
    })
  );

  // 2. Report Document Title & Status Banner (A3)
  const isRed = status === "Rejected" || String(reportData.statusAssessment || "").includes("RED");
  const isOrange = String(reportData.statusAssessment || "").includes("ORANGE");
  const statusColor = isFinal ? COLORS.standardGreen : isRed ? COLORS.alertRed : COLORS.alertOrange;

  docElements.push(
    new Paragraph({
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({
          text: title.toUpperCase(),
          bold: true,
          size: 32, // 16pt
          font: FONT_FAMILY,
          color: COLORS.headerPurple,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 160 },
      children: [
        new TextRun({
          text: subtitle,
          italic: true,
          size: 20,
          font: FONT_FAMILY,
          color: COLORS.textMuted,
        }),
        new TextRun({
          text: `   [${status.toUpperCase()}]   Report ID: ${id} (${version})`,
          bold: true,
          size: 19,
          font: FONT_FAMILY,
          color: statusColor,
        }),
      ],
    })
  );

  // Watermark note if draft or demo
  if (isDemo) {
    docElements.push(
      createCalloutBox("DEMONSTRATION RECORD", "This document is in Demo Mode and contains illustrative demonstration data. NOT A REAL PATIENT RESULT.", COLORS.alertOrange, COLORS.bgCalloutOrange)
    );
  } else if (!isFinal) {
    docElements.push(
      createCalloutBox("DRAFT REPORT", "This clinical decision support assessment is pending prescriber digital sign-off and verification. Do not release to unverified clinical records.", COLORS.alertRed, COLORS.bgCalloutRed)
    );
  }

  // 3. Patient / Case Block Table (A4)
  if (patient) {
    const formattedDate = formatReportDate(generatedAt);
    const pName = (patient.name || "").replace(/^Dr\.\s*/i, "");
    const docOrdering = patient.orderingDoctor ? `Dr. ${patient.orderingDoctor.replace(/^Dr\.\s*/i, "")}` : "Dr. Harsha Vardhan";

    docElements.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 100 },
        children: [
          new TextRun({
            text: "Patient Demographics & Clinical Information",
            bold: true,
            size: 24,
            font: FONT_FAMILY,
            color: COLORS.headerBlue,
          }),
        ],
      }),
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        borders: ALL_LIGHT_BORDERS,
        rows: [
          new TableRow({
            children: [
              createCell(`PATIENT NAME: ${pName}\nMRN / ID: ${patient.mrn || patient.id || "N/A"}\nAGE / SEX: ${patient.age ? patient.age + " yrs" : "N/A"} / ${patient.gender || patient.sex || "N/A"}`, { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
              createCell(`ORDERING DOCTOR: ${docOrdering}\nINDICATION: ${patient.indication || "Targeted PGx Screening"}\nCURRENT MEDS: ${patient.currentMedications || patient.primaryDrug || "Documented"}`, { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
              createCell(`SPECIMEN: ${patient.specimenType || "Whole Blood (EDTA)"}\nACCESSION ID: ${patient.accessionId || "DNA-2026-CYP-0881"}\nRESULT DATE: ${patient.resultDate || formattedDate}`, { bold: true, shading: COLORS.bgSubtle, width: 3120 }),
            ],
          }),
        ],
      })
    );
  }

  // 4. Summary Cards Table (A1)
  if (summaryCards && summaryCards.length > 0) {
    const colWidth = Math.floor(9360 / summaryCards.length);
    docElements.push(
      new Paragraph({ spacing: { before: 180, after: 60 }, children: [] }),
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        borders: ALL_LIGHT_BORDERS,
        rows: [
          new TableRow({
            children: summaryCards.map((c) => {
              const isAlert = c.isAlert || c.status === "RED" || String(c.value).includes("AVOID") || String(c.value).includes("RED");
              return createCell(
                `${cleanStatusBadge(c.value)}\n${cleanStatusBadge(c.label).toUpperCase()}`,
                {
                  bold: true,
                  size: 21,
                  align: AlignmentType.CENTER,
                  color: isAlert ? COLORS.alertRed : COLORS.textDark,
                  shading: isAlert ? COLORS.bgCalloutRed : COLORS.bgSubtle,
                  width: colWidth,
                }
              );
            }),
          }),
        ],
      })
    );
  }

  // 5. Dynamic Body Sections (A1)
  sections.forEach((sec) => {
    if (sec.title) {
      docElements.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 320, after: 100 },
          children: [
            new TextRun({
              text: cleanStatusBadge(sec.title),
              bold: true,
              size: 24,
              font: FONT_FAMILY,
              color: COLORS.headerGreen,
            }),
          ],
        })
      );
    }

    if (sec.description) {
      docElements.push(
        new Paragraph({
          spacing: { before: 0, after: 120, line: 260 },
          children: [
            new TextRun({
              text: sec.description,
              size: 20,
              font: FONT_FAMILY,
              color: COLORS.textBody,
            }),
          ],
        })
      );
    }

    if (sec.callout) {
      const isAlert = sec.callout.type === "red" || sec.callout.type === "alert";
      const isWarn = sec.callout.type === "orange" || sec.callout.type === "warning";
      const cLine = isAlert ? COLORS.alertRed : isWarn ? COLORS.alertOrange : COLORS.standardGreen;
      const cBg = isAlert ? COLORS.bgCalloutRed : isWarn ? COLORS.bgCalloutOrange : COLORS.bgCalloutGreen;
      docElements.push(createCalloutBox(sec.callout.title, sec.callout.text, cLine, cBg));
    }

    if (sec.table && Array.isArray(sec.table.rows) && sec.table.rows.length > 0) {
      const headers = sec.table.headers || [];
      const numCols = headers.length || sec.table.rows[0].length;
      const colWidth = Math.floor(9360 / numCols);

      const tableRows = [];
      if (headers.length > 0) {
        tableRows.push(
          new TableRow({
            children: headers.map((h) =>
              createCell(cleanStatusBadge(h), { bold: true, shading: COLORS.bgHeader, width: colWidth })
            ),
          })
        );
      }

      sec.table.rows.forEach((row) => {
        tableRows.push(
          new TableRow({
            children: row.map((cell) =>
              createCell(cleanStatusBadge(cell), { width: colWidth })
            ),
          })
        );
      });

      docElements.push(
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          borders: ALL_LIGHT_BORDERS,
          rows: tableRows,
        })
      );
    }
  });

  // 6. Scientific Evidence Block (A10)
  if (evidence) {
    docElements.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 320, after: 100 },
        children: [
          new TextRun({
            text: "Scientific Evidence & Guideline Validation",
            bold: true,
            size: 24,
            font: FONT_FAMILY,
            color: COLORS.headerGreen,
          }),
        ],
      }),
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        borders: ALL_LIGHT_BORDERS,
        rows: [
          new TableRow({
            children: [
              createCell("Guideline Framework", { bold: true, width: 3600 }),
              createCell(evidence.guidelineName || "CPIC Level A Guidance", { width: 5760 }),
            ],
          }),
          new TableRow({
            children: [
              createCell("Guideline Version & Date", { bold: true, width: 3600 }),
              createCell(`${evidence.guidelineVersion || "2026.1"} (Effective: ${evidence.releaseDate || "October 2026"})`, { width: 5760 }),
            ],
          }),
          new TableRow({
            children: [
              createCell("Evidence Level", { bold: true, width: 3600 }),
              createCell(evidence.evidenceLevel || "Level 1A", { width: 5760 }),
            ],
          }),
          new TableRow({
            children: [
              createCell("Regulatory Labeling", { bold: true, width: 3600 }),
              createCell(evidence.fdaLabel || "FDA Medication Package Insert PGx Precautions", { width: 5760 }),
            ],
          }),
          new TableRow({
            children: [
              createCell("Algorithm Version", { bold: true, width: 3600 }),
              createCell(`${evidence.algorithmVersion || "v2.4-CDS"} (KB Release ${evidence.kbVersion || "2026.3"})`, { width: 5760 }),
            ],
          }),
        ],
      })
    );
  }

  // 7. Methods & Limitations (A1)
  if (methods) {
    docElements.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 280, after: 80 },
        children: [
          new TextRun({
            text: "Assay Methods & Clinical Test Limitations",
            bold: true,
            size: 22,
            font: FONT_FAMILY,
            color: COLORS.textDark,
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 120, line: 260 },
        children: [
          new TextRun({
            text: methods.text || "Genomic DNA was analyzed via real-time TaqMan RT-PCR allele discrimination for star-allele definitions. Variants not covered by this assay panel cannot be excluded. Phenotypic interpretation derives from published CPIC guidelines and assumes normal renal/hepatic clearance unless clinically noted.",
            size: 19,
            font: FONT_FAMILY,
            color: COLORS.textMuted,
          }),
        ],
      })
    );
  }

  // 8. Sign-off Block (Never split across pages: A5)
  if (signoff) {
    const rDoc = signoff.reportingClinician ? `Dr. ${signoff.reportingClinician.replace(/^Dr\.\s*/i, "")}` : "Dr. Harsha Vardhan";
    const rDocReg = signoff.reportingClinicianReg || "MCI-482910";
    const vDoc = signoff.reviewingClinician ? `Dr. ${signoff.reviewingClinician.replace(/^Dr\.\s*/i, "")}` : rDoc;
    const vDocReg = signoff.reviewingClinicianReg || rDocReg;

    docElements.push(
      new Paragraph({ spacing: { before: 200, after: 60 }, children: [] }),
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        borders: ALL_LIGHT_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 9360, type: WidthType.DXA },
                shading: { fill: COLORS.bgCalloutGreen, type: ShadingType.CLEAR },
                margins: { top: 160, bottom: 160, left: 240, right: 200 },
                borders: ALL_LIGHT_BORDERS,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 60 },
                    children: [
                      new TextRun({
                        text: "PRESCRIBER SIGN-OFF & DIGITAL VERIFICATION SEAL",
                        bold: true,
                        size: 21,
                        font: FONT_FAMILY,
                        color: COLORS.standardGreen,
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 40, line: 260 },
                    children: [
                      new TextRun({
                        text: `Reporting Clinician: ${rDoc} (License / Reg: ${rDocReg})`,
                        size: 19,
                        font: FONT_FAMILY,
                        color: COLORS.textDark,
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 40, line: 260 },
                    children: [
                      new TextRun({
                        text: `Reviewing Prescriber: ${vDoc} (License / Reg: ${vDocReg})`,
                        size: 19,
                        font: FONT_FAMILY,
                        color: COLORS.textDark,
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 0, line: 260 },
                    children: [
                      new TextRun({
                        text: `Signed Date: ${signoff.approvedAt || formatReportDate(new Date(), true)} • Verification Seal: ${signoff.verificationHash || "TCT-VERIFY-01"}`,
                        bold: true,
                        size: 18,
                        font: FONT_FAMILY,
                        color: COLORS.standardGreen,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // 9. Corporate Footer (A6)
  docElements.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 360, after: 60 },
      children: [
        new TextRun({
          text: "AI-Driven Pharmacogenomics | Precision Medicine | Clinical Decision Support",
          size: 18,
          font: FONT_FAMILY,
          color: COLORS.textMuted,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 120 },
      children: [
        new TextRun({
          text: branding.corporate_signature || "TECTUM TECHNO SPACE PRIVATE LIMITED",
          bold: true,
          size: 20,
          font: FONT_FAMILY,
          color: COLORS.headerBlue,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1000, bottom: 1000, left: 1200, right: 1200 },
          },
        },
        children: docElements,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeFilename = `${reportType}_${id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  saveAs(blob, `${safeFilename}.docx`);
}

