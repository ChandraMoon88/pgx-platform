/**
 * Core Definitions & Enums for the Shared Clinical Report Engine.
 * Supports all 13 report types, status lifecycles, and date/clinician formatting.
 */

export const REPORT_TYPES = {
  DRUG_TO_GENE: "drug_to_gene",
  GENE_TO_DRUG: "gene_to_drug",
  DRUG_MONOGRAPH: "drug_monograph",
  CDS_SUMMARY: "cds_summary",
  SIGNOFF_CERT: "signoff_cert",
  CONSULT_WALLET: "consult_wallet",
  DDI: "ddi",
  ADR: "adr",
  CASE_REGISTER: "case_register",
  AUDIT_TRAIL: "audit_trail",
  DATA_IMPORT: "data_import",
  USAGE_QUALITY: "usage_quality",
  KB_CHANGE: "kb_change",
};

export const REPORT_TYPE_CONFIG = {
  [REPORT_TYPES.DRUG_TO_GENE]: {
    id: REPORT_TYPES.DRUG_TO_GENE,
    title: "Drug-to-Gene Clinical Decision Support Report",
    shortTitle: "Drug-to-Gene CDS",
    category: "patient",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    description: "Multi-drug prescription screening against star-alleles with actionable CPIC prescribing recommendations.",
  },
  [REPORT_TYPES.GENE_TO_DRUG]: {
    id: REPORT_TYPES.GENE_TO_DRUG,
    title: "Gene-to-Drug Star-Allele Profile Report",
    shortTitle: "Gene-to-Drug Profile",
    category: "patient",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    description: "Comprehensive patient panel genotype evaluation across 74 pharmacogenes and 12 specialties.",
  },
  [REPORT_TYPES.DRUG_MONOGRAPH]: {
    id: REPORT_TYPES.DRUG_MONOGRAPH,
    title: "Clinical Pharmacogenomic Drug Monograph",
    shortTitle: "Drug Monograph",
    category: "reference",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: true,
    description: "Authoritative reference monograph on drug pharmacokinetics, target genes, allele functions, and dosing guidance.",
  },
  [REPORT_TYPES.CDS_SUMMARY]: {
    id: REPORT_TYPES.CDS_SUMMARY,
    title: "Point-of-Care Clinical Decision Support Summary",
    shortTitle: "CDS Summary (1-Page)",
    category: "clinical",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    description: "Rapid single-page bedside summary displaying actionable drug alerts and key prescribing guidance.",
  },
  [REPORT_TYPES.SIGNOFF_CERT]: {
    id: REPORT_TYPES.SIGNOFF_CERT,
    title: "Prescriber Sign-Off & Verification Certificate",
    shortTitle: "Sign-Off Certificate",
    category: "clinical",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: false,
    description: "Formal digital certificate recording physician registration, timestamp, verification hash, and seal.",
  },
  [REPORT_TYPES.CONSULT_WALLET]: {
    id: REPORT_TYPES.CONSULT_WALLET,
    title: "EHR Consult Note & PGx Patient Wallet Card",
    shortTitle: "Consult Note & Wallet Card",
    category: "clinical",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: false,
    description: "Clinical EHR progress note and credit-card-sized portable patient genetic safety card with QR verification.",
  },
  [REPORT_TYPES.DDI]: {
    id: REPORT_TYPES.DDI,
    title: "Comprehensive Drug-Drug & Phenoconversion Interaction Report",
    shortTitle: "Drug Interaction Report",
    category: "clinical",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    description: "Systematic drug-drug interaction screening highlighting shared enzyme inhibition and phenoconversion risks.",
  },
  [REPORT_TYPES.ADR]: {
    id: REPORT_TYPES.ADR,
    title: "Adverse Drug Reaction (ADR) Pharmacovigilance Report",
    shortTitle: "ADR Report",
    category: "clinical",
    isPatientSpecific: true,
    hasSignoff: true,
    hasEvidence: true,
    description: "Standardized pharmacovigilance causality assessment (Naranjo score) for regulatory reporting.",
  },
  [REPORT_TYPES.CASE_REGISTER]: {
    id: REPORT_TYPES.CASE_REGISTER,
    title: "Operational Case Register & Lab Worklist Report",
    shortTitle: "Case Register / Worklist",
    category: "operational",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    description: "Laboratory turnaround registry tracking pending genotypes, accession batches, and signed reports.",
  },
  [REPORT_TYPES.AUDIT_TRAIL]: {
    id: REPORT_TYPES.AUDIT_TRAIL,
    title: "Clinical Audit Trail & Provenance Report",
    shortTitle: "Audit Trail Report",
    category: "admin",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    description: "21 CFR Part 11 compliant immutable log of system actions, overrides, views, and exports.",
  },
  [REPORT_TYPES.DATA_IMPORT]: {
    id: REPORT_TYPES.DATA_IMPORT,
    title: "Knowledge Base & Catalog Data Import Report",
    shortTitle: "Data Import Report",
    category: "admin",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    description: "Audit summary of imported catalog rows, deduplication hash stats, and accepted data versions.",
  },
  [REPORT_TYPES.USAGE_QUALITY]: {
    id: REPORT_TYPES.USAGE_QUALITY,
    title: "Clinical Usage & Prescribing Quality Report",
    shortTitle: "Usage & Quality",
    category: "admin",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: false,
    description: "Aggregated monthly analytics on alert severities, sign-off turnaround times, and user activity.",
  },
  [REPORT_TYPES.KB_CHANGE]: {
    id: REPORT_TYPES.KB_CHANGE,
    title: "Knowledge Base Guideline Change & Impact Report",
    shortTitle: "KB Change Report",
    category: "admin",
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: true,
    description: "Version delta report tracking modified drug-gene rules and identifying patient cases requiring re-screening.",
  },
};

