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
  Header,
  Footer,
  PageNumber,
} from "docx";
import { saveAs } from "file-saver";
import {
  REPORT_DISCLAIMER,
  getSection102ReasonText,
} from "./reportContent";
import { deriveClinicalReportData } from "./reportDataHelpers";
import { buildTranslationalReportModel } from "./translationalReportData";
import { sanitizeRawCodesForBody, sanitizePediatricText, STANDARD_NO_ADJUSTMENT_TEXT } from "./reportViewModel";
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

const FONT_FAMILY = "Segoe UI";

// Body text passes the raw-code sanitizer AND the single presentation
// sanitizer (Round 5 Step 2) so no banned internal words reach the file.
function plainWordText(txt) {
  return sanitizeRawCodesForBody(txt);
}


const COLORS = {
  purplePrimary: "5638B7",
  purpleDark: "4A2DA3",
  emeraldPrimary: "064E3B",
  textDark: "0F172A",
  textMuted: "64748B",
  textSecondary: "475569",
  alertRed: "991B1B",
  alertOrange: "9A3412",
  standardGreen: "14532D",
  borderLight: "CBD5E1",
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

function fieldCell(label, value, widthPct) {
  return createCell(
    [
      new Paragraph({
        children: [new TextRun({ text: label, bold: true, size: 16, color: COLORS.textMuted, font: FONT_FAMILY })],
        spacing: { after: 30 },
      }),
      new Paragraph({
        children: [new TextRun({ text: value || "—", bold: true, size: 19, color: COLORS.textDark, font: FONT_FAMILY })],
      }),
    ],
    widthPct,
    { fill: COLORS.bgSubtle }
  );
}

function sectionHeadingParagraph(text) {
  return new Paragraph({
    keepNext: true,
    children: [new TextRun({ text, bold: true, size: 28, color: COLORS.purplePrimary, font: FONT_FAMILY })],
    spacing: { before: 180, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORS.purplePrimary } },
  });
}

// Labels/tiers come only from presentation/decisionDisplay (Round 5 Step 2):
// no local label maps and no glyph prefixes.
function getRecStyleWord(value) {
  const badge = decisionBadgeForValue(value);
  return { text: badge.label, color: badge.colorHex, fill: badge.fillHex };
}

function symbolStyleForWord(symbol) {
  const badge = decisionBadgeForValue(symbol);
  return { label: badge.label, fill: badge.fillHex, color: badge.colorHex };
}

function getSeverityStyleWord(severity) {
  if (severity === "Critical") return { color: "7F1D1D", fill: "FCA5A5" };
  if (severity === "Major") return { color: "991B1B", fill: "FEE2E2" };
  if (severity === "Moderate") return { color: "9A3412", fill: "FFEDD5" };
  if (severity === "Minor") return { color: "1E3A8A", fill: "DBEAFE" };
  if (severity === "Minimal") return { color: "14532D", fill: "DCFCE7" };
  return { color: COLORS.textSecondary, fill: "F1F5F9" };
}

function buildRecommendationKeyTableWord() {
  const chunks = [];
  for (let i = 0; i < DECISION_KEYS.length; i += 5) {
    const chunk = [...DECISION_KEYS.slice(i, i + 5)];
    while (chunk.length < 5) chunk.push(null);
    chunks.push(chunk);
  }

  const mapBadgeRow = (items) =>
    tableRow(
      items.map((item) => {
        if (!item) return createCell(new Paragraph({ text: "" }), 20, { fill: COLORS.bgSubtle });
        const st = symbolStyleForWord(item);
        return createCell(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: st.label, bold: true, size: 15, color: st.color, font: FONT_FAMILY })],
          }),
          20,
          { fill: st.fill }
        );
      })
    );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      tableRow([
        createCell(
          new Paragraph({ children: [new TextRun({ text: "RECOMMENDATION KEY", bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })] }),
          100,
          { columnSpan: 5, fill: COLORS.bgHeader }
        ),
      ], { tableHeader: true }),
      ...chunks.map(mapBadgeRow),
    ],
  });
}

