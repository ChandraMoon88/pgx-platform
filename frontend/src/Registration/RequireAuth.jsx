import React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Lock, ShieldAlert, ArrowRight, BookOpen, Dna, UserCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { DEFAULT_USER_MODULES, PLATFORM_MODULES } from "../data/platformModules";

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
      <div role="alert" style={{ maxWidth: 680, margin: "60px auto", padding: "32px", background: "var(--surface-card)", border: "1.5px solid var(--border-subtle)", borderRadius: 12, textAlign: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#fef2f2", border: "1.5px solid #fecaca", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", color: "#dc2626" }}>
          <ShieldAlert size={28} aria-hidden="true" />
        </div>
        <div style={{ display: "inline-block", fontFamily: "monospace", background: "#fef2f2", color: "#991b1b", fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 4, marginBottom: 8, border: "1px solid #fecaca" }}>
          ADMIN_ACCESS_REQUIRED
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 8px" }}>Administrative Access Required</h2>
        <p style={{ fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.6, margin: "0 0 24px" }}>
          This page is reserved for platform administrators. Contact your institutional administrator if you require administrative permissions.
        </p>
        <button
          onClick={() => navigate("/pgx-report")}
          style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#059669", color: "#ffffff", border: "none", padding: "10px 20px", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
        >
          <span>Return to Gene-to-Drug Analysis</span>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (moduleKey && !hasAccess(moduleKey)) {
    const modDef = PLATFORM_MODULES.find((m) => m.key === moduleKey);
    const missingModuleName = modDef?.label || moduleKey;
    const grantedKeys = user?.allowed_modules || DEFAULT_USER_MODULES;
    const grantedLabels = grantedKeys.map((k) => PLATFORM_MODULES.find((m) => m.key === k)?.label || k);

    return (
      <div role="alert" data-testid="module-not-granted" style={{ maxWidth: 720, margin: "60px auto", padding: "36px", background: "var(--surface-card)", border: "1.5px solid var(--border-subtle)", borderRadius: 12, textAlign: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#fffbeb", border: "1.5px solid #fde68a", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", color: "#b45309" }}>
          <Lock size={26} aria-hidden="true" />
        </div>
        <div style={{ display: "inline-block", fontFamily: "monospace", background: "#fef3c7", color: "#92400e", fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 4, textTransform: "uppercase", marginBottom: 8, border: "1px solid #fcd34d" }}>
          MODULE_NOT_GRANTED
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 8px" }}>
          Access to {missingModuleName} Not Granted
        </h2>
        <p style={{ fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.6, margin: "0 0 16px" }}>
          Your account does not currently have permission to open <strong>{missingModuleName}</strong> (<code>{moduleKey}</code>).
          Contact your institutional administrator to grant access to <strong>{missingModuleName}</strong>.
        </p>

        <div style={{ background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: 8, padding: "14px 18px", margin: "0 auto 24px", maxWidth: 540, fontSize: 13, color: "var(--text-secondary)", textAlign: "left" }}>
          <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>Account &amp; Authorization Summary:</div>
          <div>Clinician: <strong>{user?.name || user?.email}</strong></div>
          <div>Role: <strong>{user?.role || "user"}</strong></div>
          <div>Missing Module: <strong>{missingModuleName}</strong> (<code>{moduleKey}</code>)</div>
          <div>Authorized Modules: <strong>{grantedLabels.join(", ")}</strong></div>
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            onClick={() => navigate("/register")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#059669", color: "#ffffff", border: "none", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <UserCheck size={15} aria-hidden="true" />
            <span>New Patient Demographics</span>
          </button>
          <button
            onClick={() => navigate("/pgx-report")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "var(--surface-card)", color: "#059669", border: "1.5px solid #059669", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <Dna size={15} aria-hidden="true" />
            <span>Go to Gene-to-Drug Analysis</span>
          </button>
          <button
            onClick={() => navigate("/drug-to-gene-report")}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "var(--surface-card)", color: "#059669", border: "1.5px solid #059669", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>Go to Drug-to-Gene Report</span>
          </button>
        </div>
      </div>
    );
  }

  return children;
}
