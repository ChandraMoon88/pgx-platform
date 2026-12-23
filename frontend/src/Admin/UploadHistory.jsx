import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Upload, Download } from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import "./UserAccessManagement.css";

function exportCsv(rows, filename, columns) {
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [columns.map(([, label]) => escape(label)).join(",")]
    .concat(rows.map((row) => columns.map(([key]) => escape(row[key])).join(",")))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const columns = [
  ["filename", "Filename"], ["file_type", "Type"], ["detected_target", "Target"],
  ["total_rows", "Rows"], ["status", "Status"], ["created_at", "Date"],
];

export default function UploadHistory() {
  const { token } = useAuth();
  const [uploads, setUploads] = useState([]);
  const [dateFilter, setDateFilter] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/upload/history?limit=200", {}, token);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load upload history.");
      setUploads(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);
  const filtered = useMemo(() => uploads.filter((item) => !dateFilter || String(item.created_at || "").slice(0, 10) === dateFilter), [uploads, dateFilter]);
  const statusClass = (status) => status === "committed" ? "standard" : status === "failed" ? "danger" : status === "pending" ? "warning" : "";

  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left"><div className="uam-header-icon-box"><Upload size={28} className="uam-header-icon" /></div><div><div className="uam-header-badge">Data Operations</div><h1 className="uam-title">Upload History</h1><p className="uam-subtitle">Review recent data-import activity.</p></div></div>
        <div className="uam-header-actions">
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter uploads by date" />
          <button className="uam-refresh-btn" onClick={() => exportCsv(filtered, "upload-history.csv", columns)} disabled={!filtered.length}><Download size={15} /> Export CSV</button>
          <button className="uam-refresh-btn" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>
      {error && <div className="uam-toast-error">{error}</div>}
      <div className="uam-user-list-card">
        {loading ? <p>Loading upload history…</p> : (
          <div className="uam-users-scroll-list"><table className="uam-data-table"><thead><tr>{columns.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead><tbody>
            {filtered.map((item) => <tr key={item.id}><td>{item.filename}</td><td>{item.file_type}</td><td>{item.detected_target || "Unclassified"}</td><td>{item.total_rows ?? 0}</td><td><span className={`uam-role-badge ${statusClass(item.status)}`}>{item.status}</span></td><td>{item.created_at ? new Date(item.created_at).toLocaleString() : "—"}</td></tr>)}
          </tbody></table>{!filtered.length && <p>No uploads match the selected date.</p>}</div>
        )}
      </div>
    </section>
  );
}
