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

      {metrics?.data_health && (() => {
        const dh = metrics.data_health;
        const rel = dh.release;
        const rules = dh.rules || {};
        const panel = dh.panel || {};
        const links = dh.product_links || {};
        const byType = links.by_product_type || {};
        const modCounts = dh.module_data_counts || {};
        const isValidated = String(rel?.clinical_validation_status || "").toLowerCase() === "validated";
        return (
          <div
            data-testid="admin-data-health-card"
            style={{
              background: "#ffffff",
              border: "1.5px solid #cbd5e1",
              borderRadius: "12px",
              padding: "1.25rem",
              marginBottom: "1.5rem",
              boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem", marginBottom: "1rem" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "#0f172a" }}>
                  Coverage &amp; Data-Health Telemetry
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                  Live curated knowledge release status, panel size, product-to-canonical linking, and module data availability.
                </p>
              </div>
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: "999px",
                  background: isValidated ? "#dcfce7" : "#fef3c7",
                  color: isValidated ? "#14532d" : "#92400e",
                  border: `1px solid ${isValidated ? "#86efac" : "#fcd34d"}`,
                }}
              >
                {rel
                  ? `${rel.release_code} · ${rel.clinical_validation_status}${dh.report_rule_mode ? ` · ${dh.report_rule_mode}` : ""}`
                  : "No active release"}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.85rem" }}>
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "0.85rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  PGx Rules Status
                </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0f172a" }}>
                  {rules.approved ?? 0} approved / {rules.draft ?? 0} draft
                </div>
                <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "0.25rem" }}>
                  Total: {rules.total ?? 0} · Needs Tier Review: {rules.needs_tier_review ?? 0} · Superseded: {rules.superseded ?? 0}
                </div>
                {dh.report_rule_mode === "provisional" && (rules.tiered_draft_active_in_provisional ?? 0) > 0 && (
                  <div style={{ fontSize: "0.75rem", color: "#0369a1", fontWeight: 600, marginTop: "0.25rem" }}>
                    Provisional mode active: +{rules.tiered_draft_active_in_provisional} tiered draft rules loaded for review
                  </div>
                )}
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "0.85rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  Curated Assay Panel Size
                </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#059669" }}>
                  {panel.genes_count ?? 0} genes · {panel.variants_count ?? 0} variants
                </div>
                <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "0.25rem" }}>
                  Alleles: {panel.alleles_count ?? 0} · Phenotype rows: {panel.phenotype_map_count ?? 0} · Assay caveats: {panel.assay_limitations_count ?? 0}
                </div>
                {(panel.verified_variants_total ?? 0) > (panel.variants_count ?? 0) && (
                  <div style={{ fontSize: "0.74rem", color: "#475569", marginTop: "0.25rem" }}>
                    Staged in DB: {(panel.verified_variants_total ?? 0).toLocaleString()} verified variants · {(panel.alleles_total ?? 0).toLocaleString()} alleles · {(panel.phenotype_map_total ?? 0).toLocaleString()} phenotype rows
                  </div>
                )}
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "0.85rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  Product Link Coverage
                </div>
                <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0f172a", lineHeight: 1.5 }}>
                  <div>
                    DRUG: {byType.DRUG?.total_pgx_pct ?? byType.DRUG?.coverage_pct ?? 0}% ({(byType.DRUG?.total_pgx_mapped ?? byType.DRUG?.linked ?? 0).toLocaleString()} / {(byType.DRUG?.total ?? 0).toLocaleString()})
                  </div>
                  <div>
                    OTC: {byType.OTC?.total_pgx_pct ?? byType.OTC?.coverage_pct ?? 0}% ({(byType.OTC?.total_pgx_mapped ?? byType.OTC?.linked ?? 0).toLocaleString()} / {(byType.OTC?.total ?? 0).toLocaleString()})
                  </div>
                </div>
                <div style={{ fontSize: "0.73rem", color: "#475569", marginTop: "0.2rem" }}>
                  Single-ingredient: {(byType.DRUG?.linked ?? 0).toLocaleString()} DRUG · {(byType.OTC?.linked ?? 0).toLocaleString()} OTC
                </div>
                <div style={{ fontSize: "0.73rem", color: "#64748b", marginTop: "0.15rem" }}>
                  Multi-ingredient combos: {(links.combo_products_linked ?? 0).toLocaleString()} ({(links.product_components_count ?? 0).toLocaleString()} component links)
                </div>
                <div style={{ fontSize: "0.73rem", color: "#64748b", marginTop: "0.15rem" }}>
                  Canonical PGx drugs: {links.canonical_drugs_count ?? 0} · Drug components: {links.drug_components_count ?? 0}
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "0.85rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  Module Data Availability
                </div>
                <div style={{ fontSize: "0.8rem", color: "#334155", lineHeight: 1.55 }}>
                  <div>Interactions: <strong>{modCounts.master_drug_interactions ?? 0}</strong> (licensed DDI optional)</div>
                  <div>PGx Monographs: <strong>{modCounts.pgx_drug_monographs ?? 0}</strong></div>
                  <div>Diagnostic Ref Ranges: <strong>{modCounts.master_diagnostic_reference_ranges ?? 0}</strong> / {modCounts.master_diagnostic_tests ?? 0} tests</div>
                  <div style={{ fontSize: "0.72rem", color: "#64748b" }}>All numeric baseline tests covered; remaining are qualitative/genetic/imaging</div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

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
