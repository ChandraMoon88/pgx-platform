import {
  METHODOLOGY_AND_SCOPE,
  PEER_REVIEWED_REFERENCES,
  TERMINOLOGY_GLOSSARY,
} from "../presentation/reportBibliography.js";
import { getRecommendationDetails } from "./reportContent.js";
import { clinicalFieldLabel } from "../presentation/decisionDisplay.js";
import {
  buildUnifiedReportViewModel,
  sanitizePediatricText,
  sanitizeRawCodesForBody,
  STANDARD_NO_ADJUSTMENT_TEXT,
} from "./reportViewModel.js";

export const REPORT_FORMAT_OPTIONS = [
  {
    id: "standard",
    label: "Standard Report",
    shortDesc: "Dual cover pages, demographics, and clinical specialty tables",
    summaryLine: "Standard Report: Baseline Demographics Profile · Gene Results · Specialty Guidance · Actionable Highlights",
  },
  {
    id: "comprehensive",
    label: "Comprehensive Report",
    shortDesc: "Hospital requisition, CPIC scores, visual spectrum gauges",
    summaryLine: "Comprehensive Report: Clinical Requisition · CPIC Activity Scores · Visual Spectrum Gauges · Technical Appendix",
  },
  {
    id: "translational",
    label: "Translational PGx Report",
    shortDesc: "Precision consultation, 5-tier metrics, action plan & catalog directory",
    summaryLine: "Translational PGx Report: Executive 5-Tier Metrics · PK/PD Gene Translation · Clinical Action Plan · Catalog Directory",
  },
];

function toTranslationalSymbol(recommendationKey) {
  const details = getRecommendationDetails(recommendationKey);
  if (details.key === "INEFFICACY") return "INEFFICACY";
  if (details.key === "TOXICITY") return "TOXICITY";
  if (details.key === "INCREASE") return "INCREASE";
  if (details.key === "REDUCE") return "REDUCE";
  if (details.key === "STANDARD") return "STANDARD";
  return details.key || "NOT_ASSESSED";
}

function toGuideCategoryTone(recommendationKey) {
  const upper = String(recommendationKey || "").toUpperCase();
  if (upper.includes("TOXIC") || upper.includes("LACK") || upper.includes("INEFFIC")) return "avoid";
  if (upper.includes("INCREAS")) return "increase";
  if (upper.includes("REDUC")) return "reduce";
  return "standard";
}

function getMechanismLabel(phenotypeSystem) {
  const sys = String(phenotypeSystem || "").toLowerCase();
  if (sys === "modifier") return "Dose-Requirement Modifier";
  if (sys === "hla") return "Immune / HLA Marker";
  if (sys === "transporter") return "PK Drug Transporter";
  return "PK/PD Pharmacogene";
}

