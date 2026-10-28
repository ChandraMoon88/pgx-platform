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

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password || password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!mobile.trim()) {
      setError("Please enter your mobile phone number.");
      return;
    }
    if (!address.trim()) {
      setError("Please enter your clinic or residential address.");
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
      });

      setSuccess("Account registered successfully! Standard Gene-to-Drug access provisioned.");
      setTimeout(() => {
        // Automatically route to the permitted Gene-to-Drug module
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
      {/* Brand Header (Standalone - ZERO SIDEBAR) */}
      <div className="auth-top-nav">
        <div className="auth-brand-link">
          <div className="auth-logo-box">
            <Stethoscope size={20} color="#059669" />
          </div>
          <div>
            <div className="auth-brand-name">PharmaSafe PGx™</div>
            <div className="auth-brand-sub">Medication Safety CDS</div>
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
            <div className="auth-input-wrapper">
              <User size={16} className="auth-field-icon" />
              <input
                type="text"
                className="auth-input"
                placeholder="Dr. Jordan Patel"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field-group">
            <label>Email Address *</label>
            <div className="auth-input-wrapper">
              <Mail size={16} className="auth-field-icon" />
              <input
                type="email"
                className="auth-input"
                placeholder="jordan.patel@hospital.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field-group">
            <label>Mobile Number *</label>
            <div className="auth-input-wrapper">
              <Phone size={16} className="auth-field-icon" />
              <input
                type="tel"
                className="auth-input"
                placeholder="+1 (555) 019-2834"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field-group">
            <label>Password *</label>
            <div className="auth-input-wrapper">
              <Lock size={16} className="auth-field-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder="Enter secure password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field-group">
            <label>Confirm Password *</label>
            <div className="auth-input-wrapper">
              <Lock size={16} className="auth-field-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field-group span-2">
            <label>Clinic / Practice Address *</label>
            <div className="auth-input-wrapper">
              <MapPin size={16} className="auth-field-icon" />
              <input
                type="text"
                className="auth-input"
                placeholder="City Hospital, Cardiovascular Wing, Room 302"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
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
