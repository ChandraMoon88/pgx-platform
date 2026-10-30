import React, { useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  Mail,
  Lock,
  ArrowRight,
  AlertCircle,
  Stethoscope,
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
    <div className="login-page-container">
      {/* Brand Header (Standalone - ZERO SIDEBAR) */}
      <div className="login-top-nav">
        <div className="login-brand-link">
          <div className="login-logo-box">
            <Stethoscope size={20} color="#059669" />
          </div>
          <div>
            <div className="login-brand-name">PharmaSafe PGx™</div>
            <div className="login-brand-sub">Medication Safety CDS</div>
          </div>
        </div>
      </div>

      <div className="login-card-wrapper">
        <div className="login-card-header">
          <div className="login-kicker">Clinical Authentication &amp; RBAC</div>
          <h1 className="login-title">Sign In to PharmaSafe</h1>
          <p className="login-subtitle">
            Enter your credentials to access precision medication safety and pharmacogenomic intelligence.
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
  );
}
