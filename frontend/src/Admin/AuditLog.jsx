import React, { useEffect, useMemo, useState } from "react";
import { Download, History, RefreshCw } from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async (patientId = patientFilter) => {
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ limit: "200" });
      if (patientId.trim()) query.set("patient_id", patientId.trim());
      const response = await apiFetch(`/api/audit-logs?${query}`, {}, token);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load audit logs.");
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };

  useEffect(() => { load(""); }, [token]);
  useEffect(() => {
    const timer = setTimeout(() => load(patientFilter), 250);
    return () => clearTimeout(timer);
  }, [patientFilter]);
  const filtered = useMemo(() => logs, [logs]);

  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left"><div className="uam-header-icon-box"><History size={28} className="uam-header-icon" /></div><div><div className="uam-header-badge">Compliance</div><h1 className="uam-title">Clinical Audit Trail</h1><p className="uam-subtitle">Review clinical workflow events.</p></div></div>
        <div className="uam-header-actions"><input value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} placeholder="Filter by Patient ID" aria-label="Filter by patient ID" /><button className="uam-refresh-btn" onClick={() => exportCsv(filtered)} disabled={!filtered.length}><Download size={15} /> Export CSV</button><button className="uam-refresh-btn" onClick={() => load()} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>
      </div>
      {error && <div className="uam-toast-error">{error}</div>}
      <div className="uam-user-list-card">{loading ? <p>Loading audit events…</p> : <div className="uam-users-scroll-list"><table className="uam-data-table"><thead><tr>{columns.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead><tbody>
        {filtered.map((log) => <tr key={log.id}><td><span className={`uam-role-badge ${actionClass(log.action)}`}>{log.action}</span></td><td>{log.details || "—"}</td><td>{log.patient_id || "—"}</td><td>{log.user_identity || "System"}</td><td>{log.timestamp ? new Date(log.timestamp).toLocaleString() : "—"}</td></tr>)}
      </tbody></table>{!filtered.length && <p>No audit events match the filter.</p>}</div>}</div>
    </section>
  );
}
