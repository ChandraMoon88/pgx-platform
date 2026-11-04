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
  MessageSquareText
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePatient } from "../context/PatientContext";
import { apiFetch } from "../api";

export default function UserResultsDashboard() {
  const navigate = useNavigate();
  const { user, token, registration, refreshQuota, isAdmin, hasAccess } = useAuth();
  const { setPatientInfo } = usePatient();

  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const patientProfilesKey = user?.id ? `pharmasafe:patient-profiles:${user.id}` : null;

  const loadLocalPatientProfiles = useCallback(() => {
    if (!patientProfilesKey) return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(patientProfilesKey) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [patientProfilesKey]);

  const fetchClinicianPatients = useCallback(async () => {
    setLoading(true);
    try {
      let remotePatients = [];
      if (user?.id) {
        try {
          const res = await apiFetch(`/api/auth/patient-list?user_id=${user.id}`, {}, token);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.patients)) remotePatients = data.patients;
          }
        } catch {
          // Fallback to local
        }
      }

      const localPatients = loadLocalPatientProfiles();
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
      [...accountRegistration, ...localPatients].forEach((local) => {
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
  }, [loadLocalPatientProfiles, registration, token, user?.id]);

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
      patientName: patient.patientName || patient.name,
      age: patient.age,
      gender: patient.gender || patient.sex || "Male",
      dob: patient.dob,
      height: patient.height,
      weight: patient.weight,
      currentMedications: patient.currentMedications || patient.current_medications || "",
      ownerUserId: user?.id,
    });
    navigate("/pgx-report");
  };

  return (
    <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "1.5rem 1.25rem 3rem" }}>
      {/* ── Clinician Welcome Banner with Crisp White High-Contrast Typography ──────────────── */}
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

        {/* Action Buttons */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
          {(isAdmin || hasAccess("demographics")) && (
            <Link
              to="/register"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                background: "#10B981",
                color: "#FFFFFF",
                padding: "0.7rem 1.25rem",
                borderRadius: "8px",
                fontWeight: 800,
                fontSize: "0.9rem",
                textDecoration: "none",
                boxShadow: "0 2px 6px rgba(0,0,0,0.15)"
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
              gap: "0.45rem",
              background: "#FFFFFF",
              color: "#064E3B",
              padding: "0.7rem 1.25rem",
              borderRadius: "8px",
              fontWeight: 800,
              fontSize: "0.9rem",
              textDecoration: "none",
              boxShadow: "0 2px 6px rgba(0,0,0,0.12)"
            }}
          >
            <Dna size={16} color="#064E3B" />
            <span>Analyze Genome</span>
          </Link>
          <Link
            to="/drug-to-gene-report"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              background: "#FFFFFF",
              color: "#1E40AF",
              padding: "0.7rem 1.25rem",
              borderRadius: "8px",
              fontWeight: 800,
              fontSize: "0.9rem",
              textDecoration: "none",
              boxShadow: "0 2px 6px rgba(0,0,0,0.12)"
            }}
          >
            <FileText size={16} color="#1E40AF" />
            <span>Drug-to-Gene Report</span>
          </Link>
          <Link
            to="/support"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              background: "rgba(255,255,255,0.15)",
              color: "#FFFFFF",
              border: "1px solid rgba(255,255,255,0.35)",
              padding: "0.7rem 1.1rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.88rem",
              textDecoration: "none"
            }}
          >
            <MessageSquareText size={16} color="#FFFFFF" />
            <span>Support &amp; Inquiries</span>
          </Link>
        </div>
      </div>

      {/* ── Practice Overview Metric Cards (Focused & Clean) ──────────────────── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
        gap: "1.25rem",
        marginBottom: "2rem"
      }}>
        {/* Card 1: Patients Under Care */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #E2E8F0",
          padding: "1.35rem 1.65rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Patients Under Care
            </span>
            <div style={{ width: "40px", height: "40px", borderRadius: "8px", background: "#ECFDF5", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Users size={20} color="#059669" />
            </div>
          </div>
          <div style={{ fontSize: "2.35rem", fontWeight: 900, color: "#0F172A", lineHeight: 1 }}>
            {patients.length}
          </div>
          <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "0.5rem" }}>
            Total registered patient profiles in your practice
          </div>
        </div>

        {/* Card 2: PGx Reports Quota */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #E2E8F0",
          padding: "1.35rem 1.65rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              PGx Report Quota
            </span>
            <div style={{ width: "40px", height: "40px", borderRadius: "8px", background: "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <FileText size={20} color="#4F46E5" />
            </div>
          </div>
          <div style={{ fontSize: "2.35rem", fontWeight: 900, color: "#0F172A", lineHeight: 1 }}>
            {analysisCount} <span style={{ fontSize: "1.2rem", color: "#64748B", fontWeight: 700 }}>/ {analysisLimit}</span>
          </div>
          <div style={{ fontSize: "0.85rem", color: "#059669", marginTop: "0.5rem", fontWeight: 700 }}>
            {Math.max(0, analysisLimit - analysisCount)} reports remaining in current plan
          </div>
        </div>
      </div>

      {/* ── Clinician's Patient Roster Section ──────────────────────────────── */}
      <div style={{
        background: "#FFFFFF",
        borderRadius: "12px",
        border: "1px solid #E2E8F0",
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
        overflow: "hidden"
      }}>
        {/* Roster Header & Search */}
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

        {/* Patients Table or Empty State */}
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
                  to="/drug-to-gene-report"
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
                  <span>Launch Drug-to-Gene CDS Report</span>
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
    </div>
  );
}
