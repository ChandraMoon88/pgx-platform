import React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Lock, ShieldAlert, ArrowRight, BookOpen, Camera, Dna, UserCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function RequireAuth({ children, moduleKey, adminOnly = false }) {
  const { isAuthenticated, isAdmin, hasAccess, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (!isAuthenticated) {
    const fullTarget = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(fullTarget)}`} replace />;
  }

  if (adminOnly && !isAdmin) {
    return (
      <div style={{ maxWidth: 680, margin: "60px auto", padding: "32px", background: "#ffffff", border: "1.5px solid #cbd5e1", borderRadius: 12, textAlign: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#fef2f2", border: "1.5px solid #fecaca", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", color: "#dc2626" }}>
          <ShieldAlert size={28} />
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0f172a", margin: "0 0 8px" }}>Administrative Access Required</h2>
        <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.6, margin: "0 0 24px" }}>
          This page is strictly reserved for platform administrators with institutional access rights management permissions.
        </p>
        <button
          onClick={() => navigate("/pgx-report")}
          style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#059669", color: "#ffffff", border: "none", padding: "10px 20px", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
        >
          <span>Return to Gene-to-Drug Analysis</span>
          <ArrowRight size={15} />
        </button>
      </div>
    );
  }

  if (moduleKey && !hasAccess(moduleKey)) {
    return (
      <div style={{ maxWidth: 720, margin: "60px auto", padding: "36px", background: "#ffffff", border: "1.5px solid #cbd5e1", borderRadius: 12, textAlign: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#f0fdf4", border: "1.5px solid #bbf7d0", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", color: "#059669" }}>
          <Lock size={26} />
        </div>
        <div style={{ display: "inline-block", background: "#ecfdf5", color: "#047857", fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 4, textTransform: "uppercase", marginBottom: 8, border: "1px solid #a7f3d0" }}>
          Standard Clinician Access Rights
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0f172a", margin: "0 0 8px" }}>Module Authorization Required</h2>
        <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.6, margin: "0 0 16px" }}>
          Your clinician account is currently authorized for standard <strong>Patient Demographics, Gene-to-Drug Analyzer, Drug-to-Gene CDS Report, Clinical Dashboard, and Support Desk</strong>.
          Access to this clinical module requires explicit administrative rights granted by an institutional administrator.
        </p>

        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "14px 18px", margin: "0 auto 24px", maxWidth: 520, fontSize: 13, color: "#334155", textAlign: "left" }}>
          <div style={{ fontWeight: 600, color: "#0f172a", marginBottom: 4 }}>Account Details:</div>
          <div>Clinician: <strong>{user?.name || user?.email}</strong></div>
          <div>Role: <strong>{user?.role || "user"}</strong></div>
          <div>Authorized Modules: <strong>{(user?.allowed_modules || ["demographics", "gene_to_drug", "drug_to_gene", "support"]).join(", ")}</strong></div>
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            onClick={() => navigate("/register")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#059669", color: "#ffffff", border: "none", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <UserCheck size={15} />
            <span>New Patient Demographics</span>
          </button>
          <button
            onClick={() => navigate("/pgx-report")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#ffffff", color: "#059669", border: "1.5px solid #059669", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <Dna size={15} />
            <span>Go to Gene-to-Drug Analysis</span>
          </button>
          <button
            onClick={() => navigate("/drug-to-gene-report")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#ffffff", color: "#059669", border: "1.5px solid #059669", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <BookOpen size={15} />
            <span>Go to Drug-to-Gene Report</span>
          </button>
        </div>
      </div>
    );
  }

  return children;
}