async function buildUnifiedDocumentWithFrontPages({ data, subtitle, runningTitle, bodyChildren }) {
  const [ref1, ref2] = await Promise.all([
    loadAssetBinaryFromApi("report-reference-page-1.jpg"),
    loadAssetBinaryFromApi("report-reference-page-2.jpg"),
  ]);

  const page1Children = [];
  if (ref1) {
    page1Children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new ImageRun({ data: ref1, type: "jpg", transformation: { width: 555, height: 785 } })],
      })
    );
  } else {
    page1Children.push(
      new Paragraph({
        children: [new TextRun({ text: "PHARMACOGENOMIC REPORT", bold: true, size: 32, color: COLORS.purplePrimary, font: FONT_FAMILY })],
        spacing: { before: 800, after: 160 },
      }),
      new Paragraph({
        children: [new TextRun({ text: "Right Drug, Right Dose - Personalized Medicine Clinical Decision Support", size: 20, color: COLORS.textSecondary, font: FONT_FAMILY })],
      })
    );
  }

  const page2Children = [];
  if (ref2) {
    page2Children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new ImageRun({ data: ref2, type: "jpg", transformation: { width: 555, height: 785 } })],
      })
    );
  } else {
    page2Children.push(
      new Paragraph({
        children: [new TextRun({ text: "CLINICAL INTERPRETATION", bold: true, size: 28, color: COLORS.purplePrimary, font: FONT_FAMILY })],
        spacing: { before: 800, after: 160 },
      }),
      new Paragraph({
        children: [new TextRun({ text: "Interpretations support clinician review and must be considered with the patient's clinical context.", size: 20, color: COLORS.textSecondary, font: FONT_FAMILY })],
      })
    );
  }

  const page3Children = [];
  page3Children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(
            new Paragraph({
              children: [
                new TextRun({ text: data.centerName, bold: true, size: 24, color: COLORS.emeraldPrimary, font: FONT_FAMILY }),
                new TextRun({ text: `\n${data.clinicFacility} · Reporting Clinician: ${data.clinicianName}`, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
              ],
            }),
            68,
            { fill: "F0FDF4" }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text:
                    data?.vm?.releaseState?.provisional === false
                      ? "CLINICAL DECISION SUPPORT\nVALIDATED CLINICAL RELEASE"
                      : "CLINICAL DECISION SUPPORT\nPROVISIONAL - NOT FOR CLINICAL USE",
                  bold: true,
                  size: 16,
                  color: data?.vm?.releaseState?.provisional === false ? "14532D" : "92400E",
                  font: FONT_FAMILY,
                }),
              ],
            }),
            32,
            { fill: data?.vm?.releaseState?.provisional === false ? "DCFCE7" : "FFFBEB" }
          ),
        ]),
        tableRow([
          createCell(
            new Paragraph({
              children: [
                new TextRun({ text: "PHARMACOGENOMICS REPORT", bold: true, size: 30, color: COLORS.purplePrimary, font: FONT_FAMILY }),
                new TextRun({ text: `\n${subtitle}`, size: 17, color: COLORS.textSecondary, font: FONT_FAMILY }),
              ],
            }),
            68,
            { borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.purplePrimary } } }
          ),
          createCell(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: `PATIENT: ${data.pName.toUpperCase()}`, bold: true, size: 19, color: COLORS.textDark, font: FONT_FAMILY })],
            }),
            32,
            { fill: COLORS.bgSubtle, borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.purplePrimary } } }
          ),
        ]),
      ],
    })
  );

  page3Children.push(new Paragraph({ text: "", spacing: { after: 100 } }));

  const disclaimerRows = [
    tableRow([
      createCell(
        new Paragraph({ children: [new TextRun({ text: REPORT_DISCLAIMER.title.toUpperCase(), bold: true, size: 21, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }),
        100,
        { fill: "ECFDF5" }
      ),
    ]),
  ];
  REPORT_DISCLAIMER.sections.forEach((sec) => {
    const bodyText = [sec.body, ...(sec.paragraphs || [])].filter(Boolean).join("\n");
    disclaimerRows.push(
      tableRow([
        createCell(
          [
            new Paragraph({ children: [new TextRun({ text: sec.heading.toUpperCase(), bold: true, size: 17, color: COLORS.textDark, font: FONT_FAMILY })], spacing: { after: 30 } }),
            new Paragraph({ children: [new TextRun({ text: bodyText, size: 16, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
          ],
          100,
          { fill: "F0FDF4" }
        ),
      ])
    );
  });

  page3Children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: disclaimerRows }));

  const sharedFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({ text: `${data.centerName} · ${data.provenanceSummary?.attributionFooterText || "CPIC (CC0 1.0) & ClinPGx/DPWG (CC BY-SA 4.0) | Snapshot 2026-12-08 UTC"}   |   Page `, size: 14, color: COLORS.textMuted, font: FONT_FAMILY }),
          new TextRun({ children: [PageNumber.CURRENT], size: 14, color: COLORS.textMuted, font: FONT_FAMILY }),
          new TextRun({ text: " of ", size: 14, color: COLORS.textMuted, font: FONT_FAMILY }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: COLORS.textMuted, font: FONT_FAMILY }),
        ],
      }),
    ],
  });

  const bodyHeader = new Header({
    children: [
      new Paragraph({
        children: [
          new TextRun({ text: `${runningTitle}   |   Patient: ${data.pName}`, size: 15, color: COLORS.textMuted, font: FONT_FAMILY }),
        ],
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.borderLight } },
      }),
    ],
  });

  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 200, bottom: 200, left: 200, right: 200 } } },
        children: page1Children,
      },
      {
        properties: { page: { margin: { top: 200, bottom: 200, left: 200, right: 200 } } },
        children: page2Children,
      },
      {
        properties: { page: { margin: { top: 550, bottom: 550, left: 550, right: 550 } } },
        footers: { default: sharedFooter },
        children: page3Children,
      },
      {
        properties: { page: { margin: { top: 750, bottom: 650, left: 600, right: 600 } } },
        headers: { default: bodyHeader },
        footers: { default: sharedFooter },
        children: bodyChildren,
      },
    ],
  });
}

function buildSummariesAndNoticesWord(vm) {
  const blocks = [];
  const { patient, inputAndAssumptions, clinicianSummary, howToRead, releaseState } = vm;

  if (releaseState?.noApprovedRulesPanel?.visible) {
    const nap = releaseState.noApprovedRulesPanel;
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `${nap.title || "No approved entries in active release"} [${nap.reason_code || "RULES_WITHHELD_DRAFT"}]`, bold: true, size: 17, color: "92400E", font: FONT_FAMILY })] }), 100, { fill: "FEF3C7" })]),
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `${nap.reason_text || getSection102ReasonText(nap.reason_code)} Drafts awaiting review: ${nap.drafts_awaiting_review ?? 0}; untiered drafts: ${nap.drafts_awaiting_tier ?? 0}. ${nap.action || ""}`, size: 15, color: "78350F", font: FONT_FAMILY })] }), 100, { fill: "FFFBEB" })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  if (releaseState?.clinpgxContentEnabled === false) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `[${releaseState.clinpgxReasonCode || "CLINPGX_CONTENT_DISABLED"}] ${releaseState.clinpgxReasonText || getSection102ReasonText("CLINPGX_CONTENT_DISABLED")}`, size: 15, color: "78350F", font: FONT_FAMILY })] }), 100, { fill: "FFFBEB" })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  if (releaseState?.withheldSummary && (releaseState.withheldSummary.total_withheld > 0 || releaseState.withheldSummary.population_not_specified > 0)) {
    const ws = releaseState.withheldSummary;
    const rcEntries = Object.entries(releaseState.reasonCodeCounts || {});
    const rcText = rcEntries.length
      ? ` | Reason codes: ${rcEntries.map(([c, n]) => `${c} (${n})`).join(", ")}`
      : "";
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `RELEASE GOVERNANCE (Release: ${releaseState.releaseCode} | Mode: ${releaseState.ruleMode})`, bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 100, { fill: COLORS.bgHeader })]),
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `Draft awaiting review: ${ws.draft_awaiting_review ?? 0} | Untiered CPIC drafts: ${ws.draft_no_tier ?? 0} | Local incomplete: ${ws.local_incomplete ?? 0} | Population not specified: ${ws.population_not_specified ?? 0}${rcText}`, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { fill: COLORS.bgSubtle })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  if (patient.isPediatric && patient.pediatricNotice) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `PAEDIATRIC PATIENT NOTICE (Age: ${patient.ageDisplay})`, bold: true, size: 17, color: "92400E", font: FONT_FAMILY })] }), 100, { fill: "FEF3C7" })]),
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(patient.pediatricNotice), size: 15, color: "78350F", font: FONT_FAMILY })] }), 100, { fill: "FFFBEB" })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  if (patient.anthropometricWarnings?.length) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "PATIENT INPUT PLAUSIBILITY WARNING", bold: true, size: 17, color: COLORS.alertRed, font: FONT_FAMILY })] }), 100, { fill: "FEE2E2" })]),
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: patient.anthropometricWarnings.join(" "), size: 15, color: COLORS.alertRed, font: FONT_FAMILY })] }), 100, { fill: "FEF2F2" })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  if (inputAndAssumptions.palindromicNotice) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "PALINDROMIC STRAND AMBIGUITY NOTICE", bold: true, size: 17, color: "92400E", font: FONT_FAMILY })] }), 100, { fill: "FEF3C7" })]),
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(inputAndAssumptions.palindromicNotice), size: 15, color: "78350F", font: FONT_FAMILY })] }), 100, { fill: "FFFBEB" })]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  }

  const highlightLines = clinicianSummary.actionableHighlights.length
    ? clinicianSummary.actionableHighlights.map((h) => `• ${h.medicine} (${h.key} | ${h.severity} | Driver: ${h.driverGene}): ${h.reason || ""}`).join("\n")
    : "No actionable medication alerts identified among fully assessed panel genes.";
  const gapLine = clinicianSummary.coverageGapGenes.length
    ? `Coverage / Verification Gaps (${clinicianSummary.coverageGapsCount} genes): ${clinicianSummary.coverageGapGenes.join(", ")}`
    : "No incomplete or orientation-unverified core genes.";

  blocks.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: clinicianSummary.title.toUpperCase(), bold: true, size: 17, color: "FFFFFF", font: FONT_FAMILY })] }), 100, { fill: COLORS.purplePrimary })]),
        tableRow([createCell([
          new Paragraph({ children: [new TextRun({ text: plainWordText(`Actionable Findings (${clinicianSummary.actionableCount}): ${highlightLines}`), size: 15, color: COLORS.textDark, font: FONT_FAMILY })], spacing: { after: 40 } }),
          new Paragraph({ children: [new TextRun({ text: plainWordText(gapLine), size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })], spacing: { after: 40 } }),
          new Paragraph({ children: [new TextRun({ text: plainWordText(`Assumptions: ${inputAndAssumptions.assumptionImpactText}`), size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
        ], 100, { fill: COLORS.bgSubtle })]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 80 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: howToRead.title.toUpperCase(), bold: true, size: 17, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 100, { fill: "EDE9FE" })]),
        tableRow([createCell(howToRead.points.map((pt) => new Paragraph({ children: [new TextRun({ text: `• ${pt}`, size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })], spacing: { after: 30 } })), 100, { fill: "FAF5FF" })]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } })
  );
  return blocks;
}

