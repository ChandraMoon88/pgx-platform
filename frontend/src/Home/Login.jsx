import React, { useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  Mail,
  Lock,
  ArrowRight,
  AlertCircle,
  Stethoscope,
  ShieldCheck,
  Dna,
  Sliders,
  CheckCircle2,
} from "lucide-react";
import "./Login.css";

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectUrl = searchParams.get("redirect");

  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const validateField = (field, value) => {
    let err = "";
    if (field === "email") {
      if (!value || !value.trim()) {
        err = "Email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        err = "Please enter a valid email address (e.g. clinician@hospital.org).";
      }
    } else if (field === "password") {
      if (!value) {
        err = "Password is required.";
      } else if (value.length < 4) {
        err = "Password must be at least 4 characters.";
      }
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const emailErr = validateField("email", email);
    const passErr = validateField("password", password);

    const errors = [emailErr, passErr].filter(Boolean);
    if (errors.length > 0) {
      const errText = errors.map((e) => "• " + e).join("\n");
      setError("Please fix the validation errors below.");
      alert("Validation Error:\n\n" + errText);
      return;
    }

    setLoading(true);
    try {
      const loggedUser = await login(email.trim(), password.trim());
      // Direct user based on role or allowed modules
      if (redirectUrl) {
        navigate(redirectUrl, { replace: true });
      } else if (loggedUser.role === "admin") {
        navigate("/admin", { replace: true });
      } else {
        // Standard users strictly route to Gene-to-Drug
        navigate("/pgx-report", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Failed to log in. Please check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-split-page">
      {/* ── LEFT HALF: Description & Clinical Intelligence ── */}
      <div className="login-left-half">
        <div className="login-left-content">
          <div className="login-brand-pill">
            <div className="login-brand-logo-circle" style={{ background: "#ffffff", padding: "2px" }}>
              <img src="/tectum-logo.png" alt="Tectum Techno Space Logo" style={{ width: 20, height: 20, objectFit: "contain" }} />
            </div>
            <span style={{ fontWeight: 800, letterSpacing: "0.03em" }}>TECTUM TECHNO SPACE PRIVATE LIMITED</span>
          </div>

          <h1 className="login-hero-title">
            Precision Medication Intelligence for Safer Prescribing
          </h1>

          <div className="login-hero-quote-box">
            <p className="login-hero-quote">
              “Pharmacogenomics helps doctors understand which medicines may work better, which may cause adverse reactions, and whether a patient's genetic profile indicates a need for a different dosage.”
            </p>
          </div>

          <div className="login-highlights-container">
            <div className="login-highlight-card">
              <div className="highlight-icon-circle">
                <ShieldCheck size={20} color="#34D399" />
              </div>
              <div className="highlight-content">
                <strong>Adverse Drug Reaction Prevention</strong>
                <p>Proactively screen patient genotypes to flag high-risk toxicity alleles and prevent adverse events.</p>
              </div>
            </div>

            <div className="login-highlight-card">
              <div className="highlight-icon-circle">
                <Sliders size={20} color="#34D399" />
              </div>
              <div className="highlight-content">
                <strong>Gene-Guided Dosage Optimization</strong>
                <p>Support individualized therapeutic dosing adjustments aligned with CPIC and DPWG guidelines.</p>
              </div>
            </div>

            <div className="login-highlight-card">
              <div className="highlight-icon-circle">
                <Dna size={20} color="#34D399" />
              </div>
              <div className="highlight-content">
                <strong>12 Clinical Specialties Supported</strong>
                <p>Cardiology, oncology, psychiatry, neurology, gastroenterology, infectious diseases, and more.</p>
              </div>
            </div>
          </div>

          <div className="login-left-footer">
            <CheckCircle2 size={16} color="#34D399" />
            <span>
              Powered by <strong>Tectum Techno Space Pvt Ltd</strong> &bull; Precision Healthcare Division
            </span>
          </div>
        </div>
      </div>

      {/* ── RIGHT HALF: Sign In Form Card ── */}
      <div className="login-right-half">
        <div className="login-card-wrapper">
          <div className="login-card-header">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", marginBottom: "8px" }}>
              <img src="/tectum-logo.png" alt="Tectum Logo" style={{ width: 26, height: 26, objectFit: "contain" }} />
              <span style={{ fontSize: "14px", fontWeight: 800, color: "#064E3B", letterSpacing: "0.04em" }}>
                TECTUM TECHNO SPACE
              </span>
            </div>
            <div className="login-kicker">Clinical Authentication &amp; RBAC</div>
            <h2 className="login-title">Sign In to PharmaSafe</h2>
            <p className="login-subtitle">
              Enter your credentials to access authorized pharmacogenomics and prescription screening tools.
            </p>
          </div>

          {error && (
            <div className="login-error-alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            <div className="form-group">
              <label htmlFor="login-email">Email Address *</label>
              <div className="input-with-icon">
                <Mail size={17} className="field-icon" />
                <input
                  id="login-email"
                  type="email"
                  className="login-input"
                  placeholder="clinician@hospital.org"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    validateField("email", e.target.value);
                  }}
                  onBlur={(e) => validateField("email", e.target.value)}
                  style={fieldErrors.email ? { borderColor: "#dc2626", background: "#fef2f2" } : {}}
                  required
                />
              </div>
              {fieldErrors.email && (
                <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "5px", fontWeight: 600 }}>
                  <AlertCircle size={13} />
                  <span>{fieldErrors.email}</span>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="login-password">Password *</label>
              <div className="input-with-icon">
                <Lock size={17} className="field-icon" />
                <input
                  id="login-password"
                  type="password"
                  className="login-input"
                  placeholder="Enter account password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    validateField("password", e.target.value);
                  }}
                  onBlur={(e) => validateField("password", e.target.value)}
                  style={fieldErrors.password ? { borderColor: "#dc2626", background: "#fef2f2" } : {}}
                  required
                />
              </div>
              {fieldErrors.password && (
                <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "5px", fontWeight: 600 }}>
                  <AlertCircle size={13} />
                  <span>{fieldErrors.password}</span>
                </div>
              )}
            </div>

            <button type="submit" className="login-submit-btn" disabled={loading}>
              <span>{loading ? "Verifying Credentials..." : "Sign In to Platform"}</span>
              <ArrowRight size={17} />
            </button>
          </form>

          <div className="login-footer-links">
            <span>Don't have an account? </span>
            <Link to="/signup" className="login-link">
              Create an Account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
