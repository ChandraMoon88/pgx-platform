/**
 * Strict Clinical Validation Engine (Rule A8)
 * Enforces pre-generation and pre-signoff rules to prevent clinical errors.
 */

const PLACEHOLDER_TERMS = [
  "ocr fallback",
  "sample patient",
  "illustrative",
  "lorem",
  "tbd",
  "drug a",
  "drug b",
  "drug c",
  "drug d",
];

export function validateReportData(report, isDemoMode = false, isSigning = false) {
  const errors = [];
  const warnings = [];

  if (!report) {
    return {
      isValid: false,
      canSign: false,
      errors: ["Report payload is completely empty."],
      warnings: [],
      isDemoMode,
    };
  }

  const {
    reportType,
    patient,
    drugs = [],
    evidence,
    signoff,
    isPatientSpecific = true,
  } = report;

  // 1. Patient Validation (For patient-specific reports)
  if (isPatientSpecific) {
    if (!patient?.name?.trim()) {
      errors.push("Missing required field: Patient Full Name.");
    }
    if (!patient?.mrn?.trim()) {
      errors.push("Missing required field: Medical Record Number (MRN / Patient ID).");
    }
  }

  // 2. Ungenotyped Flagged Drugs Check
  if (Array.isArray(drugs) && drugs.length > 0) {
    drugs.forEach((d) => {
      const isFlagged = d.isFlagged || d.status === "RED" || d.status === "ORANGE" || (d.assessment && (d.assessment.includes("RED") || d.assessment.includes("🔴") || d.assessment.includes("ORANGE") || d.assessment.includes("🟠")));
      if (isFlagged) {
        const hasGenotype = Boolean(d.genotype?.trim());
        const isResultPending = Boolean(
          d.isPending ||
          d.status === "Pending" ||
          d.assessment?.toLowerCase().includes("pending") ||
          d.genotype?.toLowerCase().includes("pending") ||
          d.notes?.toLowerCase().includes("pending")
        );

        if (!hasGenotype && !isResultPending) {
          errors.push(
            `Flagged medication "${d.name || d.drugName}" requires an identified star-allele genotype or an explicit "Result pending" entry.`
          );
        }
      }
    });
  }

  // 3. Placeholder Words Check (Allowed ONLY in Demo Mode)
  if (!isDemoMode) {
    const serialized = JSON.stringify(report).toLowerCase();
    const foundPlaceholders = [];

    PLACEHOLDER_TERMS.forEach((term) => {
      if (serialized.includes(term)) {
        foundPlaceholders.push(`"${term.toUpperCase()}"`);
      }
    });

    if (foundPlaceholders.length > 0) {
      errors.push(
        `Production Safety Violation: Detected synthetic placeholder term(s) ${foundPlaceholders.join(", ")} in report data. Switch organization to Demo Mode to view illustrative synthetic cases, or replace with genuine clinical patient data.`
      );
    }
  } else {
    warnings.push("Organization is currently in Demonstration Mode: All pages will carry a 'DEMO – NOT A REAL RESULT' watermark.");
  }

  // 4. Evidence Fields Check (Required for clinical CDS reports)
  if (report.hasEvidence || reportType === "drug_to_gene" || reportType === "gene_to_drug" || reportType === "cds_summary") {
    if (!evidence?.guidelineName?.trim()) {
      errors.push("Missing scientific evidence parameter: Guideline Name (e.g. CPIC Level A or DPWG).");
    }
    if (!evidence?.guidelineVersion?.trim()) {
      errors.push("Missing scientific evidence parameter: Guideline Version (e.g. v2026.1).");
    }
    if (!evidence?.evidenceLevel?.trim()) {
      errors.push("Missing scientific evidence parameter: Evidence Level classification (e.g. Level 1A).");
    }
    if (!evidence?.algorithmVersion?.trim()) {
      errors.push("Missing algorithmic traceability parameter: Algorithm Version (e.g. v2.4-CDS).");
    }
  }

  // 5. Sign-off Validation (At signing time)
  if (isSigning) {
    if (!signoff?.reportingClinicianReg?.trim() && !signoff?.licenseNumber?.trim()) {
      errors.push("Sign-off Rejected: Medical Council Registration / License Number is mandatory for digital signature.");
    }
    if (!signoff?.reportingClinician?.trim() && !signoff?.approverName?.trim()) {
      errors.push("Sign-off Rejected: Physician Name is mandatory.");
    }
  }

  const isValid = errors.length === 0;
  const canSign = isValid && (!isSigning || (signoff?.licenseNumber?.trim() || signoff?.reportingClinicianReg?.trim()));

  return {
    isValid,
    canSign,
    errors,
    warnings,
    isDemoMode,
  };
}