function buildInputAndAssumptionsWord(vm) {
  const ia = vm.inputAndAssumptions;
  const prov = vm.provenance;
  const kvRows = [
    ["Input File Type", ia.formatPlain],
    ["Variants Processed", `Total Read: ${ia.variantsRead} | Panel Matched: ${ia.variantsMatchedPanel} | Non-Panel: ${ia.nonPanelCount} | No-Call: ${ia.noCallCount} | Incomplete: ${ia.indeterminateCount}`],
    ["Genome Build", ia.dosageBuild === "unspecified" ? "Unspecified by upload" : ia.dosageBuild],
    ["Counted Allele Convention", `${ia.countedAllele} (${ia.dosageConventionAssumed ? "ASSUMED - ALL DERIVED CLINICAL ROWS PROVISIONAL" : "Verified"})`],
    ["Assumption Impact", plainWordText(ia.assumptionImpactText)],
    ["Palindromic Strand Check", ia.palindromicNotice ? plainWordText(ia.palindromicNotice) : "No palindromic strand ambiguity detected."],
    ["Medication Risk Score", vm.mrs.applicable ? `${vm.mrs.riskLevel} (Score ${vm.mrs.score}) — ${vm.mrs.summary}` : `${vm.mrs.riskLevel} — ${vm.mrs.summary}`],
    ["Guideline Snapshot & Attribution", `SHA-256: ${prov.cpicSnapshotSha256 || "n/a"} | Retrieved: ${prov.cpicRetrievedAtUtc || "n/a"} | ${prov.attributionFooterText}`],
  ];
  return [
    sectionHeadingParagraph("Input File, Assumptions & Data Provenance"),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: kvRows.map(([k, v]) =>
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: k, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 30, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: String(v || "—"), size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 70, { fill: COLORS.bgSubtle }),
        ])
      ),
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),
  ];
}

function buildGeneResultsSummaryWord(vm, title = "Gene Results Summary") {
  return [
    sectionHeadingParagraph(title),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "DIPLOTYPE / MARKER", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 16, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "PHENOTYPE / MODIFIER ROLE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 34, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "ACTIVITY SCORE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "COVERAGE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 14, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "STATUS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgHeader }),
        ], { tableHeader: true }),
        ...vm.genes.rows.map((r, i) => {
          const fill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
          const covLabel = r.gene.startsWith("HLA") ? "Not assayed by SNP panel" : r.coverageDisplay;
          const phaseNote = r.phaseStatus === "phase_required" && r.candidatePhenotypes?.length
            ? `Candidates: ${r.candidatePhenotypes.join(" / ")}${r.mostCautiousPhenotype ? ` (Most cautious: ${r.mostCautiousPhenotype})` : ""}`
            : "";
          const phenoText = plainWordText([clinicalFieldLabel(r.phenotype), phaseNote, clinicalFieldLabel(r.plainNote)].filter(Boolean).join(" | "));
          const statusText = r.reviewRequired ? `${r.status} [REVIEW REQUIRED]` : r.status;
          return tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: r.gene, bold: true, size: 15, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 12, { fill }),
            createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(clinicalFieldLabel(r.diplotype)), bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 16, { fill }),
            createCell(new Paragraph({ children: [new TextRun({ text: phenoText, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 34, { fill }),
            createCell(new Paragraph({ children: [new TextRun({ text: r.activityScoreDisplay, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 12, { fill }),
            createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(covLabel), size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 14, { fill }),
            createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(statusText), bold: true, size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill }),
          ]);
        }),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),
  ];
}

