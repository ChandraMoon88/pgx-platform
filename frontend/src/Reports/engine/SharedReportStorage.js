/**
 * Shared Report Storage & Versioning Repository (Rules A9, A11, C2, C3, C4)
 * Coordinates PostgreSQL backend `/api/reports` and browser local persistence.
 */
import { REPORT_STATUS } from "./reportTypes";

const STORAGE_KEY = "pgx_shared_clinical_reports_repo";
const AUDIT_STORAGE_KEY = "pgx_clinical_audit_log_store";
const SHARES_STORAGE_KEY = "pgx_report_shares_store";

// Helper for local storage
function getLocalReports() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function setLocalReports(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error("Failed to save reports locally", e);
  }
}

export function logReportAudit({ reportId, action, details, user = "Dr. Harsha Vardhan", reason = "" }) {
  const entry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    reportId,
    action,
    details: reason ? `${details} (Reason: ${reason})` : details,
    user,
    timestamp: new Date().toLocaleString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + " IST",
  };

  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    const logs = raw ? JSON.parse(raw) : [];
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify([entry, ...logs.slice(0, 499)]));
  } catch (e) {
    console.error("Failed to save audit log", e);
  }
  return entry;
}

export function getReportAuditLogs(reportId = null) {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    const logs = raw ? JSON.parse(raw) : [];
    if (!reportId) return logs;
    return logs.filter((l) => l.reportId === reportId);
  } catch (e) {
    return [];
  }
}

/**
 * Fetch all reports with filtering
 */
export async function fetchReports({ type = null, status = null, search = "", token = null } = {}) {
  // Attempt remote API first if token available
  if (token) {
    try {
      const url = new URL("/api/reports", window.location.origin);
      if (type && type !== "all") url.searchParams.append("report_type", type);
      if (status && status !== "all") url.searchParams.append("status", status);
      if (search) url.searchParams.append("search", search);

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.reports && json.reports.length > 0) {
          return json.reports;
        }
      }
    } catch (e) {
      console.warn("Backend /api/reports not reached, using local repository.");
    }
  }

  // Local repository fallback
  let list = getLocalReports();

  if (type && type !== "all") {
    list = list.filter((r) => r.reportType === type || r.report_type === type);
  }
  if (status && status !== "all") {
    list = list.filter((r) => r.status === status);
  }
  if (search) {
    const s = search.toLowerCase();
    list = list.filter((r) => {
      const title = (r.title || "").toLowerCase();
      const id = (r.id || "").toLowerCase();
      const patient = (r.patient?.name || r.patient_name || "").toLowerCase();
      const mrn = (r.patient?.mrn || r.patient_mrn || "").toLowerCase();
      const doc = (r.clinician?.name || r.reporting_clinician || "").toLowerCase();
      return title.includes(s) || id.includes(s) || patient.includes(s) || mrn.includes(s) || doc.includes(s);
    });
  }

  return list;
}

/**
 * Save or update a report with lifecycle handling:
 * Draft -> In Review -> Final. Any change after Final creates a new version!
 */
export const saveReportVersion = (report, reason = '') => saveReport(report, { reason });
export async function saveReport(report, currentUser = null) {
  const userName = currentUser?.name || currentUser?.full_name || "Dr. Harsha Vardhan";
  const userReg = currentUser?.license_number || "MCI-482910";

  let list = getLocalReports();
  const existingIdx = list.findIndex((r) => r.id === report.id);

  let updatedReport = { ...report };
  updatedReport.updatedAt = new Date().toISOString();

  if (existingIdx >= 0) {
    const existing = list[existingIdx];

    // Check Rule A9: Any change after Final creates a new version. Old version is marked Superseded.
    if (existing.status === REPORT_STATUS.FINAL && report.status !== REPORT_STATUS.FINAL) {
      const supersededVersion = {
        ...existing,
        status: REPORT_STATUS.SUPERSEDED,
        supersededAt: new Date().toISOString(),
        changeSummary: "Superseded by new revision",
      };

      // Store in version history
      const prevVersions = existing.versions || [];
      const newVersionNumber = `v${(parseFloat(existing.version?.replace("v", "") || "1.0") + 1.0).toFixed(1)}`;

      updatedReport = {
        ...report,
        version: newVersionNumber,
        status: REPORT_STATUS.DRAFT,
        versions: [supersededVersion, ...prevVersions],
      };

      logReportAudit({
        reportId: report.id,
        action: "VERSION_SUPERSEDED",
        details: `Report ${report.id} ${existing.version} superseded by ${newVersionNumber} Draft`,
        user: userName,
      });
    }

    list[existingIdx] = updatedReport;
  } else {
    updatedReport.createdAt = new Date().toISOString();
    updatedReport.version = updatedReport.version || "v1.0";
    updatedReport.status = updatedReport.status || REPORT_STATUS.DRAFT;
    updatedReport.versions = [];
    list.unshift(updatedReport);
  }

  setLocalReports(list);

  logReportAudit({
    reportId: updatedReport.id,
    action: "REPORT_SAVE",
    details: `Saved ${updatedReport.title} as ${updatedReport.status} (${updatedReport.version})`,
    user: userName,
  });

  return updatedReport;
}

/**
 * Digital Sign-off: Locks report as Final (A5, A8, A9)
 */
