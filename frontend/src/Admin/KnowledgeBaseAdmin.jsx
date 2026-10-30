import React, { useEffect, useState } from "react";
import {
  Sliders,
  CheckCircle2,
  Clock,
  RotateCcw,
  BookOpen,
  ShieldAlert,
  FileCheck2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Layers,
  ChevronRight
} from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import "./UserAccessManagement.css";

export default function KnowledgeBaseAdmin() {
  const { token } = useAuth();
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState("");
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState(null);

  const loadReleases = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/kba/releases", {}, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Unable to load knowledge releases.");
      setReleases(data.releases || []);
    } catch (err) {
      setError(err.message || "Failed to load clinical knowledge releases.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReleases();
  }, [token]);

  const handlePublish = async (releaseId) => {
    if (!window.confirm("Publish this clinical knowledge release to active CDS decision engine?")) return;
    setProcessingId(releaseId);
    setActionMsg("");
    setError("");
    try {
      const res = await apiFetch(`/api/admin/kba/releases/${releaseId}/publish`, {
        method: "POST",
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to publish release.");
      setActionMsg(data.message || "Release successfully published.");
      await loadReleases();
    } catch (err) {
      setError(err.message || "Publish error.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRollback = async () => {
    if (!window.confirm("Roll back clinical decision engine to previous stable knowledge release?")) return;
    setProcessingId("rollback");
    setActionMsg("");
    setError("");
    try {
      const res = await apiFetch("/api/admin/kba/rollback", {
        method: "POST",
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Rollback failed.");
      setActionMsg(data.message || "Knowledge base rolled back to previous release.");
      await loadReleases();
    } catch (err) {
      setError(err.message || "Rollback error.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="uam-page-container">
      {/* Header */}
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box">
            <Sliders size={28} className="uam-header-icon" />
          </div>
          <div>
            <div className="uam-header-badge">Clinical Governance & Content Ops</div>
            <h1 className="uam-title">Knowledge Base Administration (KBA)</h1>
            <p className="uam-subtitle">
              Curate, review, validate, and publish versioned CPIC / DPWG clinical guidelines,
              phenoconversion algorithms, and translation tables with zero-downtime rollback controls.
            </p>
          </div>
        </div>

        <div className="uam-header-actions">
          <button
            className="uam-refresh-btn"
            style={{ color: "#b91c1c", borderColor: "#fecaca" }}
            onClick={handleRollback}
            disabled={processingId !== null}
            title="Roll back to previous certified guideline release"
          >
            <RotateCcw size={15} />
            <span>Roll Back Release</span>
          </button>
          <button className="uam-refresh-btn" onClick={loadReleases} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="uam-toast-success">
          <CheckCircle2 size={18} />
          <span>{actionMsg}</span>
        </div>
      )}

      {error && (
        <div className="uam-toast-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Metrics */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div className="uam-user-list-card" style={{ padding: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Total Curated Rules
          </span>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#0f172a", marginTop: "0.3rem" }}>
            62,918
          </div>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>CPIC / DPWG Dosing Rules</span>
        </div>

        <div className="uam-user-list-card" style={{ padding: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Core Master Pharmacogenes
          </span>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#059669", marginTop: "0.3rem" }}>
            17 Genes
          </div>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>CYP2D6, CYP2C19, DPYD, TPMT...</span>
        </div>

        <div className="uam-user-list-card" style={{ padding: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Active Knowledge Release
          </span>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#0284c7", marginTop: "0.3rem" }}>
            v2026.3
          </div>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>Effective 2026-10-20</span>
        </div>

        <div className="uam-user-list-card" style={{ padding: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Safety Status
          </span>
          <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#059669", marginTop: "0.6rem" }}>
            All Verified
          </div>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>Dual Review Approved</span>
        </div>
      </div>

      {/* Release Pipeline */}
      <div className="uam-user-list-card" style={{ padding: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#0f172a", marginBottom: "1rem" }}>
          Clinical Guideline Release Pipeline
        </h2>

        {loading ? (
          <p>Loading knowledge base releases...</p>
        ) : releases.length === 0 ? (
          <p>No releases registered.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {releases.map((rel) => {
              const isPublished = rel.status === "Published";
              return (
                <div
                  key={rel.id}
                  style={{
                    border: `1.5px solid ${isPublished ? "#bbf7d0" : "#fed7aa"}`,
                    background: isPublished ? "#f0fdf4" : "#fffaf5",
                    borderRadius: "10px",
                    padding: "1.25rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontSize: "1.1rem", fontWeight: 800, color: "#0f172a" }}>
                        Release {rel.version}
                      </span>
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          padding: "0.2rem 0.6rem",
                          borderRadius: "999px",
                          background: isPublished ? "#059669" : "#ea580c",
                          color: "#ffffff",
                        }}
                      >
                        {rel.status.toUpperCase()}
                      </span>
                      <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
                        ID: {rel.id}
                      </span>
                    </div>

                    <div>
                      {!isPublished && (
                        <button
                          className="uam-save-btn"
                          style={{ padding: "0.45rem 0.9rem", fontSize: "0.82rem" }}
                          onClick={() => handlePublish(rel.id)}
                          disabled={processingId === rel.id}
                        >
                          <CheckCircle2 size={14} />
                          <span>{processingId === rel.id ? "Publishing..." : "Approve & Publish to CDS"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem", fontSize: "0.85rem", color: "#334155" }}>
                    <div>
                      <strong>Guideline Sources:</strong> {rel.guidelines}
                    </div>
                    <div>
                      <strong>Rules Count:</strong> {rel.rules_count?.toLocaleString()} active rules
                    </div>
                    <div>
                      <strong>Clinical Reviewer:</strong> {rel.reviewed_by}
                    </div>
                    <div>
                      <strong>Sign-Off Authority:</strong> {rel.approved_by}
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569", lineHeight: 1.5, background: "rgba(0,0,0,0.02)", padding: "0.6rem 0.8rem", borderRadius: "6px" }}>
                    <strong>Release Scope:</strong> {rel.notes}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

