import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./Home.css";

export default function Home() {
  const navigate = useNavigate();
  const { isAuthenticated, hasAccess } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/find-drugs?search=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate("/find-drugs");
    }
  };

  return (
    <div className="home">
      {/* Pure White Clinical Search Section (No Green Background) */}
      <section className="cims-hero-banner">
        <div className="hero-content-container">
          <span className="hero-kicker-badge">
            644,177 Verified Products · 62,918 PGx Monographs
          </span>

          <h1 className="cims-hero-title">Global Formulary & Medication Intelligence</h1>
          <p className="cims-hero-subtitle">
            Point-of-care drug safety, pharmacokinetic contraindications, and CPIC pharmacogenomic decision support.
          </p>

          <div className="hero-search-wrapper">
            <form onSubmit={handleSearch} className="cims-search-form">
              <input
                type="text"
                className="cims-search-input"
                placeholder="Enter drug name, brand, active ingredient (e.g. Warfarin, Clopidogrel, Capecitabine)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="submit" className="cims-search-btn">
                Search Formulary
              </button>
            </form>

            <div className="advanced-search-row">
              <button
                type="button"
                className="advanced-search-link"
                onClick={() => navigate("/find-drugs")}
              >
                Advanced Directory & Filters →
              </button>
            </div>

            <div className="quick-search-chips">
              <span className="quick-chip-label">Quick Search:</span>
              {["Warfarin", "Clopidogrel", "Capecitabine", "Metformin", "Simvastatin", "Codeine"].map((drug) => (
                <button
                  key={drug}
                  type="button"
                  className="quick-chip"
                  onClick={() => navigate(`/find-drugs?search=${encodeURIComponent(drug)}`)}
                >
                  {drug}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Clinical Feature Callout (Respects Module Authorization) */}
      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "0 24px" }}>
        <div style={{
          background: "#ffffff",
          borderRadius: "12px",
          border: "1.5px solid #cbd5e1",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "20px",
          flexWrap: "wrap"
        }}>
          {!isAuthenticated ? (
            <>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <span style={{ background: "#f0fdf4", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Precision Pharmacotherapy Platform
                  </span>
                  <span style={{ background: "#f8fafc", color: "#475569", border: "1px solid #e2e8f0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Authentication Required
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "#0f172a" }}>
                  Sign In to Access Clinical Modules
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569" }}>
                  Clinical decision support, prescription screening, and pharmacogenomic monographs require clinician authentication.
                </p>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  onClick={() => navigate("/login")}
                  style={{
                    background: "#059669",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    padding: "10px 20px",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.2)",
                  }}
                >
                  Clinician Sign In →
                </button>
                <button
                  onClick={() => navigate("/signup")}
                  style={{
                    background: "#ffffff",
                    color: "#059669",
                    border: "1.5px solid #059669",
                    borderRadius: "8px",
                    padding: "10px 18px",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                  }}
                >
                  Create Account →
                </button>
              </div>
            </>
          ) : hasAccess("clinical_cds") ? (
            <>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <span style={{ background: "#f0fdf4", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Precision Pharmacotherapy Suite
                  </span>
                  <span style={{ background: "#f0fdf4", color: "#047857", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Class A Boxed Warnings
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "#0f172a" }}>
                  Clinical Decision Support &amp; Medication Safety Platform
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569" }}>
                  Hospital census triage, multi-drug phenoconversion modeling, prescriber sign-off, and 21 CFR Part 11 audit records.
                </p>
              </div>

              <button
                onClick={() => navigate("/clinical-cds")}
                style={{
                  background: "#059669",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "10px 22px",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }}
              >
                Launch CDS Suite →
              </button>
            </>
          ) : (
            <>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <span style={{ background: "#f0fdf4", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Pharmacogenomics
                  </span>
                  <span style={{ background: "#f8fafc", color: "#475569", border: "1px solid #e2e8f0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Active Module
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "#0f172a" }}>
                  Gene-to-Drug PGx Profile Analyzer
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569" }}>
                  Evaluate whole-genome and microarray star-alleles against CPIC Level A &amp; DPWG precision medicine guidelines.
                </p>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  onClick={() => navigate("/pgx-report")}
                  style={{
                    background: "#059669",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    padding: "10px 18px",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.2)",
                  }}
                >
                  Launch Gene-to-Drug Analyzer →
                </button>
                {hasAccess("prescription") && (
                  <button
                    onClick={() => navigate("/workspace?tab=meds")}
                    style={{
                      background: "#ffffff",
                      color: "#059669",
                      border: "1.5px solid #059669",
                      borderRadius: "8px",
                      padding: "10px 18px",
                      fontWeight: 700,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                    }}
                  >
                    Scan Prescription →
                  </button>
                )}
                {hasAccess("drug_to_gene") && (
                  <button
                    onClick={() => navigate("/pgx-monographs")}
                    style={{
                      background: "#ffffff",
                      color: "#059669",
                      border: "1.5px solid #059669",
                      borderRadius: "8px",
                      padding: "10px 18px",
                      fontWeight: 700,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                    }}
                  >
                    View Drug Monographs →
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Clean Organized Text Sections (No Card Containers) */}
      <div className="home-info-container">
        {/* Section 1: About Tectum Techno-space */}
        <section className="info-text-section">
          <h2 className="info-heading">About Tectum Techno-space</h2>
          <div className="info-body">
            <p>
              Tectum Technospace Pvt. Ltd. is a Startup India and DPIIT-recognized company, delivering scalable AI, Machine Learning, and IoT solutions across healthcare, SMEs, smart farming, mining, and industrial automation. With ISO 9001:2015 certification and alignment to international AI standards, we are committed to building reliable, compliant, and impactful technology platforms.
            </p>
            <p>
              Our mission is to drive sustainable digital transformation by combining AI innovation with real-world applicability, empowering organizations and institutions to achieve measurable outcomes.
            </p>
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 2: About Pharmacogenomics */}
        <section className="info-text-section">
          <h2 className="info-heading">About Pharmacogenomics</h2>
          <div className="info-body">
            <p>
              Pharmacogenomics is the science of how genes influence drug response, enabling truly personalized medicine. Traditional prescribing often relies on population averages, but genetic variability means that one drug may work well for some patients and poorly for others.
            </p>
            <p>
              Our AI-powered pharmacogenomic platform transforms genetic test data into clinically actionable insights — guiding drug selection, dosage, and therapy optimization. This reduces adverse drug reactions, improves treatment efficacy, and supports clinicians with real-time decision support integrated into existing workflows.
            </p>

            <div className="motto-cards-grid">
              <div className="motto-card">
                <span className="motto-text">“Personalized Care — Quality Life.”</span>
              </div>
              <div className="motto-card">
                <span className="motto-text">“Gene Care — AI-Powered Precision Medicine”</span>
              </div>
              <div className="motto-card">
                <span className="motto-text">“Patient Centric — Right Drug, Right Dose”</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}