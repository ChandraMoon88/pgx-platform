import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  User,
  Mail,
  Lock,
  Phone,
  MapPin,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Building2,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  hasControlChars,
  normalizePersonName,
  normalizePhoneE164,
  validateEmail,
  validateMobile,
  validateName,
} from "../utils/validators";
import "./Auth.css";

export default function Signup() {
  const navigate = useNavigate();
  const { signup } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [clinicalCenter, setClinicalCenter] = useState("");
  const [clinicalCenterLogo, setClinicalCenterLogo] = useState("");
  const [inviteCode, setInviteCode] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorList, setErrorList] = useState([]);
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Logo image size should be under 2MB.");
      setFieldErrors((prev) => ({ ...prev, logo: "Logo image size should be under 2MB." }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, logo: "" }));
    const reader = new FileReader();
    reader.onload = (event) => {
      setClinicalCenterLogo(event.target?.result || "");
    };
    reader.readAsDataURL(file);
  };

  const validateField = (field, value) => {
    let err = "";
    if (field === "name") {
      err = validateName(value, "Full Name");
    } else if (field === "email") {
      err = validateEmail(value, { required: true });
    } else if (field === "mobile") {
      err = validateMobile(value, { required: false });
    } else if (field === "password") {
      if (!value || value.length < 4) {
        err = "Password must be at least 4 characters.";
      }
    } else if (field === "confirmPassword") {
      if (value !== password) {
        err = "Passwords do not match.";
      }
    } else if (field === "address") {
      if (value && hasControlChars(value)) {
        err = "Address cannot contain control characters.";
      }
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setErrorList([]);
    setSuccess("");

    const nameErr = validateField("name", name);
    const emailErr = validateField("email", email);
    const mobileErr = validateField("mobile", mobile);
    const passErr = validateField("password", password);
    const confirmErr = validateField("confirmPassword", confirmPassword);
    const addrErr = validateField("address", address);

    const errors = [nameErr, emailErr, mobileErr, passErr, confirmErr, addrErr].filter(Boolean);
    if (errors.length > 0) {
      setError("Please fix the validation errors below.");
      setErrorList(errors);
      return;
    }

    const normalizedName = normalizePersonName(name);
    const normalizedPhone = mobile.trim() ? normalizePhoneE164(mobile) : "";

    setLoading(true);
    try {
      const res = await signup({
        name: normalizedName,
        email: email.trim().normalize("NFC"),
        password,
        mobile: normalizedPhone,
        address: address.trim(),
        clinical_center: clinicalCenter.trim(),
        clinical_center_logo: clinicalCenterLogo,
        invite_code: inviteCode,
      });

      if (res?.pending_approval) {
        setSuccess(
          res.message ||
            "Account registered cleanly in your organization! An administrator must approve your account before login."
        );
      } else {
        setSuccess("Account registered successfully! Standard Gene-to-Drug access provisioned.");
        setTimeout(() => {
          navigate("/pgx-report");
        }, 1200);
      }
    } catch (err) {
      setError(err.message || "Failed to create account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-top-nav">
        <div className="auth-brand-link">
          <div className="auth-logo-box" style={{ background: "#ffffff", border: "1px solid #d1fae5", padding: "3px" }}>
            <img src="/tectum-logo.png" alt="Tectum Logo" style={{ width: 22, height: 22, objectFit: "contain" }} />
          </div>
          <div>
            <div className="auth-brand-name">Tectum Techno Space</div>
            <div className="auth-brand-sub">PharmaSafe PGx™ Clinical CDS</div>
          </div>
        </div>
      </div>

      <div className="auth-card" style={{ maxWidth: "620px" }}>
        <div className="auth-header">
          <div className="auth-kicker">Clinical Access Registration</div>
          <h1 className="auth-title">Create Clinician Account</h1>
          <p className="auth-desc">
            Register to access precision medication safety and pharmacogenomic intelligence.
          </p>
        </div>

        {(error || errorList.length > 0) && (
          <div className="auth-alert error" role="alert" aria-live="assertive" data-testid="signup-error-banner">
            <AlertCircle size={16} aria-hidden="true" />
            <div>
              <span>{error || "Please review the highlighted fields."}</span>
              {errorList.length > 0 && (
                <ul style={{ margin: "4px 0 0 0", paddingInlineStart: "1.2rem", fontWeight: 500 }}>
                  {errorList.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {success && (
          <div className="auth-alert success" role="status" aria-live="polite">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form-grid" noValidate>
          <div className="auth-field-group span-2">
            <label htmlFor="signup-name">Full Name *</label>
            <div className="auth-input-wrapper" style={fieldErrors.name ? { borderColor: "#dc2626" } : {}}>
              <User size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-name"
                type="text"
                className="auth-input"
                placeholder="e.g. Dr. José Núñez / आर्यन / 李明"
                value={name}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "signup-name-error" : undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  validateField("name", val);
                }}
                onBlur={(e) => {
                  const normalized = normalizePersonName(e.target.value);
                  setName(normalized);
                  validateField("name", normalized);
                }}
                required
              />
            </div>
            {fieldErrors.name && (
              <div id="signup-name-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.name}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label htmlFor="signup-email">Email Address *</label>
            <div className="auth-input-wrapper" style={fieldErrors.email ? { borderColor: "#dc2626" } : {}}>
              <Mail size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-email"
                type="email"
                className="auth-input"
                placeholder="clinician@hospital.org"
                value={email}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  validateField("email", e.target.value);
                }}
                onBlur={(e) => validateField("email", e.target.value)}
                required
              />
            </div>
            {fieldErrors.email && (
              <div id="signup-email-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.email}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label htmlFor="signup-mobile">Phone Number (Optional, E.164)</label>
            <div className="auth-input-wrapper" style={fieldErrors.mobile ? { borderColor: "#dc2626" } : {}}>
              <Phone size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-mobile"
                type="tel"
                className="auth-input"
                placeholder="e.g. +44 20 7946 0958"
                value={mobile}
                aria-invalid={Boolean(fieldErrors.mobile)}
                aria-describedby={fieldErrors.mobile ? "signup-mobile-error" : undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setMobile(val);
                  validateField("mobile", val);
                }}
                onBlur={(e) => validateField("mobile", e.target.value)}
              />
            </div>
            {fieldErrors.mobile && (
              <div id="signup-mobile-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.mobile}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label htmlFor="signup-password">Password *</label>
            <div className="auth-input-wrapper" style={fieldErrors.password ? { borderColor: "#dc2626" } : {}}>
              <Lock size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-password"
                type="password"
                className="auth-input"
                placeholder="Enter secure password"
                value={password}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "signup-password-error" : undefined}
                onChange={(e) => {
                  setPassword(e.target.value);
                  validateField("password", e.target.value);
                }}
                onBlur={(e) => validateField("password", e.target.value)}
                required
              />
            </div>
            {fieldErrors.password && (
              <div id="signup-password-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.password}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label htmlFor="signup-confirm-password">Confirm Password *</label>
            <div className="auth-input-wrapper" style={fieldErrors.confirmPassword ? { borderColor: "#dc2626" } : {}}>
              <Lock size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-confirm-password"
                type="password"
                className="auth-input"
                placeholder="Re-enter password"
                value={confirmPassword}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={fieldErrors.confirmPassword ? "signup-confirm-error" : undefined}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  validateField("confirmPassword", e.target.value);
                }}
                onBlur={(e) => validateField("confirmPassword", e.target.value)}
                required
              />
            </div>
            {fieldErrors.confirmPassword && (
              <div id="signup-confirm-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.confirmPassword}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group span-2">
            <label htmlFor="signup-address">Clinic / Practice Address (Optional)</label>
            <div className="auth-input-wrapper" style={fieldErrors.address ? { borderColor: "#dc2626" } : {}}>
              <MapPin size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-address"
                type="text"
                className="auth-input"
                placeholder="Free-form clinic or institution address (optional)"
                value={address}
                aria-invalid={Boolean(fieldErrors.address)}
                aria-describedby={fieldErrors.address ? "signup-address-error" : undefined}
                onChange={(e) => {
                  setAddress(e.target.value);
                  validateField("address", e.target.value);
                }}
                onBlur={(e) => validateField("address", e.target.value)}
              />
            </div>
            {fieldErrors.address && (
              <div id="signup-address-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{fieldErrors.address}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group span-2" style={{
            background: "#F8FAFC",
            border: "1.5px dashed #CBD5E1",
            borderRadius: "10px",
            padding: "1rem 1.25rem",
            marginTop: "0.25rem"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "0.35rem" }}>
              <Building2 size={16} color="#059669" aria-hidden="true" />
              <label htmlFor="signup-clinical-center" style={{ fontWeight: 800, color: "#064E3B", fontSize: "0.88rem", margin: 0 }}>
                Diagnostic Center / Clinical Practice Name (Optional)
              </label>
            </div>
            <p style={{ fontSize: "0.78rem", color: "#475569", margin: "0 0 0.75rem 0", lineHeight: 1.45 }}>
              Enter your clinical diagnostic center or hospital name. This will be featured as the institutional header &amp; title on your generated patient PGx reports.
            </p>

            <div className="auth-input-wrapper" style={{ background: "#FFFFFF", marginBottom: "0.85rem" }}>
              <Building2 size={16} className="auth-field-icon" aria-hidden="true" />
              <input
                id="signup-clinical-center"
                type="text"
                className="auth-input"
                placeholder="e.g. City Precision Genomics Center"
                value={clinicalCenter}
                onChange={(e) => setClinicalCenter(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: "0.8rem", fontWeight: 700, color: "#334155", display: "block", marginBottom: "0.35rem" }}>
                Diagnostic Center Logo (Optional)
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexWrap: "wrap" }}>
                <input
                  type="file"
                  id="center-logo-upload"
                  accept="image/png, image/jpeg, image/svg+xml, image/webp"
                  style={{ display: "none" }}
                  onChange={handleLogoUpload}
                />
                <label
                  htmlFor="center-logo-upload"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "0.45rem 0.95rem",
                    borderRadius: "6px",
                    background: "#FFFFFF",
                    border: "1px solid #CBD5E1",
                    color: "#0F172A",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.04)"
                  }}
                >
                  <Upload size={14} color="#059669" aria-hidden="true" />
                  <span>{clinicalCenterLogo ? "Change Logo Image" : "Upload Center Logo"}</span>
                </label>

                {clinicalCenterLogo && (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "6px",
                      border: "1px solid #CBD5E1",
                      background: "#FFFFFF",
                      padding: "2px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden"
                    }}>
                      <img src={clinicalCenterLogo} alt="Center Logo Preview" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setClinicalCenterLogo("")}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#DC2626",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "2px"
                      }}
                    >
                      <X size={13} aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
              {fieldErrors.logo && (
                <div role="alert" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{fieldErrors.logo}</span>
                </div>
              )}
            </div>

            <div className="auth-input-group span-2">
              <label htmlFor="invite-code" className="auth-label">Organization Invite Code (Optional)</label>
              <div className="auth-input-wrapper">
                <Building2 className="auth-input-icon" size={16} aria-hidden="true" />
                <input
                  id="invite-code"
                  type="text"
                  className="auth-input"
                  placeholder="Enter institutional invite code if provided by your admin"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="auth-submit-btn span-2"
            disabled={loading}
          >
            <span>{loading ? "Registering Account..." : "Create Account & Launch Platform"}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>

        <div className="auth-footer-links">
          <span>Already have an account?</span>
          <Link to="/login" className="auth-link">
            Log In
          </Link>
        </div>
      </div>
    </div>
  );
}