function buildWithheldAndCompleteWord(vm) {
  const blocks = [];
  if (vm.catalog.withheldGroups.length) {
    blocks.push(
      sectionHeadingParagraph(`Medicines without a decision (${vm.counts.withheld} of ${vm.counts.catalogTotal} in catalog)`),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "STATUS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 26, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "COUNT", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 10, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "PLAIN-LANGUAGE REASON & SAMPLE MEDICINES", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 64, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...vm.catalog.withheldGroups.map((grp, i) => {
            const examples = Array.isArray(grp.examples) ? grp.examples : [];
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: decisionBadgeForValue(grp.statusKey).label, bold: true, size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 26, { fill: i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle }),
              createCell(new Paragraph({ children: [new TextRun({ text: String(grp.count), bold: true, size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 10, { fill: i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle }),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(`${grp.plainStatus}. Examples: ${examples.join(", ")}${grp.count > examples.length ? ` (+${grp.count - examples.length} more in Appendix)` : ""}`), size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 64, { fill: i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle }),
            ]);
          }),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 100 } })
    );
  }
  if (vm.whatWouldComplete.length) {
    blocks.push(
      sectionHeadingParagraph(`What Would Complete This Report (${vm.whatWouldComplete.length} genes)`),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 15, color: "92400E", font: FONT_FAMILY })] }), 14, { fill: "FEF3C7" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "ISSUE", bold: true, size: 15, color: "92400E", font: FONT_FAMILY })] }), 18, { fill: "FEF3C7" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "MISSING / UNRESOLVED LOCI", bold: true, size: 15, color: "92400E", font: FONT_FAMILY })] }), 26, { fill: "FEF3C7" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "BLOCKED MEDICINES", bold: true, size: 15, color: "92400E", font: FONT_FAMILY })] }), 20, { fill: "FEF3C7" }),
            createCell(new Paragraph({ children: [new TextRun({ text: "ACTION", bold: true, size: 15, color: "92400E", font: FONT_FAMILY })] }), 22, { fill: "FEF3C7" }),
          ], { tableHeader: true }),
          ...vm.whatWouldComplete.map((item, i) => {
            const fill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: item.gene, bold: true, size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 14, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: clinicalFieldLabel(item.status), bold: true, size: 14, color: "92400E", font: FONT_FAMILY })] }), 18, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(item.missingOrUnresolvedPlain), size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 26, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: item.blockedDrugs.join(", ") || "Multi-gene / panel dependency", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 20, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(item.actionNeeded), size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 22, { fill }),
            ]);
          }),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 100 } })
    );
  }
  return blocks;
}

function buildTechnicalAppendixWord(vm) {
  const ta = vm.technicalAppendix;
  const reasonCountStr = Array.isArray(ta.countsByReason)
    ? ta.countsByReason.map((c) => `${c.status}: ${c.count}`).join(" | ")
    : Object.entries(ta.countsByReason || {}).map(([k, v]) => `${k}: ${v}`).join(" | ");
  const blocks = [
    sectionHeadingParagraph("Technical Appendix: Raw Parser Format & Reason Codes"),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "Raw Parser Format Identifier", bold: true, size: 14, font: FONT_FAMILY })] }), 32, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: ta.rawFormatLabel || "Unspecified", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 68, { fill: COLORS.bgSubtle }),
        ]),
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "Counts by Reason", bold: true, size: 14, font: FONT_FAMILY })] }), 32, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: reasonCountStr || "None", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 68, { fill: COLORS.bgSubtle }),
        ]),
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "Raw Validation Messages", bold: true, size: 14, font: FONT_FAMILY })] }), 32, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: (ta.validationErrors || []).join(" | ") || "None", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 68, { fill: COLORS.bgSubtle }),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 80 } }),
  ];
  if (ta.rawGeneCodes?.length) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 14, font: FONT_FAMILY })] }), 14, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "MISSING LOCI", bold: true, size: 14, font: FONT_FAMILY })] }), 28, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "INCOMPLETE LOCI", bold: true, size: 14, font: FONT_FAMILY })] }), 28, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "RAW LOCUS REASON CODES", bold: true, size: 14, font: FONT_FAMILY })] }), 30, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...ta.rawGeneCodes.map((g, i) => {
            const fill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: g.gene, bold: true, size: 13, font: FONT_FAMILY })] }), 14, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: (g.missingLoci || []).join(", ") || "None", size: 13, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 28, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: (g.indeterminateLoci || []).join(", ") || "None", size: 13, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 28, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: Object.entries(g.locusReasons || {}).map(([k, v]) => `${k}=${v}`).join(", ") || "None", size: 13, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 30, { fill }),
            ]);
          }),
        ],
      })
    );
  }
  return blocks;
}

export async function exportReportToWord(analysis, patientInfo, fileName, centerInfo = {}, reportType = "comprehensive", activeChartMeds = []) {
  if (reportType === "standard") {
    return await exportStandardReportToWord(analysis, patientInfo, fileName, centerInfo, activeChartMeds);
  }
  if (reportType === "translational") {
    return await exportTranslationalReportToWord(analysis, patientInfo, fileName, centerInfo, activeChartMeds);
  }
  return await exportComprehensiveReportToWord(analysis, patientInfo, fileName, centerInfo, activeChartMeds);
}