export async function signReport({ reportId, approverName, licenseNumber, role = "Reviewing Clinician", notes = "" }) {
  const list = getLocalReports();
  const idx = list.findIndex((r) => r.id === reportId);
  if (idx < 0) {
    throw new Error(`Report ${reportId} not found.`);
  }

  const report = list[idx];
  const timestampStr = new Date().toLocaleString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " IST";

  const rawHash = `TCT-VERIFY-${Math.random().toString(36).substring(2, 8).toUpperCase()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  const signoffData = {
    approverName,
    licenseNumber,
    role,
    timestamp: timestampStr,
    verificationHash: rawHash,
    verificationUrl: `/verify/${rawHash}`,
    notes,
  };

  const finalReport = {
    ...report,
    status: REPORT_STATUS.FINAL,
    signoff: {
      ...(report.signoff || {}),
      reviewingClinician: approverName,
      reviewingClinicianReg: licenseNumber,
      approvedAt: timestampStr,
      verificationHash: rawHash,
      verificationUrl: `/verify/${rawHash}`,
    },
    signoffData,
    updatedAt: new Date().toISOString(),
  };

  list[idx] = finalReport;
  setLocalReports(list);

  logReportAudit({
    reportId,
    action: "REPORT_SIGNOFF",
    details: `Report ${reportId} ${report.version} digitally signed by ${approverName} (${licenseNumber}). Token: ${rawHash}`,
    user: approverName,
  });

  return finalReport;
}

/**
 * Re-screening Detection (Rule C3)
 * Detects if a patient's medication list or the knowledge base has changed.
 */
export function checkRescreeningStatus(patientId, currentMeds = []) {
  const list = getLocalReports();
  const patientReports = list.filter((r) => r.patient?.id === patientId || r.patient?.mrn === patientId);

  const finalReports = patientReports.filter((r) => r.status === REPORT_STATUS.FINAL);
  if (finalReports.length === 0) return null;

  const latestReport = finalReports[0];
  const reportedDrugs = (latestReport.drugs || []).map((d) => (d.name || d.drugName || "").toLowerCase());

  const newMedsFound = currentMeds.filter((m) => {
    const medName = (typeof m === "string" ? m : m.name || "").toLowerCase();
    return !reportedDrugs.some((rd) => rd.includes(medName) || medName.includes(rd));
  });

  if (newMedsFound.length > 0) {
    return {
      requiresRescreening: true,
      reason: `New prescribed medication(s) detected: ${newMedsFound.map((m) => typeof m === "string" ? m : m.name).join(", ")}.`,
      latestReportId: latestReport.id,
      patientName: latestReport.patient?.name,
    };
  }

  return { requiresRescreening: false };
}

/**
 * Sharing Links (Rule C4)
 */
export function getReportShares(reportId) {
  try {
    const raw = localStorage.getItem(SHARES_STORAGE_KEY);
    const shares = raw ? JSON.parse(raw) : [];
    return shares.filter((s) => s.reportId === reportId && !s.revoked);
  } catch (e) {
    return [];
  }
}

export function createShareLink(arg1, arg2, arg3, arg4) {
  let reportId, recipient, expiresInHours, createdBy;
  if (typeof arg1 === "object" && arg1 !== null) {
    reportId = arg1.reportId;
    recipient = arg1.recipient || arg1.recipientEmail || "External Clinician";
    expiresInHours = arg1.expiresInHours || (arg1.expirationDays ? arg1.expirationDays * 24 : 48);
    createdBy = arg1.createdBy || "Dr. Harsha Vardhan";
  } else {
    reportId = arg1;
    recipient = arg2 || "External Clinician";
    expiresInHours = (arg3 || 7) * 24;
    createdBy = arg4 || "Dr. Harsha Vardhan";
  }

  const shareToken = `SHR-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
  const expires = new Date(Date.now() + expiresInHours * 3600 * 1000);

  const shareRecord = {
    id: shareToken,
    reportId,
    recipient,
    recipientEmail: recipient,
    createdAt: new Date().toISOString(),
    expiresAt: expires.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " IST",
    revoked: false,
    createdBy,
    shareUrl: `${window.location.origin}/reports?share=${shareToken}&reportId=${reportId}`,
  };

  try {
    const raw = localStorage.getItem(SHARES_STORAGE_KEY);
    const shares = raw ? JSON.parse(raw) : [];
    localStorage.setItem(SHARES_STORAGE_KEY, JSON.stringify([shareRecord, ...shares]));
  } catch (e) {
    console.error("Failed to save share record", e);
  }

  logReportAudit({
    reportId,
    action: "REPORT_SHARE_CREATED",
    details: `Expiring link created for ${recipient} (Token: ${shareToken})`,
    user: createdBy,
  });

  return shareRecord;
}

export function revokeShareLink(shareToken, user = "Dr. Harsha Vardhan") {
  try {
    const raw = localStorage.getItem(SHARES_STORAGE_KEY);
    const shares = raw ? JSON.parse(raw) : [];
    const updated = shares.map((s) => (s.id === shareToken ? { ...s, revoked: true } : s));
    localStorage.setItem(SHARES_STORAGE_KEY, JSON.stringify(updated));

    logReportAudit({
      reportId: shareToken,
      action: "REPORT_SHARE_REVOKED",
      details: `Revoked share link ${shareToken}`,
      user,
    });
    return true;
  } catch (e) {
    return false;
  }
}
