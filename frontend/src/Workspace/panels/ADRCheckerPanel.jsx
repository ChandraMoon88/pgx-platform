import React, { useState } from "react";
import {
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  HelpCircle,
  FileText,
  Download,
  Plus,
  Trash2,
  ExternalLink,
  ChevronRight,
  Info
} from "lucide-react";
import { useMedications } from "../../context/MedicationContext";

// Standard Naranjo Causality Assessment Scale
const NARANJO_QUESTIONS = [
  { id: 1, text: "Are there previous conclusive reports on this adverse reaction?", yes: 1, no: 0, unknown: 0 },
  { id: 2, text: "Did the adverse event appear after the suspected drug was administered?", yes: 2, no: -1, unknown: 0 },
  { id: 3, text: "Did the adverse reaction improve when the drug was discontinued or a specific antagonist was administered (Dechallenge)?", yes: 1, no: 0, unknown: 0 },
  { id: 4, text: "Did the adverse reaction reappear when the drug was readministered (Rechallenge)?", yes: 2, no: -1, unknown: 0 },
  { id: 5, text: "Are there alternative causes (other than the drug) that on their own could have caused the reaction?", yes: -1, no: 2, unknown: 0 },
  { id: 6, text: "Did the reaction reappear when a placebo was given?", yes: -1, no: 1, unknown: 0 },
  { id: 7, text: "Was the drug detected in the blood (or other fluids) in concentrations known to be toxic?", yes: 1, no: 0, unknown: 0 },
  { id: 8, text: "Was the reaction more severe when the dose was increased, or less severe when the dose was decreased?", yes: 1, no: 0, unknown: 0 },
  { id: 9, text: "Did the patient have a similar reaction to the same or similar drugs in any previous exposure?", yes: 1, no: 0, unknown: 0 },
  { id: 10, text: "Was the adverse event confirmed by any objective evidence (e.g. laboratory tests, biopsy)?", yes: 1, no: 0, unknown: 0 },
];

