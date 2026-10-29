import React, { useState } from "react";
import { apiFetch } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { useMedications } from "../../context/MedicationContext";
import { Button, Card, ErrorNote } from "../../components/ui/Primitives";
import DrugDetailList from "../components/DrugDetailList";
import PgxList from "../components/PgxList";
import { Plus, X, FileText, Dna } from "lucide-react";
import "./ResultPanels.css";

export default function SymptomsPanel({ goToTab }) {
  const { token } = useAuth();
  const { add } = useMedications();
  const [symptomList, setSymptomList] = useState([""]);
  const [activeOutputTab, setActiveOutputTab] = useState("clinical");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleSymptomChange = (index, val) => {
    setSymptomList((prev) => {
      const updated = [...prev];
      updated[index] = val;
      return updated;
    });
  };

  const addSymptomRow = () => {
    setSymptomList((prev) => [...prev, ""]);
  };

  const removeSymptomRow = (index) => {
    setSymptomList((prev) => {
      if (prev.length <= 1) return [""];
      return prev.filter((_, i) => i !== index);
    });
  };

  const runSearch = async () => {
    setError("");
    setResult(null);
    setActiveOutputTab("clinical");

    const validSymptoms = symptomList.map((s) => s.trim()).filter(Boolean);

    if (validSymptoms.length === 0) {
      setError("Please enter at least one clinical symptom.");
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch("/api/search-symptoms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symptoms: validSymptoms }),
      }, token);
      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to search symptoms.";
        setError(message);
        return;
      }
      setResult(data);
    } catch (err) {
      console.error(err);
      setError("Unable to reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const quickAdd = (drugName) => {
    if (drugName) add("current", drugName);
  };

  return (
    <div className="result-panel pgx-input-layout-panel">
      {/* Hero Header matching pharamacogen */}
      <div className="pgx-hero-header">
        <h1 className="pgx-hero-title">Search by Symptoms</h1>
        <p className="pgx-hero-subtitle">
          Find appropriate medications and treatment recommendations based on clinical symptoms.
        </p>
      </div>

      {/* Input Section Layout matching pharamacogen */}
      <Card className="pgx-input-card-section">
        <div className="pgx-input-group">
          <label className="pgx-group-label">Clinical Symptoms</label>
          <div className="pgx-entries-list">
            {symptomList.map((val, idx) => (
              <div key={idx} className="pgx-entry-row">
                <input
                  type="text"
                  className="pgx-styled-input"
                  placeholder="Enter symptom (e.g. Headache, Fever, Nausea)..."
                  value={val}
                  onChange={(e) => handleSymptomChange(idx, e.target.value)}
                />
                <button
                  type="button"
                  className="pgx-btn-remove"
                  onClick={() => removeSymptomRow(idx)}
                  title="Remove item"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="pgx-btn-add" onClick={addSymptomRow}>
            <Plus size={16} /> Add Symptom
          </button>
        </div>

        {/* Action Button */}
        <Button
          variant="primary"
          className="pgx-analyze-submit-btn"
          onClick={runSearch}
          loading={loading}
        >
          {loading ? "Finding Medications…" : "Find Medications"}
        </Button>

        <ErrorNote>{error}</ErrorNote>
      </Card>

      {/* Output Results Display with 2 Toggles */}
      {result && (
        <div className="result-body pgx-results-body">
          {/* 2 Toggle Switch Bar */}
          <div className="pgx-output-toggles">
            <button
              type="button"
              className={`pgx-output-toggle-btn ${activeOutputTab === "clinical" ? "active" : ""}`}
              onClick={() => setActiveOutputTab("clinical")}
            >
              <FileText size={18} />
              <span>Clinical Insight &amp; Drug Information</span>
            </button>

            <button
              type="button"
              className={`pgx-output-toggle-btn ${activeOutputTab === "pgx" ? "active" : ""}`}
              onClick={() => setActiveOutputTab("pgx")}
            >
              <Dna size={18} />
              <span>Pharmacogenomics (PGx) ({result.pgx?.length || 0})</span>
            </button>
          </div>

          {/* TOGGLE 1: Gemini Insight & Extracted Drug Information */}
          {activeOutputTab === "clinical" && (
            <div className="pgx-toggle-content">
              {result.insight && (
                <Card className="insight-card pgx-insight-box">
                  <h3 className="section-title" style={{ marginBottom: 12 }}>Clinical Recommendation Insight</h3>
                  <div dangerouslySetInnerHTML={{ __html: result.insight }} />
                </Card>
              )}

              {result.drug_details?.length > 0 && (
                <div>
                  <p className="section-label" style={{ marginBottom: 8 }}>
                    Quick Add suggested medication to your chart:
                  </p>
                  <div className="symptom-quickadd-row">
                    {result.drug_details.map((d, i) => (
                      <button key={`${d.product_name || d.name}-${i}`} className="symptom-quickadd-chip" onClick={() => quickAdd(d.product_name || d.name)}>
                        + {d.product_name || d.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <DrugDetailList items={result.drug_details} />
            </div>
          )}

          {/* TOGGLE 2: Pharmacogenomics (PGx) Output */}
          {activeOutputTab === "pgx" && (
            <div className="pgx-toggle-content">
              <PgxList items={result.pgx} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
