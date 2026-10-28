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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (!password.trim()) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);
    try {
      const loggedUser = await login(email.trim(), password.trim());
      // Direct user based on role or allowed modules
      if (redirectUrl) {
        navigate(redirectUrl, { replace: true });
      } else if (loggedUser.role === "admin") {
        navigate("/admin/users", { replace: true });
      } else {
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
            <label htmlFor="login-email">Email Address</label>
            <div className="input-with-icon">
              <Mail size={17} className="field-icon" />
              <input
                id="login-email"
                type="email"
                className="login-input"
                placeholder="clinician@hospital.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="login-password">Password</label>
            <div className="input-with-icon">
              <Lock size={17} className="field-icon" />
              <input
                id="login-password"
                type="password"
                className="login-input"
                placeholder="Enter account password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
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
