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

export function LoadingState({ label = "Loading..." }) {
  return (
    <div className="ui-loading-state" role="status" aria-live="polite">
      <Spinner size={20} />
      <span className="ui-loading-label">{label}</span>
    </div>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div className="ui-error-note" role="alert">
      <span className="ui-error-note-icon" aria-hidden="true">!</span>
      <span>{children}</span>
    </div>
  );
}

function sanitizeUserErrorText(text) {
  const s = String(text || "").trim();
  if (!s) return "An unexpected error occurred.";
  const low = s.toLowerCase();
  if (
    low.includes("traceback (most recent call last)") ||
    low.includes("sqlalchemy.exc") ||
    low.includes("psycopg2") ||
    low.includes("asyncpg.")
  ) {
    return "An internal service error occurred. Please retry or contact support with the Request ID.";
  }
  return s;
}

export function ErrorState({ error, onRetry }) {
  if (!error) return null;
  const isObj = typeof error === "object" && error !== null;
  const rawMsg = isObj ? error.rawMessage || error.message : String(error);
  const message = sanitizeUserErrorText(rawMsg);
  const code = isObj ? error.code || error.errorCode || "" : "";
  const action = isObj ? error.action || "" : "";
  const requestId = isObj ? error.requestId || error.request_id || "" : "";

  return (
    <div className="ui-error-state" role="alert">
      <span className="ui-error-note-icon" aria-hidden="true">!</span>
      <div className="ui-error-state-body">
        <div className="ui-error-state-header">
          {code && <span className="ui-reason-badge ui-reason-badge-error">{code}</span>}
          <span className="ui-error-state-msg">{message}</span>
        </div>
        {action && <p className="ui-error-state-action">{action}</p>}
        {requestId && (
          <div className="ui-error-state-meta">
            Request ID: <code>{requestId}</code>
          </div>
        )}
        {typeof onRetry === "function" && (
          <div className="ui-error-state-retry">
            <Button variant="secondary" size="sm" type="button" onClick={onRetry}>
              Retry
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, reasonCode, description, action }) {
  return (
    <div className="ui-empty-state" role="status" aria-live="polite">
      {icon && <div className="ui-empty-icon" aria-hidden="true">{icon}</div>}
      {reasonCode && <span className="ui-reason-badge">{reasonCode}</span>}
      {title && <p className="ui-empty-title">{title}</p>}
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
    high: { label: "High risk", tone: "high", symbol: "[!]" },
    critical: { label: "Critical risk", tone: "high", symbol: "[!!]" },
    moderate: { label: "Moderate risk", tone: "moderate", symbol: "[~]" },
    low: { label: "Low risk", tone: "low", symbol: "[*]" },
    unknown: { label: "Risk not determined", tone: "neutral", symbol: "?" },
  };
  const cfg = map[normalized] || map.unknown;
  return (
    <span className={`ui-risk-badge ui-risk-${cfg.tone}`}>
      <span aria-hidden="true">{cfg.symbol}</span>
      <span>{cfg.label}</span>
    </span>
  );
}
