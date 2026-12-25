import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dna, FileText, ShieldCheck, Activity, ArrowRight, Search } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../api";
import "./Home.css";

export default function Home() {
  const navigate = useNavigate();
  const { isAuthenticated, hasAccess, token } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (!isAuthenticated || !token) return undefined;
    let active = true;
    apiFetch("/api/pgx/platform-stats", {}, token)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.counts) setStats(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, token]);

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
      <section className="cims-hero-banner">
        <div className="hero-content-container">
          <span className="hero-kicker-badge">
            {stats?.counts
              ? `${stats.counts.canonical_drugs.toLocaleString()} Canonical Drugs · ${stats.counts.total_rules.toLocaleString()} Curated PGx Guidelines · ${stats.counts.master_genes} Genes`
              : "CPIC · DPWG · FDA Pharmacogenomics Intelligence"}
          </span>

          <h1 className="cims-hero-title">Global Formulary &amp; Precision PGx Intelligence</h1>
          <p className="cims-hero-subtitle">
            Bidirectional Drug-to-Gene and Gene-to-Drug clinical decision support powered by live PostgreSQL knowledge curation.
          </p>

          <div className="hero-search-wrapper">
            <form onSubmit={handleSearch} className="cims-search-form">
              <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
                <Search size={18} style={{ position: "absolute", insetInlineStart: "16px", color: "var(--text-tertiary)", pointerEvents: "none" }} />
                <input
                  type="text"
                  className="cims-search-input"
                  style={{ width: "100%", paddingInlineStart: "44px" }}
                  placeholder="Search drug, brand, ingredient, or gene (e.g. Plavix, Warfarin, CYP2C19)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <button type="submit" className="cims-search-btn">
                Search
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

      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "0 24px", width: "100%" }}>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "16px",
          marginBottom: "20px"
        }}>
          {[
            { icon: Dna, title: "Gene-to-Drug Analyzer", desc: "Upload VCF, 23andMe, array, or CSV files for deterministic diplotype & phenotype reports.", to: "/pgx-report", color: "#059669", bg: "#ecfdf5" },
            { icon: FileText, title: "Drug-to-Gene CDS Report", desc: "Screen brand or generic prescriptions against live CPIC/DPWG/FDA guidelines.", to: "/drug-to-gene-report", color: "#1967d2", bg: "#e8f0fe" },
            { icon: Activity, title: "Clinical Decision Support", desc: "Phenoconversion modeling, patient caseload triage, and verified e-sign-off.", to: "/clinical-cds", color: "#7627bb", bg: "#f3e8fd" },
            { icon: ShieldCheck, title: "Monographs Explorer", desc: "Interactive bidirectional Drug ↔ Gene lookup with evidence badges.", to: "/pgx-monographs", color: "#b06000", bg: "#fef7e0" },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.to}
                type="button"
                onClick={() => navigate(card.to)}
                style={{
                  textAlign: "left",
                  background: "var(--surface-card)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "16px",
                  padding: "20px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  boxShadow: "0 1px 3px rgba(15,23,42,0.04)",
                  transition: "transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease",
                }}
              >
                <div style={{ width: "42px", height: "42px", borderRadius: "12px", background: card.bg, color: card.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon size={21} />
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "1rem", fontWeight: 800, color: "var(--text-primary)" }}>{card.title}</div>
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.5, flex: 1 }}>{card.desc}</div>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.8rem", fontWeight: 700, color: "var(--editorial-accent)" }}>
                  <span>Open module</span>
                  <ArrowRight size={14} />
                </div>
              </button>
            );
          })}
        </div>

        <div style={{
          background: "var(--surface-card)",
          borderRadius: "12px",
          border: "1.5px solid var(--border-subtle)",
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
                  <span style={{ background: "var(--accent-soft)", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Precision Pharmacotherapy Platform
                  </span>
                  <span style={{ background: "var(--surface-elevated)", color: "var(--text-secondary)", border: "1px solid var(--border-subtle)", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Authentication Required
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "var(--text-primary)" }}>
                  Sign In to Access Clinical Modules
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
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
                    background: "var(--surface-card)",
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
                  <span style={{ background: "var(--accent-soft)", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Precision Pharmacotherapy Suite
                  </span>
                  <span style={{ background: "var(--accent-soft)", color: "#047857", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Class A Boxed Warnings
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "var(--text-primary)" }}>
                  Clinical Decision Support &amp; Medication Safety Platform
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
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
                  <span style={{ background: "var(--accent-soft)", color: "#059669", border: "1px solid #bbf7d0", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Pharmacogenomics
                  </span>
                  <span style={{ background: "var(--surface-elevated)", color: "var(--text-secondary)", border: "1px solid var(--border-subtle)", borderRadius: "9999px", padding: "2px 10px", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Active Module
                  </span>
                </div>
                <h3 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700, color: "var(--text-primary)" }}>
                  Gene-to-Drug PGx Profile Analyzer
                </h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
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
                      background: "var(--surface-card)",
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
                    onClick={() => navigate("/drug-to-gene-report")}
                    style={{
                      background: "var(--surface-card)",
                      color: "#059669",
                      border: "1.5px solid #059669",
                      borderRadius: "8px",
                      padding: "10px 18px",
                      fontWeight: 700,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                    }}
                  >
                    Drug-to-Gene CDS Report →
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="home-info-container">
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