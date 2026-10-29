import React, { useEffect, useState } from "react";
import { Activity, FileClock, History, ShieldCheck, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";

const cards = [
  { to: "/admin/users", label: "User Access Control", icon: ShieldCheck, text: "Manage roles, account status, quotas, and clinical permissions." },
  { to: "/admin/uploads", label: "Upload History", icon: Upload, text: "Review recent data-import activity and export records." },
  { to: "/admin/audit", label: "Audit Trail", icon: History, text: "Review clinical workflow audit events and patient filters." },
];

const stats = [
  ["total_users", "Total Users"],
  ["active_users", "Active Users"],
  ["quota_saturated_users", "Quota Saturated"],
  ["total_uploads", "Total Uploads"],
];

export default function AdminOverview() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/health", {}, token)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load administration metrics.");
        if (active) setMetrics(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => { active = false; };
  }, [token]);

  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box"><FileClock size={28} className="uam-header-icon" /></div>
          <div>
            <div className="uam-header-badge">Platform Administration</div>
            <h1 className="uam-title">Administration Console</h1>
            <p className="uam-subtitle">Monitor account access, report quotas, imports, and compliance activity.</p>
          </div>
        </div>
      </div>
      {error && <div className="uam-toast-error">{error}</div>}
      <div className="uam-split-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        {stats.map(([key, label]) => (
          <div key={key} className="uam-user-list-card">
            <Activity size={22} color="#059669" />
            <p className="uam-user-email">{label}</p>
            <h2>{metrics?.[key] ?? "—"}</h2>
          </div>
        ))}
      </div>
      <div className="uam-split-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {cards.map(({ to, label, icon: Icon, text }) => (
          <Link key={to} to={to} className="uam-user-list-card" style={{ textDecoration: "none", color: "inherit" }}>
            <Icon size={24} color="#059669" />
            <h3>{label}</h3>
            <p>{text}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
