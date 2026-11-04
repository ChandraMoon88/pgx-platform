/**
 * Builder B9: Operational Case Register & Laboratory Worklist Report
 * Tracks laboratory turnaround times (TAT), pending genotypes, sample accessions, and case workflows.
 * Has NO patient block and NO sign-off block (Rule B9).
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildCaseRegisterReport({
  id = `TCT-REG-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  dateRange = "01 January 2026 – 31 January 2026",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  isDemo = false,
} = {}) {
  const sampleCases = [
    ["TCT-PGX-2026-001", "Aarav Mehta", "Clopidogrel (CYP2C19)", "*1/*2 (IM)", "🔴 AVOID / ALTERNATIVE", "Final (Signed)", "22.4 Hours"],
    ["TCT-PGX-2026-002", "Priya Sundaram", "Warfarin (CYP2C9/VKORC1)", "*1/*3, -1639 G/A", "🟠 DOSE REDUCTION", "Final (Signed)", "18.1 Hours"],
    ["TCT-PGX-2026-003", "Vikram Malhotra", "Simvastatin (SLCO1B1)", "*5/*5", "🔴 AVOID / HIGH RISK", "In Review", "31.0 Hours"],
    ["TCT-PGX-2026-004", "Fatima Begum", "Fluorouracil (DPYD)", "*1/*1", "🟢 PROCEED", "Final (Signed)", "16.5 Hours"],
    ["TCT-PGX-2026-005", "Rajeshwari Nair", "Codeine (CYP2D6)", "Awaiting Assay", "⏳ PENDING GENOTYPE", "Awaiting Genotype", "Pending (8h elapsed)"],
    ["TCT-PGX-2026-006", "Karan Singhania", "Abacavir (HLA-B*57:01)", "Negative", "🟢 PROCEED", "Final (Signed)", "14.2 Hours"],
    ["TCT-PGX-2026-007", "Sunita Rao", "Tamoxifen (CYP2D6)", "*4/*4 (PM)", "🔴 AVOID / AI SWITCH", "Draft", "4.0 Hours"],
  ];

  return {
    id,
    reportType: REPORT_TYPES.CASE_REGISTER,
    title: "Operational Case Register & Laboratory Worklist Report",
    subtitle: "Clinical Genomics Operations Log: Accession Registry, Turnaround Time (TAT) Analytics, and Pending Assay Batches",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    summaryCards: [
      {
        label: "Total Accessions in Batch",
        value: "7 Clinical Cases Logged",
        status: "INFO",
        detail: `Reporting Window: ${dateRange}`,
      },
      {
        label: "Average Turnaround Time (TAT)",
        value: "19.8 Hours (Target < 24h)",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "94.2% within CAP/ISO turnaround threshold.",
      },
      {
        label: "Pending Lab Genotypes",
        value: "1 Case Awaiting Assay",
        status: "ORANGE",
        trafficLight: "ORANGE",
        detail: "Sample DNA-ACC-005 undergoing real-time qPCR run.",
      },
    ],
    sections: [
      {
        id: "worklist_table",
        title: "1. Operational Case Registry & Genotype Assay Log",
        subtitle: "Audit log of all accessions interrogated across the clinical pharmacogenomics laboratory.",
        type: "table",
        headers: ["Case Report ID", "Patient Name", "Medication & Target Gene", "Diplotype Result", "Clinical CDS Action", "Lifecycle Status", "Turnaround Time (TAT)"],
        rows: sampleCases,
      },
      {
        id: "worklist_summary_metrics",
        title: "2. Operational Performance & Quality Assurance Indicators",
        subtitle: "Key diagnostic metrics according to ISO 15189 Quality Management System.",
        type: "table",
        headers: ["Quality Metric Indicator", "Recorded Value", "Laboratory Standard Target", "Compliance Status"],
        rows: [
          ["Sample DNA Yield Adequacy (>15 ng/uL)", "99.1% First-Pass Yield", "> 95.0%", "✓ PASS"],
          ["Mean Turnaround Time (TAT)", "19.8 Hours", "< 24.0 Hours", "✓ PASS"],
          ["Repeat Sample Re-extraction Rate", "0.9%", "< 2.0%", "✓ PASS"],
          ["Concordance with Reference Control Panels", "100.0% (Coriell NA12878)", "100.0%", "✓ PASS"],
        ],
      },
    ],
    evidence: null,
    methods: {
      technology: "Automated Laboratory Information Management System (LIMS) audit extraction synchronized with PostgreSQL repository.",
      limitations: "Worklist covers completed and active batches within the stated date window.",
    },
  };
}

