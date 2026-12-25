import React, { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import "./PgxCharts.css";

/**
 * Interactive 5-tier SVG donut distribution chart.
 * segments: [{ key, label, value, color, bg }]
 */
export function ActionDonutChart({
  segments = [],
  totalLabel = "Evaluated",
  totalValue = null,
  activeKey = "ALL",
  onSelectKey = null,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const sum = segments.reduce((acc, s) => acc + Math.max(0, Number(s.value) || 0), 0);
  const displayTotal = totalValue != null ? totalValue : sum;

  const size = 168;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 64;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const computed = segments.reduce((state, seg) => {
    const val = Math.max(0, Number(seg.value) || 0);
    const frac = sum > 0 ? val / sum : 0;
    const dash = frac * circumference;
    state.items.push({
      ...seg,
      val,
      pct: sum > 0 ? Math.round((val / sum) * 1000) / 10 : 0,
      dash,
      offset: state.offset,
    });
    state.offset += dash;
    return state;
  }, { items: [], offset: 0 }).items;

  const activeSeg = computed.find((s) => s.key === hoveredKey);

  return (
    <div className="pgx-chart-donut-wrap">
      <div className="pgx-chart-donut-svg-box">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Clinical action distribution chart">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          {computed.map((seg) => {
            if (seg.val <= 0) return null;
            const isHot = hoveredKey === seg.key || activeKey === seg.key;
            return (
              <circle
                key={seg.key}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHot ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${Math.max(0, seg.dash - 2)} ${circumference}`}
                strokeDashoffset={-seg.offset}
                strokeLinecap="butt"
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{
                  transition: "stroke-width 0.18s ease, opacity 0.18s ease",
                  opacity: hoveredKey && hoveredKey !== seg.key ? 0.4 : 1,
                  cursor: onSelectKey ? "pointer" : "default",
                }}
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onSelectKey && onSelectKey(activeKey === seg.key ? "ALL" : seg.key)}
              >
                <title>{`${seg.label}: ${seg.val} (${seg.pct}%)`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="pgx-chart-donut-center">
          <span className="pgx-chart-donut-total">{activeSeg ? activeSeg.val : displayTotal}</span>
          <span className="pgx-chart-donut-sub">{activeSeg ? activeSeg.label : totalLabel}</span>
        </div>
      </div>

      <div className="pgx-chart-donut-legend">
        {computed.map((seg) => {
          const isActive = activeKey === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              className={`pgx-chart-legend-item ${isActive ? "is-active" : ""}`}
              style={isActive ? { background: seg.bg || "#f8fafc", borderColor: seg.color } : undefined}
              onMouseEnter={() => setHoveredKey(seg.key)}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() => onSelectKey && onSelectKey(isActive ? "ALL" : seg.key)}
            >
              <span className="pgx-chart-legend-left">
                <span className="pgx-chart-dot" style={{ background: seg.color }} />
                <span className="pgx-chart-legend-label">{seg.label}</span>
              </span>
              <span className="pgx-chart-legend-right">
                <span className="pgx-chart-legend-val">{seg.val}</span>
                <span className="pgx-chart-legend-pct">{sum > 0 ? `${seg.pct}%` : "0%"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Circular SVG progress ring for coverage / quota metrics.
 */
export function CoverageRing({
  percent = 0,
  size = 64,
  strokeWidth = 7,
  color = "#059669",
  trackColor = "#e2e8f0",
  label = "",
  subtitle = "",
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="pgx-ring-wrap">
      <div className="pgx-ring-svg-box" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label || "Progress"} ${Math.round(clamped)}%`}>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={trackColor} strokeWidth={strokeWidth} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dashoffset 0.5s cubic-bezier(0.2, 0, 0, 1)" }}
          />
        </svg>
        <div className="pgx-ring-center" style={{ fontSize: size >= 70 ? "0.95rem" : "0.75rem" }}>
          {Math.round(clamped)}%
        </div>
      </div>
      {(label || subtitle) && (
        <div>
          {label && <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#0f172a" }}>{label}</div>}
          {subtitle && <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "2px" }}>{subtitle}</div>}
        </div>
      )}
    </div>
  );
}

/**
 * Horizontal metabolizer activity spectrum gauge (PM -> IM -> NM -> RM -> UM).
 */
export function ActivitySpectrumGauge({ phenotype = "", activityScore = null, compact = false }) {
  const low = String(phenotype || "").toLowerCase();
  let slot = -1;
  let pct = 50;
  let tone = "#137333";

  if (low.includes("ultrarapid") || low.includes("ultra-rapid") || low.includes("ultra rapid") || low.includes("high risk") || low.includes("positive")) {
    slot = 4; pct = 90; tone = "#c5221f";
  } else if (low.includes("rapid") || low.includes("increased")) {
    slot = 3; pct = 70; tone = "#b06000";
  } else if (low.includes("poor") || low.includes("slow") || low.includes("deficient") || low.includes("non-expresser") || low.includes("nonexpresser")) {
    slot = 0; pct = 10; tone = "#c5221f";
  } else if (low.includes("intermediate") || low.includes("decreased")) {
    slot = 1; pct = 30; tone = "#b06000";
  } else if (low.includes("normal") || low.includes("extensive") || low.includes("expresser") || low.includes("negative")) {
    slot = 2; pct = 50; tone = "#137333";
  }

  if (slot === -1 && activityScore == null) return null;
  if (activityScore != null && !Number.isNaN(Number(activityScore))) {
    const score = Number(activityScore);
    pct = Math.max(6, Math.min(94, (score / 2.5) * 100));
  }

  const labels = ["PM", "IM", "NM", "RM", "UM"];

  return (
    <div className="pgx-spectrum" style={{ maxWidth: compact ? "210px" : "100%" }}>
      <div className="pgx-spectrum-bar-wrap">
        <div className="pgx-spectrum-track">
          <div style={{ background: "#dc2626" }} />
          <div style={{ background: "#f59e0b" }} />
          <div style={{ background: "#16a34a" }} />
          <div style={{ background: "#3b82f6" }} />
          <div style={{ background: "#9333ea" }} />
        </div>
        <div className="pgx-spectrum-pointer" style={{ left: `${pct}%` }}>
          <div className="pgx-spectrum-pin" style={{ borderColor: tone }} />
        </div>
      </div>
      {!compact && (
        <div className="pgx-spectrum-labels">
          {labels.map((lbl, idx) => (
            <span key={lbl} className={idx === slot ? "is-active" : ""}>
              {lbl}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const ACTION_TONE_MAP = {
  toxicity: { bg: "var(--badge-danger-bg, #fce8e6)", border: "var(--badge-danger-border, #f28b82)", color: "var(--badge-danger-fg, #c5221f)" },
  "lack of efficacy": { bg: "rgba(139, 92, 246, 0.16)", border: "rgba(167, 139, 250, 0.45)", color: "var(--badge-caveat-fg, #7627bb)" },
  "decreased dose": { bg: "var(--badge-warning-bg, #fef7e0)", border: "var(--badge-warning-border, #fdd663)", color: "var(--badge-warning-fg, #b06000)" },
  "reduced dose": { bg: "var(--badge-warning-bg, #fef7e0)", border: "var(--badge-warning-border, #fdd663)", color: "var(--badge-warning-fg, #b06000)" },
  "increased dose": { bg: "var(--badge-caveat-bg, #e8f0fe)", border: "var(--badge-caveat-border, #aecbfa)", color: "var(--badge-caveat-fg, #1967d2)" },
  standard: { bg: "var(--badge-success-bg, #e6f4ea)", border: "var(--badge-success-border, #81c995)", color: "var(--badge-success-fg, #137333)" },
};

function getActionTone(action) {
  const low = String(action || "").toLowerCase();
  for (const [k, v] of Object.entries(ACTION_TONE_MAP)) {
    if (low.includes(k)) return v;
  }
  return { bg: "var(--surface-interactive, #f1f5f9)", border: "var(--border-subtle, #cbd5e1)", color: "var(--text-primary, #334155)" };
}

/**
 * Interactive graphical Drug <-> Gene -> Phenotype -> Clinical Action pathway diagram.
 * rows: [{ id, drug, drugSub, gene, geneSub, phenotype, phenotypeSub, action, actionSub, onClick }]
 */
export function DrugGenePathwayDiagram({
  title = "Drug–Gene Mechanism Pathway",
  subtitle = "Visual link from prescribed medication to target pharmacogene, phenotype, and clinical action",
  rows = [],
}) {
  if (!rows || rows.length === 0) return null;

  return (
    <div className="pgx-pathway-shell" role="region" aria-label={title}>
      <div className="pgx-pathway-head">
        <div>
          <div className="pgx-pathway-title">{title}</div>
          {subtitle && <div className="pgx-pathway-sub">{subtitle}</div>}
        </div>
        <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--badge-success-fg, #047857)", background: "var(--badge-success-bg, #ecfdf5)", border: "1px solid var(--badge-success-border, #a7f3d0)", padding: "3px 10px", borderRadius: "9999px" }}>
          {rows.length} {rows.length === 1 ? "Pathway" : "Pathways"}
        </span>
      </div>

      <div className="pgx-pathway-grid" aria-hidden="true">
        <div className="pgx-pathway-col-label">Medication</div>
        <div />
        <div className="pgx-pathway-col-label">Target Gene</div>
        <div />
        <div className="pgx-pathway-col-label">Predicted Phenotype</div>
        <div />
        <div className="pgx-pathway-col-label">Clinical Action</div>
      </div>

      <div className="pgx-pathway-row-list">
        {rows.map((r, idx) => {
          const tone = getActionTone(r.action);
          return (
            <div
              key={r.id || `${r.drug}-${r.gene}-${idx}`}
              className="pgx-pathway-row"
              onClick={r.onClick}
              style={r.onClick ? { cursor: "pointer" } : undefined}
            >
              <div className="pgx-pathway-node" style={{ borderColor: "var(--badge-caveat-border, #93c5fd)", background: "var(--badge-caveat-bg, #f0f7ff)" }}>
                <div className="pgx-pathway-node-tag" style={{ color: "var(--badge-caveat-fg, #1d4ed8)" }}>Drug</div>
                <div className="pgx-pathway-node-main">{r.drug}</div>
                {r.drugSub && <div className="pgx-pathway-node-sub">{r.drugSub}</div>}
              </div>

              <div className="pgx-pathway-connector" aria-hidden="true">
                <ArrowRight size={16} />
              </div>

              <div className="pgx-pathway-node" style={{ borderColor: "var(--badge-success-border, #86efac)", background: "var(--badge-success-bg, #f0fdf4)" }}>
                <div className="pgx-pathway-node-tag" style={{ color: "var(--badge-success-fg, #047857)" }}>Gene</div>
                <div className="pgx-pathway-node-main" style={{ fontFamily: "var(--font-mono)" }}>{r.gene}</div>
                {r.geneSub && <div className="pgx-pathway-node-sub">{r.geneSub}</div>}
              </div>

              <div className="pgx-pathway-connector" aria-hidden="true">
                <ArrowRight size={16} />
              </div>

              <div className="pgx-pathway-node" style={{ borderColor: "var(--border-subtle, #cbd5e1)", background: "var(--surface-elevated, #ffffff)" }}>
                <div className="pgx-pathway-node-tag" style={{ color: "var(--text-secondary, #475569)" }}>Phenotype</div>
                <div className="pgx-pathway-node-main">{r.phenotype || "Pending"}</div>
                {r.phenotypeSub && <div className="pgx-pathway-node-sub">{r.phenotypeSub}</div>}
              </div>

              <div className="pgx-pathway-connector" aria-hidden="true">
                <ArrowRight size={16} />
              </div>

              <div className="pgx-pathway-node" style={{ borderColor: tone.border, background: tone.bg }}>
                <div className="pgx-pathway-node-tag" style={{ color: tone.color }}>Guidance</div>
                <div className="pgx-pathway-node-main" style={{ color: tone.color }}>{r.action || "Review"}</div>
                {r.actionSub && <div className="pgx-pathway-node-sub" style={{ color: tone.color }}>{r.actionSub}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Horizontal stacked bar chart for pharmacogene coverage / rule counts.
 * items: [{ label, value, subValue?, color?, subColor?, onClick? }]
 */
export function GeneBarChart({ items = [], valueSuffix = "", barColor = "#10b981", subBarColor = "#047857" }) {
  const maxVal = Math.max(1, ...items.map((it) => Number(it.value) || 0));
  return (
    <div className="pgx-hbar-list">
      {items.map((it) => {
        const pct = Math.max(2, ((Number(it.value) || 0) / maxVal) * 100);
        const subPct = it.subValue != null ? Math.max(0, Math.min(100, ((Number(it.subValue) || 0) / maxVal) * 100)) : 0;
        return (
          <div
            key={it.label}
            className={`pgx-hbar-row ${it.onClick ? "is-clickable" : ""}`}
            onClick={it.onClick}
            role={it.onClick ? "button" : undefined}
            tabIndex={it.onClick ? 0 : undefined}
            onKeyDown={it.onClick ? (e) => { if (e.key === "Enter" || e.key === " ") it.onClick(); } : undefined}
            title={it.tooltip || `${it.label}: ${it.value}${it.subValue != null ? ` (${it.subValue} approved)` : ""}`}
          >
            <span className="pgx-hbar-label">{it.label}</span>
            <div className="pgx-hbar-track">
              <div className="pgx-hbar-fill" style={{ width: `${pct}%`, background: it.color || barColor, opacity: 0.35 }} />
              {it.subValue != null && subPct > 0 && (
                <div className="pgx-hbar-fill-sub" style={{ width: `${subPct}%`, background: it.subColor || subBarColor }} />
              )}
              {it.subValue == null && (
                <div className="pgx-hbar-fill-sub" style={{ width: `${pct}%`, background: it.color || barColor }} />
              )}
            </div>
            <span className="pgx-hbar-value">
              {Number(it.value).toLocaleString()}
              {valueSuffix}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Material 3 KPI stat card with optional footer / accent tint.
 */
export function MetricSparkCard({ label, value, subtitle, icon, iconBg = "#ecfdf5", iconColor = "#059669", children }) {
  return (
    <div className="pgx-mcard">
      <div className="pgx-mcard-top">
        <div>
          <div className="pgx-mcard-label">{label}</div>
          <div className="pgx-mcard-value">{value}</div>
        </div>
        {icon && (
          <div className="pgx-mcard-icon" style={{ background: iconBg, color: iconColor }}>
            {icon}
          </div>
        )}
      </div>
      {subtitle && <div className="pgx-mcard-foot">{subtitle}</div>}
      {children}
    </div>
  );
}

/**
 * Horizontal Material 3 interactive step indicator.
 * steps: [{ id, label }]
 */
export function WorkflowStepper({ steps = [], activeStep = 1, onStepClick = null }) {
  const activeIdx = Math.max(0, steps.findIndex((s, i) => (s.id ?? i + 1) === activeStep));
  const current = steps[activeIdx] || steps[0];
  const progressPct = steps.length ? Math.round(((activeIdx + 1) / steps.length) * 100) : 0;

  return (
    <nav className="pgx-stepper-wrap" aria-label="Workflow steps">
      {/* Compact Mobile Stepper (< 768px) — zero clipping or scrollbar */}
      <div className="pgx-stepper-mobile">
        <div className="pgx-stepper-mobile-top">
          <div className="pgx-stepper-mobile-label">
            <span className="pgx-stepper-mobile-count tabular-nums">
              Step {activeIdx + 1} of {steps.length}
            </span>
            <span className="pgx-stepper-mobile-title">{current?.label}</span>
          </div>
          <div className="pgx-stepper-mobile-dots" role="tablist">
            {steps.map((st, idx) => {
              const stepNum = st.id ?? idx + 1;
              const isActive = stepNum === activeStep;
              const isDone = stepNum < activeStep;
              return (
                <button
                  key={stepNum}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Step ${idx + 1}: ${st.label}`}
                  className={`pgx-step-dot ${isActive ? "is-active" : ""} ${isDone ? "is-done" : ""}`}
                  onClick={() => onStepClick && onStepClick(stepNum)}
                >
                  {isDone ? <Check size={12} strokeWidth={3} /> : idx + 1}
                </button>
              );
            })}
          </div>
        </div>
        <div className="pgx-stepper-mobile-track" aria-hidden="true">
          <div className="pgx-stepper-mobile-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Full Horizontal Desktop Stepper (>= 768px) */}
      <div className="pgx-stepper">
        {steps.map((st, idx) => {
          const stepNum = st.id ?? idx + 1;
          const isActive = stepNum === activeStep;
          const isDone = stepNum < activeStep;
          return (
            <React.Fragment key={stepNum}>
              <button
                type="button"
                className={`pgx-step-item ${isActive ? "is-active" : ""} ${isDone ? "is-done" : ""}`}
                onClick={() => onStepClick && onStepClick(stepNum)}
                aria-current={isActive ? "step" : undefined}
              >
                <span className="pgx-step-circle">
                  {isDone ? <Check size={14} strokeWidth={3} /> : idx + 1}
                </span>
                <span className="pgx-step-title">{st.label}</span>
              </button>
              {idx < steps.length - 1 && (
                <div className={`pgx-step-line ${isDone ? "is-done" : ""}`} aria-hidden="true" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </nav>
  );
}