export function buildTranslationalReportModel(
  analysis = {},
  patientInfo = {},
  centerInfo = {},
  activeChartMeds = [],
  reportNow = new Date()
) {
  const vm = buildUnifiedReportViewModel(analysis, patientInfo, centerInfo, activeChartMeds, reportNow);
  const { patient, inputAndAssumptions, genes, catalog, counts, mrs } = vm;

  const geneBySymbol = new Map();
  genes.rows.forEach((g) => {
    geneBySymbol.set(String(g.gene || "").toUpperCase(), g);
  });

  const activeConflicts = patient.activeMedEvaluations.filter(
    (m) => m.hasPhenoconversion || m.isActionable
  );

  let activeRxBanner;
  if (activeConflicts.length > 0) {
    activeRxBanner = {
      hasConflicts: true,
      tone: "danger",
      text: `${activeConflicts.length} active prescription pharmacogenomic or phenoconversion conflict(s) detected. Review Immediate Clinical Action Plan below.`,
    };
  } else if (patient.activeMedList.length === 0) {
    activeRxBanner = {
      hasConflicts: false,
      tone: "neutral",
      text: "No current medications were provided. Interpretations apply to the catalog therapies assessed below.",
    };
  } else if (patient.activeMedEvaluations.some((m) => !m.isClinicalKey)) {
    activeRxBanner = {
      hasConflicts: false,
      tone: "caution",
      text: "Clinical review is required for active medication(s) without verified panel clearance.",
    };
  } else {
    activeRxBanner = {
      hasConflicts: false,
      tone: "ok",
      text: "No actionable PGx conflicts detected among entered active medications with complete tested gene coverage.",
    };
  }

  const priorityDirectives = catalog.actionableRows.slice(0, 6).map((row, idx) => {
    const geneLabels = row.genes_involved
      .map((sym) => {
        const gr = geneBySymbol.get(String(sym || "").toUpperCase());
        return gr ? `${gr.gene} ${clinicalFieldLabel(gr.diplotype)} (${clinicalFieldLabel(gr.phenotype)})` : sym;
      })
      .join(" | ");
    const cleanBasis = sanitizeRawCodesForBody(
      sanitizePediatricText(row.displayBasis, patient.isPediatric)
    );
    const srcLabel = [row.sourceAuthority, row.sourceVersion].filter(Boolean).join(" ");
    return {
      priorityNumber: idx + 1,
      drugLabel: row.drug_class ? `${row.medicine} (${row.drug_class})` : row.medicine,
      geneCallLabel: `Driver: ${row.driverGene}${geneLabels ? ` — ${geneLabels}` : ""}`,
      symbol: toTranslationalSymbol(row.recommendation_key),
      recommendationKey: row.recommendation_key,
      severity: row.severity,
      provisional: row.provisional,
      action: cleanBasis,
      rationale: srcLabel ? `Source: ${srcLabel}. ${cleanBasis}` : cleanBasis,
      alternatives: (row.safeAlternatives || []).map(
        (alt) => `${alt.medicine} (${alt.recommendation_key} | Driver: ${alt.driverGene})`
      ),
      transitionStep: `${row.medicine} (${row.recommendation_key} | Severity: ${row.severity} | Driver: ${row.driverGene})${row.provisional ? " [PROVISIONAL]" : ""}: ${cleanBasis}`,
    };
  });

  const molecularGenes = genes.rows.map((g) => ({
    gene: g.gene,
    mechanism: getMechanismLabel(g.phenotypeSystem),
    diplotype: sanitizeRawCodesForBody(g.diplotype),
    phenotype: sanitizeRawCodesForBody(g.phenotype),
    activityScoreDisplay: g.activityScoreDisplay,
    coverageDisplay: g.gene.startsWith("HLA") ? "Not assayed by SNP panel" : sanitizeRawCodesForBody(g.coverageDisplay),
    tier: g.gene.startsWith("HLA") ? "Not assayed by SNP panel" : sanitizeRawCodesForBody(g.coverageDisplay),
    actionLevel: g.actionCategory,
    actionTone: g.actionTone,
    reviewRequired: g.reviewRequired,
    phaseStatus: g.phaseStatus,
    candidatePhenotypes: g.candidatePhenotypes,
    mostCautiousPhenotype: g.mostCautiousPhenotype,
    plainNote: g.plainNote,
  }));

  const actionGuideRows = catalog.assessedRows.map((row) => {
    const cleanBasis = sanitizeRawCodesForBody(
      sanitizePediatricText(
        row.isStandard
          ? `${STANDARD_NO_ADJUSTMENT_TEXT}${row.recommendation ? ` ${row.recommendation}` : ""}`
          : row.displayBasis,
        patient.isPediatric
      )
    );
    const alts = (row.safeAlternatives || []).map((a) => `${a.medicine} (${a.recommendation_key})`);
    return {
      drug: row.medicine,
      use: row.drug_class || "Panel medication",
      geneStatus: `Driver: ${row.driverGene}`,
      tag: row.provisional ? "PROVISIONAL (Assumed Dosage)" : "Verified Assay",
      plainTitle: `${row.driverGene} — ${row.recommendation_key}`,
      plainDesc: cleanBasis,
      action: row.recommendation_key,
      alternativesList: alts,
      severity: row.severity,
      categoryCode: row.recommendation_key,
      categoryTone: toGuideCategoryTone(row.recommendation_key),
      sourceLabel: [row.sourceAuthority, row.sourceVersion].filter(Boolean).join(" · "),
      provisional: row.provisional,
    };
  });

  const specialties = catalog.specialtyNames
    .map((specName) => {
      const items = catalog.assessedRows
        .filter((r) => r.specialty === specName)
        .map((r) => {
          const cleanBasis = sanitizeRawCodesForBody(
            sanitizePediatricText(
              r.isStandard
                ? `${STANDARD_NO_ADJUSTMENT_TEXT}${r.recommendation ? ` ${r.recommendation}` : ""}`
                : r.displayBasis,
              patient.isPediatric
            )
          );
          const alts = (r.safeAlternatives || []).map((a) => `${a.medicine} (${a.recommendation_key})`);
          return {
            drug: r.medicine,
            geneLine: `Driver: ${r.driverGene}`,
            drugClass: r.drug_class || "—",
            symbol: toTranslationalSymbol(r.recommendation_key),
            recommendationKey: r.recommendation_key,
            severity: r.severity,
            provisional: r.provisional,
            basis: cleanBasis,
            alternativesList: alts,
            sourceLabel: [r.sourceAuthority, r.sourceVersion].filter(Boolean).join(" "),
          };
        });
      return {
        id: specName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: specName,
        alertCount: items.filter((it) => it.recommendationKey !== "STANDARD").length,
        items,
      };
    })
    .filter((s) => s.items.length > 0);

  return {
    vm,
    patientMeta: {
      patientName: patient.name,
      mrn: patient.accessionId,
      dob: patient.dob,
      ageDisplay: patient.ageDisplay,
      ageSex: `${patient.ageDisplay} / ${patient.gender}`,
      heightDisplay: patient.heightDisplay,
      weightDisplay: patient.weightDisplay,
      physician: patient.clinicianName,
      specimen: patient.specimen,
      activeRxText: patient.activeRxText,
      activeMeds: patient.activeMedList,
      reportDate: patient.repDate,
      reportId: patient.reportId,
      formatLabel: inputAndAssumptions.formatPlain,
      variantsDetected: inputAndAssumptions.variantsMatchedPanel,
      panelSize: genes.totalCoreGenes,
      totalFileRows: inputAndAssumptions.variantsRead,
      nonPanelVariantsCount: inputAndAssumptions.nonPanelCount,
      noCallCount: inputAndAssumptions.noCallCount,
      indeterminateCount: inputAndAssumptions.indeterminateCount,
      genomeBuild: inputAndAssumptions.genomeBuild,
      dosageBuild: inputAndAssumptions.dosageBuild,
      dosageCountedAllele: inputAndAssumptions.countedAllele,
    },
    warnings: patient.anthropometricWarnings,
    metrics: {
      toxicityCount: counts.toxicity,
      inefficacyCount: counts.lackOfEfficacy,
      reducedCount: counts.reduce,
      increasedCount: counts.increase,
      standardCount: counts.standard,
      withheldCount: counts.withheld,
      totalEvaluated: counts.assessed,
      catalogTotal: counts.catalogTotal,
      countsSummaryLine: catalog.countsSummaryLine,
      actionableAlertsTotal: counts.actionable,
    },
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts: vm.phenoconversionAlerts,
    pediatricNotice: patient.pediatricNotice,
    molecularGenes,
    actionGuideRows,
    specialties,
    withheldGroups: catalog.withheldGroups,
    withheldRows: catalog.withheldRows,
    whatWouldComplete: vm.whatWouldComplete,
    genePanelMetadata: vm.genePanelMetadata,
    methodology: METHODOLOGY_AND_SCOPE,
    references: PEER_REVIEWED_REFERENCES,
    glossary: TERMINOLOGY_GLOSSARY,
  };
}