export async function exportStandardReportToWord(analysis, patientInfo, fileName, centerInfo = {}, activeChartMeds = []) {
  const data = deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds);
  const vm = data.vm;
  const specialtyNames = vm.catalog.specialtyNames;
  const children = [];

  children.push(sectionHeadingParagraph("1. Patient & Clinical Information"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          fieldCell("PATIENT NAME", vm.patient.name, 34),
          fieldCell("AGE / GENDER", `${vm.patient.ageDisplay} · ${vm.patient.gender}`, 33),
          fieldCell("HEIGHT / WEIGHT / DOB", `${vm.patient.heightDisplay} · ${vm.patient.weightDisplay} · ${vm.patient.dob}`, 33),
        ]),
        tableRow([
          fieldCell("CORE GENES CALLED", `${vm.genes.genesWithCalls} of ${vm.genes.totalCoreGenes} Core Panel Genes`, 34),
          fieldCell("CATALOG SUMMARY", vm.catalog.countsSummaryLine, 33),
          fieldCell("CURRENT MEDICATIONS", vm.patient.activeRxText, 33),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 80 } }),
    ...buildSummariesAndNoticesWord(vm),
    ...buildInputAndAssumptionsWord(vm),
    ...buildGeneResultsSummaryWord(vm, "2. Gene Results Summary"),
    buildRecommendationKeyTableWord(),
    new Paragraph({ text: "", spacing: { after: 100 } })
  );

  children.push(sectionHeadingParagraph(`3. Specialty-Wise Assessed Pharmacogenomic Guidance (${vm.catalog.countsSummaryLine})`));

  specialtyNames.forEach((specName, idx) => {
    const specRows = vm.catalog.assessedRows.filter((r) => r.specialty === specName);
    const specAlerts = specRows.filter((r) => r.isActionable).length;
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `${idx + 1}. ${specName} (${specRows.length} assessed · ${specAlerts} actionable)`, bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 100, { columnSpan: 5, fill: COLORS.purplePrimary })], { tableHeader: true }),
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "MEDICINE & DRIVER", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "DRUG CLASS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 16, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "SEVERITY", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "KEY & STATUS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL RATIONALE & PROVENANCE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 30, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...(specRows.length ? specRows.map((r, i) => {
            const st = getRecStyleWord(r.recommendation_key);
            const sevText = r.severity;
            const sevSt = getSeverityStyleWord(sevText);
            const rowFill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            const basis = r.isStandard
              ? `${STANDARD_NO_ADJUSTMENT_TEXT}${r.recommendation ? ` | ${r.recommendation}` : ""}`
              : r.displayBasis;
            const pedSafeBasis = plainWordText(sanitizePediatricText(basis, vm.patient.isPediatric));
            const srcLabel = [r.sourceAuthority, r.sourceVersion].filter(Boolean).join(" ");
            return tableRow([
              createCell([
                new Paragraph({ children: [new TextRun({ text: r.medicine, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: `Driver: ${r.driverGene}`, size: 13, color: COLORS.textMuted, font: FONT_FAMILY })] }),
              ], 22, { fill: rowFill }),
              createCell(new Paragraph({ children: [new TextRun({ text: r.drug_class || "—", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 16, { fill: rowFill }),
              createCell(new Paragraph({ children: [new TextRun({ text: sevText, bold: true, size: 15, color: sevSt.color, font: FONT_FAMILY })] }), 12, { fill: sevSt.fill }),
              createCell([
                new Paragraph({ children: [new TextRun({ text: st.text, bold: true, size: 15, color: st.color, font: FONT_FAMILY })] }),
                ...(r.provisional ? [new Paragraph({ children: [new TextRun({ text: "[PROVISIONAL]", bold: true, size: 12, color: "92400E", font: FONT_FAMILY })] })] : []),
              ], 20, { fill: st.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: srcLabel ? `${pedSafeBasis} (${srcLabel})` : pedSafeBasis, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 30, { fill: rowFill }),
            ]);
          }) : [
            tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "No medicines evaluated.", size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { columnSpan: 5 })]),
          ]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 100 } })
    );
  });

  if (vm.catalog.actionableRows.length) {
    children.push(sectionHeadingParagraph(`4. Actionable Highlights & Safe Alternatives (${vm.catalog.actionableRows.length})`));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "MEDICINE (DRIVER)", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "RECOMMENDATION KEY", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "SEVERITY", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 14, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "RATIONALE & VERIFIED ALTERNATIVES", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 42, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...vm.catalog.actionableRows.map((r, i) => {
            const st = getRecStyleWord(r.recommendation_key);
            const sevText = r.severity;
            const sevSt = getSeverityStyleWord(sevText);
            const rowFill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            const altStr = r.safeAlternatives?.length
              ? ` Verified alternatives: ${r.safeAlternatives.map((a) => `${a.medicine} (${a.recommendation_key})`).join(", ")}.`
              : "";
            const basis = plainWordText(sanitizePediatricText(r.displayBasis, vm.patient.isPediatric));
            return tableRow([
              createCell([
                new Paragraph({ children: [new TextRun({ text: r.medicine, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: `Driver: ${r.driverGene}`, size: 13, color: COLORS.textMuted, font: FONT_FAMILY })] }),
              ], 22, { fill: rowFill }),
              createCell(new Paragraph({ children: [new TextRun({ text: r.provisional ? `${st.text} [PROVISIONAL]` : st.text, bold: true, size: 14, color: st.color, font: FONT_FAMILY })] }), 22, { fill: st.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: sevText, bold: true, size: 14, color: sevSt.color, font: FONT_FAMILY })] }), 14, { fill: sevSt.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: `${basis}${altStr}`, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 42, { fill: rowFill }),
            ]);
          }),
        ],
      })
    );
  }

  children.push(...buildWithheldAndCompleteWord(vm));
  children.push(sectionHeadingParagraph("6. Associated Gene List & Panel Scope"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "GENE", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 14, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "FUNCTIONAL ROLE", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "KEY MEDICATIONS", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 24, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL SIGNIFICANCE", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 24, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "GUIDELINE", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 16, { fill: COLORS.bgHeader }),
        ], { tableHeader: true }),
        ...vm.genePanelMetadata.map((item) =>
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: item.gene, bold: true, size: 16, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 14),
            createCell(new Paragraph({ children: [new TextRun({ text: item.role, size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 22),
            createCell(new Paragraph({ children: [new TextRun({ text: item.medications, size: 15, color: COLORS.purpleDark, font: FONT_FAMILY })] }), 24),
            createCell(new Paragraph({ children: [new TextRun({ text: item.significance, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 24),
            createCell(new Paragraph({ children: [new TextRun({ text: item.guidelines, size: 15, color: COLORS.textMuted, font: FONT_FAMILY })] }), 16),
          ])
        ),
      ],
    })
  );
  children.push(...buildTechnicalAppendixWord(vm));

  const doc = await buildUnifiedDocumentWithFrontPages({
    data,
    subtitle: "Standard Pharmacogenomic Report",
    runningTitle: "PHARMACOGENOMICS REPORT · Standard Reference Format",
    bodyChildren: children,
  });
  const blob = await Packer.toBlob(doc);
  const safeName = vm.patient.name.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  saveAs(blob, `Pharmacogenomic_Standard_Report_${safeName}.docx`);
}

export async function exportComprehensiveReportToWord(analysis, patientInfo, fileName, centerInfo = {}, activeChartMeds = []) {
  const data = deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds);
  const vm = data.vm;
  const specialtyNames = vm.catalog.specialtyNames;

  const guidanceMatrixRows = specialtyNames.map((specialty) => {
    const specRows = vm.catalog.assessedRows.filter((r) => r.specialty === specialty);
    const alt = specRows.filter((r) => ["Critical", "Major"].includes(r.severity)).map((r) => r.medicine);
    const caut = specRows.filter((r) => ["Moderate", "Minor"].includes(r.severity)).map((r) => r.medicine);
    const std = specRows.filter((r) => r.isStandard).map((r) => r.medicine);
    const assessed = alt.length + caut.length + std.length;
    const fmt = (arr, empty) => (arr.length ? (arr.length <= 5 ? arr.join(", ") : `${arr.slice(0, 5).join(", ")} (+${arr.length - 5})`) : empty);
    return {
      specialty,
      rank: alt.length > 0 ? 0 : caut.length > 0 ? 1 : 2,
      alternatives: assessed === 0 ? "Incomplete result (see additional testing below)" : fmt(alt, "None flagged"),
      caution: assessed === 0 ? "Incomplete result" : fmt(caut, "None"),
      standard: assessed === 0 ? "Incomplete result" : fmt(std, "None confirmed"),
    };
  })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank);

  const children = [];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL REQUISITION PROFILE & FILE COVERAGE", bold: true, size: 19, color: COLORS.textDark, font: FONT_FAMILY })] }), 100, { columnSpan: 3, fill: COLORS.bgHeader })]),
        tableRow([fieldCell("PATIENT NAME", vm.patient.name, 34), fieldCell("DOB / AGE / SEX", `${vm.patient.dob} · ${vm.patient.ageDisplay} · ${vm.patient.gender}`, 33), fieldCell("ACCESSION ID", vm.patient.accessionId, 33)]),
        tableRow([fieldCell("HEIGHT / WEIGHT", `${vm.patient.heightDisplay} · ${vm.patient.weightDisplay}`, 34), fieldCell("ORDERING CLINICIAN", vm.patient.clinicianName, 33), fieldCell("ACTIVE MEDICATIONS", vm.patient.activeRxText, 33)]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${vm.genes.genesWithCalls}/${vm.genes.totalCoreGenes}\nGENES WITH CALLS`, bold: true, size: 18, color: COLORS.purplePrimary, font: FONT_FAMILY })] }), 25, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${vm.counts.assessed}/${vm.counts.catalogTotal}\nASSESSED IN CATALOG`, bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 25, { fill: COLORS.bgSubtle }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${vm.counts.standard}\nSTANDARD (NO ADJ.)`, bold: true, size: 18, color: "14532D", font: FONT_FAMILY })] }), 25, { fill: "F0FDF4" }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${vm.counts.actionable}\nACTIONABLE ALERTS`, bold: true, size: 18, color: "991B1B", font: FONT_FAMILY })] }), 25, { fill: "FEF2F2" }),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 100 } }),
    ...buildSummariesAndNoticesWord(vm),
    ...buildInputAndAssumptionsWord(vm),
    buildRecommendationKeyTableWord(),
    new Paragraph({ text: "", spacing: { after: 120 } })
  );

  children.push(sectionHeadingParagraph("1. Review of Active / Specified Medications"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "MEDICATION", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "GENE & CALL", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "KEY / STATUS", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL DECISION SUMMARY", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 36, { fill: COLORS.bgHeader }),
        ], { tableHeader: true }),
        ...(vm.patient.activeMedEvaluations.length
          ? vm.patient.activeMedEvaluations.map((m) => {
            const st = getRecStyleWord(m.recommendation);
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: m.drug, bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 20),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(`${m.gene}\n${m.genotype}\n${m.phenotype}`), size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 22),
              createCell(new Paragraph({ children: [new TextRun({ text: st.text, bold: true, size: 15, color: st.color, font: FONT_FAMILY })] }), 22, { fill: st.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(sanitizePediatricText(m.summary, vm.patient.isPediatric)), size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 36),
            ]);
          })
          : [tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `No active medications entered. Medication Risk Score: ${vm.mrs.riskLevel} — ${vm.mrs.summary}`, size: 15, color: COLORS.textMuted, font: FONT_FAMILY })] }), 100, { columnSpan: 4 })])]),
      ],
    })
  );

  children.push(sectionHeadingParagraph("2. Pharmacogenomic Guidance Overview Matrix (Red -> Orange -> Green)"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "SPECIALTY", bold: true, size: 16, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
          createCell(new Paragraph({ children: [new TextRun({ text: `${DECISION_KEYS[0]} / ${DECISION_KEYS[1]}`, bold: true, size: 16, color: "991B1B", font: FONT_FAMILY })] }), 26, { fill: "FEF2F2" }),
          createCell(new Paragraph({ children: [new TextRun({ text: `${DECISION_KEYS[2]} / ${DECISION_KEYS[3]}`, bold: true, size: 16, color: "9A3412", font: FONT_FAMILY })] }), 26, { fill: "FFEDD5" }),
          createCell(new Paragraph({ children: [new TextRun({ text: DECISION_KEYS[4], bold: true, size: 16, color: "14532D", font: FONT_FAMILY })] }), 26, { fill: "DCFCE7" }),
        ], { tableHeader: true }),
        ...(guidanceMatrixRows.length
          ? guidanceMatrixRows.map((gm) =>
              tableRow([
                createCell(new Paragraph({ children: [new TextRun({ text: gm.specialty, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22),
                createCell(new Paragraph({ children: [new TextRun({ text: gm.alternatives, bold: true, size: 15, color: "991B1B", font: FONT_FAMILY })] }), 26, { fill: "FEF2F2" }),
                createCell(new Paragraph({ children: [new TextRun({ text: gm.caution, size: 15, color: "9A3412", font: FONT_FAMILY })] }), 26, { fill: "FFEDD5" }),
                createCell(new Paragraph({ children: [new TextRun({ text: gm.standard, size: 15, color: "14532D", font: FONT_FAMILY })] }), 26, { fill: "DCFCE7" }),
              ])
            )
          : [
              tableRow([
                createCell(new Paragraph({ children: [new TextRun({ text: "No PGx-specific recommendation is available for this medication list.", size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { columnSpan: 4 }),
              ]),
            ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 80 } })
  );

  children.push(sectionHeadingParagraph(`3. Detailed Specialty Prescribing Guidance (${vm.catalog.countsSummaryLine})`));
  specialtyNames.forEach((specialty) => {
    const specRows = vm.catalog.assessedRows.filter((r) => r.specialty === specialty);
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `${specialty} (${specRows.length} assessed medicines)`, bold: true, size: 18, color: "FFFFFF", font: FONT_FAMILY })] }), 100, { columnSpan: 5, fill: COLORS.purplePrimary })], { tableHeader: true }),
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "MEDICINE & DRIVER", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "DRUG CLASS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 16, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "SEVERITY", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 12, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "KEY & STATUS", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 20, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "CLINICAL RATIONALE & PROVENANCE", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 30, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...(specRows.length ? specRows.map((r, i) => {
            const st = getRecStyleWord(r.recommendation_key);
            const sevText = r.severity;
            const sevSt = getSeverityStyleWord(sevText);
            const basis = r.isStandard
              ? `${STANDARD_NO_ADJUSTMENT_TEXT}${r.recommendation ? ` | ${r.recommendation}` : ""}`
              : r.displayBasis;
            const pedSafeBasis = plainWordText(sanitizePediatricText(basis, vm.patient.isPediatric));
            const srcLabel = [r.sourceAuthority, r.sourceVersion].filter(Boolean).join(" ");
            const fill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            return tableRow([
              createCell([
                new Paragraph({ children: [new TextRun({ text: r.medicine, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }),
                new Paragraph({ children: [new TextRun({ text: `Driver: ${r.driverGene}`, size: 13, color: COLORS.textMuted, font: FONT_FAMILY })] }),
              ], 22, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: r.drug_class || "—", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 16, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: sevText, bold: true, size: 15, color: sevSt.color, font: FONT_FAMILY })] }), 12, { fill: sevSt.fill }),
              createCell([
                new Paragraph({ children: [new TextRun({ text: st.text, bold: true, size: 15, color: st.color, font: FONT_FAMILY })] }),
                ...(r.provisional ? [new Paragraph({ children: [new TextRun({ text: "[PROVISIONAL]", bold: true, size: 12, color: "92400E", font: FONT_FAMILY })] })] : []),
              ], 20, { fill: st.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: srcLabel ? `${pedSafeBasis} (${srcLabel})` : pedSafeBasis, size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 30, { fill }),
            ]);
          }) : [
            tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "No medicines evaluated.", size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { columnSpan: 5 })]),
          ]),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  });

  children.push(...buildGeneResultsSummaryWord(vm, "4. Gene Results Table with Coverage & CPIC Activity Scores"));
  children.push(...buildWithheldAndCompleteWord(vm));
  children.push(...buildTechnicalAppendixWord(vm));

  const doc = await buildUnifiedDocumentWithFrontPages({
    data,
    subtitle: "Comprehensive Star-Allele Clinical Dossier",
    runningTitle: "PHARMACOGENOMICS CLINICAL REPORT · Comprehensive Dossier",
    bodyChildren: children,
  });
  const blob = await Packer.toBlob(doc);
  const safeName = vm.patient.name.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  saveAs(blob, `Pharmacogenomic_Comprehensive_Report_${safeName}.docx`);
}

