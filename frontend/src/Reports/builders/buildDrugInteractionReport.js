/**
 * Builder B7: Comprehensive Drug Interaction & Phenoconversion Report
 * Screens multi-drug regimens for drug-drug interactions, CYP inhibition/induction, and phenoconversion risks.
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildDrugInteractionReport({
  id = `TCT-DDI-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  patientName = "Aarav Mehta",
  mrn = "PGX-2026-001",
  age = "58 years",
  gender = "Male",
  dob = "1968-04-12",
  indication = "Polypharmacy Regimen Safety Screening",
  clinicianName = "Dr. Harsha Vardhan",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  signoff = null,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.DDI,
    title: "Comprehensive Drug-Drug Interaction & Phenoconversion Report",
    subtitle: "Pharmacokinetic & Pharmacodynamic Interaction Analysis with Cytochrome P450 Phenoconversion Screening",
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
      specimen: "Clinical Medication Chart Review",
      accessionId: "DDI-REV-2026-088",
      collectionDate: new Date(Date.now() - 86400000),
      receivedDate: new Date(),
      resultDate: new Date(),
    },
    clinician: {
      name: clinicianName,
      center: centerName,
      registrationNo: "MCI-482910",
    },
    summaryCards: [
      {
        label: "Interactions Screened",
        value: "4 Medications Interrogated",
        status: "INFO",
        detail: "Atorvastatin, Metoprolol, Aspirin, Clopidogrel",
      },
      {
        label: "Critical Phenoconversion Risk",
        value: "HIGH PHENOCONVERSION RISK",
        status: "RED",
        trafficLight: "RED",
        detail: "Proton Pump Inhibitors (Omeprazole) phenoconvert CYP2C19 *1/*1 to Poor Metabolizer status.",
      },
      {
        label: "Drug-Drug Pair Severity",
        value: "1 Moderate DDI Identified",
        status: "ORANGE",
        trafficLight: "ORANGE",
        detail: "Aspirin + Clopidogrel (Enhanced synergistic bleeding risk).",
      },
    ],
    sections: [
      {
        id: "ddi_pair_table",
        title: "1. Pairwise Drug-Drug Interaction Evaluation",
        subtitle: "Clinical significance, biological mechanism, and management actions.",
        type: "table",
        headers: ["Drug Pair", "Severity Level", "Pharmacological Mechanism", "Clinical Action Pathway"],
        rows: [
          [
            "Aspirin + Clopidogrel",
            "🟠 Moderate / Synergistic",
            "Dual antiplatelet therapy inhibits both cyclooxygenase-1 (COX-1) and P2Y12 platelet receptors.",
            "Appropriate for acute PCI; monitor for overt/occult GI bleeding; consider gastroprotection with pantoprazole (minimal CYP2C19 inhibition).",
          ],
          [
            "Atorvastatin + Metoprolol",
            "🟢 Minor / Negligible",
            "Metabolized via distinct hepatic pathways (CYP3A4 vs CYP2D6).",
            "Standard therapeutic doses approved; routine monitoring.",
          ],
          [
            "Clopidogrel + Omeprazole (Avoid)",
            "🔴 Severe / Contraindicated",
            "Omeprazole is a competitive CYP2C19 inhibitor that blocks clopidogrel active metabolite conversion.",
            "Avoid omeprazole/esomeprazole; prescribe pantoprazole or famotidine if H2-blocker is clinically indicated.",
          ],
        ],
      },
      {
        id: "phenoconversion_table",
        title: "2. Cytochrome P450 Shared Enzyme Competition & Phenoconversion Matrix",
        subtitle: "How concurrent enzyme inhibitors shift baseline genotypic metabolizer phenotypes.",
        type: "table",
        headers: ["Enzyme System", "Substrate Drug", "Competing Inhibitor / Inducer", "Resulting Phenoconversion State"],
        rows: [
          [
            "CYP2C19",
            "Clopidogrel (Prodrug)",
            "Omeprazole, Fluconazole, Fluvoxamine",
            "Phenoconverts to 'Apparent Poor Metabolizer' -> Complete failure of antiplatelet protection.",
          ],
          [
            "CYP2D6",
            "Metoprolol (Substrate)",
            "Fluoxetine, Paroxetine, Bupropion",
            "Phenoconverts to 'Apparent Poor Metabolizer' -> Up to 5-fold elevation in plasma metoprolol and profound bradycardia.",
          ],
          [
            "CYP3A4",
            "Atorvastatin (Substrate)",
            "Clarithromycin, Ketoconazole, Diltiazem",
            "CYP3A4 inhibition increases statin AUC significantly -> Marked elevation in myopathy/rhabdomyolysis risk.",
          ],
        ],
      },
    ],
    evidence: {
      guidelineName: "CPIC & FDA Clinical Drug Interaction Guidance",
      guidelineVersion: "FDA DDI Guidance 2024 / CPIC Phenoconversion Consensus",
      evidenceLevel: "Level A Clinical Documentation",
      algorithmVersion: "PharmaSafe DDI Interaction Engine v4.0",
      kbVersion: "KB-DDI-2026.01.24-SHA256:7f81b9e02c",
      citations: [
        "FDA Guidance for Industry: Clinical Drug Interaction Studies — Cytochrome P450 Enzyme- and Transporter-Mediated Drug Interactions.",
        "Mostafa S, et al. Pharmacogenomic Phenoconversion: A Hidden Challenge in Precision Medicine. Clin Pharmacol Ther. 2021.",
      ],
    },
    methods: {
      technology: "Comprehensive multi-pathway interaction analysis mapping concurrent substrates against in vitro Ki inhibition constants and in vivo AUC fold-change data.",
      limitations: "Interaction scores assume steady-state dosing and intact renal/hepatic clearance.",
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

