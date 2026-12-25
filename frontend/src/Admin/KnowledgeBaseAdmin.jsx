import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Sliders,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Layers,
  ChevronDown,
  ChevronRight,
  History,
  XCircle,
  MessageSquareWarning,
} from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import BentoCard from "../components/ui/BentoCard";
import EditorialPageHeader from "../components/ui/EditorialPageHeader";
import { AnimatedCounter } from "../components/motion";
import "./UserAccessManagement.css";

const TIER_KEY_OPTIONS = [
  "TOXICITY",
  "LACK OF EFFICACY",
  "REDUCE",
  "INCREASE",
  "STANDARD",
  "INFORMATIONAL",
];

function formatRuleText(value) {
  if (value == null || value === "") return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(formatRuleText).filter(Boolean).join("; ");
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([, v]) => v != null && String(v).trim() !== "")
      .map(([k, v]) => `${k}: ${formatRuleText(v)}`)
      .join(" | ");
  }
  return String(value);
}

export default function KnowledgeBaseAdmin() {
  const { token } = useAuth();
  const [releases, setReleases] = useState([]);
  const [stats, setStats] = useState({ rules_count: 0, monographs_count: 0, genes_count: 0 });
  const [activeTab, setActiveTab] = useState("releases");
  const [rules, setRules] = useState([]);
  const [ruleCounts, setRuleCounts] = useState({
    draft: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    changes_requested: 0,
    needs_tier_review: 0,
    superseded: 0,
    conflicts: 0,
  });
  const [ruleStatusFilter, setRuleStatusFilter] = useState("draft");
  const [ruleReviewFilter, setRuleReviewFilter] = useState("all");
  const [ruleConflictOnly, setRuleConflictOnly] = useState(false);
  const [ruleQuery, setRuleQuery] = useState("");
  const [loadingRules, setLoadingRules] = useState(false);
  const [ruleNotesById, setRuleNotesById] = useState({});
  const [ruleTiersById, setRuleTiersById] = useState({});
  const [expandedPackets, setExpandedPackets] = useState({});
  const [loadingPacketId, setLoadingPacketId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState("");
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState(null);
  const [govForm, setGovForm] = useState({
    cpic_version: "2026.1",
    dpwg_version: "2026.1",
    pharmvar_version: "6.1",
    effective_date: new Date().toISOString().slice(0, 10),
    approval_reference: "",
    notes: "",
    password: "",
    mfa_code: "",
  });

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/kba/releases", {}, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to load knowledge releases.");
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      setReleases(data.releases || []);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      setError(err.message || "Failed to load clinical knowledge releases.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (ruleStatusFilter && ruleStatusFilter !== "all") params.append("status", ruleStatusFilter);
      if (ruleReviewFilter && ruleReviewFilter !== "all") params.append("review_status", ruleReviewFilter);
      if (ruleConflictOnly) params.append("conflict_only", "true");
      if (ruleQuery.trim()) params.append("q", ruleQuery.trim());
      params.append("limit", "150");
      const res = await apiFetch(`/api/admin/kba/rules?${params.toString()}`, {}, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to load PGx approval queue.");
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      setRules(Array.isArray(data.rules) ? data.rules : []);
      if (data.counts) setRuleCounts(data.counts);
    } catch (err) {
      setError(err.message || "Failed to load PGx rule queue.");
    } finally {
      setLoadingRules(false);
    }
  }, [ruleStatusFilter, ruleReviewFilter, ruleConflictOnly, ruleQuery, token]);

  useEffect(() => {
    if (activeTab === "rules") {
      loadRules();
    }
  }, [activeTab, loadRules]);

  const toggleRulePacket = async (ruleId) => {
    if (expandedPackets[ruleId]) {
      setExpandedPackets((prev) => {
        const next = { ...prev };
        delete next[ruleId];
        return next;
      });
      return;
    }
    setLoadingPacketId(ruleId);
    setError("");
    try {
      const res = await apiFetch(`/api/admin/kba/rules/${ruleId}/packet`, {}, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to load rule evidence packet.");
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      setExpandedPackets((prev) => ({ ...prev, [ruleId]: data }));
    } catch (err) {
      setError(err.message || "Failed to load evidence packet.");
    } finally {
      setLoadingPacketId(null);
    }
  };

  const handleRuleDecision = async (rule, action) => {
    const ruleId = rule.id;
    const note = (ruleNotesById[ruleId] || "").trim();
    const selectedTier = (ruleTiersById[ruleId] || rule.recommendation_key || "").trim().toUpperCase();

    if ((action === "reject" || action === "request-change") && !note) {
      setError(`A review note is required to ${action === "reject" ? "reject" : "request changes for"} rule #${ruleId}.`);
      return;
    }
    if (action === "approve" && (rule.needs_tier_review || !rule.recommendation_key) && !selectedTier) {
      setError(`Select a clinical recommendation tier (${TIER_KEY_OPTIONS.join(", ")}) before approving rule #${ruleId}.`);
      return;
    }

    setProcessingId(`rule-${ruleId}`);
    setActionMsg("");
    setError("");
    try {
      const payload = {
        review_notes: note || null,
        reason: note || null,
      };
      if (action === "approve" && selectedTier) {
        payload.recommendation_key = selectedTier;
      }
      const res = await apiFetch(`/api/admin/kba/rules/${ruleId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, `Failed to ${action} rule.`);
        throw new Error(errInfo.message);
      }
      const labelMap = {
        approve: "APPROVED",
        reject: "REJECTED",
        "request-change": "CHANGES REQUESTED",
        supersede: "SUPERSEDED",
      };
      setActionMsg(`Rule #${ruleId} marked ${labelMap[action] || action.toUpperCase()}.`);
      await loadRules();
    } catch (err) {
      setError(err.message || `Rule ${action} failed.`);
    } finally {
      setProcessingId(null);
    }
  };

  const handlePrepare = async (releaseId) => {
    if (!govForm.approval_reference.trim()) {
      setError("Approval reference (change ticket ID) is required before preparing a release.");
      return;
    }
    setProcessingId(`prepare-${releaseId}`);
    setActionMsg("");
    setError("");
    try {
      const res = await apiFetch(`/api/admin/kba/releases/${releaseId}/prepare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cpic_version: govForm.cpic_version,
          dpwg_version: govForm.dpwg_version || null,
          pharmvar_version: govForm.pharmvar_version,
          effective_date: govForm.effective_date,
          approval_reference: govForm.approval_reference.trim(),
          notes: govForm.notes.trim() || null,
        }),
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to prepare release.");
      setActionMsg(data.message || "Release prepared and staged for second-admin approval.");
      await loadReleases();
    } catch (err) {
      setError(err.message || "Prepare error.");
    } finally {
      setProcessingId(null);
    }
  };

  const handlePublish = async (releaseId) => {
    if (!govForm.approval_reference.trim() || (!govForm.password.trim() && !govForm.mfa_code.trim())) {
      setError("Approval reference and admin password or MFA code are required to publish.");
      return;
    }
    if (!window.confirm("Approve & publish this clinical knowledge release as a second administrator?")) return;
    setProcessingId(releaseId);
    setActionMsg("");
    setError("");
    try {
      const res = await apiFetch(`/api/admin/kba/releases/${releaseId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approval_reference: govForm.approval_reference.trim(),
          password: govForm.password || null,
          mfa_code: govForm.mfa_code || null,
        }),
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
    if (!govForm.approval_reference.trim() || (!govForm.password.trim() && !govForm.mfa_code.trim())) {
      setError("Approval reference and admin password or MFA code are required for rollback.");
      return;
    }
    if (!window.confirm("Roll back clinical decision engine to previous stable knowledge release?")) return;
    setProcessingId("rollback");
    setActionMsg("");
    setError("");
    try {
      const res = await apiFetch("/api/admin/kba/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approval_reference: govForm.approval_reference.trim(),
          password: govForm.password || null,
          mfa_code: govForm.mfa_code || null,
        }),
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
      <EditorialPageHeader
        icon={<Sliders size={24} strokeWidth={1.6} className="uam-header-icon" />}
        kicker="Clinical Governance & Content Ops"
        title="Knowledge Base Administration (KBA)"
        subtitle="Curate, review, validate, and publish versioned CPIC / DPWG clinical guidelines, phenoconversion algorithms, and translation tables with zero-downtime rollback controls."
        actions={
          <>
            <button
              className="uam-refresh-btn"
              style={{ color: "#b91c1c", borderColor: "#fecaca" }}
              onClick={handleRollback}
              disabled={processingId !== null}
              title="Roll back to previous certified guideline release"
            >
              <RotateCcw size={15} strokeWidth={1.6} />
              <span>Roll Back Release</span>
            </button>
            <button className="uam-refresh-btn" onClick={loadReleases} disabled={loading}>
              <RefreshCw size={15} strokeWidth={1.6} className={loading ? "spin" : ""} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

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

      <div className="pgx-kpi-grid" style={{ marginBottom: "1.5rem" }}>
        <BentoCard padding="1.2rem">
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Total Curated Rules
          </span>
          <div style={{ fontSize: "1.85rem", fontWeight: 800, color: "var(--text-primary)", marginTop: "0.3rem" }}>
            <AnimatedCounter value={stats.rules_count || 0} />
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>
            <AnimatedCounter value={stats.monographs_count || 0} /> PGx Monographs
          </span>
        </BentoCard>

        <BentoCard padding="1.2rem">
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Core Master Pharmacogenes
          </span>
          <div style={{ fontSize: "1.85rem", fontWeight: 800, color: "var(--editorial-accent)", marginTop: "0.3rem" }}>
            <AnimatedCounter value={stats.genes_count || 0} /> Genes
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Indexed reference panel</span>
        </BentoCard>

        <BentoCard padding="1.2rem">
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Active Knowledge Release
          </span>
          <div className="tabular-nums" style={{ fontSize: "1.3rem", fontWeight: 800, color: "#38bdf8", marginTop: "0.35rem" }}>
            {(releases.find((r) => r.is_active) || releases[0])?.release_code || "None"}
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>
            Effective {(releases.find((r) => r.is_active) || releases[0])?.effective_date || "Pending validation"}
          </span>
        </BentoCard>

        <BentoCard padding="1.2rem">
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Validation Status
          </span>
          <div
            style={{
              fontSize: "1.12rem",
              fontWeight: 800,
              color: (releases.find((r) => r.is_active)?.clinical_validation_status === "validated") ? "var(--editorial-accent)" : "#d97706",
              marginTop: "0.5rem",
            }}
          >
            {(releases.find((r) => r.is_active)?.clinical_validation_status || "unvalidated_provisional")}
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>PostgreSQL Governance Gate</span>
        </BentoCard>
      </div>

      <div className="pgx-scroll-strip" style={{ marginBottom: "1.25rem" }}>
        <button
          type="button"
          className={activeTab === "releases" ? "uam-save-btn" : "uam-refresh-btn"}
          onClick={() => setActiveTab("releases")}
        >
          <Layers size={15} />
          <span>Release Governance Pipeline</span>
        </button>
        <button
          type="button"
          className={activeTab === "rules" ? "uam-save-btn" : "uam-refresh-btn"}
          onClick={() => setActiveTab("rules")}
        >
          <ShieldAlert size={15} />
          <span>
            PGx Rule Approval Queue ({ruleCounts.draft || 0} Draft / {ruleCounts.conflicts || 0} Conflicts)
          </span>
        </button>
      </div>

      {activeTab === "rules" ? (
        <div className="uam-user-list-card" style={{ padding: "1.5rem" }} data-testid="kba-reviewer-workbench">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1rem" }}>
            <div>
              <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Single-Rule Pharmacologist Reviewer Workbench
              </h2>
              <p style={{ margin: "0.25rem 0 0", fontSize: "0.84rem", color: "#64748b" }}>
                Review and decide one rule at a time with full CPIC/guideline provenance and conflict evidence. No bulk approval is permitted.
              </p>
            </div>
            <Link
              to="/admin/audit"
              className="uam-refresh-btn"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <History size={14} aria-hidden="true" />
              <span>View Audit Trail</span>
            </Link>
          </div>

          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              flexWrap: "wrap",
              fontSize: "0.78rem",
              marginBottom: "1rem",
            }}
            data-testid="workbench-progress-counters"
          >
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--badge-warning-bg)", color: "var(--badge-warning-fg)", fontWeight: 700 }}>
              Pending: {ruleCounts.pending ?? ruleCounts.draft ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--accent-soft)", color: "var(--text-primary)", fontWeight: 700 }}>
              Approved: {ruleCounts.approved ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--badge-danger-bg)", color: "var(--badge-danger-fg)", fontWeight: 700 }}>
              Rejected: {ruleCounts.rejected ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--badge-caveat-bg)", color: "var(--badge-caveat-fg)", fontWeight: 700 }}>
              Changes Requested: {ruleCounts.changes_requested ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "rgba(139, 92, 246, 0.16)", color: "#c4b5fd", fontWeight: 700 }}>
              Needs Tier Review: {ruleCounts.needs_tier_review ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--badge-danger-bg)", color: "var(--badge-danger-fg)", fontWeight: 700 }}>
              Conflicts: {ruleCounts.conflicts ?? 0}
            </span>
            <span style={{ padding: "0.25rem 0.65rem", borderRadius: "999px", background: "var(--surface-card)", color: "var(--text-secondary)", fontWeight: 700 }}>
              Superseded: {ruleCounts.superseded ?? 0}
            </span>
          </div>

          <div className="pgx-grid-auto-sm" style={{ marginBottom: "1rem" }}>
            <select
              aria-label="Approval status filter"
              className="uam-search-input"
              value={ruleStatusFilter}
              onChange={(e) => setRuleStatusFilter(e.target.value)}
            >
              <option value="draft">Draft Only</option>
              <option value="approved">Approved Only</option>
              <option value="superseded">Superseded Only</option>
              <option value="all">All Statuses</option>
            </select>
            <select
              aria-label="Review status filter"
              className="uam-search-input"
              value={ruleReviewFilter}
              onChange={(e) => setRuleReviewFilter(e.target.value)}
            >
              <option value="all">All Review States</option>
              <option value="pending">Pending Review</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="rejected">Rejected</option>
              <option value="approved">Reviewed &amp; Approved</option>
            </select>
            <input
              aria-label="Search rules"
              className="uam-search-input"
              placeholder="Search drug, gene, phenotype..."
              value={ruleQuery}
              onChange={(e) => setRuleQuery(e.target.value)}
            />
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.85rem", fontWeight: 600, color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={ruleConflictOnly}
                onChange={(e) => setRuleConflictOnly(e.target.checked)}
              />
              Conflicts Only
            </label>
            <button type="button" className="uam-refresh-btn" onClick={loadRules} disabled={loadingRules}>
              <RefreshCw size={14} className={loadingRules ? "spin" : ""} aria-hidden="true" />
              <span>Filter Rules</span>
            </button>
          </div>

          {loadingRules ? (
            <p role="status" aria-live="polite">Loading PGx rules from PostgreSQL...</p>
          ) : rules.length === 0 ? (
            <p role="status" style={{ color: "#64748b" }}>No PGx rules match the current filter.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              {rules.map((r) => {
                const packet = expandedPackets[r.id];
                const requiresTier = Boolean(r.needs_tier_review || !r.recommendation_key);
                const selectedTier = ruleTiersById[r.id] ?? r.recommendation_key ?? "";
                const ruleNote = ruleNotesById[r.id] || "";
                return (
                  <div
                    key={r.id}
                    data-testid={`kba-rule-card-${r.id}`}
                    style={{
                      border: `1.5px solid ${r.is_conflict ? "var(--badge-danger-border, #fca5a5)" : r.approval_status === "approved" ? "var(--badge-success-border, #bbf7d0)" : "var(--badge-warning-border, #fed7aa)"}`,
                      background: r.is_conflict ? "var(--badge-danger-bg, #fef2f2)" : "var(--surface-card, #ffffff)",
                      borderRadius: "8px",
                      padding: "1rem 1.15rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem", flexWrap: "wrap" }}>
                      <div style={{ flex: "1 1 540px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                          <strong>#{r.id}</strong>
                          <span style={{ fontWeight: 800, color: "var(--text-primary)" }}>{r.drug_name}</span>
                          <span style={{ fontWeight: 700, color: "var(--badge-caveat-fg, #0369a1)" }}>{r.gene_symbol}</span>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>({r.allele_or_phenotype})</span>
                          {r.recommendation_key && (
                            <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: "999px", background: "var(--surface-interactive, #e2e8f0)", color: "var(--text-primary)" }}>
                              {r.recommendation_key}{r.severity ? ` · ${r.severity}` : ""}
                            </span>
                          )}
                          {requiresTier && (
                            <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: "999px", background: "var(--badge-caveat-bg, rgba(139, 92, 246, 0.16))", color: "var(--badge-caveat-fg, #6d28d9)", border: "1px solid var(--badge-caveat-border, #c4b5fd)" }}>
                              NEEDS TIER REVIEW
                            </span>
                          )}
                          <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: "999px", background: r.approval_status === "approved" ? "#047857" : r.approval_status === "superseded" ? "#475569" : "#b45309", color: "#fff" }}>
                            Rule approval: {(r.approval_status || "draft").toUpperCase()}
                          </span>
                          <span
                            data-testid={`reviewer-signoff-${r.id}`}
                            style={{
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              padding: "0.15rem 0.5rem",
                              borderRadius: "999px",
                              background: r.reviewed_by && r.review_status && r.review_status !== "pending" ? "var(--badge-caveat-bg, #e0f2fe)" : "var(--surface-interactive, #f1f5f9)",
                              color: r.reviewed_by && r.review_status && r.review_status !== "pending" ? "var(--badge-caveat-fg, #075985)" : "var(--text-secondary, #475569)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            {r.reviewed_by && r.review_status && r.review_status !== "pending"
                              ? `Reviewer sign-off: ${r.review_status} (${r.reviewed_by})`
                              : "Reviewer sign-off: not recorded"}
                          </span>
                          {r.is_conflict && (
                            <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: "999px", background: "#dc2626", color: "#fff" }}>
                              CONFLICT ({(r.conflict_ids || []).length})
                            </span>
                          )}
                        </div>

                        <p style={{ margin: "0.45rem 0 0.25rem", fontSize: "0.84rem", color: "var(--text-primary)", fontWeight: 600 }}>
                          {formatRuleText(r.action)}
                        </p>

                        <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "grid", gap: "0.25rem", marginTop: "0.35rem" }}>
                          <div>
                            <strong>Source:</strong> {r.source_authority || r.source || "N/A"}
                            {r.source_version ? ` (${r.source_version})` : ""}
                            {r.release_id != null ? ` · Release #${r.release_id}` : ""}
                            {r.cpic_recommendation_id != null ? ` · CPIC Rec #${r.cpic_recommendation_id}` : ""}
                            {r.cpic_classification ? ` · Classification: ${r.cpic_classification}` : ""}
                            {r.cpic_level ? ` · CPIC Level: ${r.cpic_level}` : ""}
                            {r.cpic_guideline_url && (
                              <>
                                {" · "}
                                <a href={r.cpic_guideline_url} target="_blank" rel="noreferrer" style={{ color: "#0284c7", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                                  <span>Guideline</span>
                                  <ExternalLink size={11} aria-hidden="true" />
                                </a>
                              </>
                            )}
                          </div>
                          {r.condition_spec?.activityscore && formatRuleText(r.condition_spec.activityscore) && (
                            <div style={{ color: "#0369a1" }}>
                              <strong>Activity Score:</strong> {formatRuleText(r.condition_spec.activityscore)}
                            </div>
                          )}
                          {r.condition_spec?.phenotypes && formatRuleText(r.condition_spec.phenotypes) && (
                            <div style={{ color: "var(--text-secondary)" }}>
                              <strong>Condition Phenotypes:</strong> {formatRuleText(r.condition_spec.phenotypes)}
                            </div>
                          )}
                          {r.implications && formatRuleText(r.implications) && (
                            <div><strong>Implications:</strong> {formatRuleText(r.implications)}</div>
                          )}
                          {r.source_passage && formatRuleText(r.source_passage) && (
                            <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", borderRadius: "6px", padding: "0.45rem 0.65rem", color: "var(--text-secondary)" }}>
                              <strong>Source Passage:</strong> {formatRuleText(r.source_passage)}
                            </div>
                          )}
                          {r.review_notes && formatRuleText(r.review_notes) && (
                            <div style={{ color: "var(--text-secondary)" }}>
                              <strong>Last Review Note ({r.reviewed_by || "Reviewer"}):</strong> {formatRuleText(r.review_notes)}
                            </div>
                          )}
                          {r.approved_by && (
                            <div style={{ color: "var(--text-primary)" }}>
                              <strong>Approved by:</strong> {r.approved_by} {r.approved_at ? `at ${r.approved_at}` : ""}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", width: "100%", maxWidth: "320px", minWidth: 0 }}>
                        {requiresTier && r.approval_status !== "approved" && (
                          <div>
                            <label htmlFor={`tier-select-${r.id}`} style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#c4b5fd", marginBottom: "2px" }}>
                              Assign Tier (Required to Approve)
                            </label>
                            <select
                              id={`tier-select-${r.id}`}
                              className="uam-search-input"
                              value={selectedTier}
                              onChange={(e) => setRuleTiersById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                              style={{ width: "100%", padding: "0.35rem 0.5rem", fontSize: "0.8rem" }}
                            >
                              <option value="">-- Select tier --</option>
                              {TIER_KEY_OPTIONS.map((tk) => (
                                <option key={tk} value={tk}>{tk}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <input
                          aria-label={`Review note for rule #${r.id}`}
                          className="uam-search-input"
                          placeholder="Reviewer note (required for Reject / Request Change)..."
                          value={ruleNote}
                          onChange={(e) => setRuleNotesById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          style={{ padding: "0.35rem 0.5rem", fontSize: "0.8rem" }}
                        />
                        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                          {r.approval_status !== "approved" && (
                            <button
                              type="button"
                              className="uam-save-btn"
                              style={{ padding: "0.35rem 0.7rem", fontSize: "0.78rem" }}
                              onClick={() => handleRuleDecision(r, "approve")}
                              disabled={processingId !== null}
                            >
                              <CheckCircle2 size={13} aria-hidden="true" />
                              <span>Approve</span>
                            </button>
                          )}
                          {r.approval_status !== "superseded" && (
                            <>
                              <button
                                type="button"
                                className="uam-refresh-btn"
                                style={{ padding: "0.35rem 0.7rem", fontSize: "0.78rem", color: "#b91c1c", borderColor: "#fecaca" }}
                                onClick={() => handleRuleDecision(r, "reject")}
                                disabled={processingId !== null}
                              >
                                <XCircle size={13} aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                className="uam-refresh-btn"
                                style={{ padding: "0.35rem 0.7rem", fontSize: "0.78rem", color: "#0369a1", borderColor: "#bae6fd" }}
                                onClick={() => handleRuleDecision(r, "request-change")}
                                disabled={processingId !== null}
                              >
                                <MessageSquareWarning size={13} aria-hidden="true" />
                                <span>Request Change</span>
                              </button>
                              <button
                                type="button"
                                className="uam-refresh-btn"
                                style={{ padding: "0.35rem 0.7rem", fontSize: "0.78rem", color: "#64748b", borderColor: "var(--border-subtle)" }}
                                onClick={() => handleRuleDecision(r, "supersede")}
                                disabled={processingId !== null}
                              >
                                <span>Supersede</span>
                              </button>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          className="uam-refresh-btn"
                          style={{ padding: "0.3rem 0.65rem", fontSize: "0.76rem", justifyContent: "center" }}
                          onClick={() => toggleRulePacket(r.id)}
                          disabled={loadingPacketId === r.id}
                        >
                          {packet ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                          <span>{loadingPacketId === r.id ? "Loading Packet..." : packet ? "Hide Evidence Packet" : "Evidence Packet"}</span>
                        </button>
                      </div>
                    </div>

                    {packet && (
                      <div
                        data-testid={`kba-packet-${r.id}`}
                        style={{
                          marginTop: "0.85rem",
                          paddingTop: "0.85rem",
                          borderTop: "1px solid #e2e8f0",
                          display: "grid",
                          gap: "0.75rem",
                          fontSize: "0.78rem",
                        }}
                      >
                        <div>
                          <strong style={{ color: "var(--badge-danger-fg)" }}>
                            Conflicting Rules ({(packet.conflicting_rules || []).length}):
                          </strong>
                          {(packet.conflicting_rules || []).length === 0 ? (
                            <span style={{ marginLeft: "6px", color: "#64748b" }}>No conflicting rules for this gene/drug/phenotype.</span>
                          ) : (
                            <div className="pgx-grid-auto-sm" style={{ marginTop: "0.4rem" }}>
                              {packet.conflicting_rules.map((c) => (
                                <div key={c.id} style={{ background: "var(--surface-card)", border: "1px solid #fecaca", borderRadius: "6px", padding: "0.55rem" }}>
                                  <div>
                                    <strong>Rule #{c.id}</strong> (Rule approval: {c.approval_status || "draft"} · {c.reviewed_by && c.review_status && c.review_status !== "pending" ? `Reviewer sign-off: ${c.review_status} (${c.reviewed_by})` : "Reviewer sign-off: not recorded"}) · {c.recommendation_key || "Untiered"}
                                  </div>
                                  <div style={{ color: "var(--text-secondary)", marginTop: "2px" }}>
                                    Source: {c.source_authority || "N/A"} {c.source_version || ""} · CPIC {c.cpic_level || "N/A"}
                                  </div>
                                  <div style={{ color: "var(--text-primary)", marginTop: "3px" }}>{c.action}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {(packet.cpic_evidence || []).length > 0 && (
                          <div>
                            <strong>CPIC Pair Evidence ({packet.cpic_evidence.length}):</strong>
                            <ul style={{ margin: "0.25rem 0 0 1.2rem", padding: 0 }}>
                              {packet.cpic_evidence.map((ev) => (
                                <li key={ev.id}>
                                  {ev.gene} / {ev.drug} — CPIC {ev.cpic_level || "N/A"} · ClinPGx {ev.clinpgx_level_of_evidence || "N/A"} · FDA Label: {ev.pgx_on_fda_label || "N/A"}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div>
                          <strong>Rule Audit History ({(packet.audit_entries || []).length + (packet.curation_audit || []).length}):</strong>
                          {(packet.audit_entries || []).length === 0 && (packet.curation_audit || []).length === 0 ? (
                            <span style={{ marginLeft: "6px", color: "#64748b" }}>No audit events recorded yet for this rule.</span>
                          ) : (
                            <ul style={{ margin: "0.25rem 0 0 1.2rem", padding: 0, color: "var(--text-secondary)" }}>
                              {(packet.audit_entries || []).map((a) => (
                                <li key={`a-${a.id}`}>
                                  <code>{a.action}</code> by {a.user_identity} ({a.timestamp}) — {a.details}
                                </li>
                              ))}
                              {(packet.curation_audit || []).map((ca) => (
                                <li key={`ca-${ca.id}`}>
                                  {ca.pharmacologist_decision} ({ca.created_at})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      <div className="uam-user-list-card" style={{ padding: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: "0.75rem" }}>
          Maker-Checker Release Governance Controls
        </h2>
        <div className="pgx-grid-auto-sm" style={{ marginBottom: "1.25rem" }}>
          <input className="uam-search-input" placeholder="CPIC Version (e.g. 2026.1)" value={govForm.cpic_version} onChange={(e) => setGovForm((p) => ({ ...p, cpic_version: e.target.value }))} />
          <input className="uam-search-input" placeholder="DPWG Version" value={govForm.dpwg_version} onChange={(e) => setGovForm((p) => ({ ...p, dpwg_version: e.target.value }))} />
          <input className="uam-search-input" placeholder="PharmVar Version (e.g. 6.1)" value={govForm.pharmvar_version} onChange={(e) => setGovForm((p) => ({ ...p, pharmvar_version: e.target.value }))} />
          <input className="uam-search-input" type="date" value={govForm.effective_date} onChange={(e) => setGovForm((p) => ({ ...p, effective_date: e.target.value }))} />
          <input className="uam-search-input" placeholder="Approval Ticket / Ref" value={govForm.approval_reference} onChange={(e) => setGovForm((p) => ({ ...p, approval_reference: e.target.value }))} />
          <input className="uam-search-input" type="password" placeholder="Re-auth Password (publish/rollback)" value={govForm.password} onChange={(e) => setGovForm((p) => ({ ...p, password: e.target.value }))} />
          <input className="uam-search-input" placeholder="TOTP MFA Code (if enabled)" value={govForm.mfa_code} onChange={(e) => setGovForm((p) => ({ ...p, mfa_code: e.target.value }))} />
        </div>

        <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: "1rem" }}>
          Clinical Guideline Release Pipeline
        </h2>

        {loading ? (
          <p>Loading knowledge base releases...</p>
        ) : releases.length === 0 ? (
          <p>No releases registered.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {releases.map((rel) => {
              const isPublished = rel.is_active && rel.clinical_validation_status === "validated";
              const isStaged = Boolean(rel.prepared_by_user_id) && !isPublished;
              return (
                <div
                  key={rel.id}
                  style={{
                    border: `1.5px solid ${isPublished ? "var(--editorial-accent-border)" : "rgba(251, 146, 60, 0.45)"}`,
                    background: isPublished ? "var(--accent-soft)" : "rgba(251, 146, 60, 0.1)",
                    borderRadius: "10px",
                    padding: "1.25rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--text-primary)" }}>
                        Release {rel.release_code || rel.version}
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
                        {(rel.clinical_validation_status || rel.status || "provisional").toUpperCase()}
                      </span>
                      <span style={{ fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
                        ID: {rel.id}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      {!isPublished && (
                        <button
                          className="uam-refresh-btn"
                          style={{ padding: "0.45rem 0.9rem", fontSize: "0.82rem" }}
                          onClick={() => handlePrepare(rel.id)}
                          disabled={processingId !== null}
                        >
                          <span>{processingId === `prepare-${rel.id}` ? "Preparing..." : "Stage / Prepare"}</span>
                        </button>
                      )}
                      {isStaged && (
                        <button
                          className="uam-save-btn"
                          style={{ padding: "0.45rem 0.9rem", fontSize: "0.82rem" }}
                          onClick={() => handlePublish(rel.id)}
                          disabled={processingId !== null}
                        >
                          <CheckCircle2 size={14} />
                          <span>{processingId === rel.id ? "Publishing..." : "Approve & Publish (Checker)"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pgx-grid-auto-sm" style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                    <div>
                      <strong>Versions:</strong> CPIC {rel.cpic_version || "N/A"} / PharmVar {rel.pharmvar_version || "N/A"}
                    </div>
                    <div>
                      <strong>Prepared By User:</strong> {rel.prepared_by_user_id || "Unprepared"}
                    </div>
                    <div>
                      <strong>Validated By User:</strong> {rel.validated_by_user_id || "Pending"}
                    </div>
                    <div>
                      <strong>Approval Reference:</strong> {rel.approval_reference || "None"}
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: 1.5, background: "var(--surface-elevated)", padding: "0.6rem 0.8rem", borderRadius: "6px" }}>
                    <strong>Governance Status:</strong> {rel.is_active ? "Active engine release" : "Inactive/archived"} &bull; {rel.notes || "CPIC/DPWG governance pipeline"}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}

