/**
 * Builder B4: CDS Summary Report (1-Page Bedside Summary)
 * Rapid point-of-care reference highlighting actionable alerts, contraindications, and dose instructions.
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildCdsSummaryReport({
  id = `TCT-BED-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  patientName = "Aarav Mehta",
  mrn = "PGX-2026-001",
  age = "58 years",
  gender = "Male",
  dob = "1968-04-12",
  indication = "Bedside Cardiac Medication Review",
  specimen = "Peripheral Whole Blood",
  accessionId = "DNA-BED-01",
  collectionDate = new Date(Date.now() - 86400000),
  receivedDate = new Date(),
  resultDate = new Date(),
  clinicianName = "Dr. Harsha Vardhan",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  signoff = null,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.CDS_SUMMARY,
    title: "Point-of-Care Pharmacogenomic Clinical Decision Support Summary",
    subtitle: "Rapid 1-Page Bedside Medication Safety & Precision Prescribing Alert Sheet",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    patient: {
      name: patientName,
      mrn,
      age,
      gender,
      dob,
      indication,
      specimen,
      accessionId,
      collectionDate,
      receivedDate,
      resultDate,
    },
    clinician: {
      name: clinicianName,
      center: centerName,
      registrationNo: "MCI-482910",
    },
    summaryCards: [
      {
        label: "CRITICAL ALERT (RED)",
        value: "AVOID CLOPIDOGREL (CYP2C19 *1/*2)",
        status: "RED",
        trafficLight: "RED",
        detail: "Significantly reduced active metabolite generation. High thrombosis risk.",
      },
      {
        label: "RECOMMENDED ALTERNATIVE",
        value: "PRASUGREL 10mg OR TICAGRELOR 90mg BID",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "Non-CYP2C19 dependent antiplatelet pathways.",
      },
      {
        label: "CO-PRESCRIBED DRUGS SAFE",
        value: "Atorvastatin & Metoprolol Approved",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "Standard prescribing doses appropriate.",
      },
    ],
    sections: [
      {
        id: "bedside_action_table",
        title: "1. Bedside Prescribing Directives & Urgent Medication Adjustments",
        subtitle: "Immediate clinical actions required for current active prescription regimen.",
        type: "table",
        headers: ["Drug Name", "Gene & Genotype", "Metabolizer Phenotype", "Action Required", "Alternative Therapy / Titration"],
        rows: [
          [
            "Clopidogrel 75mg",
            "CYP2C19 (*1/*2)",
            "Intermediate Metabolizer",
            "STOP / DO NOT DISPENSE",
            "Switch to Prasugrel 10mg once daily or Ticagrelor 90mg twice daily.",
          ],
          [
            "Atorvastatin 40mg",
            "SLCO1B1 (*1/*1)",
            "Normal Transporter",
            "PROCEED AS ORDERED",
            "Standard clinical dosing approved. Routine lipid monitoring.",
          ],
          [
            "Metoprolol 50mg",
            "CYP2D6 (*1/*1)",
            "Normal Metabolizer",
            "PROCEED AS ORDERED",
            "Standard titration per blood pressure and heart rate response.",
          ],
          [
            "Aspirin 81mg",
            "N/A",
            "No Known Variant",
            "PROCEED AS ORDERED",
            "Standard low-dose cardio-protective antiplatelet therapy.",
          ],
        ],
      },
      {
        id: "bedside_advisory",
        title: "2. Clinician Precautionary Advisory",
        subtitle: "Key monitoring parameters and transition protocols.",
        type: "cards",
        cards: [
          {
            title: "Transition to Prasugrel or Ticagrelor",
            content: "When switching from clopidogrel to prasugrel, administer a loading dose of 60 mg orally regardless of time since last clopidogrel dose, followed by 10 mg daily. For ticagrelor, administer 180 mg loading dose followed by 90 mg BID. Re-evaluate bleeding risk scores before discharge.",
            footer: "American College of Cardiology (ACC) / AHA Guidelines",
          },
        ],
      },
    ],
    evidence: {
      guidelineName: "CPIC & ACC/AHA Precision Cardiovascular Guidelines",
      guidelineVersion: "v2026.1",
      evidenceLevel: "Level A",
      algorithmVersion: "PharmaSafe Bedside CDS Engine v3.4.1",
      kbVersion: "KB-CPIC-2026.01.24-SHA256:7f81b9e02c",
      citations: [
        "ACC/AHA Key Points on Pharmacogenomic Testing in Antiplatelet Therapy (2022).",
        "CPIC Guideline for CYP2C19 Genotype and Clopidogrel Therapy. Clin Pharmacol Ther. 2022.",
      ],
    },
    methods: {
      technology: "Targeted point-of-care rapid genotyping panel validated against reference sequencing.",
      limitations: "Summary report intended for rapid bedside reference. Consult complete multi-page CDS report for complete molecular assay methodology.",
    },
    signoff: signoff || {
      reportingClinician: clinicianName,
      reportingLicense: "MCI-482910",
      reviewingClinician: "Dr. Sarah Jenkins",
      reviewingLicense: "CAP-982144",
      signedAt: new Date().toISOString(),
      verificationToken: `SIG-${id}`,
    },
  };
}

