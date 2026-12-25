import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { apiFetch, parseApiError } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { getSection102ReasonText } from "./reportContent";
import {
  DECISION_KEYS,
  DECISION_PILL_STYLES,
  DECISION_SORT_RANK,
  decisionBlockerText,
  displayDecision,
  displayGene,
  isNoDosingRuleState,
  NO_RULE_STATE,
  nonDecisionDirective,
  nonDecisionStatus,
  tokenLabel,
} from "../presentation/decisionDisplay";
import AuditTab from "../presentation/audit/AuditTab";
import {
  ActionDonutChart,
  ActivitySpectrumGauge,
  CoverageRing,
  DrugGenePathwayDiagram,
} from "../../components/charts/PgxCharts";

const CANONICAL_RECOMMENDATION_LABELS = [
  "Toxicity",
  "Lack of Efficacy",
  "Increased Dose",
  "Decreased Dose",
  "Standard",
];

function canonicalTierLabel(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (raw === "toxicity") return "Toxicity";
  if (raw === "inefficacy" || raw.includes("lack of efficacy") || raw === "lack of efficiency") return "Lack of Efficacy";
  if (raw === "increased dose" || raw === "increase" || raw === "increase dose") return "Increased Dose";
  if (raw === "reduced dose" || raw === "decreased dose" || raw === "decrease dose" || raw === "reduce") return "Decreased Dose";
  if (raw === "standard" || raw.startsWith("standard")) return "Standard";
  return String(value || "");
}


function getMetabolicZoneStyle(geneRow) {
  if (!["called", "called_limited"].includes(String(geneRow?.state || ""))) {
    return { label: "Incomplete", bg: "#F1F5F9", color: "#475569", border: "#CBD5E1" };
  }
  const gsymZone = String(geneRow?.gene_symbol || "").toUpperCase();
  const lowZone = String(geneRow?.display_phenotype || geneRow?.phenotype || "").toLowerCase();
  if (gsymZone === "CYP3A5") {
    if (lowZone.includes("non-expresser")) return { label: "Non-expresser", bg: "#FEE2E2", color: "#991B1B", border: "#DC2626" };
    if (lowZone.includes("expresser")) return { label: "Expresser", bg: "#DCFCE7", color: "#14532D", border: "#16A34A" };
  }
  if (gsymZone === "ABCG2" || gsymZone === "SLCO1B1") {
    if (lowZone.includes("poor")) return { label: "Poor Function", bg: "#FEE2E2", color: "#991B1B", border: "#DC2626" };
    if (lowZone.includes("decreased")) return { label: "Decreased Function", bg: "#FEF3C7", color: "#92400E", border: "#D97706" };
    if (lowZone.includes("increased")) return { label: "Increased Function", bg: "#E3EFFA", color: "#17497F", border: "#1D5FA8" };
    if (lowZone.includes("normal")) return { label: "Normal Function", bg: "#DCFCE7", color: "#14532D", border: "#16A34A" };
    return { label: "Assessed", bg: "#E0F2FE", color: "#075985", border: "#0284C7" };
  }
  const low = lowZone;
  if (low.includes("ultrarapid") || low.includes("ultra")) {
    return { label: "ULTRA (UM)", bg: "#FFEDD5", color: "#9A3412", border: "#EA580C" };
  }
  if (low.includes("rapid") || low.includes("increased")) {
    return { label: "RAPID (RM)", bg: "#FFEDD5", color: "#9A3412", border: "#EA580C" };
  }
  if (low.includes("poor") || low.includes("slow") || low.includes("non-expresser")) {
    const gsym = String(geneRow?.gene_symbol || "").toUpperCase();
    const isEnzyme = gsym.startsWith("CYP") || ["TPMT", "DPYD", "NAT2", "UGT1A1", "G6PD"].includes(gsym);
    return { label: isEnzyme ? "POOR (PM)" : "POOR FUNCTION", bg: "#FEE2E2", color: "#991B1B", border: "#DC2626" };
  }
  if (low.includes("intermediate") || low.includes("decreased")) {
    return { label: "INTERMED (IM)", bg: "#FEF3C7", color: "#92400E", border: "#D97706" };
  }
  if (low.includes("normal") || low.includes("extensive") || low.includes("expresser")) {
    return { label: "NORMAL (NM)", bg: "#DCFCE7", color: "#14532D", border: "#16A34A" };
  }
  return { label: "Assessed", bg: "#E0F2FE", color: "#075985", border: "#0284C7" };
}

