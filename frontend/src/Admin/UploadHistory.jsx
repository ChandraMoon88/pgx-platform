import React, { useEffect, useState } from "react";
import { RefreshCw, Upload } from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import "./UserAccessManagement.css";

export default function UploadHistory() {
  const { token } = useAuth();
  const [uploads, setUploads] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/upload/history?limit=100", {}, token);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load upload history.");
      setUploads(Array.isArray(data) ? data : []);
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
          <div className="uam-header-icon-box"><Upload size={28} className="uam-header-icon" /></div>
          <div><div className="uam-header-badge">Data Operations</div><h1 className="uam-title">Upload History</h1><p className="uam-subtitle">Recent file previews and committed imports.</p></div>
        </div>
        <button className="uam-refresh-btn" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <div className="uam-toast-error">{error}</div>}
      <div className="uam-user-list-card">
        {loading ? <p>Loading upload history…</p> : uploads.length === 0 ? <p>No uploads recorded.</p> : (
          <div className="uam-users-scroll-list">
            {uploads.map((item) => (
              <div className="uam-user-item" key={item.id}>
                <div className="uam-user-item-top"><div className="uam-user-item-info"><strong>{item.filename}</strong><div className="uam-user-email">{item.file_type} · {item.detected_target || "Unclassified"}</div></div><span className="uam-role-badge standard">{item.status}</span></div>
                <div className="uam-user-meta-footer"><span>{item.total_rows ?? 0} rows</span><span>{item.created_at ? new Date(item.created_at).toLocaleString() : "—"}</span></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
