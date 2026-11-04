/**
 * Builder B13: Knowledge Base Change & Patient Impact Report (Rule B13 & C3)
 * Tracks guideline/rule updates and identifies existing patient reports requiring re-screening.
 * Has NO patient block and NO sign-off block (Rule B13).
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildKnowledgeBaseChangeReport({
  id = `KBC-REP-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  changeId = "KB-DELTA-2026-01",
  version = "v1.0",
  status = REPORT_STATUS.FINAL,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.KB_CHANGE,
    title: "Knowledge Base Guideline Change & Patient Impact Report",
    subtitle: "Regulatory Version Delta Audit Tracking Rule Modifications and Flagging Historical Patient Cases Requiring Clinical Re-Screening",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: true,
    summaryCards: [
      {
        label: "Knowledge Base Version Delta",
        value: "CPIC v2025.4 -> v2026.1 Release",
        status: "INFO",
        detail: "Approved by Pharmacy & Therapeutics (P&T) Committee",
      },
      {
        label: "Modified Drug-Gene Rules",
        value: "3 Clinical Rules Updated",
        status: "ORANGE",
        trafficLight: "ORANGE",
        detail: "CYP2C19 (Clopidogrel), SLCO1B1 (Statins), DPYD (Fluorouracil)",
      },
      {
        label: "Patients Requiring Re-Screening",
        value: "14 Historical Reports Flagged (Rule C3)",
        status: "RED",
        trafficLight: "RED",
        detail: "Actionable alert dispatched to attending clinicians for review.",
      },
    ],
    sections: [
      {
        id: "guideline_delta_table",
        title: "1. Guideline & Rule Modification Delta Summary",
        subtitle: "Detailed changes in recommendation text, phenotype definitions, or evidence levels.",
        type: "table",
        headers: ["Drug & Gene Pair", "Previous Rule (v2025.4)", "Updated Rule (v2026.1)", "Clinical Rationale & Evidence Source"],
        rows: [
          [
            "Clopidogrel + CYP2C19",
            "Alternative recommended for Poor Metabolizers only (*2/*2, *3/*3). Intermediate metabolizers (*1/*2) were considered 'Moderate Risk'.",
            "Intermediate Metabolizers (*1/*2, *1/*3) now explicitly categorized as RED (AVOID) in ACS/PCI with recommendation for Prasugrel/Ticagrelor.",
            "TAILOR-PCI and POPular Genetics meta-analysis showing elevated ischemic risk in intermediate metabolizers.",
          ],
          [
            "Simvastatin + SLCO1B1",
            "Dose capped at 20mg for *5 heterozygotes; 40mg permitted with monitoring.",
            "Avoid simvastatin entirely for *5/*5 homozygous and recommend alternative statin (Pravastatin/Rosuvastatin) for *1/*5.",
            "CPIC 2022 Statin Guideline Update with expanded musculoskeletal adverse event data.",
          ],
          [
            "Fluorouracil + DPYD",
            "Activity score 1.0 recommended 50% dose reduction.",
            "Activity score 1.0: Reduce dose by 50% AND perform therapeutic drug monitoring (TDM) during first cycle.",
            "Dutch Pharmacogenetics Working Group (DPWG) consensus harmonization.",
          ],
        ],
      },
      {
        id: "affected_patients_table",
        title: "2. Historical Patient Cases Requiring Clinical Re-Screening (Rule C3)",
        subtitle: "Patients with active prescriptions matching modified rules flagged for clinician re-evaluation.",
        type: "table",
        headers: ["Report ID", "Patient Name / MRN", "Medication Prescribed", "Original Finding", "Updated CDS Recommendation", "Re-Screening Status"],
        rows: [
          ["TCT-PGX-2025-881", "Aarav Mehta (PGX-2026-001)", "Clopidogrel 75mg", "CYP2C19 *1/*2 (Moderate Risk)", "🔴 RED – AVOID CLOPIDOGREL (Switch to Ticagrelor)", "⚠ ACTION REQUIRED: Alert sent to Dr. Harsha Vardhan"],
          ["TCT-PGX-2025-912", "Meera R. Iyer (PGX-2026-042)", "Simvastatin 40mg", "SLCO1B1 *5/*5 (Dose Capped)", "🔴 RED – AVOID SIMVASTATIN (Prescribe Rosuvastatin)", "⚠ ACTION REQUIRED: Alert sent to Dr. Sarah Jenkins"],
          ["TCT-PGX-2025-944", "Devendra Sharma (PGX-2025-711)", "Clopidogrel 75mg", "CYP2C19 *1/*3 (Moderate Risk)", "🔴 RED – AVOID CLOPIDOGREL (Switch to Prasugrel)", "⚠ ACTION REQUIRED: Alert sent to Dr. Harsha Vardhan"],
          ["TCT-PGX-2025-980", "Ananya Sen (PGX-2025-802)", "Fluorouracil Infusion", "DPYD *1/*2A (50% Dose)", "🟠 ORANGE – 50% Dose + Mandatory Cycle 1 TDM", "✓ RESOLVED: Clinician acknowledged & updated regimen"],
        ],
      },
    ],
    evidence: {
      guidelineName: "CPIC & DPWG Global Guideline Updates",
      guidelineVersion: "Release v2026.1 (Consensus Update)",
      evidenceLevel: "Level A (Consensus Guideline)",
      algorithmVersion: "PharmaSafe KB Change Auditor v2.0",
      kbVersion: "KB-CPIC-2026.01.24-SHA256:7f81b9e02c",
      citations: [
        "CPIC Implementation Guidelines Harmonization Update 2026.",
        "PharmGKB Clinical Guideline Annotation Releases 2025-2026.",
      ],
    },
    methods: {
      technology: "Automated batch impact analysis comparing rule modification hash triggers against active medication lists in PostgreSQL clinical_reports.",
      limitations: "Re-screening alerts require attending clinician clinical confirmation before prescription modifications are dispensed.",
    },
  };
}

