import React, { useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Building2,
  ShieldCheck,
  Clock,
  Database,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sliders,
  FileText,
  Lock
} from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import "./UserAccessManagement.css";

export default function Settings() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState("");
  const [error, setError] = useState("");

  const [settings, setSettings] = useState({
    organization_name: "PharmaSafe Hospital & Precision Genomics Network",
    director_name: "Dr. Sarah Jenkins, MD, PhD, FACMG",
    accreditation: "ISO 15189 / CAP Accredited Genomics Core",
    organization_type: "Hospital Network & Clinical Genomics Core",
    guideline_source: "CPIC (Primary) & DPWG (Consensus)",
    phenotype_terms: "Standard CPIC Metabolizer Classification",
    units: "SI (Standard International)",
    date_format: "YYYY-MM-DD (ISO 8601)",
    time_zone: "UTC / Local Clinical Workstation",
    session_timeout_mins: 30,
    mfa_enforced: false,
    retention_years: 7,
    test_mode: false,
    ehr_fhir_endpoint: "https://fhir.pharmasafe-network.org/r4",
  });

  const loadSettings = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/settings", {}, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Unable to fetch platform settings.");
      if (data.settings) {
        setSettings(data.settings);
      }
    } catch (err) {
      setError(err.message || "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, [token]);

  const handleChange = (field, value) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (!settings.organization_name?.trim()) {
      alert("Validation Error: Hospital / Institution Name is required.");
      return;
    }
    if (!settings.director_name?.trim()) {
      alert("Validation Error: Clinical Medical Director is required.");
      return;
    }
    if (settings.session_timeout_mins == null || !/^\d+$/.test(String(settings.session_timeout_mins)) || settings.session_timeout_mins < 5 || settings.session_timeout_mins > 240) {
      alert("Validation Error: Session timeout must be a valid number between 5 and 240 minutes.");
      return;
    }

    setSaving(true);
    setError("");
    setSaveSuccessMsg("");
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
      {/* Header */}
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
        <div className="uam-toast-success">
          <CheckCircle2 size={18} />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {error && (
        <div className="uam-toast-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        {/* Section 1: Organization Identity & Accreditation */}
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

        {/* Section 2: Clinical Guidelines & Nomenclature */}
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

        {/* Section 3: Security, Governance & Audit */}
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

        {/* Save Bar */}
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
    </div>
  );
}

