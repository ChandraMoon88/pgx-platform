import React, { useCallback, useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Building2,
  ShieldCheck,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sliders,
  Lock
} from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import { validateName, validateNumeric } from "../utils/validators";
import "./UserAccessManagement.css";

export default function Settings() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState("");
  const [error, setError] = useState("");

  const [settings, setSettings] = useState({
    organization_name: "",
    director_name: "",
    accreditation: "",
    organization_type: "",
    guideline_source: "CPIC (Primary) & DPWG (Consensus)",
    phenotype_terms: "Standard CPIC Metabolizer Classification",
    units: "SI (Standard International)",
    date_format: "YYYY-MM-DD (ISO 8601)",
    time_zone: "UTC / Local Clinical Workstation",
    session_timeout_mins: 30,
    mfa_enforced: false,
    retention_years: 7,
    test_mode: false,
    ehr_fhir_endpoint: "",
  });

  const [pgxGovernance, setPgxGovernance] = useState({
    report_rule_mode: "approved_only",
    ai_fallback_enabled: false,
    ai_free_recall_enabled: false,
    clinpgx_content_enabled: true,
    ai_max_items_per_report: 25,
    ai_enabled: false,
    ai_dpa_reference: "",
    audit_updated_at: null,
    audit_updated_by: null,
    warnings: [],
  });
  const [savingGovernance, setSavingGovernance] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [res, govRes] = await Promise.all([
        apiFetch("/api/admin/settings", {}, token),
        apiFetch("/api/admin/organization/ai-settings", {}, token),
      ]);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to fetch platform settings.");
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      if (data.settings) {
        setSettings((prev) => ({ ...prev, ...data.settings }));
      }
      if (govRes.ok) {
        const govData = await govRes.json();
        setPgxGovernance((prev) => ({ ...prev, ...govData }));
      }
    } catch (err) {
      setError(err.message || "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleChange = (field, value) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setSaveSuccessMsg("");

    if (!settings.organization_name?.trim()) {
      setError("Hospital / Institution Name is required.");
      return;
    }
    const directorErr = validateName(settings.director_name, "Clinical Medical Director");
    if (directorErr) {
      setError(directorErr);
      return;
    }
    const timeoutErr = validateNumeric(settings.session_timeout_mins, "Session timeout", {
      min: 5,
      max: 240,
      required: true,
      allowDecimal: false,
    });
    if (timeoutErr) {
      setError(timeoutErr);
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to save settings.");
      setSaveSuccessMsg("Platform settings saved and applied to active clinical instance.");
      setTimeout(() => setSaveSuccessMsg(""), 4000);
    } catch (err) {
      setError(err.message || "Error saving settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="uam-page-container">
      <div className="uam-header-card">
        <div className="uam-header-left">
          <div className="uam-header-icon-box">
            <SettingsIcon size={28} className="uam-header-icon" />
          </div>
          <div>
            <div className="uam-header-badge">Governance & Configuration</div>
            <h1 className="uam-title">Enterprise Platform Settings</h1>
            <p className="uam-subtitle">
              Manage clinical institution identity, accreditation profiles, CPIC/DPWG guideline defaults,
              security policies, and HL7 FHIR interoperability endpoints.
            </p>
          </div>
        </div>

        <div className="uam-header-actions">
          <button className="uam-refresh-btn" onClick={loadSettings} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="uam-toast-success" role="status" aria-live="polite">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {error && (
        <div className="uam-toast-error" role="alert" aria-live="assertive" data-testid="settings-error-banner">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }} noValidate>
        <div className="uam-user-list-card" style={{ padding: "1.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1.25rem", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.75rem" }}>
            <Building2 size={20} color="#059669" />
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
              1. Institutional Identity & Quality Accreditation
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.2rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Hospital / Institution Name
              </label>
              <input
                type="text"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.organization_name}
                onChange={(e) => handleChange("organization_name", e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Clinical Medical Director
              </label>
              <input
                type="text"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.director_name}
                onChange={(e) => handleChange("director_name", e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Laboratory Accreditation (ISO 15189 / CAP / CLIA)
              </label>
              <input
                type="text"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.accreditation}
                onChange={(e) => handleChange("accreditation", e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Facility Operational Type
              </label>
              <select
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.organization_type}
                onChange={(e) => handleChange("organization_type", e.target.value)}
              >
                <option value="Hospital Network & Clinical Genomics Core">Hospital Network & Clinical Genomics Core</option>
                <option value="Independent Molecular Diagnostic Laboratory">Independent Molecular Diagnostic Laboratory</option>
                <option value="Specialty Outpatient Pharmacotherapy Clinic">Specialty Outpatient Pharmacotherapy Clinic</option>
                <option value="Academic Medical Center">Academic Medical Center</option>
              </select>
            </div>
          </div>
        </div>

        <div className="uam-user-list-card" style={{ padding: "1.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1.25rem", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.75rem" }}>
            <Sliders size={20} color="#059669" />
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
              2. Clinical Guideline Defaults & Measurement Units
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.2rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Primary Clinical Guideline Authority
              </label>
              <select
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.guideline_source}
                onChange={(e) => handleChange("guideline_source", e.target.value)}
              >
                <option value="CPIC (Primary) & DPWG (Consensus)">CPIC (Primary) & DPWG (Consensus)</option>
                <option value="DPWG (Royal Dutch Pharmacists Association)">DPWG (Royal Dutch Pharmacists Association)</option>
                <option value="FDA Pharmacogenetic Table Guidance">FDA Pharmacogenetic Table Guidance</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Phenotype Nomenclature Vocabulary
              </label>
              <select
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.phenotype_terms}
                onChange={(e) => handleChange("phenotype_terms", e.target.value)}
              >
                <option value="Standard CPIC Metabolizer Classification">Standard CPIC Metabolizer Classification</option>
                <option value="ClinVar / PharmVar Consensus Standard">ClinVar / PharmVar Consensus Standard</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Measurement Units
              </label>
              <select
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.units}
                onChange={(e) => handleChange("units", e.target.value)}
              >
                <option value="SI (Standard International)">SI (Standard International) - kg, cm, µmol/L</option>
                <option value="Conventional US Units">Conventional US Units - lbs, in, mg/dL</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Standard Clinical Date Display
              </label>
              <input
                type="text"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.date_format}
                onChange={(e) => handleChange("date_format", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="uam-user-list-card" style={{ padding: "1.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1.25rem", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.75rem" }}>
            <Lock size={20} color="#059669" />
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
              3. Security Controls & Interoperability
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.2rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Session Inactivity Timeout (minutes)
              </label>
              <input
                type="number"
                min="5"
                max="240"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.session_timeout_mins}
                onChange={(e) => handleChange("session_timeout_mins", Number(e.target.value))}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Audit Log Retention Policy
              </label>
              <select
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.retention_years}
                onChange={(e) => handleChange("retention_years", Number(e.target.value))}
              >
                <option value={7}>7 Years (Standard Clinical Retention)</option>
                <option value={10}>10 Years (Extended Clinical Trial / FDA)</option>
                <option value={25}>25 Years (Pediatric / Permanent Record)</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                HL7 FHIR R4 Ingestion / Export Base Endpoint
              </label>
              <input
                type="url"
                className="uam-search-input"
                style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                value={settings.ehr_fhir_endpoint}
                onChange={(e) => handleChange("ehr_fhir_endpoint", e.target.value)}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.9rem", fontWeight: 600, color: "#1e293b" }}>
                <input
                  type="checkbox"
                  checked={settings.test_mode}
                  onChange={(e) => handleChange("test_mode", e.target.checked)}
                  style={{ width: "18px", height: "18px", accentColor: "#059669" }}
                />
                <span>Enable Testing Mode (Demarcates demo records with watermark)</span>
              </label>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "0.5rem" }}>
          <button
            type="submit"
            className="uam-save-btn"
            disabled={saving}
            style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "0.75rem 1.5rem" }}
          >
            <Save size={18} />
            <span>{saving ? "Saving Changes..." : "Save Platform Settings"}</span>
          </button>
        </div>
      </form>

      <section
        aria-label="Organization PGx Knowledge and AI Governance"
        className="uam-user-list-card"
        style={{ padding: "1.5rem", marginTop: "1.5rem" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", borderBottom: "1px solid #e2e8f0", paddingBottom: "0.75rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldCheck size={20} color="#0f766e" />
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
              3. Organization PGx Knowledge &amp; AI Governance
            </h2>
          </div>
          {pgxGovernance.audit_updated_at && (
            <div style={{ fontSize: "0.78rem", color: "#475569" }} data-testid="org-governance-audit-meta">
              Last audit-logged change: <strong>{pgxGovernance.audit_updated_by || "admin"}</strong> at{" "}
              <span>{pgxGovernance.audit_updated_at}</span>
            </div>
          )}
        </div>

        {(pgxGovernance.report_rule_mode !== "approved_only" ||
          pgxGovernance.ai_fallback_enabled ||
          pgxGovernance.ai_free_recall_enabled ||
          pgxGovernance.clinpgx_content_enabled === false ||
          (pgxGovernance.warnings || []).length > 0) && (
          <div
            role="alert"
            data-testid="org-governance-warnings"
            style={{
              background: "#FFFBEB",
              border: "1.5px solid #D97706",
              borderRadius: "8px",
              padding: "0.85rem 1rem",
              color: "#78350F",
              marginBottom: "1.1rem",
              fontSize: "0.84rem",
            }}
          >
            <strong>Safety Default Deviation Warning:</strong>
            <ul style={{ margin: "0.35rem 0 0 0", paddingLeft: "1.2rem" }}>
              {pgxGovernance.report_rule_mode !== "approved_only" && (
                <li>report_rule_mode is '{pgxGovernance.report_rule_mode}' (safest default: approved_only).</li>
              )}
              {pgxGovernance.ai_fallback_enabled && (
                <li>ai_fallback_enabled is ON (safest default: OFF). De-identified drugs without a dosing rule may query Gemini when user consents.</li>
              )}
              {pgxGovernance.ai_free_recall_enabled && (
                <li>ai_free_recall_enabled is ON (safest default: OFF). Strict grounded evidence pack is bypassed when pack is empty.</li>
              )}
              {pgxGovernance.clinpgx_content_enabled === false && (
                <li>clinpgx_content_enabled is OFF (default: ON). ClinPGx/DPWG/PharmGKB content will be excluded from reports.</li>
              )}
            </ul>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
          <div>
            <label htmlFor="pgx-rule-mode-select" style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
              Report Rule Mode
            </label>
            <select
              id="pgx-rule-mode-select"
              style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
              value={pgxGovernance.report_rule_mode}
              onChange={(e) => setPgxGovernance((p) => ({ ...p, report_rule_mode: e.target.value }))}
            >
              <option value="approved_only">approved_only (Safest Default)</option>
              <option value="provisional">provisional (Includes verified draft rules; unvalidated banner)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pgx-ai-max-items" style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
              AI Item Cap Per Report
            </label>
            <input
              id="pgx-ai-max-items"
              type="number"
              min={1}
              max={100}
              style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
              value={pgxGovernance.ai_max_items_per_report}
              onChange={(e) => setPgxGovernance((p) => ({ ...p, ai_max_items_per_report: Number(e.target.value || 25) }))}
            />
          </div>

          <div>
            <label htmlFor="pgx-ai-dpa-ref" style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
              External AI DPA / BAA Reference
            </label>
            <input
              id="pgx-ai-dpa-ref"
              type="text"
              placeholder="Required if AI processing enabled"
              style={{ width: "100%", padding: "0.6rem 0.8rem", border: "1px solid #cbd5e1", borderRadius: "8px" }}
              value={pgxGovernance.ai_dpa_reference || ""}
              onChange={(e) => setPgxGovernance((p) => ({ ...p, ai_dpa_reference: e.target.value }))}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem", justifyContent: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.88rem", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={Boolean(pgxGovernance.ai_fallback_enabled)}
                onChange={(e) => setPgxGovernance((p) => ({ ...p, ai_fallback_enabled: e.target.checked, ai_enabled: e.target.checked || p.ai_enabled }))}
              />
              <span>Enable AI Fallback for Evidence-Only Drugs</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.88rem", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={Boolean(pgxGovernance.ai_free_recall_enabled)}
                onChange={(e) => setPgxGovernance((p) => ({ ...p, ai_free_recall_enabled: e.target.checked }))}
              />
              <span>Allow AI Free-Recall Mode (Default OFF)</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.88rem", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={pgxGovernance.clinpgx_content_enabled !== false}
                onChange={(e) => setPgxGovernance((p) => ({ ...p, clinpgx_content_enabled: e.target.checked }))}
              />
              <span>Enable ClinPGx / DPWG Content (CC BY-SA 4.0)</span>
            </label>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "1.1rem" }}>
          <button
            type="button"
            className="uam-save-btn"
            disabled={savingGovernance}
            onClick={async () => {
              setSavingGovernance(true);
              setError("");
              setSaveSuccessMsg("");
              try {
                const res = await apiFetch(
                  "/api/admin/organization/ai-settings",
                  {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ai_enabled: Boolean(pgxGovernance.ai_enabled),
                      ai_dpa_reference: pgxGovernance.ai_dpa_reference || null,
                      report_rule_mode: pgxGovernance.report_rule_mode,
                      ai_fallback_enabled: Boolean(pgxGovernance.ai_fallback_enabled),
                      ai_free_recall_enabled: Boolean(pgxGovernance.ai_free_recall_enabled),
                      clinpgx_content_enabled: pgxGovernance.clinpgx_content_enabled !== false,
                      ai_max_items_per_report: Number(pgxGovernance.ai_max_items_per_report || 25),
                    }),
                  },
                  token
                );
                if (!res.ok) {
                  const errInfo = await parseApiError(res, "Failed to update organization governance settings.");
                  throw new Error(errInfo.message);
                }
                const saved = await res.json();
                setPgxGovernance((prev) => ({ ...prev, ...saved }));
                setSaveSuccessMsg("Organization PGx knowledge and AI governance settings updated and audit-logged.");
              } catch (err) {
                setError(err.message || "Error updating governance settings.");
              } finally {
                setSavingGovernance(false);
              }
            }}
            style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "0.7rem 1.35rem" }}
          >
            <Save size={16} />
            <span>{savingGovernance ? "Saving Governance..." : "Save Governance Settings"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}

