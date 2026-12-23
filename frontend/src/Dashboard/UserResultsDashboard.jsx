import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Users,
  UserPlus,
  Dna,
  FileText,
  Search,
  ChevronRight,
  CheckCircle2,
  RefreshCw,
  MessageSquareText,
  Award
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePatient } from "../context/PatientContext";
import { apiFetch } from "../api";
import { CoverageRing, GeneBarChart, MetricSparkCard } from "../components/charts/PgxCharts";

export default function UserResultsDashboard() {
  const navigate = useNavigate();
  const { user, token, registration, refreshQuota, isAdmin, hasAccess } = useAuth();
  const { setPatientInfo } = usePatient();

  const [patients, setPatients] = useState([]);
  const [savedReports, setSavedReports] = useState([]);
  const [platformStats, setPlatformStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const fetchClinicianPatients = useCallback(async () => {
    setLoading(true);
    try {
      let remotePatients = [];
      if (user?.id) {
        try {
          const [res, repRes, statRes] = await Promise.all([
            apiFetch("/api/auth/patient-list", {}, token),
            apiFetch("/api/pgx/reports", {}, token).catch(() => null),
            apiFetch("/api/pgx/platform-stats", {}, token).catch(() => null),
          ]);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.patients)) remotePatients = data.patients;
          }
          if (repRes && repRes.ok) {
            const repData = await repRes.json();
            if (Array.isArray(repData.reports)) setSavedReports(repData.reports);
          }
          if (statRes && statRes.ok) {
            const stData = await statRes.json();
            setPlatformStats(stData);
          }
        } catch (err) {
          void err;
        }
      }

      const accountRegistration = registration?.name
        ? [
            {
              ...registration,
              patientName: registration.name,
              profileId: `reg-${registration.id || registration.name}`,
              createdAt: registration.created_at || Date.now(),
            },
          ]
        : [];

      const merged = [...remotePatients];
      accountRegistration.forEach((local) => {
        const localName = (local.patientName || local.name || "").trim().toLowerCase();
        if (localName && !merged.some((r) => (r.name || r.patientName || "").trim().toLowerCase() === localName)) {
          merged.push({
            ...local,
            id: local.profileId || local.id || `local-${Math.random()}`,
            name: local.patientName || local.name,
            patientName: local.patientName || local.name,
          });
        }
      });

      setPatients(merged);
    } finally {
      setLoading(false);
    }
  }, [registration, token, user?.id]);

  useEffect(() => {
    fetchClinicianPatients();
    if (refreshQuota) refreshQuota();
  }, [fetchClinicianPatients, refreshQuota]);

  const clinicianName = user?.name || registration?.name || user?.email?.split("@")[0] || "Attending Clinician";
  const analysisCount = user?.analysis_count || 0;
  const analysisLimit = user?.analysis_limit || 5;

  const filteredPatients = useMemo(() => {
    if (!searchTerm.trim()) return patients;
    const q = searchTerm.trim().toLowerCase();
    return patients.filter((p) => {
      const name = (p.patientName || p.name || "").toLowerCase();
      const age = String(p.age || "");
      const gender = (p.gender || p.sex || "").toLowerCase();
      const meds = (p.currentMedications || p.current_medications || "").toLowerCase();
      return name.includes(q) || age.includes(q) || gender.includes(q) || meds.includes(q);
    });
  }, [patients, searchTerm]);

  const handleSelectPatientForReport = (patient) => {
    setPatientInfo({
      id: patient.id || patient.clinical_patient_id || patient.patientId || "",
      patientId: patient.patientId || patient.mrn || patient.clinical_patient_id || patient.id || "",
      clinical_patient_id: patient.clinical_patient_id || null,
      consent_status: patient.consent_status || "Not recorded",
      patientName: patient.patientName || patient.name,
      age: patient.age,
      gender: patient.gender || patient.sex || "Male",
      dob: patient.dob,
      height: patient.height,
      weight: patient.weight,
      currentMedications: patient.currentMedications || patient.current_medications || "",
      ownerUserId: user?.id,
    });
    navigate("/pgx-report?step=upload");
  };

  return (
    <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "1.5rem 1.25rem 3rem" }}>
      <div style={{
        background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
        borderRadius: "12px",
        padding: "1.75rem 2rem",
        color: "#FFFFFF",
        boxShadow: "0 4px 12px rgba(6, 78, 59, 0.2)",
        marginBottom: "1.75rem",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1.25rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
          <div style={{
            width: "58px",
            height: "58px",
            borderRadius: "50%",
            background: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
            flexShrink: 0,
            overflow: "hidden",
            padding: "2px"
          }}>
            <img src={user?.clinical_center_logo || "/tectum-logo.png"} alt="Practice Logo" style={{ width: "38px", height: "38px", objectFit: "contain" }} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.35rem", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "rgba(255,255,255,0.2)", color: "#FFFFFF", padding: "0.25rem 0.65rem", borderRadius: "9999px", letterSpacing: "0.04em" }}>
                CLINICIAN PATIENT DASHBOARD
              </span>
              <span style={{ fontSize: "0.75rem", background: "rgba(16, 185, 129, 0.35)", color: "#A7F3D0", border: "1px solid #34D399", padding: "0.25rem 0.65rem", borderRadius: "9999px", fontWeight: 700 }}>
                Active Practice
              </span>
              {user?.clinical_center && (
                <span style={{ fontSize: "0.75rem", background: "rgba(255,255,255,0.25)", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.4)", padding: "0.25rem 0.65rem", borderRadius: "9999px", fontWeight: 800 }}>
                  {user.clinical_center}
                </span>
              )}
            </div>
            <h1 style={{
              fontSize: "1.85rem",
              fontWeight: 900,
              margin: "0.15rem 0 0.35rem",
              letterSpacing: "-0.01em",
              color: "#FFFFFF",
              textShadow: "0 1px 3px rgba(0,0,0,0.3)"
            }}>
              Welcome, Dr. {clinicianName}
            </h1>
            <p style={{ margin: 0, fontSize: "0.92rem", color: "#F0FDF4", opacity: 0.95, textShadow: "0 1px 2px rgba(0,0,0,0.2)" }}>
              Manage your clinical patients, review pharmacogenomics evaluations, and generate star-allele precision reports.
            </p>
          </div>
        </div>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: "1.1rem",
        marginBottom: "1.5rem"
      }}>
        <MetricSparkCard
          label="Patients Under Care"
          value={patients.length}
          subtitle="Active patient profiles in your practice"
          icon={<Users size={20} />}
          iconBg="#e6f4ea"
          iconColor="#137333"
        />

        <MetricSparkCard
          label="PGx Report Quota"
          value={<span>{analysisCount} <span style={{ fontSize: "1.05rem", color: "#64748b", fontWeight: 700 }}>/ {isAdmin ? "∞" : analysisLimit}</span></span>}
          subtitle={isAdmin ? "Unlimited admin analyses" : `${Math.max(0, analysisLimit - analysisCount)} remaining in plan`}
          icon={<FileText size={20} />}
          iconBg="#e8f0fe"
          iconColor="#1967d2"
        >
          {!isAdmin && (
            <div style={{ height: "6px", background: "#e2e8f0", borderRadius: "9999px", overflow: "hidden" }}>
              <div style={{ width: `${Math.min(100, (analysisCount / Math.max(1, analysisLimit)) * 100)}%`, height: "100%", background: analysisCount >= analysisLimit ? "#c5221f" : "#1a73e8", borderRadius: "9999px" }} />
            </div>
          )}
        </MetricSparkCard>

        <MetricSparkCard
          label="Live PGx Knowledge Base"
          value={platformStats?.counts?.canonical_drugs ? platformStats.counts.canonical_drugs.toLocaleString() : "—"}
          subtitle={platformStats?.counts?.total_rules ? `${platformStats.counts.total_rules.toLocaleString()} guidelines · ${platformStats.counts.master_genes} genes` : "Canonical drugs indexed"}
          icon={<Dna size={20} />}
          iconBg="#ecfdf5"
          iconColor="#047857"
        />

        <MetricSparkCard
          label="Saved PGx Reports"
          value={savedReports.length}
          subtitle={platformStats?.active_release?.release_code ? `Release: ${platformStats.active_release.release_code}` : "Encrypted clinical archive"}
          icon={<Award size={20} />}
          iconBg="#f3e8fd"
          iconColor="#7627bb"
        />
      </div>

      {platformStats?.top_genes?.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.25rem",
          marginBottom: "1.75rem"
        }}>
          <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: "16px", padding: "1.35rem 1.5rem", boxShadow: "0 1px 3px rgba(15,23,42,0.04)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", gap: "8px", flexWrap: "wrap" }}>
              <div>
                <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>Top Pharmacogenes Coverage</h2>
                <p style={{ fontSize: "0.78rem", color: "#64748B", margin: "2px 0 0" }}>Click any gene to explore impacted medications</p>
              </div>
              <Link to="/pgx-monographs" style={{ fontSize: "0.78rem", fontWeight: 700, color: "#1967d2", textDecoration: "none" }}>
                Open Explorer →
              </Link>
            </div>
            <GeneBarChart
              items={platformStats.top_genes.slice(0, 8).map((g) => ({
                label: g.gene_symbol,
                value: g.rule_count,
                subValue: g.approved_count,
                color: "#34d399",
                subColor: "#047857",
                tooltip: `${g.gene_symbol}: ${g.rule_count} curated entries (${g.approved_count} approved), ${g.drug_count} drugs`,
                onClick: () => navigate(`/pgx-monographs?gene=${encodeURIComponent(g.gene_symbol)}`),
              }))}
            />
          </div>

          <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: "16px", padding: "1.35rem 1.5rem", boxShadow: "0 1px 3px rgba(15,23,42,0.04)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "1rem" }}>
            <div>
              <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>Knowledge Base Readiness</h2>
              <p style={{ fontSize: "0.78rem", color: "#64748B", margin: "2px 0 0" }}>Live PostgreSQL release status &amp; quick clinical launchers</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", flexWrap: "wrap" }}>
              <CoverageRing
                percent={platformStats.counts.total_rules ? (platformStats.counts.approved_rules / platformStats.counts.total_rules) * 100 : 0}
                size={84}
                strokeWidth={9}
                color="#059669"
                label={`${platformStats.counts.approved_rules} Approved`}
                subtitle={`of ${platformStats.counts.total_rules.toLocaleString()} total entries`}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", flex: 1, minWidth: "160px" }}>
                <Link to="/pgx-report" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.55rem 0.85rem", borderRadius: "10px", background: "#ecfdf5", color: "#047857", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none", border: "1px solid #bbf7d0" }}>
                  <span>Gene-to-Drug Analyzer</span>
                  <ChevronRight size={15} />
                </Link>
                <Link to="/drug-to-gene-report" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.55rem 0.85rem", borderRadius: "10px", background: "#e8f0fe", color: "#1967d2", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none", border: "1px solid #aecbfa" }}>
                  <span>Drug-to-Gene CDS Report</span>
                  <ChevronRight size={15} />
                </Link>
                <Link to="/translational-research" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.55rem 0.85rem", borderRadius: "10px", background: "#f8fafc", color: "#334155", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none", border: "1px solid #e2e8f0" }}>
                  <span>Drug Discovery Suite</span>
                  <ChevronRight size={15} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <div style={{
        background: "#FFFFFF",
        borderRadius: "12px",
        border: "1px solid #E2E8F0",
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
        overflow: "hidden"
      }}>
        <div style={{
          padding: "1.35rem 1.65rem",
          borderBottom: "1px solid #E2E8F0",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem"
        }}>
          <div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 900, color: "#0F172A", margin: 0, letterSpacing: "-0.01em" }}>
              Your Patient Roster ({patients.length})
            </h2>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "#64748B" }}>
              Patients registered under your clinical practice for pharmacogenomic evaluation
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div style={{ position: "relative", minWidth: "260px" }}>
              <Search size={16} color="#94A3B8" style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)" }} />
              <input
                type="text"
                placeholder="Search patient name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem 0.5rem 2.1rem",
                  fontSize: "0.85rem",
                  border: "1px solid #CBD5E1",
                  borderRadius: "6px",
                  outline: "none"
                }}
              />
            </div>
            <button
              type="button"
              onClick={fetchClinicianPatients}
              title="Refresh Roster"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0.5rem 0.75rem",
                borderRadius: "6px",
                border: "1px solid #CBD5E1",
                background: "#FFFFFF",
                cursor: "pointer"
              }}
            >
              <RefreshCw size={15} color="#64748B" />
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "3rem 1rem", textAlign: "center", color: "#64748B", fontSize: "0.95rem" }}>
            Loading your clinical patients...
          </div>
        ) : filteredPatients.length === 0 ? (
          <div style={{ padding: "4rem 1.5rem", textAlign: "center" }}>
            <div style={{
              width: "60px",
              height: "60px",
              borderRadius: "50%",
              background: "#F0FDF4",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1.25rem"
            }}>
              <Users size={28} color="#059669" />
            </div>
            <h3 style={{ fontSize: "1.2rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.35rem" }}>
              {patients.length === 0 ? "No patients registered yet" : "No matching patients found"}
            </h3>
            <p style={{ fontSize: "0.88rem", color: "#64748B", maxWidth: "480px", margin: "0 auto 1.75rem", lineHeight: 1.5 }}>
              {patients.length === 0
                ? "Start by adding your first patient profile or analyzing a whole-genome/microarray data file to generate precision medicine guidance."
                : "No patient records matched your search keyword. Clear the search box to view all patients."}
            </p>
            {patients.length === 0 && (
              <div style={{ display: "flex", justifyContent: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                {(isAdmin || hasAccess("demographics")) && (
                  <Link
                    to="/register"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.4rem",
                      background: "#064E3B",
                      color: "#FFFFFF",
                      padding: "0.65rem 1.25rem",
                      borderRadius: "6px",
                      fontWeight: 800,
                      fontSize: "0.88rem",
                      textDecoration: "none"
                    }}
                  >
                    <UserPlus size={16} />
                    <span>Register Patient</span>
                  </Link>
                )}
                <Link
                  to="/pgx-report"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    background: "#059669",
                    color: "#FFFFFF",
                    padding: "0.65rem 1.25rem",
                    borderRadius: "6px",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    textDecoration: "none"
                  }}
                >
                  <Dna size={16} />
                  <span>Launch Gene-to-Drug Analyzer</span>
                </Link>
                <Link
                  to="/clinical-cds"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    background: "#2563EB",
                    color: "#FFFFFF",
                    padding: "0.65rem 1.25rem",
                    borderRadius: "6px",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    textDecoration: "none"
                  }}
                >
                  <FileText size={16} />
                  <span>Launch Clinical Decision Support</span>
                </Link>
                <Link
                  to="/translational-research"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    background: "#0D9488",
                    color: "#FFFFFF",
                    padding: "0.65rem 1.25rem",
                    borderRadius: "6px",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    textDecoration: "none"
                  }}
                >
                  <Award size={16} />
                  <span>Launch Drug Discovery Suite</span>
                </Link>
                {!(isAdmin || hasAccess("demographics")) && (
                  <Link
                    to="/support"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.4rem",
                      background: "#FFFFFF",
                      color: "#0F172A",
                      border: "1.5px solid #CBD5E1",
                      padding: "0.65rem 1.25rem",
                      borderRadius: "6px",
                      fontWeight: 700,
                      fontSize: "0.88rem",
                      textDecoration: "none"
                    }}
                  >
                    <MessageSquareText size={16} color="#059669" />
                    <span>Request Patient Intake Access</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                  <th style={{ padding: "0.85rem 1.35rem", textAlign: "left", color: "#334155", fontWeight: 800, fontSize: "0.8rem", letterSpacing: "0.02em" }}>PATIENT NAME</th>
                  <th style={{ padding: "0.85rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800, fontSize: "0.8rem", letterSpacing: "0.02em" }}>AGE / GENDER</th>
                  <th style={{ padding: "0.85rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800, fontSize: "0.8rem", letterSpacing: "0.02em" }}>CURRENT MEDICATIONS</th>
                  <th style={{ padding: "0.85rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800, fontSize: "0.8rem", letterSpacing: "0.02em" }}>STATUS</th>
                  <th style={{ padding: "0.85rem 1.35rem", textAlign: "right", color: "#334155", fontWeight: 800, fontSize: "0.8rem", letterSpacing: "0.02em" }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((patient, idx) => (
                  <tr
                    key={patient.id || idx}
                    style={{
                      borderBottom: "1px solid #F1F5F9",
                      background: "#FFFFFF"
                    }}
                  >
                    <td style={{ padding: "0.85rem 1.35rem", fontWeight: 800, color: "#0F172A" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                        <div style={{
                          width: "32px",
                          height: "32px",
                          borderRadius: "50%",
                          background: "#ECFDF5",
                          color: "#059669",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 800,
                          fontSize: "0.82rem"
                        }}>
                          {(patient.patientName || patient.name || "P").charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontSize: "0.92rem", fontWeight: 800 }}>{patient.patientName || patient.name}</div>
                          {patient.id && (
                            <div style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: 500 }}>
                              ID: {String(patient.id).slice(0, 14)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: "0.85rem 1rem", color: "#334155", fontWeight: 600 }}>
                      {patient.age ? `${patient.age} yrs` : "—"} / {patient.gender || patient.sex || "—"}
                    </td>
                    <td style={{ padding: "0.85rem 1rem", color: "#475569", fontSize: "0.84rem", maxWidth: "280px" }}>
                      {patient.currentMedications || patient.current_medications || "None documented"}
                    </td>
                    <td style={{ padding: "0.85rem 1rem" }}>
                      <span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "0.22rem 0.6rem",
                        borderRadius: "9999px",
                        fontSize: "0.76rem",
                        fontWeight: 800,
                        background: "#DCFCE7",
                        color: "#14532D"
                      }}>
                        <CheckCircle2 size={13} color="#16A34A" />
                        <span>Ready</span>
                      </span>
                    </td>
                    <td style={{ padding: "0.85rem 1.35rem", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => handleSelectPatientForReport(patient)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.4rem",
                          padding: "0.45rem 0.95rem",
                          borderRadius: "6px",
                          background: "#064E3B",
                          color: "#FFFFFF",
                          border: "none",
                          fontSize: "0.82rem",
                          fontWeight: 800,
                          cursor: "pointer",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.1)"
                        }}
                      >
                        <Dna size={14} />
                        <span>PGx Report</span>
                        <ChevronRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {savedReports.length > 0 && (
        <div style={{
          background: "#FFFFFF",
          borderRadius: "12px",
          border: "1px solid #E2E8F0",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          overflow: "hidden",
          marginTop: "1.5rem"
        }}>
          <div style={{ padding: "1.15rem 1.65rem", borderBottom: "1px solid #E2E8F0" }}>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 900, color: "#0F172A", margin: 0 }}>
              Saved Encrypted PGx Reports ({savedReports.length})
            </h2>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                  <th style={{ padding: "0.7rem 1.25rem", textAlign: "left", color: "#334155", fontWeight: 800 }}>REPORT ID</th>
                  <th style={{ padding: "0.7rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800 }}>PATIENT</th>
                  <th style={{ padding: "0.7rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800 }}>SOURCE FILE</th>
                  <th style={{ padding: "0.7rem 1rem", textAlign: "left", color: "#334155", fontWeight: 800 }}>STATUS</th>
                  <th style={{ padding: "0.7rem 1.25rem", textAlign: "right", color: "#334155", fontWeight: 800 }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {savedReports.map((rep) => (
                  <tr key={rep.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "0.75rem 1.25rem", fontWeight: 700, color: "#5638B7" }}>{rep.id}</td>
                    <td style={{ padding: "0.75rem 1rem", fontWeight: 700 }}>{rep.patient_name || rep.patient_id || "—"}</td>
                    <td style={{ padding: "0.75rem 1rem", color: "#475569" }}>{rep.source_file_name || "—"}</td>
                    <td style={{ padding: "0.75rem 1rem" }}>{rep.status} · {rep.version}</td>
                    <td style={{ padding: "0.75rem 1.25rem", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => navigate(`/pgx-report?reportId=${encodeURIComponent(rep.id)}`)}
                        style={{
                          padding: "0.4rem 0.85rem",
                          borderRadius: "6px",
                          background: "#5638B7",
                          color: "#FFFFFF",
                          border: "none",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          cursor: "pointer"
                        }}
                      >
                        Open Report
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
