import React from "react";
import { AlertTriangle, ShieldAlert, Info, CheckCircle2, HelpCircle, MinusCircle } from "lucide-react";
import { useAppConfig } from "../context/ConfigContext";

const VALID_TOKENS = new Set(["danger", "warning", "caveat", "success", "untested", "neutral"]);

const TOKEN_ICONS = {
  danger: ShieldAlert,
  warning: AlertTriangle,
  caveat: Info,
  success: CheckCircle2,
  untested: HelpCircle,
  neutral: MinusCircle,
};

/**
 * Reusable badge driven strictly by PostgreSQL report_badge_taxonomy metadata.
 * Accepts either explicit { token, label } or a { badgeCode } resolved via useAppConfig().
 */
export default function ClinicalBadge({ token, label, badgeCode, className = "", showIcon = true }) {
  const { badgeByCode } = useAppConfig();
  const meta = badgeCode ? badgeByCode[String(badgeCode).toUpperCase()] : null;

  const rawToken = String(token || meta?.semantic_token || "neutral").toLowerCase();
  const resolvedToken = VALID_TOKENS.has(rawToken) ? rawToken : "neutral";
  const resolvedLabel = label || meta?.display_label || badgeCode || "";
  const Icon = TOKEN_ICONS[resolvedToken] || MinusCircle;

  return (
    <span
      className={`clinical-badge clinical-badge--${resolvedToken}${className ? ` ${className}` : ""}`}
      title={meta?.description || resolvedLabel}
    >
      {showIcon && <Icon size={13} strokeWidth={1.75} aria-hidden="true" />}
      <span>{resolvedLabel}</span>
    </span>
  );
}
