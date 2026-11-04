import React from "react";
import { AlertTriangle, ShieldAlert, CheckCircle, Info } from "lucide-react";

/**
 * ReportValidationAlert: Visualizes Rule A8 Pre-Generation and Pre-Signoff Blockers.
 */
export default function ReportValidationAlert({ validation, onToggleDemoMode }) {
  if (!validation) return null;

  const { isValid, errors = [], warnings = [], isDemoMode } = validation;

  if (isValid && warnings.length === 0) return null;

  return (
    <div
      className="pgx-no-print"
      style={{
        margin: "0 0 1.5rem 0",
        borderRadius: "8px",
        overflow: "hidden",
        border: isValid ? "1px solid #fde68a" : "1px solid #f87171",
        background: isValid ? "#fffbeb" : "#fef2f2",
        boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 16px",
          background: isValid ? "#fef3c7" : "#fee2e2",
          borderBottom: isValid ? "1px solid #fde68a" : "1px solid #fca5a5",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {isValid ? (
            <Info size={18} color="#b45309" />
          ) : (
            <ShieldAlert size={18} color="#b91c1c" />
          )}
          <span
            style={{
              fontWeight: 800,
              fontSize: "0.9rem",
              color: isValid ? "#92400e" : "#991b1b",
              textTransform: "uppercase",
              letterSpacing: "0.03em",
            }}
          >
            {isValid
              ? "Clinical Notice / Demonstration Mode"
              : "Clinical Validation Blocker (Rule A8 Enforced)"}
          </span>
        </div>

        {onToggleDemoMode && (
          <button
            type="button"
            onClick={onToggleDemoMode}
            style={{
              padding: "4px 10px",
              fontSize: "0.75rem",
              fontWeight: 700,
              borderRadius: "4px",
              border: "1px solid #d97706",
              background: isDemoMode ? "#d97706" : "#ffffff",
              color: isDemoMode ? "#ffffff" : "#92400e",
              cursor: "pointer",
            }}
          >
            {isDemoMode ? "Exit Demo Mode" : "Switch to Demo Mode"}
          </button>
        )}
      </div>

      <div style={{ padding: "12px 16px" }}>
        {errors.length > 0 && (
          <div>
            <p
              style={{
                margin: "0 0 8px 0",
                fontSize: "0.85rem",
                fontWeight: 700,
                color: "#991b1b",
              }}
            >
              The following required clinical criteria must be satisfied before generating or signing this report:
            </p>
            <ul
              style={{
                margin: 0,
                paddingLeft: "20px",
                fontSize: "0.82rem",
                color: "#7f1d1d",
                lineHeight: 1.5,
              }}
            >
              {errors.map((err, idx) => (
                <li key={idx} style={{ marginBottom: "4px" }}>
                  {err}
                </li>
              ))}
            </ul>
          </div>
        )}

        {warnings.length > 0 && (
          <div style={{ marginTop: errors.length > 0 ? "10px" : 0 }}>
            <ul
              style={{
                margin: 0,
                paddingLeft: "20px",
                fontSize: "0.82rem",
                color: "#92400e",
                lineHeight: 1.5,
              }}
            >
              {warnings.map((warn, idx) => (
                <li key={idx}>{warn}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

