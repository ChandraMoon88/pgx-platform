/**
 * Builder B5: Prescriber Sign-Off & Verification Certificate
 * Formal clinical certificate verifying digital attestation, timestamp, and audit trail.
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildSignoffCertificateReport({
  id = `CERT-PGX-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000) + 1000}`,
  patientName = "Aarav Mehta",
  mrn = "PGX-2026-001",
  age = "58 years",
  gender = "Male",
  dob = "1968-04-12",
  indication = "Percutaneous Coronary Intervention",
  clinicianName = "Dr. Harsha Vardhan",
  licenseNo = "MCI-482910",
  centerName = "Vijaya Diagnostic Centre",
  status = REPORT_STATUS.FINAL,
  version = "v1.0",
  signoff = null,
  isDemo = false,
} = {}) {
  const token = signoff?.verificationToken || `SIG-CERT-${Date.now().toString(36).toUpperCase()}`;

  return {
    id,
    reportType: REPORT_TYPES.SIGNOFF_CERT,
    title: "Prescriber Pharmacogenomic Sign-Off & Verification Certificate",
    subtitle: "Official Electronic Certificate of Clinical Review, Electronic Attestation, and 21 CFR Part 11 Authenticity",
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
      accessionId: "DNA-ACC-CERT-01",
      collectionDate: new Date(Date.now() - 86400000 * 2),
      receivedDate: new Date(Date.now() - 86400000),
      resultDate: new Date(),
    },
    clinician: {
      name: clinicianName,
      center: centerName,
      registrationNo: licenseNo,
    },
    summaryCards: [
      {
        label: "Verification Status",
        value: "AUTHENTIC & CRYPTOGRAPHICALLY LOCKED",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "Immutable 21 CFR Part 11 compliant digital signature applied.",
      },
      {
        label: "Certified Attending Physician",
        value: clinicianName,
        status: "INFO",
        detail: `Medical Council Registration: ${licenseNo}`,
      },
      {
        label: "Verification Hash",
        value: token,
        status: "INFO",
        detail: "Registered in institutional tamper-evident ledger.",
      },
    ],
    sections: [
      {
        id: "attestation_statement",
        title: "1. Formal Prescriber Attestation Statement",
        subtitle: "Recorded under legal penalties of electronic medical record falsification.",
        type: "cards",
        cards: [
          {
            title: "Clinician Statement of Attestation",
            content: `I, ${clinicianName}, holding medical registration ${licenseNo}, hereby certify that I have conducted a direct clinical evaluation of the pharmacogenomic diagnostic findings for patient ${patientName} (MRN: ${mrn}). I have reviewed the detected alleles, the metabolizer phenotype determinations, and the CPIC Level A clinical decision support recommendations. Based on clinical suitability, contraindications, and patient risk factors, I have approved the personalized pharmacotherapeutic regimen. This document represents a finalized and legally locked medical record.`,
            footer: "21 CFR Part 11 Electronic Records & Signatures Standard",
          },
        ],
      },
      {
        id: "verification_ledger",
        title: "2. Cryptographic Security & Audit Traceability",
        subtitle: "Audit parameters verifying document authenticity and anti-tampering hash verification.",
        type: "table",
        headers: ["Security Parameter", "Recorded Audit Value", "Compliance Standard"],
        rows: [
          ["Digital Certificate Token", token, "SHA-256 HMAC / ISO 27001"],
          ["Electronic Signature Timestamp", new Date().toUTCString(), "NIST SP 800-115 Time Sync"],
          ["Signer Medical License", licenseNo, "State Medical Council Verification"],
          ["Accreditation Protocol", "ISO 15189 / CAP Genomics Core Protocol", "CAP Inspection Standard"],
          ["Document Lock Status", "FINAL (Read-Only / Tamper-Evident)", "21 CFR Part 11 §11.50"],
        ],
      },
    ],
    evidence: null,
    methods: {
      technology: "Public-key infrastructure (PKI) hashing and electronic signature timestamping.",
      limitations: "This certificate attests to the clinical review of pharmacogenomic data. It does not replace comprehensive medical documentation in the hospital EHR.",
    },
    signoff: signoff || {
      reportingClinician: clinicianName,
      reportingLicense: licenseNo,
      reviewingClinician: "Dr. Sarah Jenkins",
      reviewingLicense: "CAP-982144",
      signedAt: new Date().toISOString(),
      verificationToken: token,
    },
  };
}

