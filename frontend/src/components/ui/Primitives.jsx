import React from "react";
import "./Primitives.css";

export function Button({ variant = "primary", size = "md", loading, children, className = "", ...rest }) {
  return (
    <button
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading && <span className="btn-spinner" aria-hidden="true" />}
      <span className={loading ? "btn-label-loading" : undefined}>{children}</span>
    </button>
  );
}

export function Card({ children, className = "", ...rest }) {
  return (
    <div className={`ui-card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Chip({ children, onRemove, tone = "neutral" }) {
  return (
    <span className={`ui-chip ui-chip-${tone}`}>
      {children}
      {onRemove && (
        <button type="button" className="ui-chip-remove" onClick={onRemove} aria-label={`Remove ${children}`}>
          ×
        </button>
      )}
    </span>
  );
}

export function Spinner({ size = 18 }) {
  return (
    <span
      className="ui-spinner"
      style={{ width: size, height: size }}
      role="status"
      aria-label="Loading"
    />
  );
}

/** Errors state what happened and how to fix it -- never vague, never apologetic. */
export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div className="ui-error-note" role="alert">
      <span className="ui-error-note-icon" aria-hidden="true">!</span>
      <span>{children}</span>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="ui-empty-state">
      {icon && <div className="ui-empty-icon">{icon}</div>}
      <p className="ui-empty-title">{title}</p>
      {description && <p className="ui-empty-desc">{description}</p>}
      {action}
    </div>
  );
}

export function Field({ label, hint, required, children }) {
  return (
    <label className="ui-field">
      <span className="ui-field-label">
        {label}
        {required && <span className="ui-field-required"> *</span>}
      </span>
      {children}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

export function RiskBadge({ level }) {
  const normalized = (level || "unknown").toLowerCase();
  const map = {
    high: { label: "High risk", tone: "high" },
    moderate: { label: "Moderate risk", tone: "moderate" },
    low: { label: "Low risk", tone: "low" },
    unknown: { label: "Risk not determined", tone: "neutral" },
  };
  const cfg = map[normalized] || map.unknown;
  return <span className={`ui-risk-badge ui-risk-${cfg.tone}`}>{cfg.label}</span>;
}