export const REPORT_STATUS = {
  DRAFT: "Draft",
  IN_REVIEW: "In Review",
  FINAL: "Final",
  SUPERSEDED: "Superseded",
  REJECTED: "Rejected",
};

export const STATUS_COLORS = {
  [REPORT_STATUS.DRAFT]: { bg: "#FEF3C7", text: "#92400E", border: "#F59E0B", label: "DRAFT" },
  [REPORT_STATUS.IN_REVIEW]: { bg: "#E0F2FE", text: "#0369A1", border: "#38BDF8", label: "IN REVIEW" },
  [REPORT_STATUS.FINAL]: { bg: "#DCFCE7", text: "#166534", border: "#22C55E", label: "FINAL (LOCKED)" },
  [REPORT_STATUS.SUPERSEDED]: { bg: "#F1F5F9", text: "#475569", border: "#94A3B8", label: "SUPERSEDED" },
  [REPORT_STATUS.REJECTED]: { bg: "#FEE2E2", text: "#991B1B", border: "#EF4444", label: "REJECTED" },
};

/**
 * Standardize Clinician Name: Prevents duplicate "Dr. Dr."
 * Strips existing prefixes and adds "Dr. " once cleanly.
 */
export function formatClinicianName(name) {
  if (!name || typeof name !== "string") return "";
  const cleaned = name.replace(/^(dr\.?|doctor)\s+/i, "").trim();
  return cleaned ? `Dr. ${cleaned}` : "";
}

/**
 * Standardize Report Dates to "DD Month YYYY" with optional time and time zone.
 */
export function formatReportDate(input, includeTime = false) {
  if (!input) {
    input = new Date();
  }
  const dateObj = typeof input === "string" ? new Date(input) : input;
  if (isNaN(dateObj.getTime())) {
    return String(input);
  }

  const day = String(dateObj.getDate()).padStart(2, "0");
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const month = monthNames[dateObj.getMonth()];
  const year = dateObj.getFullYear();

  if (!includeTime) {
    return `${day} ${month} ${year}`;
  }

  const hours = String(dateObj.getHours()).padStart(2, "0");
  const minutes = String(dateObj.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hours}:${minutes} IST`;
}

/**
 * Clean Badge Text (Removes Emojis for PDF / Word Export Cleanliness)
 */
export function cleanStatusBadge(text) {
  if (!text) return "";
  return String(text)
    .replace(/[🟢🔴🟠★Ø⚠↓↑]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fallback Organization Branding (Configurable per hospital/lab)
 */
export const DEFAULT_ORG_BRANDING = {
  organization_name: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
  division_name: "Clinical Pharmacogenomics Laboratory • Molecular Diagnostics Division",
  director_name: "Dr. Sarah Jenkins, MD, PhD, FACMG",
  accreditation: "ISO 15189 / CAP Accredited Genomics Core (CAP #729104)",
  address: "Plot 42, Hitech City Main Road, Hyderabad, Telangana 500081, India",
  logo_url: "/tectum-logo.png",
  contact_phone: "+91 (040) 4892-1000",
  contact_email: "pgx-support@tectum.ai",
  disclaimer: "PharmaSafe PGx™ Clinical Decision Support System is validated under CAP/ISO-15189 protocols. Therapeutic prescribing remains the independent responsibility of the attending physician.",
  corporate_signature: "TECTUM TECHNO SPACE PRIVATE LIMITED",
};

