import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, History, RefreshCw } from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/Primitives";
import EditorialPageHeader from "../components/ui/EditorialPageHeader";
import "./UserAccessManagement.css";

const columns = [
  ["action", "Action"], ["details", "Details"], ["patient_id", "Patient ID"],
  ["user_identity", "User"], ["timestamp", "Timestamp"],
];

function exportCsv(rows) {
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [columns.map(([, label]) => escape(label)).join(",")]
    .concat(rows.map((row) => columns.map(([key]) => escape(row[key])).join(","))).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = "audit-log.csv"; anchor.click(); URL.revokeObjectURL(url);
}

function actionClass(action = "") {
  const value = action.toLowerCase();
  if (value.includes("delete") || value.includes("remove")) return "danger";
  if (value.includes("update") || value.includes("edit")) return "warning";
  if (value.includes("create") || value.includes("insert") || value.includes("add")) return "standard";
  return "info";
}

export default function AuditLog() {
  const { token } = useAuth();
  const [logs, setLogs] = useState([]);
  const [patientFilter, setPatientFilter] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (patientId) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ limit: "200" });
      if (String(patientId || "").trim()) query.set("patient_id", String(patientId).trim());
      const response = await apiFetch(`/api/cds/audit-logs?${query}`, {}, token);
      if (!response.ok) {
        const errInfo = await parseApiError(response, "Unable to load audit logs.");
        setError(errInfo);
        setLogs([]);
        return;
      }
      const data = await response.json();
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      setError({ rawMessage: err.message || "Failed to load audit logs.", action: "Retry shortly." });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      load(patientFilter);
    }, patientFilter ? 250 : 0);
    return () => clearTimeout(timer);
  }, [patientFilter, load]);

  const filtered = useMemo(() => logs, [logs]);

  return (
    <section className="uam-page-container">
      <EditorialPageHeader
        icon={<History size={24} strokeWidth={1.6} className="uam-header-icon" />}
        kicker="Compliance"
        title="Clinical Audit Trail"
        subtitle="Review clinical workflow events."
        actions={
          <>
            <input value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} placeholder="Filter by Patient ID" aria-label="Filter by patient ID" />
            <button className="uam-refresh-btn" onClick={() => exportCsv(filtered)} disabled={!filtered.length}><Download size={15} strokeWidth={1.6} /> Export CSV</button>
            <button className="uam-refresh-btn" onClick={() => load(patientFilter)} disabled={loading}><RefreshCw size={15} strokeWidth={1.6} /> Refresh</button>
          </>
        }
      />
      {error && <div style={{ marginBottom: "1rem" }}><ErrorState error={error} onRetry={() => load(patientFilter)} /></div>}
      <div className="uam-user-list-card">
        {loading ? (
          <LoadingState label="Loading clinical audit events..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<History size={28} />}
            reasonCode="DATA_NOT_LOADED"
            title="No audit events match the filter"
            description="No audit trail records were returned for the selected filter criteria."
          />
        ) : (
          <div className="uam-users-scroll-list pgx-table-scroll">
            <table className="uam-data-table">
              <thead><tr>{columns.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead>
              <tbody>
                {filtered.map((log) => <tr key={log.id}><td><span className={`uam-role-badge ${actionClass(log.action)}`}>{log.action}</span></td><td>{log.details || "—"}</td><td>{log.patient_id || "—"}</td><td>{log.user_identity || "System"}</td><td>{log.timestamp ? new Date(log.timestamp).toLocaleString() : "—"}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
