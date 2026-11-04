/**
 * Builder B6: Consult Note & PGx Patient Wallet Card
 * Generates an EHR progress note format and a printable emergency wallet card.
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildConsultNoteAndWalletCard({
  id = `TCT-WAL-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
  patientName = "Aarav Mehta",
  mrn = "PGX-2026-001",
  age = "58 years",
  gender = "Male",
  dob = "1968-04-12",
  indication = "Post-PCI Pharmacogenomics Consult",
  clinicianName = "Dr. Harsha Vardhan",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  signoff = null,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.CONSULT_WALLET,
    title: "EHR Pharmacogenomic Consult Note & Patient Safety Wallet Card",
    subtitle: "Formal Clinical Consultation Progress Note and Portable Wallet-Sized Genetic Safety Card",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: false,
    patient: {
      name: patientName,
      mrn,
      age,
      gender,
      dob,
      indication,
      specimen: "Peripheral Blood (EDTA)",
      accessionId: "DNA-ACC-WAL-01",
      collectionDate: new Date(Date.now() - 86400000 * 2),
      receivedDate: new Date(Date.now() - 86400000),
      resultDate: new Date(),
    },
    clinician: {
      name: clinicianName,
      center: centerName,
      registrationNo: "MCI-482910",
    },
    summaryCards: [
      {
        label: "Primary Medication Directive",
        value: "AVOID CLOPIDOGREL • PRESCRIBE TICAGRELOR OR PRASUGREL",
        status: "RED",
        trafficLight: "RED",
        detail: "CYP2C19 *1/*2 Intermediate Metabolizer finding.",
      },
      {
        label: "Patient Safety Wallet Card",
        value: "EMERGENCY GENOMIC WARNING CARD INCLUDED",
        status: "INFO",
        detail: "Cut-out wallet card formatted for permanent patient retention.",
      },
    ],
    sections: [
      {
        id: "ehr_consult_note",
        title: "1. Clinical Pharmacogenomics Consultation Note (EHR SOAP Format)",
        subtitle: "Progress note documentation ready for copy/integration into Hospital Electronic Health Records.",
        type: "cards",
        cards: [
          {
            title: "Subjective & Objective Clinical Findings",
            content: `PATIENT: ${patientName} | MRN: ${mrn} | DOB: ${dob}\nREASON FOR CONSULT: Pre-discharge antiplatelet therapy evaluation post-percutaneous coronary intervention (PCI) with drug-eluting stent (DES).\nLABORATORY GENOTYPE DATA: Targeted genotyping indicates CYP2C19 *1/*2 (rs4244285) diplotype, corresponding to an Intermediate Metabolizer phenotype with predicted partial enzymatic loss-of-function (Activity Score: 1.0).`,
            footer: "EHR Section: S / O Documentation",
          },
          {
            title: "Assessment & Prescribing Plan",
            content: `ASSESSMENT: The patient exhibits genetically determined impaired bioactivation of clopidogrel into its active thiol antiplatelet metabolite, conveying an elevated risk of subacute stent thrombosis and ischemic cardiovascular events.\nPLAN: 1. Discontinue clopidogrel immediately. 2. Initiate Prasugrel 10 mg orally once daily (or Ticagrelor 90 mg BID). 3. Atorvastatin 40 mg daily and Aspirin 81 mg daily maintained as standard therapy. 4. Patient issued PGx Emergency Safety Wallet Card.`,
            footer: "EHR Section: A / P Documentation",
          },
        ],
      },
      {
        id: "wallet_card_section",
        title: "2. Printable Pharmacogenomic Patient Safety Wallet Card",
        subtitle: "Cut along dotted line. Fold and keep in wallet for emergency department and outpatient visits.",
        type: "table",
        headers: ["Card Section", "Patient Safety Details", "Clinical Instruction for Treating Physicians"],
        rows: [
          [
            "PATIENT IDENTIFIERS",
            `Name: ${patientName}\nMRN: ${mrn}\nDOB: ${dob}`,
            "Verify identity prior to dispensing high-alert cardiovascular or analgesic medications.",
          ],
          [
            "CRITICAL MEDICATION ALERTS",
            "🔴 AVOID CLOPIDOGREL (Plavix)\nGene: CYP2C19 (*1/*2 - Intermediate)\nAlternative: Prasugrel or Ticagrelor",
            "High risk of antiplatelet treatment failure and arterial thrombosis.",
          ],
          [
            "STANDARD SAFE MEDICATIONS",
            "🟢 STATINS: Normal SLCO1B1 (*1/*1)\n🟢 BETA-BLOCKERS: Normal CYP2D6 (*1/*1)",
            "Standard clinical dosing approved.",
          ],
          [
            "ISSUING CLINICIAN & LAB",
            `${clinicianName} (Reg: MCI-482910)\n${centerName}\nEmergency Contact: +91 (040) 4892-1000`,
            "For full molecular report, scan verification QR code on back of card.",
          ],
        ],
      },
    ],
    evidence: null,
    methods: {
      technology: "TaqMan real-time PCR targeted allelic discrimination. CAP-accredited molecular core.",
      limitations: "Wallet card highlights primary high-risk findings. Complete genotype records must be referenced in electronic health records.",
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

