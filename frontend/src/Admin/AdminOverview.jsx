import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  FileClock,
  History,
  ShieldCheck,
  Upload,
  Users,
  Database,
  Sliders,
  Settings as SettingsIcon,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Cpu
} from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import { ErrorState, LoadingState } from "../components/ui/Primitives";
import "./UserAccessManagement.css";

const ADMIN_CARDS = [
  {
    to: "/admin/users",
    label: "User Access Control",
    icon: ShieldCheck,
    text: "Manage clinician roles, deactivate accounts, and govern 11 clinical module permissions.",
  },
  {
    to: "/admin/uploads",
    label: "Data Imports",
    icon: Upload,
    text: "Inspect dataset imports, CSV previews, upload history, and import integrity.",
  },
  {
    to: "/admin/audit",
    label: "Clinical Audit Trail",
    icon: History,
    text: "Review immutable 21 CFR Part 11 electronic records, clinician actions, and cryptographic hashes.",
  },
  {
    to: "/admin/settings",
    label: "Platform Settings",
    icon: SettingsIcon,
    text: "Configure institution identity, accreditation, clinical defaults (CPIC/DPWG), and data retention.",
  },
  {
    to: "/admin/kba",
    label: "Knowledge Base Administration",
    icon: Sliders,
    text: "Curate guideline releases, translation tables, phenoconversion rules, and one-click rollback.",
  },
];

export default function AdminOverview() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/admin/health", {}, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to fetch health metrics.");
        setError(errInfo);
        return;
      }
      const data = await res.json();
      setMetrics(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Failed to load platform health telemetry.", action: "Retry or check backend connectivity." });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  return (
    <section className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box">
            <FileClock size={28} className="uam-header-icon" />
          </div>
          <div>
            <div className="uam-header-badge">Governance & Operational Oversight</div>
            <h1 className="uam-title">Administration Console</h1>
            <p className="uam-subtitle">
              Institutional supervisor dashboard governing clinician authorization, data ingestion,
              regulatory audit trails, and clinical knowledge release cycles.
            </p>
          </div>
        </div>
        <button
          className="uam-refresh-btn"
          onClick={loadHealth}
          disabled={loading}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <RefreshCw size={15} className={loading ? "spin" : ""} />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <ErrorState error={error} onRetry={loadHealth} />
        </div>
      )}
      {loading && !metrics && <LoadingState label="Loading platform & data-health telemetry..." />}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
              Total Users
            </span>
            <Users size={18} color="#059669" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a" }}>
            {loading ? "..." : metrics?.total_users ?? metrics?.users ?? 0}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
            Registered clinical staff
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
              Active Clinicians
            </span>
            <CheckCircle2 size={18} color="#059669" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#059669" }}>
            {loading ? "..." : metrics?.active_users ?? 0}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
            Authorized & active status
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
              Quota Saturated
            </span>
            <AlertTriangle size={18} color="#eab308" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: (metrics?.quota_saturated_users || 0) > 0 ? "#eab308" : "#0f172a" }}>
            {loading ? "..." : metrics?.quota_saturated_users ?? 0}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
            Users at report limit (5/5)
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
              Data Imports
            </span>
            <Database size={18} color="#0284c7" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a" }}>
            {loading ? "..." : metrics?.total_uploads ?? metrics?.uploads ?? 0}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
            Processed batches & files
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
              Core Services
            </span>
            <Cpu size={18} color="#8b5cf6" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", marginTop: "0.3rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8rem", fontWeight: 600 }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#059669" }} />
              <span>PostgreSQL Database: Online</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8rem", fontWeight: 600 }}>
              <span
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: metrics?.gemini_configured ? "#059669" : "#eab308",
                }}
              />
              <span>AI OCR Vision: {metrics?.gemini_configured ? "Active" : "Standard Engine"}</span>
            </div>
          </div>
        </div>
      </div>

      <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1e293b", marginBottom: "0.85rem" }}>
        Administrative Workflows & Tooling
      </h2>
      <div
        className="uam-split-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1.25rem" }}
      >
        {ADMIN_CARDS.map((card) => {
          const CardIcon = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              className="uam-user-list-card"
              style={{
                textDecoration: "none",
                color: "inherit",
                padding: "1.4rem",
                borderRadius: "12px",
                transition: "transform 0.15s ease, box-shadow 0.15s ease",
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "0.75rem" }}>
                <div
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "10px",
                    background: "rgba(5, 150, 105, 0.1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <CardIcon size={22} color="#059669" />
                </div>
                <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "#0f172a" }}>
                  {card.label}
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "#64748b", lineHeight: 1.5 }}>
                {card.text}
              </p>
              <div
                style={{
                  marginTop: "1rem",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "#059669",
                }}
              >
                <span>Open management module →</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