export default function ADRCheckerPanel() {
  const { current, chronic } = useMedications();
  const allMeds = [...new Set([...chronic, ...current])];

  const [suspectDrug, setSuspectDrug] = useState(allMeds[0] || "");
  const [reactionSymptom, setReactionSymptom] = useState("");
  const [severity, setSeverity] = useState("moderate");
  const [outcome, setOutcome] = useState("recovering");
  const [onsetDate, setOnsetDate] = useState(new Date().toISOString().slice(0, 10));
  const [alternativeCauses, setAlternativeCauses] = useState("");
  const [answers, setAnswers] = useState({
    1: "yes",
    2: "yes",
    3: "yes",
    4: "unknown",
    5: "no",
    6: "unknown",
    7: "unknown",
    8: "unknown",
    9: "no",
    10: "yes",
  });
  const [evaluated, setEvaluated] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Compute Naranjo Score
  const calculateNaranjo = () => {
    let score = 0;
    NARANJO_QUESTIONS.forEach((q) => {
      const ans = answers[q.id] || "unknown";
      score += q[ans];
    });
    return score;
  };

  const score = calculateNaranjo();

  const getCausalityCategory = (sc) => {
    if (sc >= 9) return { label: "Definite ADR Causality", color: "#dc2626", bg: "#fef2f2" };
    if (sc >= 5) return { label: "Probable ADR Causality", color: "#ea580c", bg: "#fff7ed" };
    if (sc >= 1) return { label: "Possible ADR Causality", color: "#ca8a04", bg: "#fefce8" };
    return { label: "Doubtful / Unlikely ADR", color: "#64748b", bg: "#f8fafc" };
  };

  const category = getCausalityCategory(score);

  const handleAnswerChange = (qId, val) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const handleEvaluate = (e) => {
    e.preventDefault();
    if (!suspectDrug) {
      alert("Please select or enter a suspect medication.");
      return;
    }
    if (!reactionSymptom.trim()) {
      alert("Please describe the adverse reaction or clinical symptom.");
      return;
    }
    setEvaluated(true);
  };

  const handleExportPV = (format) => {
    const reportData = {
      suspectDrug,
      reactionSymptom,
      severity,
      outcome,
      onsetDate,
      alternativeCauses,
      naranjoScore: score,
      causality: category.label,
      pharmacovigilanceStandard: format,
      timestamp: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pv-adr-${suspectDrug.toLowerCase().replace(/[^a-z0-9]/g, "_")}-${format.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "1.5rem" }}>
      {/* Header */}
      <div style={{ marginBottom: "1.75rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "0.5rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "rgba(220, 38, 38, 0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AlertTriangle size={24} color="#dc2626" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800, color: "#0f172a" }}>
              Adverse Drug Reaction (ADR) Causality Checker
            </h1>
            <p style={{ margin: 0, fontSize: "0.875rem", color: "#64748b" }}>
              Naranjo Algorithm & WHO-UMC Pharmacovigilance Assessment Tool
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(440px, 1fr))", gap: "1.5rem" }}>
        {/* Left Column: Clinical Presentation Intake */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            padding: "1.5rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
          }}
        >
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1e293b", marginBottom: "1.2rem", display: "flex", alignItems: "center", gap: "6px" }}>
            <FileText size={18} color="#059669" />
            <span>1. Suspect Drug & Adverse Event Intake</span>
          </h2>

          <form onSubmit={handleEvaluate} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Suspected Culprit Medication
              </label>
              {allMeds.length > 0 ? (
                <select
                  value={suspectDrug}
                  onChange={(e) => setSuspectDrug(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "0.9rem",
                  }}
                >
                  {allMeds.map((med) => (
                    <option key={med} value={med}>{med}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="e.g. Clopidogrel, Allopurinol, Warfarin"
                  value={suspectDrug}
                  onChange={(e) => setSuspectDrug(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "0.9rem",
                  }}
                  required
                />
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Reported Reaction / Adverse Symptom
              </label>
              <input
                type="text"
                placeholder="e.g. Severe maculopapular exanthema, SJS, Hepatotoxicity"
                value={reactionSymptom}
                onChange={(e) => setReactionSymptom(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.6rem 0.8rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  fontSize: "0.9rem",
                }}
                required
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                  Clinical Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "0.9rem",
                  }}
                >
                  <option value="mild">Mild (No intervention)</option>
                  <option value="moderate">Moderate (Dose altered)</option>
                  <option value="severe">Severe (Hospitalization / Discontinued)</option>
                  <option value="life_threatening">Life-Threatening / Critical</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                  Clinical Outcome
                </label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "0.9rem",
                  }}
                >
                  <option value="recovered">Recovered fully</option>
                  <option value="recovering">Recovering / Resolving</option>
                  <option value="not_recovered">Not recovered</option>
                  <option value="unknown">Unknown</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "0.35rem" }}>
                Potential Alternative Etiologies
              </label>
              <textarea
                placeholder="Concurrent viral infection, renal insufficiency, dietary interactions..."
                value={alternativeCauses}
                onChange={(e) => setAlternativeCauses(e.target.value)}
                rows={2}
                style={{
                  width: "100%",
                  padding: "0.6rem 0.8rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  resize: "vertical",
                }}
              />
            </div>

            <button
              type="submit"
              style={{
                marginTop: "0.5rem",
                background: "#059669",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                padding: "0.75rem",
                fontWeight: 700,
                fontSize: "0.95rem",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
            >
              <AlertTriangle size={17} />
              <span>Score Naranjo Causality Scale</span>
            </button>
          </form>
        </div>

        {/* Right Column: Naranjo Algorithm Questionnaire */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            padding: "1.5rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
          }}
        >
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1e293b", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "6px" }}>
            <HelpCircle size={18} color="#059669" />
            <span>2. Naranjo ADR Probability Questionnaire</span>
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", maxHeight: "420px", overflowY: "auto", paddingRight: "0.5rem" }}>
            {NARANJO_QUESTIONS.map((q) => (
              <div
                key={q.id}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ fontWeight: 600, color: "#1e293b", marginBottom: "0.4rem" }}>
                  {q.id}. {q.text}
                </div>
                <div style={{ display: "flex", gap: "1rem" }}>
                  {["yes", "no", "unknown"].map((opt) => (
                    <label key={opt} style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer", textTransform: "capitalize", fontSize: "0.8rem" }}>
                      <input
                        type="radio"
                        name={`q_${q.id}`}
                        value={opt}
                        checked={answers[q.id] === opt}
                        onChange={() => handleAnswerChange(q.id, opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Causality Assessment Results */}
      {evaluated && (
        <div
          style={{
            marginTop: "1.75rem",
            background: category.bg,
            border: `1.5px solid ${category.color}`,
            borderRadius: "12px",
            padding: "1.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 700, color: category.color, textTransform: "uppercase" }}>
                Pharmacovigilance Causality Assessment
              </div>
              <h3 style={{ margin: "0.2rem 0", fontSize: "1.35rem", fontWeight: 800, color: "#0f172a" }}>
                {category.label} (Score: {score})
              </h3>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "#475569" }}>
                Drug: <strong>{suspectDrug}</strong> · Reaction: <strong>{reactionSymptom}</strong>
              </p>
            </div>

            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                onClick={() => handleExportPV("MedWatch")}
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "0.55rem 0.85rem",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Download size={14} />
                <span>Export FDA MedWatch Form</span>
              </button>
              <button
                onClick={() => handleExportPV("E2BR3")}
                style={{
                  background: "#059669",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "0.55rem 0.85rem",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Download size={14} />
                <span>Export ICH E2B(R3)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

