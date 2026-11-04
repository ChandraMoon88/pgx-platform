/**
 * Sample Cases and Validation Test Suite (Deliverable 3)
 * Provides 13 valid passing reports and 6 invalid reports demonstrating Rule A8 blocking.
 */
import { REPORT_TYPES, REPORT_STATUS } from "./engine/reportTypes";
import {
  buildDrugToGeneReport,
  buildGeneToDrugReport,
  buildDrugMonographReport,
  buildCdsSummaryReport,
  buildSignoffCertificateReport,
  buildConsultNoteAndWalletCard,
  buildDrugInteractionReport,
  buildAdverseReactionReport,
  buildCaseRegisterReport,
  buildClinicalAuditTrailReport,
  buildDataImportReport,
  buildUsageQualityReport,
  buildKnowledgeBaseChangeReport,
} from "./builders";

/**
 * 13 Valid Sample Reports Passing Rule A8 Validation
 */
export const VALID_SAMPLE_REPORTS = [
  buildDrugToGeneReport({
    id: "SAMPLE-B1-D2G-001",
    patientName: "Aarav Mehta",
    mrn: "MRN-2026-001",
    status: REPORT_STATUS.FINAL,
  }),
  buildGeneToDrugReport({
    id: "SAMPLE-B2-G2D-002",
    patientName: "Suresh K. Patel",
    mrn: "MRN-2026-002",
    status: REPORT_STATUS.FINAL,
  }),
  buildDrugMonographReport({
    id: "SAMPLE-B3-MONO-003",
    status: REPORT_STATUS.FINAL,
  }),
  buildCdsSummaryReport({
    id: "SAMPLE-B4-BED-004",
    patientName: "Aarav Mehta",
    mrn: "MRN-2026-001",
    status: REPORT_STATUS.FINAL,
  }),
  buildSignoffCertificateReport({
    id: "SAMPLE-B5-CERT-005",
    patientName: "Aarav Mehta",
    mrn: "MRN-2026-001",
    status: REPORT_STATUS.FINAL,
  }),
  buildConsultNoteAndWalletCard({
    id: "SAMPLE-B6-WAL-006",
    patientName: "Aarav Mehta",
    mrn: "MRN-2026-001",
    status: REPORT_STATUS.FINAL,
  }),
  buildDrugInteractionReport({
    id: "SAMPLE-B7-DDI-007",
    patientName: "Aarav Mehta",
    mrn: "MRN-2026-001",
    status: REPORT_STATUS.FINAL,
  }),
  buildAdverseReactionReport({
    id: "SAMPLE-B8-ADR-008",
    patientName: "Meera R. Iyer",
    mrn: "MRN-2026-003",
    status: REPORT_STATUS.FINAL,
  }),
  buildCaseRegisterReport({
    id: "SAMPLE-B9-REG-009",
    status: REPORT_STATUS.FINAL,
  }),
  buildClinicalAuditTrailReport({
    id: "SAMPLE-B10-AUD-010",
    status: REPORT_STATUS.FINAL,
  }),
  buildDataImportReport({
    id: "SAMPLE-B11-IMP-011",
    status: REPORT_STATUS.FINAL,
  }),
  buildUsageQualityReport({
    id: "SAMPLE-B12-QAL-012",
    status: REPORT_STATUS.FINAL,
  }),
  buildKnowledgeBaseChangeReport({
    id: "SAMPLE-B13-KBC-013",
    status: REPORT_STATUS.FINAL,
  }),
];

/**
 * 6 Invalid Test Cases Demonstrating Strict Rule A8 Blocking
 */
export const INVALID_TEST_CASES = {
  // A8.1: Missing Patient Full Name
  MISSING_PATIENT_NAME: {
    ...buildDrugToGeneReport({ id: "TEST-A8-1-NONAME" }),
    patient: {
      name: "",
      mrn: "MRN-2026-999",
      age: "50",
    },
    ruleTested: "A8.1: Patient Name Missing",
    expectedBlocker: "Missing required field: Patient Full Name.",
  },

  // A8.2: Missing Medical Record Number (MRN)
  MISSING_MRN: {
    ...buildDrugToGeneReport({ id: "TEST-A8-2-NOMRN" }),
    patient: {
      name: "Rajesh Khanna",
      mrn: "",
      age: "52",
    },
    ruleTested: "A8.2: Medical Record Number (MRN) Missing",
    expectedBlocker: "Missing required field: Medical Record Number (MRN / Patient ID).",
  },

  // A8.3: Ungenotyped Red-Flagged Drug without "Result pending"
  UNGENOTYPED_FLAGGED_DRUG: {
    ...buildDrugToGeneReport({ id: "TEST-A8-3-UNGENOTYPED" }),
    drugs: [
      {
        name: "Clopidogrel 75mg",
        status: "RED",
        isFlagged: true,
        genotype: "", // Empty genotype and no pending flag!
        isPending: false,
      },
    ],
    ruleTested: "A8.3: Flagged Drug Missing Genotype",
    expectedBlocker: 'Flagged medication "Clopidogrel 75mg" requires an identified star-allele genotype or an explicit "Result pending" entry.',
  },

  // A8.4: Placeholder terms in production mode
  SYNTHETIC_PLACEHOLDER_WORDS: {
    ...buildDrugToGeneReport({ id: "TEST-A8-4-PLACEHOLDER" }),
    patient: {
      name: "Sample Patient", // Synthetic placeholder!
      mrn: "MRN-2026-888",
    },
    ruleTested: "A8.4: Placeholder Words in Production",
    expectedBlocker: 'Production Safety Violation: Detected synthetic placeholder term(s) "SAMPLE PATIENT"',
  },

  // A8.5: Missing Evidence Parameters
  MISSING_EVIDENCE_FIELDS: {
    ...buildDrugToGeneReport({ id: "TEST-A8-5-NOEVIDENCE" }),
    evidence: {
      guidelineName: "", // Missing guideline!
      guidelineVersion: "",
    },
    ruleTested: "A8.5: Missing Guideline Evidence Fields",
    expectedBlocker: "Missing scientific evidence parameter: Guideline Name (e.g. CPIC Level A or DPWG).",
  },

  // A8.6: Missing Clinician Medical Registration Number at Sign-Off
  MISSING_LICENSE_AT_SIGNOFF: {
    ...buildDrugToGeneReport({ id: "TEST-A8-6-NOLICENSE" }),
    signoff: {
      reportingClinician: "Dr. Harsha Vardhan",
      reportingLicense: "", // Missing license!
    },
    ruleTested: "A8.6: Missing Medical Council Registration Number at Sign-Off",
    expectedBlocker: "Digital Sign-Off Incomplete: Reporting clinician medical registration/license number is required.",
  },
};

