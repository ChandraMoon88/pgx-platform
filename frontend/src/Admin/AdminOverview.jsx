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
  Cpu,
} from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import { ErrorState, LoadingState } from "../components/ui/Primitives";
import BentoCard from "../components/ui/BentoCard";
import EditorialPageHeader from "../components/ui/EditorialPageHeader";
import { AnimatedCounter } from "../components/motion";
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
      <EditorialPageHeader
        icon={<FileClock size={24} strokeWidth={1.6} className="uam-header-icon" />}
        kicker="Governance & Operational Oversight"
        title="Administration Console"
        subtitle="Institutional supervisor dashboard governing clinician authorization, data ingestion, regulatory audit trails, and clinical knowledge release cycles."
        actions={
          <button
            className="uam-refresh-btn"
            onClick={loadHealth}
            disabled={loading}
          >
            <RefreshCw size={15} strokeWidth={1.6} className={loading ? "spin" : ""} />
            <span>Refresh Telemetry</span>
          </button>
        }
      />

      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <ErrorState error={error} onRetry={loadHealth} />
        </div>
      )}
      {loading && !metrics && <LoadingState label="Loading platform & data-health telemetry..." />}

      <div className="pgx-kpi-grid" style={{ marginBottom: "1.5rem" }}>
        <BentoCard padding="1.15rem 1.25rem">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Total Users
            </span>
            <Users size={18} strokeWidth={1.6} color="var(--editorial-accent)" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--text-primary)" }}>
            {loading ? "…" : <AnimatedCounter value={metrics?.total_users ?? metrics?.users ?? 0} />}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginTop: "0.25rem" }}>
            Registered clinical staff
          </div>
        </BentoCard>

        <BentoCard padding="1.15rem 1.25rem">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Active Clinicians
            </span>
            <CheckCircle2 size={18} strokeWidth={1.6} color="var(--editorial-accent)" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--editorial-accent)" }}>
            {loading ? "…" : <AnimatedCounter value={metrics?.active_users ?? 0} />}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginTop: "0.25rem" }}>
            Authorized &amp; active status
          </div>
        </BentoCard>

        <BentoCard padding="1.15rem 1.25rem">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Quota Saturated
            </span>
            <AlertTriangle size={18} strokeWidth={1.6} color="#eab308" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: (metrics?.quota_saturated_users || 0) > 0 ? "#eab308" : "var(--text-primary)" }}>
            {loading ? "…" : <AnimatedCounter value={metrics?.quota_saturated_users ?? 0} />}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginTop: "0.25rem" }}>
            Users at report limit (5/5)
          </div>
        </BentoCard>

        <BentoCard padding="1.15rem 1.25rem">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Data Imports
            </span>
            <Database size={18} strokeWidth={1.6} color="#38bdf8" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--text-primary)" }}>
            {loading ? "…" : <AnimatedCounter value={metrics?.total_uploads ?? metrics?.uploads ?? 0} />}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginTop: "0.25rem" }}>
            Processed batches &amp; files
          </div>
        </BentoCard>

        <BentoCard padding="1.15rem 1.25rem">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Core Services
            </span>
            <Cpu size={18} strokeWidth={1.6} color="#a78bfa" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", marginTop: "0.3rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "7px", fontSize: "0.82rem", fontWeight: 600, color: "var(--text-primary)" }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981", flexShrink: 0 }} />
              <span>PostgreSQL Database: Online</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "7px", fontSize: "0.82rem", fontWeight: 600, color: "var(--text-primary)" }}>
              <span
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: metrics?.gemini_configured ? "#10b981" : "#eab308",
                  flexShrink: 0,
                }}
              />
              <span>AI OCR Vision: {metrics?.gemini_configured ? "Active" : "Standard Engine"}</span>
            </div>
          </div>
        </BentoCard>
      </div>

      <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: "0.85rem", fontFamily: "var(--font-display)" }}>
        Administrative Workflows &amp; Tooling
      </h2>
      <div className="uam-modules-grid">
        {ADMIN_CARDS.map((card) => {
          const CardIcon = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              style={{ textDecoration: "none", color: "inherit", display: "block" }}
            >
              <BentoCard padding="1.35rem" style={{ height: "100%" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "0.75rem" }}>
                  <div
                    style={{
                      width: "42px",
                      height: "42px",
                      borderRadius: "10px",
                      background: "var(--accent-soft)",
                      border: "1px solid var(--editorial-accent-border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <CardIcon size={20} strokeWidth={1.6} color="var(--editorial-accent)" />
                  </div>
                  <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 700, color: "var(--text-primary)", fontFamily: "var(--font-display)" }}>
                    {card.label}
                  </h3>
                </div>
                <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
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
                    color: "var(--editorial-accent)",
                  }}
                >
                  <span>Open management module →</span>
                </div>
              </BentoCard>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
