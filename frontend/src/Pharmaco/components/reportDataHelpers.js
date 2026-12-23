import { buildUnifiedReportViewModel } from "./reportViewModel";

export function deriveClinicalReportData(
  analysis = {},
  patientInfo = {},
  centerInfo = {},
  activeChartMedsOrDate = [],
  reportNowArg = new Date()
) {
  const activeChartMeds = Array.isArray(activeChartMedsOrDate) ? activeChartMedsOrDate : [];
  const reportNow =
    activeChartMedsOrDate instanceof Date && !Number.isNaN(activeChartMedsOrDate.getTime())
      ? activeChartMedsOrDate
      : reportNowArg instanceof Date && !Number.isNaN(reportNowArg.getTime())
      ? reportNowArg
      : new Date();
  const vm = buildUnifiedReportViewModel(analysis, patientInfo, centerInfo, activeChartMeds, reportNow);
  const { patient, inputAndAssumptions, genes, catalog, counts, provenance } = vm;

  return {
    vm,
    pName: patient.name,
    ageStr: patient.ageDisplay,
    genderStr: patient.gender,
    dobStr: patient.dob,
    heightStr: patient.heightDisplay,
    weightStr: patient.weightDisplay,
    accessionId: patient.accessionId,
    specimenStr: patient.specimen,
    clinicianName: patient.clinicianName,
    hasCustomCenter: patient.hasCustomCenter,
    centerName: patient.centerName,
    centerLogo: patient.centerLogo,
    clinicFacility: patient.clinicFacility,
    indicationStr:
      patientInfo?.clinicalIndication ||
      patientInfo?.indication ||
      "Pharmacogenomic Decision Support Analysis",
    medsStr: patient.activeRxText,
    activeMedList: patient.activeMedList,
    repDate: patient.repDate,
    formatLabel: inputAndAssumptions.formatPlain,
    rawFormatLabel: vm.technicalAppendix.rawFormatLabel,
    genomeBuild: inputAndAssumptions.genomeBuild,
    dosageConventionAssumed: inputAndAssumptions.dosageConventionAssumed,
    dosageCountedAllele: inputAndAssumptions.countedAllele,
    dosageBuild: inputAndAssumptions.dosageBuild,
    parseReport: analysis?.parse_report || provenance.parse_report || {},
    panelSize: analysis?.panel_size ?? 39,
    variantsDetected: inputAndAssumptions.variantsMatchedPanel,
    supplementalVariantsDetected: analysis?.supplemental_variants_detected ?? 0,
    totalFileRows: inputAndAssumptions.variantsRead,
    rowCounts: {
      rowsRead: inputAndAssumptions.variantsRead,
      rowsParsed: inputAndAssumptions.variantsParsed,
      rowsRejected: analysis?.rows_rejected ?? 0,
      duplicateRows: inputAndAssumptions.duplicateRows,
      discordantDuplicateGroups: inputAndAssumptions.discordantDuplicates,
    },
    nonPanelCount: inputAndAssumptions.nonPanelCount,
    noCallCount: inputAndAssumptions.noCallCount,
    indeterminateCount: inputAndAssumptions.indeterminateCount,
    warnings: [
      ...patient.anthropometricWarnings,
      ...(inputAndAssumptions.palindromicNotice ? [inputAndAssumptions.palindromicNotice] : []),
    ],
    validationErrors: vm.technicalAppendix.validationErrors,
    provenance: analysis?.knowledge_provenance || {},
    provenanceSummary: {
      releaseCode: provenance.releaseCode,
      validationStatus: provenance.validationStatus,
      engineVersion: provenance.engineVersion,
      genomeBuild: inputAndAssumptions.genomeBuild,
      dosageBuild: inputAndAssumptions.dosageBuild,
      cpicSnapshotSha256: provenance.cpicSnapshotSha256,
      cpicRetrievedAtUtc: provenance.cpicRetrievedAtUtc,
      cpicApiVersions: provenance.cpicApiVersions,
      attributionFooterText: provenance.attributionFooterText,
      dosageCountedAllele: inputAndAssumptions.countedAllele,
      genotypeFormat: inputAndAssumptions.formatPlain,
      dosageVerified: !inputAndAssumptions.dosageConventionAssumed,
      inputFileSha256: provenance.inputFileSha256,
      lociRead: inputAndAssumptions.variantsRead,
      lociValid: inputAndAssumptions.variantsMatchedPanel,
      countsByReason: vm.technicalAppendix.countsByReason,
      appliedColumnMapping: inputAndAssumptions.appliedColumnMapping,
    },
    fullRows: catalog.rows,
    specialtyCatalog: catalog.specialtyNames.map((name) => ({ name })),
    actionableRows: catalog.actionableRows,
    standardRows: catalog.standardRows,
    unassessedRows: catalog.withheldRows,
    specialtiesAffected: catalog.specialtiesAffected,
    genesTotal: genes.totalCoreGenes,
    genesTested: genes.genesWithCalls,
    genesActionable: genes.actionableAbnormalGenesCount,
    genesCompleteNormal: genes.genesConfirmedNormal,
    phenoAlerts: vm.phenoconversionAlerts,
    activeMedEvaluations: patient.activeMedEvaluations,
    geneScoreRows: genes.rows.map((g) => ({
      ...g,
      score: g.coverageDisplay,
      action: g.plainNote,
    })),
    coreGeneScoreRows: genes.coreRows.map((g) => ({
      ...g,
      score: g.coverageDisplay,
      action: g.plainNote,
    })),
    unassayedTargetRows: genes.unassayedTargets.map((g) => ({
      ...g,
      score: g.coverageDisplay,
      action: g.plainNote,
    })),
    pediatricNotice: patient.pediatricNotice,
    counts,
  };
}
