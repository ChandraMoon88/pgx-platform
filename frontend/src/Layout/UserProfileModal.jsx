import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  User,
  Shield,
  Building2,
  Mail,
  Phone,
  MapPin,
  Edit2,
  Check,
  FileText,
  AlertCircle,
  Save,
  Globe,
  Info,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  LANGUAGE_CATALOG,
  getDisplayPreferences,
  isClinicalTranslationReviewed,
  setDisplayPreferences,
  setUiLanguage,
  t,
} from "../i18n";
import {
  normalizePersonName,
  normalizePhoneE164,
  validateMobile,
  validateName,
} from "../utils/validators";

const COMMON_IANA_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Africa/Cairo",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Singapore",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function getDetectedTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export default function UserProfileModal({ isOpen, onClose }) {
  const { user, isAdmin, updateProfile } = useAuth();

  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    name: user?.name || "",
    clinical_center: user?.clinical_center || "",
    clinical_center_logo: user?.clinical_center_logo || "",
    mobile: user?.mobile || "",
    address: user?.address || "",
  });
  const [prefs, setPrefs] = useState(() => {
    const stored = getDisplayPreferences();
    return {
      ...stored,
      timezone: stored.timezone || user?.default_timezone || getDetectedTimezone(),
    };
  });
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      const current = getDisplayPreferences();
      setPrefs({
        ...current,
        timezone: current.timezone || user?.default_timezone || getDetectedTimezone(),
      });
    }
  }, [isOpen, user?.default_timezone]);

  const timezoneOptions = useMemo(() => {
    const detected = user?.default_timezone || getDetectedTimezone();
    const set = new Set([...COMMON_IANA_TIMEZONES, detected, prefs.timezone].filter(Boolean));
    return Array.from(set);
  }, [prefs.timezone, user?.default_timezone]);

  if (!isOpen || !user) return null;

  const handleLanguageChange = (nextLang) => {
    const appliedLang = setUiLanguage(nextLang);
    const updated = setDisplayPreferences({ ...prefs, language: appliedLang });
    setPrefs(updated);
  };

  const handleBodyUnitsChange = (system) => {
    const isImperial = system === "imperial";
    const updated = setDisplayPreferences({
      ...prefs,
      heightUnit: isImperial ? "ft_in" : "cm",
      weightUnit: isImperial ? "lb" : "kg",
    });
    setPrefs(updated);
  };

  const handleLabUnitsChange = (labUnitSystem) => {
    const updated = setDisplayPreferences({ ...prefs, labUnitSystem });
    setPrefs(updated);
  };

  const handleTimezoneChange = (timezone) => {
    const updated = setDisplayPreferences({ ...prefs, timezone });
    setPrefs(updated);
  };

  const handleStartEdit = () => {
    setFormData({
      name: user?.name || "",
      clinical_center: user?.clinical_center || "",
      clinical_center_logo: user?.clinical_center_logo || "",
      mobile: user?.mobile || "",
      address: user?.address || "",
    });
    setErrorMsg("");
    setSuccessMsg("");
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setErrorMsg("");
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setErrorMsg("Logo image size should be under 2MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setFormData((prev) => ({ ...prev, clinical_center_logo: reader.result }));
        setErrorMsg("");
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const nameErr = validateName(formData.name, "Full Name");
    if (nameErr) {
      setErrorMsg(nameErr);
      return;
    }

    const phoneErr = validateMobile(formData.mobile, { required: false });
    if (phoneErr) {
      setErrorMsg(phoneErr);
      return;
    }

    setSaving(true);
    try {
      if (updateProfile) {
        await updateProfile({
          name: normalizePersonName(formData.name),
          clinical_center: formData.clinical_center.trim(),
          clinical_center_logo: formData.clinical_center_logo || "",
          mobile: formData.mobile.trim() ? normalizePhoneE164(formData.mobile) : "",
          address: formData.address.trim(),
        });
      }
      setSuccessMsg("Profile details saved successfully!");
      setTimeout(() => {
        setSuccessMsg("");
        setIsEditing(false);
      }, 1200);
    } catch (err) {
      setErrorMsg(err.message || "Failed to save profile changes.");
    } finally {
      setSaving(false);
    }
  };

  const bodyUnitMode = prefs.heightUnit === "ft_in" || prefs.weightUnit === "lb" ? "imperial" : "si";
  const currentLangMeta = LANGUAGE_CATALOG[prefs.language] || LANGUAGE_CATALOG.en;
  const clinicalReviewed = isClinicalTranslationReviewed(prefs.language);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 999999,
        padding: "1rem",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-profile-modal-title"
        style={{
          background: "var(--surface-card)",
          borderRadius: "16px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          maxWidth: "600px",
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          position: "relative",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            position: "absolute",
            top: "1.25rem",
            insetInlineEnd: "1.25rem",
            background: "rgba(255, 255, 255, 0.9)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "50%",
            width: "36px",
            height: "36px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-secondary)",
            cursor: "pointer",
            zIndex: 10,
          }}
          aria-label="Close"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div
          style={{
            background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
            padding: "2rem 2rem 1.75rem",
            color: "#FFFFFF",
            borderTopLeftRadius: "16px",
            borderTopRightRadius: "16px",
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
          }}
        >
          <div
            style={{
              width: "68px",
              height: "68px",
              borderRadius: "50%",
              background: "var(--surface-card)",
              border: "2.5px solid rgba(255,255,255,0.8)",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              flexShrink: 0,
              padding: "3px",
            }}
          >
            {(isEditing ? formData.clinical_center_logo : user.clinical_center_logo) ? (
              <img
                src={isEditing ? formData.clinical_center_logo : user.clinical_center_logo}
                alt="Logo"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : isAdmin ? (
              <Shield size={32} color="#059669" aria-hidden="true" />
            ) : (
              <User size={32} color="#059669" aria-hidden="true" />
            )}
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem", flexWrap: "wrap" }}>
              <span
                style={{
                  background: isAdmin ? "rgba(245, 158, 11, 0.25)" : "rgba(255, 255, 255, 0.2)",
                  color: "#FFFFFF",
                  border: "1px solid rgba(255, 255, 255, 0.35)",
                  borderRadius: "9999px",
                  padding: "0.2rem 0.65rem",
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                {isAdmin ? "System Administrator" : "Clinical Prescriber"}
              </span>
              <span
                style={{
                  background: "rgba(16, 185, 129, 0.35)",
                  color: "#A7F3D0",
                  border: "1px solid #34D399",
                  borderRadius: "9999px",
                  padding: "0.2rem 0.6rem",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                }}
              >
                Active Account
              </span>
            </div>
            <h2
              id="user-profile-modal-title"
              style={{ fontSize: "1.45rem", fontWeight: 900, margin: "0.2rem 0", color: "#FFFFFF", letterSpacing: "-0.01em" }}
            >
              {user.name || user.email?.split("@")[0]}
            </h2>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#D1FAE5" }}>
              {user.clinical_center || "Clinical Pharmacogenomics Practice"}
            </p>
          </div>
        </div>

        <div style={{ padding: "1.75rem 2rem 2rem" }}>
          {successMsg && (
            <div
              role="status"
              aria-live="polite"
              style={{
                background: "var(--accent-soft)",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-primary)",
                padding: "0.75rem 1rem",
                borderRadius: "8px",
                fontSize: "0.88rem",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                marginBottom: "1.25rem",
              }}
            >
              <Check size={18} color="#059669" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              aria-live="assertive"
              data-testid="profile-modal-error"
              style={{
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                color: "var(--badge-danger-fg)",
                padding: "0.75rem 1rem",
                borderRadius: "8px",
                fontSize: "0.88rem",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                marginBottom: "1.25rem",
              }}
            >
              <AlertCircle size={18} color="#DC2626" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!isEditing ? (
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem", marginBottom: "1.25rem" }}>
                <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-secondary)", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <User size={14} color="#059669" aria-hidden="true" />
                    <span>Clinician Name</span>
                  </div>
                  <div style={{ fontSize: "0.98rem", fontWeight: 800, color: "var(--text-primary)" }}>
                    {user.name || "Attending Clinician"}
                  </div>
                </div>

                <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-secondary)", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <Mail size={14} color="#059669" aria-hidden="true" />
                    <span>Email Address</span>
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--text-primary)", wordBreak: "break-all" }}>
                    {user.email}
                  </div>
                </div>

                <div style={{ gridColumn: "1 / -1", background: "var(--accent-soft)", border: "1px solid var(--border-subtle)", padding: "1rem 1.15rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.4rem", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-primary)", fontSize: "0.8rem", fontWeight: 800, textTransform: "uppercase" }}>
                      <Building2 size={16} color="#059669" aria-hidden="true" />
                      <span>Diagnostic Center / Hospital (Report Branding)</span>
                    </div>
                    <span style={{ fontSize: "0.72rem", background: "#DCFCE7", color: "#14532D", padding: "2px 8px", borderRadius: "9999px", fontWeight: 800 }}>
                      Report Title
                    </span>
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 900, color: "var(--text-primary)", textTransform: "uppercase" }}>
                    {user.clinical_center || "Standard Platform Branding"}
                  </div>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "0.8rem", color: "#166534", lineHeight: 1.4 }}>
                    {user.clinical_center
                      ? "This institution name is dynamically featured on your generated PGx reports and exported PDF/Word documents."
                      : "No custom diagnostic center set. Reports currently use official platform credentials."}
                  </p>
                </div>

                <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-secondary)", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <Phone size={14} color="#059669" aria-hidden="true" />
                    <span>Contact Phone</span>
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)" }}>
                    {user.mobile || "Not specified"}
                  </div>
                </div>

                <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-secondary)", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <FileText size={14} color="#059669" aria-hidden="true" />
                    <span>PGx Analysis Quota</span>
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "var(--text-primary)" }}>
                    {user.analysis_count || 0} / {user.analysis_limit || 5} Reports used
                  </div>
                </div>

                {user.address && (
                  <div style={{ gridColumn: "1 / -1", background: "var(--surface-card)", border: "1px solid var(--border-subtle)", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--text-secondary)", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                      <MapPin size={14} color="#059669" aria-hidden="true" />
                      <span>Clinic / Practice Address</span>
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                      {user.address}
                    </div>
                  </div>
                )}
              </div>

              <section
                aria-labelledby="pref-section-heading"
                style={{
                  background: "var(--surface-card)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "12px",
                  padding: "1rem 1.15rem",
                  marginBottom: "1.25rem",
                }}
              >
                <div id="pref-section-heading" style={{ display: "flex", alignItems: "center", gap: "0.45rem", color: "var(--text-primary)", fontSize: "0.85rem", fontWeight: 800, marginBottom: "0.85rem" }}>
                  <Globe size={16} color="#059669" aria-hidden="true" />
                  <span>{t("language_and_units", "Language, Display Units & Timezone", prefs.language)}</span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.85rem" }}>
                  <div>
                    <label htmlFor="pref-language" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "0.3rem" }}>
                      Language ({currentLangMeta.dir.toUpperCase()})
                    </label>
                    <select
                      id="pref-language"
                      value={prefs.language}
                      onChange={(e) => handleLanguageChange(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.7rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", background: "var(--surface-card)", fontSize: "0.86rem" }}
                    >
                      <option value="en">English (en)</option>
                      <option value="hi">हिन्दी — Hindi (hi)</option>
                      <option value="ar">العربية — Arabic [RTL] (ar)</option>
                      <option value="es">Español — Spanish (es)</option>
                      <option value="fr">Français — French (fr)</option>
                      <option value="pt">Português — Portuguese (pt)</option>
                      <option value="zh">中文 — Chinese (zh)</option>
                      <option value="bn">বাংলা — Bengali (bn)</option>
                      <option value="ta">தமிழ் — Tamil (ta)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pref-body-units" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "0.3rem" }}>
                      Height / Weight Units
                    </label>
                    <select
                      id="pref-body-units"
                      value={bodyUnitMode}
                      onChange={(e) => handleBodyUnitsChange(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.7rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", background: "var(--surface-card)", fontSize: "0.86rem" }}
                    >
                      <option value="si">SI (cm / kg)</option>
                      <option value="imperial">Imperial (ft-in / lb)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pref-lab-units" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "0.3rem" }}>
                      Lab Units
                    </label>
                    <select
                      id="pref-lab-units"
                      value={prefs.labUnitSystem}
                      onChange={(e) => handleLabUnitsChange(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.7rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", background: "var(--surface-card)", fontSize: "0.86rem" }}
                    >
                      <option value="si">SI (mmol/L)</option>
                      <option value="conventional">Conventional (mg/dL)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pref-timezone" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "0.3rem" }}>
                      Timezone (IANA)
                    </label>
                    <select
                      id="pref-timezone"
                      value={prefs.timezone}
                      onChange={(e) => handleTimezoneChange(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.7rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", background: "var(--surface-card)", fontSize: "0.86rem" }}
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!clinicalReviewed && (
                  <div
                    role="note"
                    style={{
                      marginTop: "0.75rem",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "0.45rem",
                      background: "#FFFBEB",
                      border: "1px solid #FDE68A",
                      color: "#78350F",
                      padding: "0.55rem 0.75rem",
                      borderRadius: "8px",
                      fontSize: "0.78rem",
                      lineHeight: 1.4,
                    }}
                  >
                    <Info size={15} style={{ flexShrink: 0, marginTop: "1px" }} aria-hidden="true" />
                    <span>
                      {t("clinical_review_pending_notice", "", prefs.language)}
                    </span>
                  </div>
                )}
              </section>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid #E2E8F0" }}>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: "0.65rem 1.25rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--surface-card)",
                    color: "var(--text-secondary)",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                  }}
                >
                  {t("close", "Close", prefs.language)}
                </button>
                <button
                  type="button"
                  onClick={handleStartEdit}
                  style={{
                    padding: "0.65rem 1.45rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#059669",
                    color: "#FFFFFF",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)",
                  }}
                >
                  <Edit2 size={16} aria-hidden="true" />
                  <span>Edit Profile Details</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave} noValidate>
              <div style={{ display: "flex", flexDirection: "column", gap: "1.1rem", marginBottom: "1.75rem" }}>
                <div>
                  <label htmlFor="profile-edit-name" style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                    Full Name *
                  </label>
                  <input
                    id="profile-edit-name"
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Dr. José Núñez / आर्यन"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid var(--border-subtle)",
                      fontSize: "0.9rem",
                      boxSizing: "border-box",
                    }}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="profile-edit-center" style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-primary)", marginBottom: "0.35rem" }}>
                    Diagnostic Center / Hospital Name (Report Title)
                  </label>
                  <input
                    id="profile-edit-center"
                    type="text"
                    value={formData.clinical_center}
                    onChange={(e) => setFormData({ ...formData, clinical_center: e.target.value })}
                    placeholder="e.g. City Diagnostics, Care PGx Lab"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid #86EFAC",
                      fontSize: "0.9rem",
                      boxSizing: "border-box",
                      background: "var(--accent-soft)",
                    }}
                  />
                  <span style={{ fontSize: "0.76rem", color: "#166534", marginTop: "3px", display: "block" }}>
                    This name will be dynamically displayed as the institutional header on all your patient reports and PDF/Word exports.
                  </span>
                </div>

                <div>
                  <label htmlFor="profile-edit-logo" style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                    Center / Practice Logo
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                    <div
                      style={{
                        width: "54px",
                        height: "54px",
                        borderRadius: "8px",
                        border: "1.5px solid var(--border-subtle)",
                        background: "var(--surface-card)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        padding: "2px",
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={formData.clinical_center_logo || "/tectum-logo.png"}
                        alt="Preview"
                        style={{ width: "100%", height: "100%", objectFit: "contain" }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <input
                        id="profile-edit-logo"
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}
                      />
                      <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px" }}>
                        Upload PNG, JPG, or SVG under 2MB. Leave blank to use standard platform crest.
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="profile-edit-mobile" style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                    Phone Number (Optional, E.164)
                  </label>
                  <input
                    id="profile-edit-mobile"
                    type="tel"
                    value={formData.mobile}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    placeholder="e.g. +44 20 7946 0958"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid var(--border-subtle)",
                      fontSize: "0.9rem",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="profile-edit-address" style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                    Practice / Clinic Address (Optional)
                  </label>
                  <input
                    id="profile-edit-address"
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Free-form clinic or hospital address"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid var(--border-subtle)",
                      fontSize: "0.9rem",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid #E2E8F0" }}>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={saving}
                  style={{
                    padding: "0.65rem 1.25rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--surface-card)",
                    color: "var(--text-secondary)",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                  }}
                >
                  {t("cancel", "Cancel", prefs.language)}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: "0.65rem 1.45rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#059669",
                    color: "#FFFFFF",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: saving ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)",
                  }}
                >
                  <Save size={16} aria-hidden="true" />
                  <span>{saving ? "Saving Changes..." : "Save Profile Changes"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