export async function exportTranslationalReportToWord(analysis, patientInfo, fileName, centerInfo = {}, activeChartMeds = []) {
  const model = buildTranslationalReportModel(analysis, patientInfo, centerInfo, activeChartMeds);
  const data = deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds);
  const {
    vm,
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    actionGuideRows,
    specialties,
    references,
  } = model;

  const children = [];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([createCell(new Paragraph({ children: [new TextRun({ text: "PATIENT & CLINICAL INFORMATION", bold: true, size: 18, color: COLORS.textDark, font: FONT_FAMILY })] }), 100, { columnSpan: 3, fill: COLORS.bgHeader })]),
        tableRow([fieldCell("PATIENT NAME", patientMeta.patientName, 34), fieldCell("MRN / SAMPLE ID", patientMeta.mrn, 33), fieldCell("AGE / SEX", `${patientMeta.dob} · ${patientMeta.ageSex}`, 33)]),
        tableRow([fieldCell("HEIGHT / WEIGHT", `${patientMeta.heightDisplay} · ${patientMeta.weightDisplay}`, 34), fieldCell("ORDERING CLINICIAN", vm.patient.clinicianName, 33), fieldCell("ACTIVE MEDICATIONS", patientMeta.activeRxText, 33)]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 80 } }),
    ...buildSummariesAndNoticesWord(vm),
    ...buildInputAndAssumptionsWord(vm)
  );

  children.push(sectionHeadingParagraph(`1. Executive Action Metrics & 5-Tier Decision Distribution (${metrics.countsSummaryLine})`));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${metrics.inefficacyCount}\n${DECISION_KEYS[1]}`, bold: true, size: 16, color: "991B1B", font: FONT_FAMILY })] }), 20, { fill: "FEE2E2" }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${metrics.toxicityCount}\n${DECISION_KEYS[0]}`, bold: true, size: 16, color: "991B1B", font: FONT_FAMILY })] }), 20, { fill: "FEE2E2" }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${metrics.increasedCount}\n${DECISION_KEYS[2]}`, bold: true, size: 16, color: "9A3412", font: FONT_FAMILY })] }), 20, { fill: "FFEDD5" }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${metrics.reducedCount}\n${DECISION_KEYS[3]}`, bold: true, size: 16, color: "9A3412", font: FONT_FAMILY })] }), 20, { fill: "FFEDD5" }),
          createCell(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${metrics.standardCount}\n${DECISION_KEYS[4]}`, bold: true, size: 16, color: "14532D", font: FONT_FAMILY })] }), 20, { fill: "DCFCE7" }),
        ]),
      ],
    }),
    new Paragraph({ text: "", spacing: { after: 60 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell([
            new Paragraph({ children: [new TextRun({ text: mrs.applicable ? `MEDICATION RISK SCORE (MRS™): ${mrs.score} / 100 (${mrs.riskLevel})` : `MEDICATION RISK SCORE (MRS™): ${mrs.riskLevel}`, bold: true, size: 18, color: mrs.applicable && mrs.score >= 60 ? "991B1B" : mrs.applicable && mrs.score >= 25 ? "9A3412" : COLORS.textDark, font: FONT_FAMILY })] }),
            new Paragraph({ children: [new TextRun({ text: mrs.applicable ? mrs.componentsText : mrs.summary, size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }),
          ], 100, { fill: mrs.applicable && mrs.score >= 60 ? "FEF2F2" : mrs.applicable && mrs.score >= 25 ? "FFF7ED" : COLORS.bgSubtle }),
        ]),
      ],
    })
  );

  children.push(sectionHeadingParagraph("2. Priority Clinical Directives & Active Prescription Alerts"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(
            new Paragraph({ children: [new TextRun({ text: activeRxBanner.text, bold: true, size: 17, color: activeRxBanner.hasConflicts ? "991B1B" : COLORS.textDark, font: FONT_FAMILY })] }),
            100,
            { fill: activeRxBanner.hasConflicts ? "FEE2E2" : COLORS.bgSubtle }
          ),
        ]),
      ],
    })
  );

  priorityDirectives.forEach((card) => {
    const badge = symbolStyleForWord(card.symbol);
    const provTag = card.provisional ? " [PROVISIONAL]" : "";
    children.push(
      new Paragraph({ text: "", spacing: { after: 60 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: `${badge.label} · ${card.severity}${provTag} · ${card.drugLabel}`, bold: true, size: 17, color: badge.color, font: FONT_FAMILY })] }), 60, { fill: badge.fill }),
            createCell(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: plainWordText(card.geneCallLabel), bold: true, size: 15, color: COLORS.purplePrimary, font: FONT_FAMILY })] }), 40, { fill: badge.fill }),
          ], { tableHeader: true }),
          tableRow([
            createCell([
              new Paragraph({ children: [new TextRun({ text: plainWordText(card.rationale), size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }),
            ], 56),
            createCell([
              new Paragraph({ children: [new TextRun({ text: "Verified In-Class Alternatives:", bold: true, size: 15, color: COLORS.emeraldPrimary, font: FONT_FAMILY })] }),
              ...(card.alternatives?.length
                ? card.alternatives.map((a) => new Paragraph({ children: [new TextRun({ text: `• ${a}`, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }))
                : [new Paragraph({ children: [new TextRun({ text: "None listed in approved guidance", size: 14, color: COLORS.textMuted, font: FONT_FAMILY })] })]),
            ], 44, { fill: COLORS.bgSubtle }),
          ]),
        ],
      })
    );
  });

  if (phenoconversionAlerts.length) {
    children.push(
      new Paragraph({ text: "", spacing: { after: 60 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([
            createCell([
              new Paragraph({ children: [new TextRun({ text: "CONCOMITANT PHENOCONVERSION ALERTS", bold: true, size: 17, color: "9A3412", font: FONT_FAMILY })] }),
              ...phenoconversionAlerts.map((a) => new Paragraph({ children: [new TextRun({ text: `• ${a.note}`, size: 15, color: "7C2D12", font: FONT_FAMILY })] })),
            ], 100, { fill: "FFF7ED" }),
          ]),
        ],
      })
    );
  }

  children.push(...buildGeneResultsSummaryWord(vm, "3. Patient Molecular Genotype & Phenotype Translation"));

  children.push(sectionHeadingParagraph(`4. Clinical Decision Support Action Guide (${actionGuideRows.length} Assessed Medicines)`));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        tableRow([
          createCell(new Paragraph({ children: [new TextRun({ text: "Medication & Driver", bold: true, size: 15, color: "FFFFFF", font: FONT_FAMILY })] }), 22, { fill: COLORS.purplePrimary }),
          createCell(new Paragraph({ children: [new TextRun({ text: "Genotype Finding & Rationale", bold: true, size: 15, color: "FFFFFF", font: FONT_FAMILY })] }), 36, { fill: COLORS.purplePrimary }),
          createCell(new Paragraph({ children: [new TextRun({ text: "Verified Alternatives", bold: true, size: 15, color: "FFFFFF", font: FONT_FAMILY })] }), 22, { fill: COLORS.purplePrimary }),
          createCell(new Paragraph({ children: [new TextRun({ text: "Key & Severity", bold: true, size: 15, color: "FFFFFF", font: FONT_FAMILY })] }), 20, { fill: COLORS.purplePrimary }),
        ], { tableHeader: true }),
        ...(actionGuideRows.length
          ? actionGuideRows.map((row, idx) => {
              const fill = idx % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
              const sevSt = getSeverityStyleWord(row.severity || "Minimal");
              return tableRow([
                createCell(new Paragraph({ children: [new TextRun({ text: `${row.drug}\n${row.geneStatus}`, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill }),
                createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(`${row.plainTitle}\n${row.plainDesc}`), size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 36, { fill }),
                createCell(new Paragraph({ children: [new TextRun({ text: row.alternativesList?.length ? row.alternativesList.join(", ") : "None listed in approved guidance", size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill }),
                createCell(new Paragraph({ children: [new TextRun({ text: `${row.action}${row.provisional ? " [PROVISIONAL]" : ""}\n${row.severity}`, bold: true, size: 14, color: sevSt.color, font: FONT_FAMILY })] }), 20, { fill: sevSt.fill }),
              ]);
            })
          : [
              tableRow([
                createCell(new Paragraph({ children: [new TextRun({ text: "No assessed PGx recommendations are available.", size: 15, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 100, { columnSpan: 4 }),
              ]),
            ]),
      ],
    })
  );

  children.push(sectionHeadingParagraph(`5. Assessed Catalog Directory (${metrics.countsSummaryLine})`));
  children.push(buildRecommendationKeyTableWord(), new Paragraph({ text: "", spacing: { after: 80 } }));

  specialties.forEach((spec) => {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          tableRow([createCell(new Paragraph({ children: [new TextRun({ text: `${spec.name} (${spec.items.length} Assessed Medications)`, bold: true, size: 17, color: "FFFFFF", font: FONT_FAMILY })] }), 100, { columnSpan: 4, fill: COLORS.purplePrimary })], { tableHeader: true }),
          tableRow([
            createCell(new Paragraph({ children: [new TextRun({ text: "Medication & Driver", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Key, Severity & Class", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 24, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Clinical Basis & Provenance", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 32, { fill: COLORS.bgHeader }),
            createCell(new Paragraph({ children: [new TextRun({ text: "Verified Alternatives", bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill: COLORS.bgHeader }),
          ], { tableHeader: true }),
          ...spec.items.map((item, i) => {
            const sym = symbolStyleForWord(item.symbol);
            const fill = i % 2 === 0 ? "FFFFFF" : COLORS.bgSubtle;
            return tableRow([
              createCell(new Paragraph({ children: [new TextRun({ text: `${item.drug}\n${item.geneLine}`, bold: true, size: 15, color: COLORS.textDark, font: FONT_FAMILY })] }), 22, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: `${sym.label}${item.provisional ? " [PROVISIONAL]" : ""} · ${item.severity}\n${item.drugClass}`, bold: true, size: 14, color: sym.color, font: FONT_FAMILY })] }), 24, { fill: sym.fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: plainWordText(`${item.basis}${item.sourceLabel ? ` (${item.sourceLabel})` : ""}`), size: 14, color: COLORS.textDark, font: FONT_FAMILY })] }), 32, { fill }),
              createCell(new Paragraph({ children: [new TextRun({ text: item.alternativesList?.length ? item.alternativesList.join(", ") : "None listed in approved guidance", size: 14, color: COLORS.textSecondary, font: FONT_FAMILY })] }), 22, { fill }),
            ]);
          }),
        ],
      }),
      new Paragraph({ text: "", spacing: { after: 80 } })
    );
  });

  children.push(...buildWithheldAndCompleteWord(vm));

  children.push(sectionHeadingParagraph("Guideline References"));
  children.push(
    ...references.slice(0, 6).map((r) => new Paragraph({ children: [new TextRun({ text: `${r.id} ${r.citation}`, size: 15, color: COLORS.textMuted, font: FONT_FAMILY })], spacing: { after: 30 } }))
  );

  children.push(...buildTechnicalAppendixWord(vm));

  const doc = await buildUnifiedDocumentWithFrontPages({
    data,
    subtitle: `Translational Pharmacogenomics Consultation Report · ID: ${patientMeta.reportId}`,
    runningTitle: "PRECISION PHARMACOGENOMIC CONSULTATION REPORT · Translational Dossier",
    bodyChildren: children,
  });
  const blob = await Packer.toBlob(doc);
  const safeName = vm.patient.name.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  saveAs(blob, `Pharmacogenomic_Translational_Report_${safeName}.docx`);
}