function BadgeChip({ drug }) {
  const key = displayDecision(drug);
  if (!key) return <span style={{ color: "#64748B" }}>—</span>;
  const style = DECISION_PILL_STYLES[key];
  return (
    <span
      data-testid={`recommendation-chip-${String(key).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: "7.5rem",
        padding: "0.2rem 0.55rem",
        borderRadius: "9999px",
        border: `1px solid ${style.border}`,
        background: style.bg,
        color: style.color,
        fontSize: "0.75rem",
        fontWeight: 700,
      }}
    >
      <span>{key}</span>
    </span>
  );
}

function CollapsibleSection({ id, title, subtitle, defaultOpen = true, headerColor = "#0F2438", children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      aria-labelledby={`${id}-heading`}
      style={{
        border: "1px solid #CBD5E1",
        borderRadius: "4px",
        background: "#FFFFFF",
        marginBottom: "1rem",
        overflow: "hidden",
      }}
    >
      <button
        id={`${id}-heading`}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.85rem 1.15rem",
          background: "#F8FAFC",
          border: "none",
          borderBottom: open ? "2px solid #0F766E" : "none",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div>
          <div style={{ fontSize: "1.06rem", fontWeight: 900, color: headerColor }}>{title}</div>
          {subtitle ? <div style={{ fontSize: "0.8rem", color: "#475569", marginTop: "0.15rem" }}>{subtitle}</div> : null}
        </div>
        {open ? <ChevronDown size={18} aria-hidden="true" color={headerColor} /> : <ChevronRight size={18} aria-hidden="true" color={headerColor} />}
      </button>
      {open && (
        <div id={`${id}-panel`} style={{ padding: "1rem 1.15rem" }}>
          {children}
        </div>
      )}
    </section>
  );
}

export default function CanonicalPgxReportViewer({
  reportId,
  reportMeta,
  reportPayload,
  token = "",
  onPayloadUpdated,
  onDownloadPdf,
  downloadingPdf = false,
  onStartOver,
}) {
  const [stateFilter, setStateFilter] = useState("ALL");
  const [geneFilter, setGeneFilter] = useState("ALL");
  const filterStates = useMemo(() => ["ALL", ...DECISION_KEYS], []);
  const [searchTerm, setSearchTerm] = useState("");
  const [aiNotes, setAiNotes] = useState({});
  const [reviewAuthPassword, setReviewAuthPassword] = useState("");
  const [reviewAuthMfa, setReviewAuthMfa] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [submittingItemKey, setSubmittingItemKey] = useState("");
  const [finalizePassword, setFinalizePassword] = useState("");
  const [finalizeRole, setFinalizeRole] = useState("Clinical Pharmacologist");
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeMessage, setFinalizeMessage] = useState("");
  const [finalizeErrorInfo, setFinalizeErrorInfo] = useState(null);

  const rel = useMemo(() => reportPayload?.release || {}, [reportPayload]);
  const labName = reportPayload?.lab_signature_config?.laboratory_name || "";
  const exec = useMemo(() => reportPayload?.executive_metrics || {}, [reportPayload]);
  const stateCounts = useMemo(() => exec.state_counts || {}, [exec]);
  const tierCounts = useMemo(() => exec.tier_counts || {}, [exec]);
  const { user: authUser } = useAuth() || {};
  const isAdminUser = authUser?.role === "admin";
  const patient = reportPayload?.patient || {};
  const meth = useMemo(() => reportPayload?.methodology || {}, [reportPayload]);
  const audit = useMemo(() => reportPayload?.audit || {}, [reportPayload]);
  const conv = useMemo(() => audit.conversion || {}, [audit]);
  const geneResults = useMemo(
    () => reportPayload?.gene_results || reportPayload?.consolidated_gene_results || [],
    [reportPayload]
  );
  const drugResults = useMemo(
    () =>
      (reportPayload?.drug_results || []).map((d) =>
        isNoDosingRuleState(d) ? { ...d, state: NO_RULE_STATE } : d
      ),
    [reportPayload]
  );
  const panelCoverageStats = useMemo(() => {
    const cov = audit.per_gene_coverage || [];
    const total = cov.reduce((s, c) => s + (c.required_snv_total || 0), 0);
    const called = cov.reduce((s, c) => s + (c.called_required_variants?.length || 0), 0);
    return { total, called, pctNotFound: total ? Math.round((1 - called / total) * 1000) / 10 : 0 };
  }, [audit]);
  const [medTab, setMedTab] = useState("decisions");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const geneByLowerMap = useMemo(() => {
    const m = {};
    geneResults.forEach((g) => { if (g?.gene_symbol) m[String(g.gene_symbol).toLowerCase()] = g; });
    return m;
  }, [geneResults]);
  const drugByIdMap = useMemo(() => {
    const m = {};
    drugResults.forEach((d) => {
      if (d?.canonical_drug_id != null) m[String(d.canonical_drug_id)] = d;
      if (d?.drug_name) m[String(d.drug_name).toLowerCase()] = d;
    });
    return m;
  }, [drugResults]);
  const specialtySections = useMemo(() => {
    const rawDir = Array.isArray(reportPayload?.specialty_directory) ? reportPayload.specialty_directory : [];
    const sections = [];
    if (rawDir.length > 0) {
      rawDir.forEach((sp) => {
        const items = (sp.drugs || sp.items || []).map((it) => {
          const full =
            drugByIdMap[String(it.canonical_drug_id ?? "")] ||
            drugByIdMap[String(it.drug_name || it.canonical_name || "").toLowerCase()] ||
            it;
          return { ...it, ...full };
        });
        sections.push({
          specialty_id: sp.specialty_id || sp.specialty_name,
          specialty_name: sp.specialty_name || sp.specialty_id || "General",
          sort_order: sp.sort_order ?? 999,
          items,
        });
      });
    } else {
      const bySpec = new Map();
      drugResults.forEach((d) => {
        const primary = Array.isArray(d.specialties) && d.specialties.length > 0
          ? [...d.specialties].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))[0]
          : { specialty_id: "general", specialty_name: "General", sort_order: 999 };
        const sid = primary.specialty_id || primary.specialty_name || "general";
        if (!bySpec.has(sid)) {
          bySpec.set(sid, {
            specialty_id: sid,
            specialty_name: primary.specialty_name || sid,
            sort_order: primary.sort_order ?? 999,
            items: [],
          });
        }
        bySpec.get(sid).items.push(d);
      });
      sections.push(...bySpec.values());
    }
    const q = String(searchTerm || "").trim().toLowerCase();
    return sections
      .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || String(a.specialty_name).localeCompare(String(b.specialty_name)))
      .map((sec) => {
        const filtered = sec.items
          .filter((d) => {
            if (stateFilter !== "ALL" && displayDecision(d) !== stateFilter) return false;
            if (geneFilter !== "ALL") {
              const rel = (d.related_genes || []).map((x) => String(x).toUpperCase());
              if (!rel.includes(String(geneFilter).toUpperCase())) return false;
            }
            if (!q) return true;
            return [d.drug_name, d.canonical_name, d.drug_class, d.brand_names, ...(d.aliases || []), ...(d.related_genes || [])]
              .join(" ")
              .toLowerCase()
              .includes(q);
          })
          .sort((a, b) => {
            const da = displayDecision(a);
            const db = displayDecision(b);
            if (da && !db) return -1;
            if (!da && db) return 1;
            if (da && db) {
              const ra = DECISION_SORT_RANK[da] ?? 9;
              const rb = DECISION_SORT_RANK[db] ?? 9;
              if (ra !== rb) return ra - rb;
            }
            return String(a.drug_name || a.canonical_name || "").localeCompare(String(b.drug_name || b.canonical_name || ""));
          });
        const decisionCount = filtered.filter((d) => displayDecision(d)).length;
        return { ...sec, totalCount: sec.items.length, items: filtered, decisionCount };
      });
  }, [reportPayload, drugByIdMap, drugResults, searchTerm, stateFilter, geneFilter]);
  const decisionDrugs = useMemo(
    () =>
      drugResults
        .filter((d) => displayDecision(d))
        .sort(
          (a, b) =>
            (DECISION_SORT_RANK[displayDecision(a)] ?? 9) - (DECISION_SORT_RANK[displayDecision(b)] ?? 9) ||
            String(a.drug_name || a.canonical_name || "").localeCompare(String(b.drug_name || b.canonical_name || ""))
        ),
    [drugResults]
  );
  const withoutDecisionDrugs = useMemo(
    () =>
      drugResults
        .filter((d) => !displayDecision(d))
        .sort((a, b) => String(a.drug_name || a.canonical_name || "").localeCompare(String(b.drug_name || b.canonical_name || ""))),
    [drugResults]
  );
  const filteredDecisionDrugs = useMemo(() => {
    const q = String(searchTerm || "").trim().toLowerCase();
    return decisionDrugs.filter((d) => {
      if (stateFilter !== "ALL" && displayDecision(d) !== stateFilter) return false;
      if (!q) return true;
      return [d.drug_name, d.canonical_name, d.brand_names, ...(d.aliases || []), ...(d.related_genes || [])].join(" ").toLowerCase().includes(q);
    });
  }, [decisionDrugs, searchTerm, stateFilter]);
  const filteredWithoutDrugs = useMemo(() => {
    const q = String(searchTerm || "").trim().toLowerCase();
    return withoutDecisionDrugs.filter((d) => {
      if (!q) return true;
      return [d.drug_name, d.canonical_name, d.brand_names, ...(d.aliases || []), ...(d.related_genes || [])].join(" ").toLowerCase().includes(q);
    });
  }, [withoutDecisionDrugs, searchTerm]);
  const aiSection = reportPayload?.ai_fallback_section || null;
  const aiItems = useMemo(() => aiSection?.items || [], [aiSection]);


  const geneToDrugsMap = useMemo(() => {
    const out = {};
    drugResults.forEach((d) => {
      if (isNoDosingRuleState(d)) return;
      const dname = d.drug_name || d.canonical_name || "";
      const relGenes = Array.from(
        new Set([
          ...(d.related_genes || []),
          ...(d.matched_rules || []).flatMap((m) => m.required_genes || [m.gene_symbol]).filter(Boolean),
          ...(d.draft_cpic_recommendations || []).map((dr) => dr.gene_symbol).filter(Boolean),
        ])
      );
      const combo = relGenes.length > 1 ? ` [Combo: ${relGenes.sort().join("+")}]` : "";
      const tag = `${dname}${d.tier ? ` (${canonicalTierLabel(d.tier)})` : ""}${combo}`;
      relGenes.forEach((g) => {
        if (!out[g]) out[g] = [];
        out[g].push(tag);
      });
    });
    return out;
  }, [drugResults]);

  const { inPanelGenes, notTestedGenes } = useMemo(() => {
    const inP = [];
    const notT = [];
    geneResults.forEach((g) => {
      if (g.state === "called" || g.state === "called_limited") inP.push(g);
      else notT.push(g);
    });
    return { inPanelGenes: inP, notTestedGenes: notT };
  }, [geneResults]);

  const isReleaseValidated = String(rel.clinical_validation_status || "").toLowerCase() === "validated";
  const pendingAiCount = aiItems.filter((it) => it.review_status === "pending").length;
  const acceptedAiCount = aiItems.filter((it) => it.review_status === "accepted").length;
  const rejectedAiCount = aiItems.filter((it) => it.review_status === "rejected").length;
  const isFinal = String(reportMeta?.status || "").toLowerCase() === "final";

  const activeBanners = useMemo(() => {
    const out = [];
    if (!isReleaseValidated) {
      out.push("UNVALIDATED PROVISIONAL KNOWLEDGE RELEASE - NOT FOR CLINICAL USE");
    }
    if (conv.convention_verified === false) {
      out.push("genotype encoding declared by user, not verified");
    }
    if (pendingAiCount > 0) {
      out.push(`${pendingAiCount} AI items pending clinician review`);
    }
    if (typeof conv.match_rate === "number" && conv.match_rate < 0.5) {
      out.push("low coverage");
    }
    if (meth.clinpgx_content_enabled === false) {
      out.push("ClinPGx excluded — ClinPGx-derived content excluded");
    }
    return out;
  }, [isReleaseValidated, conv.convention_verified, conv.match_rate, pendingAiCount, meth.clinpgx_content_enabled]);

  const filterGenes = useMemo(
    () => ["ALL", ...Array.from(new Set(geneResults.map((g) => g.gene_symbol))).sort()],
    [geneResults]
  );






  if (!reportPayload) return null;

  const noApprovedRulesPanel = reportPayload.no_approved_rules_panel || null;

  const handleAiDecision = async (aiItemKey, decision) => {
    if (!reportId) return;
    setSubmittingItemKey(aiItemKey);
    setReviewError("");
    try {
      const res = await apiFetch(
        `/api/reports/${encodeURIComponent(reportId)}/ai-decisions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ai_item_key: aiItemKey,
            decision,
            notes: aiNotes[aiItemKey] || null,
            password: reviewAuthPassword || null,
            mfa_code: reviewAuthMfa || null,
          }),
        },
        token
      );
      if (!res.ok) {
        const err = await parseApiError(res, "Failed to save AI review decision.");
        throw new Error(err.message);
      }
      const data = await res.json();
      if (typeof onPayloadUpdated === "function" && data.report_payload) {
        onPayloadUpdated(data.report_payload);
      }
    } catch (err) {
      setReviewError(err.message || "Unable to record AI decision.");
    } finally {
      setSubmittingItemKey("");
    }
  };

  const handleFinalize = async () => {
    if (!reportId || !isReleaseValidated || pendingAiCount > 0) return;
    setFinalizing(true);
    setFinalizeMessage("");
    setReviewError("");
    setFinalizeErrorInfo(null);
    try {
      const res = await apiFetch(
        `/api/reports/${encodeURIComponent(reportId)}/sign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            password: finalizePassword || null,
            mfa_code: reviewAuthMfa || null,
            role: finalizeRole,
            signature_meaning: "Clinical PGx Verification and Sign-off",
          }),
        },
        token
      );
      if (!res.ok) {
        const err = await parseApiError(res, "Report finalization failed.");
        setFinalizeErrorInfo(err);
        throw new Error(err.message);
      }
      const data = await res.json();
      setFinalizeMessage(`Signed cleanly (verification token: ${data.verification_hash || "issued"}).`);
      if (typeof onPayloadUpdated === "function") {
        onPayloadUpdated(null, { status: "Final", signoff: data });
      }
    } catch (err) {
      setReviewError(err.message || "Finalize error.");
    } finally {
      setFinalizing(false);
    }
  };

  const finalizeDisabledReason = !isReleaseValidated
    ? "knowledge release not clinically validated"
    : pendingAiCount > 0
      ? `${pendingAiCount} AI item(s) pending clinician review`
      : null;

  const drugsTotal = Math.max(1, exec.drugs_evaluated ?? drugResults.length);
  const kpiCards = [
    { key: "Toxicity", label: "Toxicity", val: tierCounts.Toxicity ?? 0, bg: "#FEE2E2", border: "#DC2626", color: "#991B1B" },
    { key: "Lack of Efficacy", label: "Lack of Efficacy", val: tierCounts.Inefficacy ?? 0, bg: "#FEE2E2", border: "#DC2626", color: "#991B1B" },
    { key: "Increased Dose", label: "Increased Dose", val: tierCounts["Increased Dose"] ?? 0, bg: "#FFEDD5", border: "#EA580C", color: "#9A3412" },
    { key: "Decreased Dose", label: "Decreased Dose", val: tierCounts["Reduced Dose"] ?? 0, bg: "#FFEDD5", border: "#EA580C", color: "#9A3412" },
    {
      key: "Standard",
      label: "Standard",
      val: tierCounts.Standard ?? (stateCounts["Standard (assessed alleles)"] ?? 0) + (stateCounts["Standard (limited)"] ?? 0),
      bg: "#DCFCE7",
      border: "#16A34A",
      color: "#14532D",
    },
  ];

  const reportDateRaw = patient.report_date || reportMeta?.created_at || "";
  const reportDateDisplay = reportDateRaw ? String(reportDateRaw).slice(0, 10) : undefined;

  // Step 3: only demographics entered at intake (Name, MRN, Age, Sex);
  // empty fields are omitted entirely — never a "Not provided" field.
  const suppliedPatientPairs = [
    ["Name", pctxOrVal(reportPayload.patient_context_display, "name", patient.name)],
    ["MRN", pctxOrVal(reportPayload.patient_context_display, "mrn", patient.mrn)],
    ["Age", pctxOrVal(reportPayload.patient_context_display, "age_years", patient.age_years)],
    ["Sex", pctxOrVal(reportPayload.patient_context_display, "sex", patient.sex)],
  ].filter(([, val]) => val && val !== "Not provided");

  function pctxOrVal(pctxObj, key, rawVal) {
    if (pctxObj && pctxObj[key] !== undefined && pctxObj[key] !== null) {
      const _v = String(pctxObj[key]).trim();
      if (_v && _v !== "Not provided") return pctxObj[key];
    }
    if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") {
      return rawVal;
    }
    return "Not provided";
  }

  return (
    <div data-testid="canonical-pgx-report-viewer" className="pgx-canonical-viewer" style={{ maxWidth: "1180px", margin: "0 auto", color: "var(--text-primary, #0F172A)" }}>
      {activeBanners.length > 0 && (
        <div
          role="region"
          aria-label="Report Status Banners"
          data-testid="pgx-status-banners"
          style={{ display: "flex", flexDirection: "column", gap: "0.45rem", marginBottom: "1rem" }}
        >
          {activeBanners.map((b, i) => (
            <div
              key={i}
              role="alert"
              className={`pgx-status-banner ${b.includes("UNVALIDATED") ? "pgx-status-banner--danger" : "pgx-status-banner--amber"}`}
            >
              <ShieldAlert size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{b}</span>
            </div>
          ))}
        </div>
      )}

      {/* Report identity and status header, matching the PDF report front matter. */}
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "4px",
          padding: 0,
          marginBottom: "1rem",
          overflow: "hidden",
          boxShadow: "0 2px 10px rgba(15, 36, 56, 0.06)",
        }}
      >
        <div style={{ background: "#0F2438", color: "#FFFFFF", padding: "1.25rem 1.5rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
            <div style={{ display: "flex", gap: "1rem", alignItems: "flex-start", flex: "1 1 560px" }}>
              <img
                src="/tectum-logo.png"
                alt="Clinical Genomics Logo"
                style={{ width: "54px", height: "54px", objectFit: "contain", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "4px", padding: "4px", flexShrink: 0 }}
              />
              <div>
                <h1 style={{ margin: 0, fontSize: "1.42rem", fontWeight: 900, letterSpacing: "0.02em", color: "#FFFFFF" }}>
                  PRECISION PHARMACOGENOMIC CONSULTATION REPORT
                </h1>
                <div style={{ fontSize: "0.75rem", color: "#CBD5E1", fontWeight: 700, marginTop: "0.35rem", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Translational Pharmacogenomics (PGx) Clinical Decision Support Report · CPIC / DPWG / FDA
                </div>
                <div style={{ fontSize: "0.72rem", color: "#CBD5E1", marginTop: "0.4rem" }}>
                  {labName ? `${labName} · ` : ""}Release {rel.release_code || "N/A"} · Mode {rel.rule_mode || "approved_only"}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.5rem" }}>
              <div style={{ textAlign: "right", fontSize: "0.74rem", color: "#E2E8F0", lineHeight: 1.55 }}>
                <div>Date: <strong>{String(pctxOrVal(reportPayload.patient_context_display, "report_date", reportDateDisplay))}</strong></div>
                <div>Report ID: <strong>{reportId || "Unsaved"}</strong></div>
                <div>Status: <strong>{reportMeta?.status || "Draft"}</strong></div>
              </div>
              <div className="pgx-report-cta-row">
                {typeof onDownloadPdf === "function" && reportId ? (
                  <button
                    type="button"
                    className="pgx-download-pdf-btn"
                    onClick={onDownloadPdf}
                    disabled={downloadingPdf}
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>{downloadingPdf ? "Rendering PDF..." : "Download Authoritative PDF"}</span>
                  </button>
                ) : null}
                {typeof onStartOver === "function" ? (
                  <button
                    type="button"
                    className="pgx-new-upload-btn"
                    onClick={onStartOver}
                  >
                    New Upload
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <div style={{ padding: "0.65rem 1.5rem", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", fontSize: "0.72rem", color: "#475569" }}>
          Content Hash: <code>{String(reportPayload.content_sha256 || "").slice(0, 16)}...</code>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginTop: "0.45rem" }} data-testid="report-header-chips">
            <span
              data-testid="release-validation-chip"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "2px 8px",
                borderRadius: "9999px",
                fontSize: "0.73rem",
                fontWeight: 800,
                background: isReleaseValidated ? "#DCFCE7" : "#FEE2E2",
                color: isReleaseValidated ? "#14532D" : "#991B1B",
                border: `1px solid ${isReleaseValidated ? "#16A34A" : "#DC2626"}`,
              }}
            >
              {isReleaseValidated ? "VALIDATED CLINICAL RECORD" : "PROVISIONAL - NOT FOR CLINICAL USE"}
            </span>
                                    {pendingAiCount > 0 && (
              <span
                data-testid="ai-pending-header-chip"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "2px 8px",
                  borderRadius: "9999px",
                  fontSize: "0.73rem",
                  fontWeight: 700,
                  background: pendingAiCount > 0 ? "#FAF5FF" : "#ECFDF5",
                  color: pendingAiCount > 0 ? "#6D28D9" : "#065F46",
                  border: `1px solid ${pendingAiCount > 0 ? "#C4B5FD" : "#6EE7B7"}`,
                }}
              >
                AI Items Pending Review: {pendingAiCount}
              </span>
            )}
          </div>
        </div>
      </div>

      {noApprovedRulesPanel && (
        <div
          role="alert"
          data-testid="no-approved-rules-panel"
          className="pgx-status-banner pgx-status-banner--amber"
          style={{ display: "block", marginBottom: "1rem", padding: "0.95rem 1.15rem" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", fontWeight: 900, fontSize: "0.95rem" }}>
            <span style={{ fontFamily: "monospace", fontSize: "0.75rem", background: "#FEF3C7", border: "1px solid #FCD34D", padding: "1px 6px", borderRadius: "4px" }}>
              {noApprovedRulesPanel.reason_code || "RULES_WITHHELD_DRAFT"}
            </span>
            <span>{noApprovedRulesPanel.title || "No approved entries in the active release"}</span>
          </div>
          <p style={{ margin: "0.35rem 0", fontSize: "0.84rem" }}>
            {noApprovedRulesPanel.reason_text || getSection102ReasonText(noApprovedRulesPanel.reason_code || "RULES_WITHHELD_DRAFT")}
          </p>
          <div style={{ fontSize: "0.8rem", fontWeight: 700 }}>
            Drafts awaiting review: {noApprovedRulesPanel.drafts_awaiting_review ?? 0} · Untiered CPIC drafts: {noApprovedRulesPanel.drafts_awaiting_tier ?? 0} · Local incomplete: {noApprovedRulesPanel.local_incomplete ?? 0}
          </div>
          {noApprovedRulesPanel.action && (
            <div style={{ marginTop: "0.25rem", fontSize: "0.8rem" }}>{noApprovedRulesPanel.action}</div>
          )}
        </div>
      )}

      {meth.clinpgx_content_enabled === false && (
        <div
          role="status"
          data-testid="clinpgx-excluded-reason"
          className="pgx-status-banner pgx-status-banner--amber"
          style={{ display: "block", marginBottom: "1rem" }}
        >
          <span style={{ fontFamily: "monospace", fontWeight: 800, marginRight: "6px" }}>
            [{reportPayload.clinpgx_reason_code || "CLINPGX_CONTENT_DISABLED"}]
          </span>
          <span>
            ClinPGx excluded: {reportPayload.clinpgx_reason_text || getSection102ReasonText("CLINPGX_CONTENT_DISABLED")}
          </span>
        </div>
      )}

      {suppliedPatientPairs.length ? (
        <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden", marginBottom: "1.15rem", background: "#FFFFFF" }}>
          <div style={{ background: "#F1F5F9", padding: "0.5rem 1rem", fontWeight: 800, fontSize: "0.78rem", color: "#334155", borderBottom: "1px solid #CBD5E1" }}>
            PATIENT
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1px", background: "#E2E8F0" }}>
            {suppliedPatientPairs.map(([lbl, val]) => (
              <div key={lbl} style={{ background: "#FFFFFF", padding: "0.55rem 0.85rem" }}>
                <div style={{ fontSize: "0.66rem", fontWeight: 800, color: "#64748B", textTransform: "uppercase" }}>{lbl}</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{val}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 1. Executive Action Metrics & 5-Tier Decision Distribution */}
      <CollapsibleSection
        id="exec-metrics"
        title={`1. Executive Action Metrics & 5-Tier Decision Distribution (${exec.drugs_evaluated ?? drugResults.length} Medications Evaluated)`}
        subtitle={`Evaluated ${exec.drugs_evaluated ?? drugResults.length} active canonical medications across ${exec.genes_total ?? geneResults.length} panel genes`}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.7rem", marginBottom: "0.85rem" }}>
          <div style={{ background: "#F8FAFC", border: "1.5px solid #CBD5E1", borderRadius: "8px", padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "#0F172A" }} data-testid="metric-drugs-evaluated">{exec.drugs_evaluated ?? 0}</div>
            <div style={{ fontSize: "0.74rem", color: "#475569", fontWeight: 800 }}>Drugs Evaluated</div>
          </div>
          {kpiCards.map((c) => (
            <div key={c.key} style={{ background: c.bg, border: `1.5px solid ${c.border}`, borderRadius: "8px", padding: "0.75rem", textAlign: "center" }}>
              <div
                style={{ fontSize: "1.45rem", fontWeight: 900, color: c.color }}
                data-testid={c.isState ? undefined : `tier-count-${c.key}`}
              >
                {c.val}
              </div>
              <div style={{ fontSize: "0.74rem", color: c.color, fontWeight: 800 }}>{c.label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1rem", alignItems: "center", marginBottom: "1rem", padding: "1rem 1.15rem", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "12px" }}>
          <ActionDonutChart
            totalLabel="Screened"
            totalValue={exec.drugs_evaluated ?? drugResults.length}
            activeKey={stateFilter}
            onSelectKey={(k) => setStateFilter(k)}
            segments={[
              { key: "Toxicity", label: "Toxicity", value: tierCounts.Toxicity ?? 0, color: "#C5221F", bg: "#FCE8E6" },
              { key: "Lack of Efficacy", label: "Lack of Efficacy", value: tierCounts.Inefficacy ?? 0, color: "#7627BB", bg: "#F3E8FD" },
              { key: "Increased Dose", label: "Increased Dose", value: tierCounts["Increased Dose"] ?? 0, color: "#1967D2", bg: "#E8F0FE" },
              { key: "Decreased Dose", label: "Decreased Dose", value: tierCounts["Reduced Dose"] ?? 0, color: "#B06000", bg: "#FEF7E0" },
              {
                key: "Standard",
                label: "Standard",
                value: tierCounts.Standard ?? (stateCounts["Standard (assessed alleles)"] ?? 0) + (stateCounts["Standard (limited)"] ?? 0),
                color: "#137333",
                bg: "#E6F4EA",
              },
            ]}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "1.25rem", flexWrap: "wrap", borderLeft: "1px solid #E2E8F0", paddingLeft: "1rem" }}>
            <CoverageRing
              percent={Math.max(0, 100 - panelCoverageStats.pctNotFound)}
              size={84}
              strokeWidth={9}
              color={panelCoverageStats.pctNotFound > 50 ? "#B06000" : "#059669"}
              label="Panel SNV Coverage"
              subtitle={`${panelCoverageStats.called} of ${panelCoverageStats.total} called`}
            />
            <CoverageRing
              percent={drugResults.length ? (decisionDrugs.length / drugResults.length) * 100 : 0}
              size={84}
              strokeWidth={9}
              color="#1A73E8"
              label="Decision Coverage"
              subtitle={`${decisionDrugs.length} of ${drugResults.length} medications`}
            />
          </div>
        </div>

        <div style={{ display: "flex", height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "0.9rem", border: "1px solid #CBD5E1", background: "#F1F5F9" }}>
          <div style={{ width: `${((tierCounts.Toxicity ?? 0) / drugsTotal) * 100}%`, background: "#C5221F" }} title={`Toxicity: ${tierCounts.Toxicity ?? 0}`} />
          <div style={{ width: `${((tierCounts.Inefficacy ?? 0) / drugsTotal) * 100}%`, background: "#7627BB" }} title={`Lack of Efficacy: ${tierCounts.Inefficacy ?? 0}`} />
          <div style={{ width: `${((tierCounts["Increased Dose"] ?? 0) / drugsTotal) * 100}%`, background: "#1967D2" }} title={`Increased Dose: ${tierCounts["Increased Dose"] ?? 0}`} />
          <div style={{ width: `${((tierCounts["Reduced Dose"] ?? 0) / drugsTotal) * 100}%`, background: "#B06000" }} title={`Decreased Dose: ${tierCounts["Reduced Dose"] ?? 0}`} />
          <div style={{ width: `${(((stateCounts["Standard (assessed alleles)"] ?? 0) + (stateCounts["Standard (limited)"] ?? 0)) / drugsTotal) * 100}%`, background: "#137333" }} title={`Standard: ${(stateCounts["Standard (assessed alleles)"] ?? 0) + (stateCounts["Standard (limited)"] ?? 0)}`} />
        </div>

        {reportPayload.medications_supplied && exec.regimen_burden_score && (
          <div
            data-testid="regimen-burden-card"
            style={{
              background: exec.regimen_burden_score.total_score >= 25 ? "#FFF7ED" : "#F8FAFC",
              border: "1.5px solid #FDBA74",
              borderRadius: "8px",
              padding: "0.7rem 0.9rem",
              marginBottom: "0.85rem",
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              fontSize: "0.82rem",
            }}
          >
            <div>
              <strong>CORELLI MRS™ SCORE:</strong>{" "}
              <span style={{ fontWeight: 900 }}>{exec.regimen_burden_score.total_score} / 100 ({exec.regimen_burden_score.risk_level})</span>
              <div style={{ fontSize: "0.7rem", color: "#64748B", fontWeight: 700 }}>MEDICATION REGIMEN BURDEN SCORE</div>
            </div>
            <div style={{ color: "#334155" }}>
              Genomic Collisions: +{exec.regimen_burden_score.genomic_collisions} ·{" "}
              Phenoconversion: +{exec.regimen_burden_score.phenoconversion_contributions} ·{" "}
              Antithrombotic Bleeding Index: +{exec.regimen_burden_score.antithrombotic_bleeding_index}
            </div>
          </div>
        )}

        <div style={{ fontSize: "0.76rem", color: "#065F46", background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: "6px", padding: "0.45rem 0.7rem", marginBottom: "0.75rem", fontWeight: 700 }}>
          {exec.ehr_lifetime_note || "Germline pharmacogenomic DNA variants remain lifetime-stable; retain permanently in the patient EHR."}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.5rem" }} data-testid="recommendation-distribution">
          {kpiCards.map((c) => (
            <div
              key={c.key}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "0.5rem 0.75rem",
                background: c.bg,
                border: `1px solid ${c.border}`,
                borderRadius: "4px",
                fontSize: "0.8rem",
                color: c.color,
              }}
            >
              <span>{c.key}</span>
              <strong data-testid={`recommendation-count-${c.key.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{c.val}</strong>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "0.75rem", fontSize: "0.82rem", color: "#334155" }}>
          {drugResults.length} medicines screened · {drugResults.filter((d) => displayDecision(d)).length} with a decision ·{" "}
          {drugResults.length - drugResults.filter((d) => displayDecision(d)).length} without a decision (see appendix)
        </div>
      </CollapsibleSection>

      <CollapsibleSection id="limitations" title="Limitations — plain-language summary" defaultOpen={true}>
        <div style={{ fontSize: "0.84rem", color: "#334155", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          <div>• Results apply only to the alleles assessed on this panel; unassessed alleles cannot be ruled out.</div>
          <div>• {panelCoverageStats.pctNotFound}% of panel positions were not found in the file ({panelCoverageStats.called} of {panelCoverageStats.total} required panel SNVs were called). Genes with missing required variants are shown with the missing rsIDs listed in the gene table.</div>
          {!reportPayload.medications_supplied ? (
            <div>• No medication list was supplied, so interactions between medicines were not assessed.</div>
          ) : null}
          <div>• Copy-number changes (gene deletions/duplications) and structural variants were not assessed by this SNV panel.</div>
          {conv.convention_verified === false ? (
            <div>• Genotype encoding was declared by the user and has not been verified against a nucleotide-letters companion file.</div>
          ) : null}
        </div>
      </CollapsibleSection>

      {/* 2. Immediate Clinical Action Plan (Priority Cards, PRN Alerts, Transition Sequence or Blockers) */}
      <CollapsibleSection
        id="alerts-action"
        title="Priority actions"
        subtitle={reportPayload.medications_supplied ? "Immediate Clinical Action Plan ? Evaluated against supplied active medications" : "Immediate Clinical Action Plan ? No medication list supplied"}
      >
        {reportPayload.medications_supplied ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.83rem", marginBottom: "0.7rem" }}>
            {(reportPayload.phenoconversion_alerts || []).map((p, idx) => (
              <div key={idx} style={{ padding: "0.65rem", background: "#FEF2F2", border: "1.5px solid #DC2626", borderRadius: "6px" }}>
                <strong>PHENOCONVERSION ALERT {idx + 1} — {p.perpetrator_drug} → {p.target_enzyme}:</strong>{" "}
                {p.unquantified_shift_note || p.phenotype_shift || p.effect} ({p.provenance} · {p.source_authority || "CPIC"})
              </div>
            ))}
            {(reportPayload.ddi_alerts || []).map((ddi, idx) => (
              <div key={idx} style={{ padding: "0.65rem", background: "#FFFBEB", border: "1.5px solid #D97706", borderRadius: "6px" }}>
                <strong>DRUG INTERACTION {idx + 1} — {ddi.drug_a} + {ddi.drug_b} ({ddi.severity}):</strong> {ddi.recommendation || ddi.clinical_effect}
              </div>
            ))}
          </div>
        ) : null}

        {(reportPayload.immediate_action_plan?.cards || []).length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
            <DrugGenePathwayDiagram
              title="Priority Medication Pathways"
              subtitle="High-priority gene-to-drug findings mapped to patient phenotype and clinical action"
              rows={(reportPayload.immediate_action_plan.cards || []).slice(0, 8).map((card) => ({
                id: `${card.priority}-${card.drug_name}`,
                drug: card.drug_name,
                drugSub: card.guideline_source || undefined,
                gene: (card.driving_genes || []).map((g) => g.gene_symbol).join(" / ") || "Gene",
                geneSub: (card.driving_genes || []).map((g) => g.display_diplotype || g.diplotype).filter(Boolean).join(" / ") || undefined,
                phenotype: (card.driving_genes || []).map((g) => g.phenotype).filter(Boolean).join(" / ") || "—",
                action: displayDecision(card) || canonicalTierLabel(card.tier),
                actionSub: `Priority ${card.priority}`,
              }))}
            />
            {reportPayload.immediate_action_plan.cards.map((card) => (
              <div key={`${card.priority}-${card.drug_name}`} style={{ border: "1.5px solid #DC2626", borderRadius: "8px", padding: "0.75rem", background: ["Toxicity", "Lack of Efficacy"].includes(canonicalTierLabel(card.tier)) ? "#FEF2F2" : "#FFF7ED", fontSize: "0.8rem" }}>
                <div style={{ fontWeight: 900, color: "#991B1B" }}>
                  PRIORITY {card.priority} — {displayDecision(card) || canonicalTierLabel(card.tier)} — {card.drug_name}
                </div>
                <div><strong>Driving Gene(s):</strong> {(card.driving_genes || []).map((g) => `${g.gene_symbol} ${g.display_diplotype || g.diplotype} (${g.phenotype})`).join(", ")} · <strong>Source:</strong> {card.guideline_source}</div>
                {card.action_line ? <div><strong>ACTION:</strong> {card.action_line}</div> : null}
                {card.key_monitoring && !String(card.key_monitoring).toLowerCase().includes("not specified") ? (
                  <div><strong>Key Monitoring:</strong> {card.key_monitoring}</div>
                ) : null}
                {card.rationale && String(card.rationale).trim().toLowerCase() !== String(card.action_line || "").trim().toLowerCase() ? (
                  <div><strong>Rationale:</strong> {card.rationale}</div>
                ) : null}
                {card.patient_message &&
                ![card.action_line, card.rationale].some((t) => t && String(card.patient_message).trim().toLowerCase() === String(t).trim().toLowerCase()) ? (
                  <div><strong>Patient Message:</strong> {card.patient_message}</div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: "0.8rem", color: "#334155", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px", padding: "0.65rem" }}>
            <strong>No priority actions triggered.</strong>{" "}
            Additional genotype data is needed for{" "}
            {(reportPayload.immediate_action_plan?.empty_state_blockers?.uncalled_or_indeterminate_genes || []).length} gene(s) — see
            Additional testing below.
          </div>
        )}
      </CollapsibleSection>

      {/* Filter & Search Bar */}
      <div
        role="search"
        aria-label="Filter report drug results"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "10px",
          padding: "0.85rem 1rem",
          marginBottom: "1.15rem",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "0.75rem",
          alignItems: "end",
        }}
      >
        <div>
          <label htmlFor="pgx-drug-search" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.25rem" }}>
            <Search size={13} aria-hidden="true" style={{ marginRight: "4px" }} />
            Search Drug Name or Alias
          </label>
          <input
            id="pgx-drug-search"
            type="search"
            placeholder="Search drug or alias..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: "100%", padding: "0.45rem 0.65rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
          />
        </div>
        <div>
          <label htmlFor="pgx-state-filter" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.25rem" }}>
            <Filter size={13} aria-hidden="true" style={{ marginRight: "4px" }} />
            State
          </label>
          <select
            id="pgx-state-filter"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            style={{ width: "100%", padding: "0.45rem 0.65rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
          >
            {filterStates.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pgx-gene-filter" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.25rem" }}>
            Gene
          </label>
          <select
            id="pgx-gene-filter"
            value={geneFilter}
            onChange={(e) => setGeneFilter(e.target.value)}
            style={{ width: "100%", padding: "0.45rem 0.65rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
          >
            {filterGenes.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 3. Patient Molecular Genotype & Phenotype Translation + IN PANEL vs NOT TESTED */}
      <CollapsibleSection
        id="gene-summary"
        title="Patient genotype and phenotype"
        subtitle="Genotype and phenotype by gene; missing variants are listed per gene"
      >
        <div className="pgx-gene-table-desktop" style={{ overflowX: "auto", marginBottom: "1rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "#0F2438", color: "#FFFFFF" }}>
                <th style={{ padding: "0.55rem", textAlign: "left", width: "20%" }}>Gene</th>
                <th style={{ padding: "0.55rem", textAlign: "left", width: "30%" }}>Genotype</th>
                <th style={{ padding: "0.55rem", textAlign: "left", width: "50%" }}>Phenotype</th>
              </tr>
            </thead>
            <tbody>
              {geneResults
                .filter((g) => geneFilter === "ALL" || g.gene_symbol === geneFilter)
                .map((g, idx) => {
                  const zone = getMetabolicZoneStyle(g);
                  const dg = displayGene(g);
                  const linked = geneToDrugsMap[g.gene_symbol] || [];
                  return (
                    <tr key={g.gene_symbol} style={{ borderBottom: "1px solid #E2E8F0", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                      <td style={{ padding: "0.55rem", fontWeight: 800, verticalAlign: "top" }}>
                        <div>{g.gene_symbol}</div>
                        <span style={{ display: "inline-block", marginTop: "3px", fontSize: "0.68rem", padding: "1px 6px", borderRadius: "4px", background: zone.bg, color: zone.color, border: `1px solid ${zone.border}` }}>
                          {zone.label}
                        </span>
                      </td>
                      <td style={{ padding: "0.55rem", verticalAlign: "top" }}>
                        <code>{dg ? dg.genotype : "More data needed"}</code>
                        <div style={{ fontSize: "0.72rem", color: "#475569" }}>{g.called_snps ?? 0} of {g.total_panel_snps ?? 0} panel SNVs called</div>
                        {(g.missing_loci || []).length ? (
                          <div style={{ fontSize: "0.72rem", color: "#92400E" }}>Missing: {g.missing_loci.join(", ")}</div>
                        ) : null}
                        {(g.indeterminate_loci || []).length ? (
                          <div style={{ fontSize: "0.72rem", color: "#92400E" }}>No-call: {g.indeterminate_loci.join(", ")}</div>
                        ) : null}
                        {Array.isArray(g.possible_diplotypes) && g.possible_diplotypes.length > 1 ? (
                          <div style={{ fontSize: "0.72rem", color: "#92400E" }}>
                            Candidates: {g.possible_diplotypes.join(", ")}
                          </div>
                        ) : null}
                      </td>
                      <td style={{ padding: "0.55rem", verticalAlign: "top" }}>
                        <strong>{g.gene_symbol === "CYP4F2" ? `Genotype only: ${(g.rsids || []).find((r) => r.alleles)?.alleles || g.display_diplotype || g.diplotype || ""}` : dg ? dg.phenotype : g.encoding_unverified ? "Provisional — encoding declared by user, not verified" : "More data needed"}</strong>
                        {g.encoding_unverified && g.provisional_diplotype ? (
                          <div style={{ fontSize: "0.72rem", color: "#92400E", background: "#FEF7E0", border: "1px solid #FDD663", borderRadius: "6px", padding: "0.25rem 0.45rem", marginTop: "0.25rem" }}>
                            <strong>Provisional:</strong> {g.provisional_diplotype} ({g.provisional_phenotype || "pending verification"}) — dosing text suppressed until a companion nucleotide file verifies encoding.
                          </div>
                        ) : null}
                        {!dg && g.detected_variant_summary ? (
                          <div style={{ fontSize: "0.72rem", color: "#1E3A8A", background: "#E8F0FE", border: "1px solid #AECBFA", borderRadius: "6px", padding: "0.25rem 0.45rem", marginTop: "0.25rem" }}>
                            {g.detected_variant_summary}
                          </div>
                        ) : null}
                        {dg && g.gene_symbol !== "CYP4F2" && (
                          <div style={{ marginTop: "4px" }}>
                            <ActivitySpectrumGauge phenotype={dg.phenotype} activityScore={g.activity_score} compact />
                          </div>
                        )}
                        {g.limitations?.length ? (
                          <div style={{ fontSize: "0.72rem", color: "#92400E", marginTop: "0.2rem" }}>
                            {g.limitations.join("; ")}
                          </div>
                        ) : null}
                        <div style={{ fontSize: "0.71rem", color: "#64748B", fontStyle: "italic", marginTop: "0.15rem" }}>
                          {g.panel_scope_note || "result limited to alleles assessed on this panel"}
                        </div>
                        {g.reason_code && (
                          <div style={{ fontSize: "0.72rem", color: "#334155", marginTop: "0.25rem", background: "#F1F5F9", padding: "0.25rem 0.45rem", borderRadius: "4px" }}>
                            {getSection102ReasonText(g.reason_code)}
                          </div>
                        )}
                        {linked.length ? (
                          <div style={{ fontSize: "0.71rem", color: "#475569", marginTop: "0.3rem" }}>
                            <strong>Impacted medications:</strong> {linked.join(", ")}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        <div className="pgx-gene-cards-mobile" aria-label="Gene profile mobile cards">
          {geneResults
            .filter((g) => geneFilter === "ALL" || g.gene_symbol === geneFilter)
            .map((g) => {
              const zone = getMetabolicZoneStyle(g);
              const dg = displayGene(g);
              const linked = geneToDrugsMap[g.gene_symbol] || [];
              const phenoText =
                g.gene_symbol === "CYP4F2"
                  ? `Genotype only: ${(g.rsids || []).find((r) => r.alleles)?.alleles || g.display_diplotype || g.diplotype || ""}`
                  : dg
                    ? dg.phenotype
                    : g.encoding_unverified
                      ? `Provisional — ${g.provisional_phenotype || "encoding declared by user, not verified"}`
                      : "More data needed";
              const dedupedNotes = Array.from(
                new Set(
                  [
                    ...(g.limitations || []),
                    g.panel_scope_note || "Result limited to alleles assessed on this panel.",
                  ]
                    .map((s) => String(s || "").trim())
                    .filter(Boolean)
                    .map((s) => s.replace(/unassessed alleles\s*\(not assayable by snv\)/gi, "unassessed alleles (not assayable by SNV)"))
                )
              );
              return (
                <article key={g.gene_symbol} className="pgx-gene-mobile-card">
                  <div className="pgx-gene-mobile-head">
                    <strong className="pgx-gene-mobile-symbol">{g.gene_symbol}</strong>
                    <span className="pgx-gene-mobile-badge" style={{ background: zone.bg, color: zone.color, border: `1px solid ${zone.border}` }}>
                      {zone.label}
                    </span>
                  </div>
                  <div className="pgx-gene-mobile-meta">
                    <div>
                      <span className="pgx-gene-mobile-lbl">Diplotype</span>
                      <code className="pgx-gene-mobile-val">{dg ? dg.genotype : (g.provisional_diplotype || "More data needed")}</code>
                    </div>
                    <div>
                      <span className="pgx-gene-mobile-lbl">SNVs Called</span>
                      <span className="pgx-gene-mobile-val">{g.called_snps ?? 0} / {g.total_panel_snps ?? 0}</span>
                    </div>
                  </div>
                  <div className="pgx-gene-mobile-pheno">
                    <strong>{phenoText}</strong>
                    {dg && g.gene_symbol !== "CYP4F2" && (
                      <div style={{ marginTop: "6px" }}>
                        <ActivitySpectrumGauge phenotype={dg.phenotype} activityScore={g.activity_score} compact />
                      </div>
                    )}
                    {g.encoding_unverified && g.provisional_diplotype ? (
                      <div className="pgx-status-banner pgx-status-banner--amber" style={{ marginTop: "6px", padding: "0.45rem 0.6rem", fontSize: "0.74rem" }}>
                        <span><strong>Provisional:</strong> {g.provisional_diplotype} — dosing text suppressed until nucleotide encoding is verified.</span>
                      </div>
                    ) : null}
                  </div>
                  <details className="pgx-gene-mobile-details">
                    <summary>View unassessed alleles &amp; technical notes</summary>
                    <div className="pgx-gene-mobile-details-body">
                      {(g.missing_loci || []).length > 0 && (
                        <div><strong>Missing loci:</strong> {g.missing_loci.join(", ")}</div>
                      )}
                      {(g.indeterminate_loci || []).length > 0 && (
                        <div><strong>No-call loci:</strong> {g.indeterminate_loci.join(", ")}</div>
                      )}
                      {Array.isArray(g.possible_diplotypes) && g.possible_diplotypes.length > 1 && (
                        <div><strong>Candidates:</strong> {g.possible_diplotypes.join(", ")}</div>
                      )}
                      {dedupedNotes.map((n, ni) => (
                        <div key={ni}>• {n}</div>
                      ))}
                      {g.reason_code && <div>{getSection102ReasonText(g.reason_code)}</div>}
                      {linked.length > 0 && (
                        <div><strong>Impacted medications:</strong> {linked.join(", ")}</div>
                      )}
                    </div>
                  </details>
                </article>
              );
            })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "0.85rem" }}>
          <div style={{ border: "1px solid #86EFAC", borderRadius: "8px", background: "#F0FDF4", padding: "0.75rem 0.9rem" }}>
            <div style={{ fontWeight: 900, fontSize: "0.8rem", color: "#064E3B", marginBottom: "0.4rem" }}>
              Genes with results ({inPanelGenes.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#14532D", lineHeight: 1.45 }}>
              {inPanelGenes.map((g) => (
                <li key={g.gene_symbol}>
                  <strong>{g.gene_symbol}</strong>: {g.display_diplotype || g.diplotype || "Assessed"} → {g.display_phenotype || g.phenotype}
                </li>
              ))}
              {!inPanelGenes.length && <li>None called from uploaded variants.</li>}
            </ul>
          </div>
          <div style={{ border: "1px solid #FCA5A5", borderRadius: "8px", background: "#FEF2F2", padding: "0.75rem 0.9rem" }}>
            <div style={{ fontWeight: 900, fontSize: "0.8rem", color: "#991B1B", marginBottom: "0.4rem" }}>
              Genes needing more data ({notTestedGenes.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#7F1D1D", lineHeight: 1.45 }}>
              {notTestedGenes.map((g) => {
                const detailText = (g.missing_loci || []).length
                  ? `missing ${(g.missing_loci || []).join(", ")}`
                  : g.reason_code === "DEFINITIONS_INCOMPLETE"
                    ? `all panel SNPs called${(g.possible_diplotypes || []).length ? ` (candidate ${g.possible_diplotypes.join(", ")})` : ""} — awaiting approved minimum-callable set / incomplete CPIC definitions`
                    : String(g.gene_symbol || "").toLowerCase().includes("proxy")
                      ? "proxy SNP only — direct HLA typing required"
                      : (g.total_panel_snps ?? 0) === 0
                        ? "not on this panel"
                        : "more data needed";
                return (
                  <li key={g.gene_symbol}>
                    <strong>{g.gene_symbol}</strong>: {detailText}
                    {g.high_impact_drug_consequence ? ` — ${g.high_impact_drug_consequence}` : ""}
                  </li>
                );
              })}
              {!notTestedGenes.length && <li>All panel genes called.</li>}
            </ul>
            <div style={{ fontSize: "0.71rem", color: "#991B1B", fontWeight: 700, marginTop: "0.45rem" }}>
              Absence of a variant call does not imply normal function.
            </div>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection id="medicines-list" title="Medicines" defaultOpen={true}>
        <div role="tablist" aria-label="Medicines list" style={{ display: "flex", gap: "0.5rem", marginBottom: "0.8rem" }}>
          <button
            type="button"
            role="tab"
            data-testid="medicines-tab-decisions"
            aria-selected={medTab === "decisions"}
            onClick={() => setMedTab("decisions")}
            style={{
              padding: "0.4rem 0.9rem", borderRadius: "9999px", border: "1px solid #0F766E", fontWeight: 700, fontSize: "0.8rem",
              background: medTab === "decisions" ? "#0F766E" : "#FFFFFF", color: medTab === "decisions" ? "#FFFFFF" : "#0F766E", cursor: "pointer",
            }}
          >
            With decisions
          </button>
          <button
            type="button"
            role="tab"
            data-testid="medicines-tab-without"
            aria-selected={medTab === "without"}
            onClick={() => setMedTab("without")}
            style={{
              padding: "0.4rem 0.9rem", borderRadius: "9999px", border: "1px solid #64748B", fontWeight: 700, fontSize: "0.8rem",
              background: medTab === "without" ? "#475569" : "#FFFFFF", color: medTab === "without" ? "#FFFFFF" : "#475569", cursor: "pointer",
            }}
          >
            Without a decision
          </button>
        </div>
        {medTab === "decisions" ? (
          filteredDecisionDrugs.length ? (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem", tableLayout: "fixed" }}>
                <colgroup>
                  <col style={{ width: "20%" }} />
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "20%" }} />
                  <col style={{ width: "42%" }} />
                </colgroup>
                <thead>
                  <tr style={{ background: "#334155", color: "#FFFFFF" }}>
                    <th style={{ padding: "0.45rem 0.6rem", textAlign: "left" }}>Medicine</th>
                    <th style={{ padding: "0.45rem 0.6rem", textAlign: "left" }}>Genes</th>
                    <th style={{ padding: "0.45rem 0.6rem", textAlign: "left" }}>Decision</th>
                    <th style={{ padding: "0.45rem 0.6rem", textAlign: "left" }}>Directive</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDecisionDrugs.map((d, idx) => {
                    const genes = Array.from(new Set([
                      ...(d.related_genes || []),
                      ...(d.matched_rules || []).flatMap((m) => m.required_genes || [m.gene_symbol]).filter(Boolean),
                    ]));
                    const directives = [];
                    (d.matched_rules || []).forEach((mr) => {
                      const txt = String(mr.dose_directive || mr.action || "").replace(/^\[[^\]]+\]\s*/, "").trim();
                      if (txt && !directives.includes(txt)) directives.push(txt);
                      const yr = String(mr.source_version || "").match(/\d{4}/)?.[0];
                      const src = `${mr.source_authority || ""} ${yr || ""}, Evidence: ${mr.evidence_level || "not stated"}`.replace(/\s+/g, " ").trim();
                      if (src && !directives.includes(src)) directives.push(src);
                    });
                    return (
                      <tr key={d.canonical_drug_id || d.drug_name} style={{ borderTop: "1px solid #E2E8F0", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                        <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top" }}>
                          <strong>{d.drug_name || d.canonical_name}</strong>
                          {d.drug_class ? <div style={{ fontSize: "0.71rem", color: "#64748B" }}>{d.drug_class}</div> : null}
                        </td>
                        <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top" }}>{genes.length ? genes.join(", ") : "—"}</td>
                        <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top", textAlign: "center" }}>
                          <BadgeChip drug={d} />
                        </td>
                        <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top", color: "#334155" }}>{directives.join("\n") || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ fontSize: "0.84rem", color: "#475569" }}>No medicines with decisions in this report.</div>
          )
        ) : (
          <div>
            <div style={{ fontSize: "0.84rem", color: "#334155", background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.65rem 0.8rem", marginBottom: "0.7rem" }}>
              No decision is made for these medicines from this file. This is not a statement that the medicine is safe.
            </div>
            {filteredWithoutDrugs.length ? (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", textAlign: "left" }}>
                    <th style={{ padding: "0.45rem 0.6rem" }}>Medicine</th>
                    <th style={{ padding: "0.45rem 0.6rem" }}>Class</th>
                    <th style={{ padding: "0.45rem 0.6rem" }}>To get a decision</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWithoutDrugs.map((d) => (
                    <tr key={d.canonical_drug_id || d.drug_name} style={{ borderTop: "1px solid #E2E8F0" }}>
                      <td style={{ padding: "0.45rem 0.6rem", fontWeight: 700, verticalAlign: "top" }}>{d.drug_name || d.canonical_name}</td>
                      <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top" }}>{d.drug_class || "—"}</td>
                      <td style={{ padding: "0.45rem 0.6rem", verticalAlign: "top" }}>{decisionBlockerText(d, geneByLowerMap)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ fontSize: "0.84rem", color: "#475569" }}>None.</div>
            )}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id="specialty-directory"
        title={`5. Specialty-Wise Medication Directory (${specialtySections.length} Clinical Specialties · ${drugResults.length} Medications)`}
        subtitle="Comprehensive clinical specialty tables matching the reference PGx report format — filterable by specialty, search, decision, or gene"
        defaultOpen={true}
      >
        <div
          role="tablist"
          aria-label="Filter specialty tables"
          data-testid="specialty-filter-pills"
          style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "1rem" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={specialtyFilter === "ALL"}
            onClick={() => setSpecialtyFilter("ALL")}
            style={{
              padding: "0.35rem 0.85rem",
              borderRadius: "9999px",
              fontSize: "0.76rem",
              fontWeight: 700,
              border: specialtyFilter === "ALL" ? "1.5px solid #0F766E" : "1px solid #CBD5E1",
              background: specialtyFilter === "ALL" ? "#0F766E" : "#FFFFFF",
              color: specialtyFilter === "ALL" ? "#FFFFFF" : "#334155",
              cursor: "pointer",
            }}
          >
            All Specialties ({specialtySections.length})
          </button>
          {specialtySections.map((sec) => {
            const active = specialtyFilter === sec.specialty_id;
            return (
              <button
                key={sec.specialty_id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSpecialtyFilter(active ? "ALL" : sec.specialty_id)}
                style={{
                  padding: "0.35rem 0.78rem",
                  borderRadius: "9999px",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  border: active ? "1.5px solid #1A73E8" : "1px solid #CBD5E1",
                  background: active ? "#E8F0FE" : "#F8FAFC",
                  color: active ? "#1557B0" : "#334155",
                  cursor: "pointer",
                }}
              >
                {sec.specialty_name} ({sec.items.length})
                {sec.decisionCount > 0 ? ` · ${sec.decisionCount}★` : ""}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }} data-testid="specialty-tables-container">
          {specialtySections
            .filter((sec) => specialtyFilter === "ALL" || sec.specialty_id === specialtyFilter)
            .filter((sec) => sec.items.length > 0 || specialtyFilter === sec.specialty_id)
            .map((sec) => (
              <div
                key={sec.specialty_id}
                data-testid={`specialty-table-${sec.specialty_id}`}
                style={{
                  border: "1px solid #CBD5E1",
                  borderRadius: "10px",
                  overflow: "hidden",
                  background: "#FFFFFF",
                }}
              >
                <div
                  style={{
                    background: "linear-gradient(90deg, #0F2438 0%, #163A59 100%)",
                    color: "#FFFFFF",
                    padding: "0.6rem 0.95rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: "0.86rem", letterSpacing: "0.02em" }}>
                    Clinical Specialty: {String(sec.specialty_name).toUpperCase()} ({sec.items.length} Medications Screened)
                  </div>
                  <div style={{ display: "flex", gap: "0.45rem", fontSize: "0.72rem", fontWeight: 700 }}>
                    <span style={{ background: sec.decisionCount > 0 ? "#059669" : "rgba(255,255,255,0.16)", padding: "2px 8px", borderRadius: "9999px" }}>
                      {sec.decisionCount} With Decision
                    </span>
                    <span style={{ background: "rgba(255,255,255,0.14)", padding: "2px 8px", borderRadius: "9999px" }}>
                      {sec.items.length - sec.decisionCount} Without Decision
                    </span>
                  </div>
                </div>

                {sec.items.length === 0 ? (
                  <div style={{ padding: "0.75rem 1rem", fontSize: "0.8rem", color: "#64748B" }}>
                    No medications match the active search or filter criteria in this specialty.
                  </div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
                      <thead>
                        <tr style={{ background: "#F1F5F9", color: "#334155", borderBottom: "1px solid #CBD5E1" }}>
                          <th style={{ padding: "0.48rem 0.65rem", textAlign: "left", width: "26%" }}>Medication &amp; Biomarker</th>
                          <th style={{ padding: "0.48rem 0.65rem", textAlign: "center", width: "16%" }}>Decision</th>
                          <th style={{ padding: "0.48rem 0.65rem", textAlign: "left", width: "36%" }}>Dose Directive / Status</th>
                          <th style={{ padding: "0.48rem 0.65rem", textAlign: "left", width: "22%" }}>Evidence &amp; Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sec.items.map((d, idx) => {
                          const dec = displayDecision(d);
                          const relGenes = Array.from(
                            new Set([
                              ...(d.related_genes || []),
                              ...(d.matched_rules || []).flatMap((m) => m.required_genes || [m.gene_symbol]).filter(Boolean),
                            ])
                          );
                          const firstMr = (d.matched_rules || [])[0] || null;
                          const directiveTxt = dec
                            ? String(d.dose_directive || firstMr?.dose_directive || firstMr?.action || "")
                                .replace(/^\[[^\]]+\]\s*/, "")
                                .trim()
                            : nonDecisionDirective(d, geneByLowerMap);
                          const statusMeta = dec ? null : nonDecisionStatus(d);
                          const srcLabel = firstMr
                            ? [firstMr.source_authority, firstMr.evidence_level].filter(Boolean).join(" · ")
                            : dec
                              ? "CPIC / DPWG / FDA"
                              : "—";
                          const geneMeta = relGenes
                            .map((gs) => {
                              const gr = geneByLowerMap[String(gs).toLowerCase()];
                              const dg = gr ? displayGene(gr) : null;
                              return dg ? `${gs}: ${dg.genotype} (${dg.phenotype})` : gs;
                            })
                            .join(" · ");
                          return (
                            <tr
                              key={`${sec.specialty_id}-${d.canonical_drug_id || d.drug_name || idx}`}
                              style={{
                                borderTop: "1px solid #E2E8F0",
                                background: dec ? (idx % 2 === 0 ? "#F8FFFB" : "#F0FDF4") : idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC",
                              }}
                            >
                              <td style={{ padding: "0.48rem 0.65rem", verticalAlign: "top" }}>
                                <div style={{ fontWeight: 800, color: "#0F172A" }}>{d.drug_name || d.canonical_name}</div>
                                {d.drug_class ? <div style={{ fontSize: "0.7rem", color: "#64748B" }}>{d.drug_class}</div> : null}
                                {geneMeta ? (
                                  <div style={{ fontSize: "0.69rem", color: "#334155", marginTop: "2px", fontFamily: "var(--font-mono)" }}>
                                    {geneMeta}
                                  </div>
                                ) : null}
                              </td>
                              <td style={{ padding: "0.48rem 0.65rem", verticalAlign: "top", textAlign: "center" }}>
                                {dec ? (
                                  <BadgeChip drug={d} />
                                ) : (
                                  <span
                                    style={{
                                      display: "inline-block",
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      color: statusMeta.color,
                                      background: statusMeta.bg,
                                      border: `1px solid ${statusMeta.border}`,
                                      borderRadius: "9999px",
                                      padding: "2px 8px",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {statusMeta.label}
                                  </span>
                                )}
                              </td>
                              <td style={{ padding: "0.48rem 0.65rem", verticalAlign: "top", color: "#334155", lineHeight: 1.4 }}>
                                {directiveTxt && directiveTxt !== "—" ? directiveTxt : "—"}
                              </td>
                              <td style={{ padding: "0.48rem 0.65rem", verticalAlign: "top", color: "#475569", fontSize: "0.72rem" }}>
                                {srcLabel}
                                {firstMr?.source_version ? (
                                  <div style={{ color: "#64748B", fontSize: "0.68rem" }}>{firstMr.source_version}</div>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
        </div>
      </CollapsibleSection>

      {isAdminUser ? <AuditTab reportPayload={reportPayload} reportId={reportId} token={token} /> : null}

      {/* 6. Clinical Test Methodology, Panel Allele Coverage & Data Source Licenses */}
      <CollapsibleSection
        id="methodology-licenses"
        title="6. Clinical Test Methodology, Limitations &amp; Regulatory Scope"
        subtitle={`Detected Format: ${tokenLabel(conv.source_format || "N/A")} | Encoding: ${tokenLabel(conv.source_encoding || "N/A")} | Build: ${conv.genome_build || "N/A"} | Strand: ${tokenLabel(conv.strand_convention || "N/A")}`}
        defaultOpen={false}
      >
        <div style={{ overflowX: "auto", marginBottom: "0.9rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                <th style={{ padding: "0.5rem", textAlign: "left" }}>Gene</th>
                <th style={{ padding: "0.5rem", textAlign: "left" }}>Assessed Alleles</th>
                <th style={{ padding: "0.5rem", textAlign: "left" }}>Other CPIC Alleles (Informational)</th>
                <th style={{ padding: "0.5rem", textAlign: "left" }}>Review Status</th>
              </tr>
            </thead>
            <tbody>
              {(meth.gene_allele_coverage_table || []).map((row) => (
                <tr key={row.gene_symbol} style={{ borderBottom: "1px solid #E2E8F0" }}>
                  <td style={{ padding: "0.5rem", fontWeight: 700 }}>{row.gene_symbol}</td>
                  <td style={{ padding: "0.5rem" }}>{(row.assessed_alleles || []).join(", ")}</td>
                  <td style={{ padding: "0.5rem" }}>{String(row.other_cpic_alleles)}</td>
                  <td style={{ padding: "0.5rem", color: "#475569" }}>{row.review_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pgx-gene-cards-mobile" aria-label="Gene profile mobile cards">
          {geneResults
            .filter((g) => geneFilter === "ALL" || g.gene_symbol === geneFilter)
            .map((g) => {
              const zone = getMetabolicZoneStyle(g);
              const dg = displayGene(g);
              const linked = geneToDrugsMap[g.gene_symbol] || [];
              const phenoText =
                g.gene_symbol === "CYP4F2"
                  ? `Genotype only: ${(g.rsids || []).find((r) => r.alleles)?.alleles || g.display_diplotype || g.diplotype || ""}`
                  : dg
                    ? dg.phenotype
                    : g.encoding_unverified
                      ? `Provisional — ${g.provisional_phenotype || "encoding declared by user, not verified"}`
                      : "More data needed";
              const dedupedNotes = Array.from(
                new Set(
                  [
                    ...(g.limitations || []),
                    g.panel_scope_note || "Result limited to alleles assessed on this panel.",
                  ]
                    .map((s) => String(s || "").trim())
                    .filter(Boolean)
                    .map((s) => s.replace(/unassessed alleles\s*\(not assayable by snv\)/gi, "unassessed alleles (not assayable by SNV)"))
                )
              );
              return (
                <article key={g.gene_symbol} className="pgx-gene-mobile-card">
                  <div className="pgx-gene-mobile-head">
                    <strong className="pgx-gene-mobile-symbol">{g.gene_symbol}</strong>
                    <span className="pgx-gene-mobile-badge" style={{ background: zone.bg, color: zone.color, border: `1px solid ${zone.border}` }}>
                      {zone.label}
                    </span>
                  </div>
                  <div className="pgx-gene-mobile-meta">
                    <div>
                      <span className="pgx-gene-mobile-lbl">Diplotype</span>
                      <code className="pgx-gene-mobile-val">{dg ? dg.genotype : (g.provisional_diplotype || "More data needed")}</code>
                    </div>
                    <div>
                      <span className="pgx-gene-mobile-lbl">SNVs Called</span>
                      <span className="pgx-gene-mobile-val">{g.called_snps ?? 0} / {g.total_panel_snps ?? 0}</span>
                    </div>
                  </div>
                  <div className="pgx-gene-mobile-pheno">
                    <strong>{phenoText}</strong>
                    {dg && g.gene_symbol !== "CYP4F2" && (
                      <div style={{ marginTop: "6px" }}>
                        <ActivitySpectrumGauge phenotype={dg.phenotype} activityScore={g.activity_score} compact />
                      </div>
                    )}
                    {g.encoding_unverified && g.provisional_diplotype ? (
                      <div className="pgx-status-banner pgx-status-banner--amber" style={{ marginTop: "6px", padding: "0.45rem 0.6rem", fontSize: "0.74rem" }}>
                        <span><strong>Provisional:</strong> {g.provisional_diplotype} — dosing text suppressed until nucleotide encoding is verified.</span>
                      </div>
                    ) : null}
                  </div>
                  <details className="pgx-gene-mobile-details">
                    <summary>View unassessed alleles &amp; technical notes</summary>
                    <div className="pgx-gene-mobile-details-body">
                      {(g.missing_loci || []).length > 0 && (
                        <div><strong>Missing loci:</strong> {g.missing_loci.join(", ")}</div>
                      )}
                      {(g.indeterminate_loci || []).length > 0 && (
                        <div><strong>No-call loci:</strong> {g.indeterminate_loci.join(", ")}</div>
                      )}
                      {Array.isArray(g.possible_diplotypes) && g.possible_diplotypes.length > 1 && (
                        <div><strong>Candidates:</strong> {g.possible_diplotypes.join(", ")}</div>
                      )}
                      {dedupedNotes.map((n, ni) => (
                        <div key={ni}>• {n}</div>
                      ))}
                      {g.reason_code && <div>{getSection102ReasonText(g.reason_code)}</div>}
                      {linked.length > 0 && (
                        <div><strong>Impacted medications:</strong> {linked.join(", ")}</div>
                      )}
                    </div>
                  </details>
                </article>
              );
            })}
        </div>

        <div style={{ fontSize: "0.8rem", color: "#334155", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          <div><strong>Data Sources Used &amp; Licensing Attribution:</strong></div>
          {(meth.data_sources_used || []).map((ds) => (
            <div key={ds.source_key} style={{ padding: "0.55rem", background: "#F8FAFC", borderRadius: "6px", border: "1px solid #E2E8F0" }}>
              <div>
                <strong>{ds.source_authority}</strong> — {ds.license_name}{" "}
                {ds.license_url ? <a href={ds.license_url} target="_blank" rel="noreferrer">{ds.license_url}</a> : null}
              </div>
              <div style={{ color: "#475569", marginTop: "0.2rem" }}>{ds.attribution_text}</div>
            </div>
          ))}
          {meth.license_notice ? (
            <div style={{ fontWeight: 800, color: "#92400E" }} data-testid="license-review-pending">
              {meth.license_notice}
            </div>
          ) : null}
        </div>
      </CollapsibleSection>

      {/* 7. Key Peer-Reviewed References & Guidelines */}
      <CollapsibleSection
        id="references-section"
        title="7. Key Peer-Reviewed References & Guidelines"
        subtitle={`${(reportPayload.references_pmids || []).length} PubMed / CPIC / ClinPGx guideline references`}
        defaultOpen={false}
      >
        <div style={{ fontSize: "0.82rem", color: "#334155", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          {(reportPayload.references_formatted || []).length > 0 ? (
            reportPayload.references_formatted.map((rf, idx) => (
              <div key={rf.pmid}>[{idx + 1}] {rf.formatted}</div>
            ))
          ) : (
            <div>
              <strong>PMIDs ({(reportPayload.references_pmids || []).length}):</strong>{" "}
              {(reportPayload.references_pmids || []).join(", ") || "None"}
            </div>
          )}
        </div>
        <div style={{ marginTop: "0.75rem", padding: "0.6rem 0.8rem", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px", fontSize: "0.78rem" }}>
          <strong>Laboratory Review &amp; Director Sign-Off:</strong>{" "}
          {reportPayload.lab_signature_config?.laboratory_name
            ? `${reportPayload.lab_signature_config.laboratory_name} (${reportPayload.lab_signature_config.accreditation_line || ""}) — ${reportPayload.lab_signature_config.medical_director_name || ""}`
            : "Signature pending pharmacologist review"}
        </div>
      </CollapsibleSection>

      {/* 8. Terminology & Classification Glossary */}
      <CollapsibleSection
        id="glossary-section"
        title="8. Terminology & Classification Glossary"
        subtitle="Standard genomic & clinical PGx symbol definitions"
        defaultOpen={false}
      >
        <div style={{ fontSize: "0.8rem", color: "#334155", display: "grid", gap: "0.45rem" }}>
          <div><strong>rsID:</strong> NCBI dbSNP reference cluster identifier mapping a genomic variant locus across pipelines.</div>
          <div><strong>Genotype Counts (0 / 1 / 2):</strong> Copies of the alternate allele unless declared otherwise (0 = homozygous reference, 1 = heterozygous, 2 = homozygous alternate).</div>
          <div><strong>Star (*) Allele Nomenclature:</strong> PharmVar standardized haplotype nomenclature (*1 = reference functional allele; *2, *3, etc. = variant star alleles).</div>
          <div data-testid="recommendation-glossary">
            <strong>Recommendation Keys:</strong>{" "}
            {CANONICAL_RECOMMENDATION_LABELS.map((label, idx) => (
              <span key={label}>
                {idx > 0 ? " ? " : ""}
                <strong>{label}</strong>
              </span>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* 9. AI-Generated Supplementary Interpretation & Clinician Review Panel (Strictly Isolated) */}
      {aiSection && (
        <section
          aria-label="AI-generated supplementary interpretation and review"
          data-testid="ai-review-panel"
          style={{
            border: "2px solid #7C3AED",
            background: "#FAF5FF",
            borderRadius: "10px",
            padding: "1.1rem 1.25rem",
            marginBottom: "1.15rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#5B21B6", fontWeight: 900, fontSize: "1.02rem" }}>
            <Sparkles size={18} aria-hidden="true" />
            <span>{aiSection.title || "AI-generated supplementary interpretation (not validated knowledge base)"}</span>
          </div>
          <div style={{ fontSize: "0.82rem", color: "#6D28D9", marginTop: "0.3rem", fontWeight: 700 }}>
            {aiSection.banner}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#4C1D95", marginTop: "0.35rem" }}>
            <strong>Counters:</strong>{" "}
            <span data-testid="ai-counter-pending">Pending: {pendingAiCount}</span> ·{" "}
            <span data-testid="ai-counter-accepted">Accepted: {acceptedAiCount}</span> ·{" "}
            <span data-testid="ai-counter-rejected">Rejected: {rejectedAiCount}</span> ·{" "}
            <span>Eligible: {aiSection.ai_eligible_count ?? 0}</span>
          </div>
          {aiSection.status_note ? (
            <div style={{ marginTop: "0.5rem", fontSize: "0.82rem", color: "#334155" }}>{aiSection.status_note}</div>
          ) : null}

          {aiItems.length > 0 && (
            <div style={{ marginTop: "0.75rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center", background: "#FFFFFF", padding: "0.6rem 0.75rem", borderRadius: "6px", border: "1px solid #DDD6FE" }}>
                <label htmlFor="ai-review-password" style={{ fontSize: "0.78rem", fontWeight: 700 }}>
                  Clinician Re-Auth Password / MFA for Accept &amp; Reject:
                </label>
                <input
                  id="ai-review-password"
                  type="password"
                  placeholder="Password"
                  value={reviewAuthPassword}
                  onChange={(e) => setReviewAuthPassword(e.target.value)}
                  style={{ padding: "0.35rem 0.55rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
                />
                <input
                  aria-label="MFA code"
                  type="text"
                  placeholder="MFA code (if enabled)"
                  value={reviewAuthMfa}
                  onChange={(e) => setReviewAuthMfa(e.target.value)}
                  style={{ padding: "0.35rem 0.55rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
                />
              </div>

              {aiItems.map((it) => (
                <div
                  key={it.ai_item_key}
                  data-testid={`ai-item-${it.ai_item_key}`}
                  style={{ background: "#FFFFFF", border: "1px solid #DDD6FE", borderRadius: "8px", padding: "0.75rem" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div>
                      <strong>{it.drug_name}</strong> ({it.gene_symbol} · {it.phenotype}) —{" "}
                      <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#5B21B6" }}>
                        Review Status: {it.review_status}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.73rem", color: "#475569" }}>{it.provenance}</div>
                  </div>
                  {(it.statements || []).map((st, sIdx) => (
                    <div key={sIdx} style={{ marginTop: "0.35rem", fontSize: "0.8rem", color: "#1E293B" }}>
                      <div>{st.text}</div>
                      {((st.citations || []).length > 0 || (st.evidence_row_ids || []).length > 0) && (
                        <div style={{ fontSize: "0.73rem", color: "#475569", marginTop: "0.15rem" }}>
                          <strong>Evidence References:</strong>{" "}
                          {(st.citations || []).length > 0
                            ? st.citations.map((c) => `${c.source}${c.pmid ? ` PMID:${c.pmid}` : ""}${c.citation_id ? ` (${c.citation_id})` : ""}`).join("; ")
                            : (st.evidence_row_ids || []).join(", ")}
                        </div>
                      )}
                    </div>
                  ))}
                  {it.display_text && !(it.statements || []).length ? (
                    <div style={{ marginTop: "0.35rem", fontSize: "0.8rem", color: "#475569" }}>{it.display_text}</div>
                  ) : null}

                  {it.status !== "no_evidence_pack" && !isFinal && (
                    <div style={{ marginTop: "0.6rem", display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                      <input
                        aria-label={`Optional review note for ${it.drug_name}`}
                        type="text"
                        placeholder="Optional clinician note..."
                        value={aiNotes[it.ai_item_key] || ""}
                        onChange={(e) => setAiNotes((prev) => ({ ...prev, [it.ai_item_key]: e.target.value }))}
                        style={{ flex: "1 1 220px", padding: "0.35rem 0.55rem", border: "1px solid #CBD5E1", borderRadius: "6px", fontSize: "0.78rem" }}
                      />
                      <button
                        type="button"
                        disabled={submittingItemKey === it.ai_item_key}
                        onClick={() => handleAiDecision(it.ai_item_key, "Approved")}
                        style={{ background: "#16A34A", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "0.4rem 0.75rem", fontWeight: 700, cursor: "pointer" }}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={submittingItemKey === it.ai_item_key}
                        onClick={() => handleAiDecision(it.ai_item_key, "Rejected")}
                        style={{ background: "#DC2626", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "0.4rem 0.75rem", fontWeight: 700, cursor: "pointer" }}
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Clinician Sign-Off & Finalize Gate */}
      <section
        aria-label="Report Finalization and Digital Sign-Off"
        data-testid="finalize-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "10px",
          padding: "1rem 1.25rem",
          marginBottom: "1.15rem",
        }}
      >
        {reviewError ? (
          <div role="alert" style={{ marginBottom: "0.65rem", padding: "0.65rem 0.8rem", background: "#FEE2E2", color: "#991B1B", borderRadius: "6px", fontSize: "0.82rem" }}>
            {finalizeErrorInfo?.code && (
              <span style={{ fontFamily: "monospace", fontWeight: 800, marginRight: "6px" }}>[{finalizeErrorInfo.code}]</span>
            )}
            <span>{reviewError}</span>
            {finalizeErrorInfo?.action && (
              <div style={{ marginTop: "0.25rem", fontWeight: 600 }}>Action: {finalizeErrorInfo.action}</div>
            )}
          </div>
        ) : null}

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ fontSize: "0.84rem", color: finalizeDisabledReason ? "#991B1B" : "#14532D", fontWeight: 700 }} data-testid="finalize-gate-status">
            {finalizeDisabledReason
              ? `Finalize disabled: ${finalizeDisabledReason}`
              : isFinal
                ? "Report digitally signed and finalized."
                : "Ready for clinician digital sign-off."}
          </div>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
            {!finalizeDisabledReason && !isFinal && (
              <>
                <input
                  aria-label="Signoff password"
                  type="password"
                  placeholder="Clinician password"
                  value={finalizePassword}
                  onChange={(e) => setFinalizePassword(e.target.value)}
                  style={{ padding: "0.4rem 0.6rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
                />
                <input
                  aria-label="Clinician role"
                  type="text"
                  value={finalizeRole}
                  onChange={(e) => setFinalizeRole(e.target.value)}
                  style={{ padding: "0.4rem 0.6rem", border: "1px solid #CBD5E1", borderRadius: "6px" }}
                />
              </>
            )}
            <button
              type="button"
              data-testid="finalize-report-btn"
              disabled={Boolean(finalizeDisabledReason) || finalizing || isFinal}
              onClick={handleFinalize}
              style={{
                background: finalizeDisabledReason || isFinal ? "#CBD5E1" : "#5B21B6",
                color: finalizeDisabledReason || isFinal ? "#475569" : "#FFFFFF",
                border: "none",
                borderRadius: "8px",
                padding: "0.55rem 1.05rem",
                fontWeight: 700,
                cursor: finalizeDisabledReason || isFinal ? "not-allowed" : "pointer",
              }}
            >
              {isFinal ? "Signed Final" : finalizing ? "Finalizing..." : "Finalize Report"}
            </button>
          </div>
        </div>
        {finalizeMessage ? <div style={{ marginTop: "0.45rem", color: "#14532D", fontWeight: 700 }}>{finalizeMessage}</div> : null}

        {isFinal && reportMeta?.signoff_data && (
          <div style={{ marginTop: "0.75rem", padding: "0.75rem", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "6px", fontSize: "0.8rem" }} data-testid="signature-block">
            <strong>Digital Signature Block:</strong> Signed by {reportMeta.signoff_data.approver_name || reportMeta.reviewing_clinician} ({reportMeta.signoff_data.license_number || "Licensed"}) · Meaning: {reportMeta.signoff_data.signature_meaning} · Verification Hash: <code>{reportMeta.verification_hash}</code>
          </div>
        )}
      </section>
    </div>
  );
}
