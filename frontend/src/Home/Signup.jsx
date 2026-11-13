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
  Stethoscope,
  Building2,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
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

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert("Logo image size should be under 2MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setClinicalCenterLogo(event.target?.result || "");
    };
    reader.readAsDataURL(file);
  };

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const validateField = (field, value) => {
    let err = "";
    if (field === "name") {
      if (!value || !value.trim()) {
        err = "Full Name is required.";
      } else if (!/^[A-Za-z\s]+$/.test(value.trim())) {
        err = "Full Name must contain only alphabets and spaces (no numbers or special characters).";
      }
    } else if (field === "email") {
      if (!value || !value.trim()) {
        err = "Email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        err = "Please enter a valid email address.";
      }
    } else if (field === "mobile") {
      if (!value || !value.trim()) {
        err = "Mobile number is required.";
      } else if (!/^\d+$/.test(value.trim())) {
        err = "Mobile number must contain only numbers (no letters or symbols).";
      } else if (value.trim().length !== 10) {
        err = "Mobile number must be exactly 10 digits.";
      }
    } else if (field === "password") {
      if (!value || value.length < 4) {
        err = "Password must be at least 4 characters.";
      }
    } else if (field === "confirmPassword") {
      if (value !== password) {
        err = "Passwords do not match.";
      }
    } else if (field === "address") {
      if (!value || !value.trim()) {
        err = "Address is required.";
      }
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const nameErr = validateField("name", name);
    const emailErr = validateField("email", email);
    const mobileErr = validateField("mobile", mobile);
    const passErr = validateField("password", password);
    const confirmErr = validateField("confirmPassword", confirmPassword);
    const addrErr = validateField("address", address);

    const errors = [nameErr, emailErr, mobileErr, passErr, confirmErr, addrErr].filter(Boolean);
    if (errors.length > 0) {
      const errText = errors.map((e) => "• " + e).join("\n");
      setError("Please fix the validation errors below.");
      alert("Validation Error:\n\n" + errText);
      return;
    }

    setLoading(true);
    try {
      await signup({
        name,
        email,
        password,
        mobile,
        address,
        clinical_center: clinicalCenter,
        clinical_center_logo: clinicalCenterLogo,
      });

      setSuccess("Account registered successfully! Standard Gene-to-Drug access provisioned.");
      setTimeout(() => {
        navigate("/pgx-report");
      }, 1200);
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

        {error && (
          <div className="auth-alert error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="auth-alert success">
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form-grid">
          <div className="auth-field-group span-2">
            <label>Full Name *</label>
            <div className="auth-input-wrapper" style={fieldErrors.name ? { borderColor: "#dc2626" } : {}}>
              <User size={16} className="auth-field-icon" />
              <input
                type="text"
                className="auth-input"
                placeholder="Jordan Patel"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/\d/.test(val)) {
                    alert("Full Name must contain only alphabets and spaces. Numbers are not allowed.");
                    const cleaned = val.replace(/\d/g, "");
                    setName(cleaned);
                    validateField("name", cleaned);
                  } else {
                    setName(val);
                    validateField("name", val);
                  }
                }}
                onBlur={(e) => validateField("name", e.target.value)}
                required
              />
            </div>
            {fieldErrors.name && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
                <span>{fieldErrors.name}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label>Email Address *</label>
            <div className="auth-input-wrapper" style={fieldErrors.email ? { borderColor: "#dc2626" } : {}}>
              <Mail size={16} className="auth-field-icon" />
              <input
                type="email"
                className="auth-input"
                placeholder="jordan.patel@hospital.org"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  validateField("email", e.target.value);
                }}
                onBlur={(e) => validateField("email", e.target.value)}
                required
              />
            </div>
            {fieldErrors.email && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
                <span>{fieldErrors.email}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label>Mobile Number (10 digits) *</label>
            <div className="auth-input-wrapper" style={fieldErrors.mobile ? { borderColor: "#dc2626" } : {}}>
              <Phone size={16} className="auth-field-icon" />
              <input
                type="tel"
                className="auth-input"
                placeholder="9876543210"
                value={mobile}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/\D/.test(val)) {
                    alert("Mobile number must contain only numbers. Alphabets and symbols are not allowed.");
                    const cleaned = val.replace(/\D/g, "");
                    setMobile(cleaned);
                    validateField("mobile", cleaned);
                  } else {
                    setMobile(val);
                    validateField("mobile", val);
                  }
                }}
                onBlur={(e) => validateField("mobile", e.target.value)}
                required
              />
            </div>
            {fieldErrors.mobile && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
                <span>{fieldErrors.mobile}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label>Password *</label>
            <div className="auth-input-wrapper" style={fieldErrors.password ? { borderColor: "#dc2626" } : {}}>
              <Lock size={16} className="auth-field-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder="Enter secure password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  validateField("password", e.target.value);
                }}
                onBlur={(e) => validateField("password", e.target.value)}
                required
              />
            </div>
            {fieldErrors.password && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
                <span>{fieldErrors.password}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group">
            <label>Confirm Password *</label>
            <div className="auth-input-wrapper" style={fieldErrors.confirmPassword ? { borderColor: "#dc2626" } : {}}>
              <Lock size={16} className="auth-field-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  validateField("confirmPassword", e.target.value);
                }}
                onBlur={(e) => validateField("confirmPassword", e.target.value)}
                required
              />
            </div>
            {fieldErrors.confirmPassword && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
                <span>{fieldErrors.confirmPassword}</span>
              </div>
            )}
          </div>

          <div className="auth-field-group span-2">
            <label>Clinic / Practice Address *</label>
            <div className="auth-input-wrapper" style={fieldErrors.address ? { borderColor: "#dc2626" } : {}}>
              <MapPin size={16} className="auth-field-icon" />
              <input
                type="text"
                className="auth-input"
                placeholder="City Hospital, Cardiovascular Wing, Room 302"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  validateField("address", e.target.value);
                }}
                onBlur={(e) => validateField("address", e.target.value)}
                required
              />
            </div>
            {fieldErrors.address && (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px" }}>
                <AlertCircle size={13} />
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
              <Building2 size={16} color="#059669" />
              <label style={{ fontWeight: 800, color: "#064E3B", fontSize: "0.88rem", margin: 0 }}>
                Diagnostic Center / Clinical Practice Name (Optional)
              </label>
            </div>
            <p style={{ fontSize: "0.78rem", color: "#64748B", margin: "0 0 0.75rem 0", lineHeight: 1.45 }}>
              Enter your clinical diagnostic center or hospital name (e.g. <em>Vijaya Diagnostics, Apollo Health City</em>). This will be featured as the institutional header &amp; title on your generated patient PGx reports.
            </p>

            <div className="auth-input-wrapper" style={{ background: "#FFFFFF", marginBottom: "0.85rem" }}>
              <Building2 size={16} className="auth-field-icon" />
              <input
                type="text"
                className="auth-input"
                placeholder="e.g. Vijaya Diagnostics, Apollo Diagnostics"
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
                  <Upload size={14} color="#059669" />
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
                      <X size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="auth-submit-btn span-2"
            disabled={loading}
          >
            <span>{loading ? "Registering Account..." : "Create Account & Launch Platform"}</span>
            <ArrowRight size={17} />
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
