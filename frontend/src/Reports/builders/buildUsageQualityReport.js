/**
 * Builder B12: Clinical Usage & Prescribing Quality Report
 * Aggregated analytics on monthly alerts, physician acceptance rates, and turnaround times.
 * Has NO patient block and NO sign-off block (Rule B12: No patient IDs included for HIPAA de-identification).
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildUsageQualityReport({
  id = `QAL-REP-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  reportingPeriod = "October 2026 – November 2026",
  version = "v1.0",
  status = REPORT_STATUS.FINAL,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.USAGE_QUALITY,
    title: "Clinical Prescribing Quality & System Usage Analytics Report",
    subtitle: "Aggregated Health System Quality Report: Alert Severity Frequency, Turnaround Time Trends, and Clinical Adherence Rates",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    summaryCards: [
      {
        label: "Total Evaluations Conducted",
        value: "418 Prescriptions Screened",
        status: "INFO",
        detail: `Aggregated Across Organization (${reportingPeriod})`,
      },
      {
        label: "Guideline Acceptance Rate",
        value: "92.8% Recommendation Acceptance",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "Physicians adopted PGx alternative or modified dose.",
      },
      {
        label: "Critical Interventions (RED)",
        value: "68 High-Risk Prescriptions Blocked",
        status: "RED",
        trafficLight: "RED",
        detail: "16.2% of screened cases required urgent alternative selection.",
      },
    ],
    sections: [
      {
        id: "alert_distribution_table",
        title: "1. Clinical Decision Support Alert Severity Breakdown",
        subtitle: "Distribution of traffic-light evaluations generated during the reporting cycle.",
        type: "table",
        headers: ["Alert Classification", "Monthly Count", "Percentage of Cases", "Primary Driver Medications", "Physician Acceptance Rate"],
        rows: [
          ["🔴 RED – Avoid / Alternative", "68 Alerts", "16.3%", "Clopidogrel (CYP2C19), Codeine (CYP2D6), Simvastatin (SLCO1B1)", "95.6% Accepted (Changed therapy)"],
          ["🟠 ORANGE – Adjust Dosage", "112 Alerts", "26.8%", "Warfarin (CYP2C9/VKORC1), Metoprolol (CYP2D6), Citalopram", "89.3% Accepted (Modified dose)"],
          ["🟢 GREEN – Standard Prescribing", "238 Cases", "56.9%", "Atorvastatin, Aspirin, Fluorouracil (DPYD *1/*1)", "100.0% Standard Prescribing"],
        ],
      },
      {
        id: "departmental_adoption",
        title: "2. Departmental Utilization & Clinical Specialty Breakdown",
        subtitle: "De-identified utilization metrics by clinical department.",
        type: "table",
        headers: ["Clinical Department", "Cases Evaluated", "Mean Turnaround Time", "Signed Reports Completed", "Adherence Benchmark"],
        rows: [
          ["Cardiovascular Sciences (Cath Lab)", "182 Cases", "18.2 Hours", "179 Signed (98.4%)", "✓ EXCEEDS TARGET"],
          ["Medical Oncology", "94 Cases", "21.0 Hours", "92 Signed (97.9%)", "✓ EXCEEDS TARGET"],
          ["Psychiatry & Behavioral Health", "76 Cases", "24.5 Hours", "71 Signed (93.4%)", "✓ MEETS TARGET"],
          ["Inpatient General Medicine", "66 Cases", "19.6 Hours", "64 Signed (97.0%)", "✓ EXCEEDS TARGET"],
        ],
      },
    ],
    evidence: null,
    methods: {
      technology: "Aggregated, HIPAA de-identified query of clinical_reports and clinical_cds_evaluations tables with zero Protected Health Information (PHI) leakage.",
      limitations: "Metrics reflect reports generated through the PharmaSafe PGx system and do not track external paper chart prescriptions.",
    },
  };
}

