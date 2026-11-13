import React, { useState } from "react";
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
  Upload,
  FileText,
  AlertCircle,
  Save,
  RotateCcw
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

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
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen || !user) return null;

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
    if (!formData.name.trim()) {
      setErrorMsg("Full Name is required.");
      alert("Full Name is required.");
      return;
    }
    if (/\d/.test(formData.name)) {
      setErrorMsg("Full Name must contain only alphabets and spaces. Numbers are not allowed.");
      alert("Full Name must contain only alphabets and spaces. Numbers are not allowed.");
      return;
    }
    if (formData.mobile && !/^\d{10}$/.test(formData.mobile.trim())) {
      setErrorMsg("Mobile number must contain exactly 10 digits.");
      alert("Mobile number must contain exactly 10 digits.");
      return;
    }

    setSaving(true);
    setErrorMsg("");
    try {
      if (updateProfile) {
        await updateProfile({
          name: formData.name.trim(),
          clinical_center: formData.clinical_center.trim(),
          clinical_center_logo: formData.clinical_center_logo || "",
          mobile: formData.mobile.trim(),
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

  return (
    <div style={{
      position: "fixed",
      inset: 0,
      background: "rgba(15, 23, 42, 0.65)",
      backdropFilter: "blur(4px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 999999,
      padding: "1rem"
    }}>
      <div style={{
        background: "#FFFFFF",
        borderRadius: "16px",
        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
        maxWidth: "580px",
        width: "100%",
        maxHeight: "92vh",
        overflowY: "auto",
        position: "relative",
        border: "1px solid #E2E8F0"
      }}>
        <button
          type="button"
          onClick={onClose}
          style={{
            position: "absolute",
            top: "1.25rem",
            right: "1.25rem",
            background: "rgba(255, 255, 255, 0.8)",
            border: "1px solid #E2E8F0",
            borderRadius: "50%",
            width: "32px",
            height: "32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#64748B",
            cursor: "pointer",
            zIndex: 10
          }}
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div style={{
          background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
          padding: "2rem 2rem 1.75rem",
          color: "#FFFFFF",
          borderTopLeftRadius: "16px",
          borderTopRightRadius: "16px",
          display: "flex",
          alignItems: "center",
          gap: "1.25rem"
        }}>
          <div style={{
            width: "68px",
            height: "68px",
            borderRadius: "50%",
            background: "#FFFFFF",
            border: "2.5px solid rgba(255,255,255,0.8)",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            flexShrink: 0,
            padding: "3px"
          }}>
            {(isEditing ? formData.clinical_center_logo : user.clinical_center_logo) ? (
              <img
                src={isEditing ? formData.clinical_center_logo : user.clinical_center_logo}
                alt="Logo"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : isAdmin ? (
              <Shield size={32} color="#059669" />
            ) : (
              <User size={32} color="#059669" />
            )}
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <span style={{
                background: isAdmin ? "rgba(245, 158, 11, 0.25)" : "rgba(255, 255, 255, 0.2)",
                color: "#FFFFFF",
                border: "1px solid rgba(255, 255, 255, 0.35)",
                borderRadius: "9999px",
                padding: "0.2rem 0.65rem",
                fontSize: "0.74rem",
                fontWeight: 800,
                letterSpacing: "0.04em",
                textTransform: "uppercase"
              }}>
                {isAdmin ? "System Administrator" : "Clinical Prescriber"}
              </span>
              <span style={{
                background: "rgba(16, 185, 129, 0.35)",
                color: "#A7F3D0",
                border: "1px solid #34D399",
                borderRadius: "9999px",
                padding: "0.2rem 0.6rem",
                fontSize: "0.74rem",
                fontWeight: 700
              }}>
                Active Account
              </span>
            </div>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, margin: "0.2rem 0", color: "#FFFFFF", letterSpacing: "-0.01em" }}>
              Dr. {user.name || user.email?.split("@")[0]}
            </h2>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#D1FAE5" }}>
              {user.clinical_center || "Clinical Pharmacogenomics Practice"}
            </p>
          </div>
        </div>

        <div style={{ padding: "1.75rem 2rem 2rem" }}>
          {successMsg && (
            <div style={{
              background: "#ECFDF5",
              border: "1px solid #A7F3D0",
              color: "#065F46",
              padding: "0.75rem 1rem",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              marginBottom: "1.25rem"
            }}>
              <Check size={18} color="#059669" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div style={{
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#991B1B",
              padding: "0.75rem 1rem",
              borderRadius: "8px",
              fontSize: "0.88rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              marginBottom: "1.25rem"
            }}>
              <AlertCircle size={18} color="#DC2626" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!isEditing ? (
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.5rem" }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#64748B", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <User size={14} color="#059669" />
                    <span>Clinician Name</span>
                  </div>
                  <div style={{ fontSize: "0.98rem", fontWeight: 800, color: "#0F172A" }}>
                    Dr. {user.name || "Attending Clinician"}
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#64748B", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <Mail size={14} color="#059669" />
                    <span>Email Address</span>
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#0F172A", wordBreak: "break-all" }}>
                    {user.email}
                  </div>
                </div>

                <div style={{ gridColumn: "1 / -1", background: "#F0FDF4", border: "1px solid #BBF7D0", padding: "1rem 1.15rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.4rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#065F46", fontSize: "0.8rem", fontWeight: 800, textTransform: "uppercase" }}>
                      <Building2 size={16} color="#059669" />
                      <span>Diagnostic Center / Hospital (Report Branding)</span>
                    </div>
                    <span style={{ fontSize: "0.72rem", background: "#DCFCE7", color: "#14532D", padding: "2px 8px", borderRadius: "9999px", fontWeight: 800 }}>
                      Report Title
                    </span>
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 900, color: "#064E3B", textTransform: "uppercase" }}>
                    {user.clinical_center || "Standard Platform Branding (PharmaSafe PGx™)"}
                  </div>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "0.8rem", color: "#166534", lineHeight: 1.4 }}>
                    {user.clinical_center
                      ? "This institution name is dynamically featured on your generated PGx reports and exported PDF/Word documents."
                      : "No custom diagnostic center set. Reports currently use official platform credentials."}
                  </p>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#64748B", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <Phone size={14} color="#059669" />
                    <span>Contact Phone</span>
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A" }}>
                    {user.mobile || "Not specified"}
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#64748B", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                    <FileText size={14} color="#059669" />
                    <span>PGx Analysis Quota</span>
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#0F172A" }}>
                    {user.analysis_count || 0} / {user.analysis_limit || 5} Reports used
                  </div>
                </div>

                {user.address && (
                  <div style={{ gridColumn: "1 / -1", background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "0.85rem 1rem", borderRadius: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#64748B", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.3rem" }}>
                      <MapPin size={14} color="#059669" />
                      <span>Clinic / Practice Address</span>
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "#334155" }}>
                      {user.address}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid #E2E8F0" }}>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: "0.65rem 1.25rem",
                    borderRadius: "8px",
                    border: "1px solid #CBD5E1",
                    background: "#FFFFFF",
                    color: "#475569",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer"
                  }}
                >
                  Close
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
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)"
                  }}
                >
                  <Edit2 size={16} />
                  <span>Edit Profile Details</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave}>
              <div style={{ display: "flex", flexDirection: "column", gap: "1.1rem", marginBottom: "1.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/\d/.test(val)) {
                        alert("Full Name must contain only alphabets and spaces. Numbers are not allowed.");
                        setFormData({ ...formData, name: val.replace(/\d/g, "") });
                      } else {
                        setFormData({ ...formData, name: val });
                      }
                    }}
                    placeholder="e.g. Dr. Harsha Vardhan"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      fontSize: "0.9rem",
                      boxSizing: "border-box"
                    }}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#065F46", marginBottom: "0.35rem" }}>
                    Diagnostic Center / Hospital Name (Report Title)
                  </label>
                  <input
                    type="text"
                    value={formData.clinical_center}
                    onChange={(e) => setFormData({ ...formData, clinical_center: e.target.value })}
                    placeholder="e.g. Apollo Hospitals, City Diagnostics, Care PGx Lab"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid #86EFAC",
                      fontSize: "0.9rem",
                      boxSizing: "border-box",
                      background: "#F0FDF4"
                    }}
                  />
                  <span style={{ fontSize: "0.76rem", color: "#166534", marginTop: "3px", display: "block" }}>
                    This name will be dynamically displayed as the institutional header on all your patient reports and PDF/Word exports.
                  </span>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                    Center / Practice Logo
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                    <div style={{
                      width: "54px",
                      height: "54px",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      background: "#F8FAFC",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      padding: "2px",
                      flexShrink: 0
                    }}>
                      <img
                        src={formData.clinical_center_logo || "/tectum-logo.png"}
                        alt="Preview"
                        style={{ width: "100%", height: "100%", objectFit: "contain" }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        style={{ fontSize: "0.82rem", color: "#475569" }}
                      />
                      <div style={{ fontSize: "0.75rem", color: "#94A3B8", marginTop: "3px" }}>
                        Upload PNG, JPG, or SVG under 2MB. Leave blank to use standard platform crest.
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                    Mobile Phone
                  </label>
                  <input
                    type="text"
                    value={formData.mobile}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/\D/.test(val)) {
                        alert("Mobile number must contain only numbers. Alphabets and symbols are not allowed.");
                        setFormData({ ...formData, mobile: val.replace(/\D/g, "") });
                      } else {
                        setFormData({ ...formData, mobile: val });
                      }
                    }}
                    placeholder="e.g. 9876543210"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      fontSize: "0.9rem",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 800, color: "#334155", marginBottom: "0.35rem" }}>
                    Practice / Clinic Address
                  </label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="e.g. Suite 400, Medical Arts Building, Hyderabad"
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      fontSize: "0.9rem",
                      boxSizing: "border-box"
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
                    border: "1px solid #CBD5E1",
                    background: "#FFFFFF",
                    color: "#475569",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer"
                  }}
                >
                  Cancel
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
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)"
                  }}
                >
                  <Save size={16} />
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
