import React, { useEffect, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import "./UserAccessManagement.css";

export default function AuditLog() {
  const { token } = useAuth();
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/audit-logs?limit=100", {}, token);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load audit logs.");
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [token]);

  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box"><History size={28} className="uam-header-icon" /></div>
          <div><div className="uam-header-badge">Compliance</div><h1 className="uam-title">Clinical Audit Trail</h1><p className="uam-subtitle">Recent events from the existing CDS audit log.</p></div>
        </div>
        <button className="uam-refresh-btn" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <div className="uam-toast-error">{error}</div>}
      <div className="uam-user-list-card">
        {loading ? <p>Loading audit events…</p> : logs.length === 0 ? <p>No audit events recorded.</p> : logs.map((log) => (
          <div className="uam-user-item" key={log.id}>
            <div className="uam-user-item-top"><div className="uam-user-item-info"><strong>{log.action}</strong><div className="uam-user-email">{log.details || "No details provided"}</div></div><span className="uam-role-badge standard">{log.user_identity || "System"}</span></div>
            <div className="uam-user-meta-footer"><span>Patient: {log.patient_id || "—"}</span><span>{log.timestamp ? new Date(log.timestamp).toLocaleString() : "—"}</span></div>
          </div>
        ))}
      </div>
    </section>
  );
}
