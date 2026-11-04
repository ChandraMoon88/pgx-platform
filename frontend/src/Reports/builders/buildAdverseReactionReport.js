/**
 * Builder B8: Adverse Drug Reaction (ADR) Pharmacovigilance Report
 * Standardized pharmacovigilance causality assessment (Naranjo Algorithm) and genomic predisposition audit.
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildAdverseReactionReport({
  id = `TCT-ADR-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  patientName = "Meera R. Iyer",
  mrn = "PGX-2026-042",
  age = "64 years",
  gender = "Female",
  dob = "1962-03-14",
  indication = "Suspected Statin-Induced Myopathy / Severe Rhabdomyolysis Risk",
  clinicianName = "Dr. Harsha Vardhan",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  signoff = null,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.ADR,
    title: "Adverse Drug Reaction (ADR) Pharmacovigilance & Genomic Causality Report",
    subtitle: "Standardized Regulatory ADR Submission Assessment with Naranjo Probability Scoring and PGx Attributability",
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
      specimen: "Clinical Event Review & Whole Blood PGx",
      accessionId: "ADR-EVT-2026-09",
      collectionDate: new Date(Date.now() - 86400000 * 4),
      receivedDate: new Date(Date.now() - 86400000 * 3),
      resultDate: new Date(),
    },
    clinician: {
      name: clinicianName,
      center: centerName,
      registrationNo: "MCI-482910",
    },
    summaryCards: [
      {
        label: "Culpable Suspect Drug",
        value: "Simvastatin 40mg Oral Daily",
        status: "RED",
        trafficLight: "RED",
        detail: "Prescribed for primary hyperlipidemia.",
      },
      {
        label: "Naranjo Adverse Reaction Score",
        value: "Score: 7 / 10 (PROBABLE ADR)",
        status: "ORANGE",
        trafficLight: "ORANGE",
        detail: "Reaction followed drug introduction, improved on dechallenge, and aligned with known pharmacology.",
      },
      {
        label: "Pharmacogenomic Predisposition",
        value: "SLCO1B1 *5/*5 (Homozygous 521CC)",
        status: "RED",
        trafficLight: "RED",
        detail: "Markedly reduced OATP1B1 hepatic uptake; 221% elevation in systemic simvastatin exposure.",
      },
    ],
    sections: [
      {
        id: "adr_event_chronology",
        title: "1. Adverse Reaction Description & Clinical Chronology",
        subtitle: "Documented symptom timeline, laboratory biomarkers, and therapeutic dechallenge.",
        type: "table",
        headers: ["Event Date", "Clinical Event / Laboratory Finding", "Intervention / Clinical Action"],
        rows: [
          ["Day 0", "Simvastatin 40mg daily initiated for LDL 168 mg/dL", "Baseline Creatine Kinase (CK) normal: 85 U/L"],
          ["Day 18", "Onset of severe proximal bilateral thigh pain, muscle weakness, and fatigue", "Patient continued statin awaiting physician appointment"],
          ["Day 24", "Serum CK measured at 2,450 U/L (>10x Upper Limit of Normal)", "Immediate statin cessation (Dechallenge)"],
          ["Day 31", "Serum CK declined to 195 U/L; resolution of proximal weakness", "Positive dechallenge; PGx consultation requested"],
        ],
      },
      {
        id: "naranjo_scoring_matrix",
        title: "2. Naranjo Adverse Drug Reaction Probability Scale Matrix",
        subtitle: "Standardized 10-question validated algorithm to assess ADR causality.",
        type: "table",
        headers: ["Assessment Question", "Recorded Clinical Finding", "Question Score"],
        rows: [
          ["1. Are there previous conclusive reports on this reaction?", "Yes: Statin-associated muscle symptoms are well documented", "+1"],
          ["2. Did adverse event appear after suspect drug was given?", "Yes: Onset at 18 days following initiation", "+2"],
          ["3. Did adverse reaction improve when drug was stopped?", "Yes: CK dropped from 2,450 to 195 U/L following cessation", "+1"],
          ["4. Did reaction reappear when drug was re-administered?", "Not re-challenged (contraindicated due to rhabdomyolysis risk)", "0"],
          ["5. Are there alternative causes that could have caused reaction?", "No: Thyroid normal, no intense exercise, no viral illness", "+2"],
          ["6. Was drug detected in blood/body fluids in toxic concentration?", "Not measured in serum", "0"],
          ["7. Was reaction more severe when dose increased / less severe when decreased?", "Not applicable", "0"],
          ["8. Did patient have similar reaction to same or similar drugs before?", "No: First statin exposure", "0"],
          ["9. Was adverse event confirmed by objective evidence?", "Yes: CK elevation >10x ULN objectively documented", "+1"],
          ["10. Did adverse reaction reoccur when placebo was given?", "No placebo administered", "0"],
        ],
      },
      {
        id: "pharmacovigilance_action",
        title: "3. Regulatory Reporting & Future Medication Safety Directive",
        subtitle: "Directives for National Pharmacovigilance Programme of India (PvPI) and FDA MedWatch submission.",
        type: "cards",
        cards: [
          {
            title: "Future Statin Prescribing Directive",
            content: "Simvastatin is permanently contraindicated in this patient due to homozygous SLCO1B1 *5/*5 genotype and prior toxic CK elevation. If statin therapy is essential: initiate low-dose Pravastatin 10-20 mg or Rosuvastatin 5 mg daily (which have less dependence on OATP1B1 for clearance) or consider non-statin lipid-lowering therapies (Ezetimibe, PCSK9 inhibitors).",
            footer: "CPIC Guideline for Statins and SLCO1B1 (2022 Update)",
          },
        ],
      },
    ],
    evidence: {
      guidelineName: "CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms",
      guidelineVersion: "v2022.1 (Level A Recommendation)",
      evidenceLevel: "Level A (High Prescribing Actionability)",
      algorithmVersion: "PharmaSafe Pharmacovigilance Engine v3.1",
      kbVersion: "KB-ADR-2026.01.24-SHA256:7f81b9e02c",
      citations: [
        "Cooper-DeHoff RM, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for Statin-Associated Musculoskeletal Symptoms. Clin Pharmacol Ther. 2022;111(5):1007-1021.",
        "Naranjo CA, et al. A method for estimating the probability of adverse drug reactions. Clin Pharmacol Ther. 1981;30(2):239-245.",
      ],
    },
    methods: {
      technology: "Targeted allelic discrimination qPCR for SLCO1B1 c.521T>C (rs4149056, *5 allele) and ABCG2 c.421C>A (rs2231142).",
      limitations: "Naranjo probability score provides an estimate of causality; clinical judgment must always guide medical liability determinations.",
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

