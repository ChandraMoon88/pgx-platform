





































































































































import React, { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import "./CurrentPrescription.css";

import BASE_URL from "../api";

function CurrentPrescription() {

  const location = useLocation();

  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [medications, setMedications] = useState(initialMedications);

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");

  const [activeSection, setActiveSection] = useState("");

  const initialMedications = useMemo(() => {
    try {
      const params = new URLSearchParams(location.search);
      const meds = params.get("meds");
      if (!meds) return [];

      const parsed = JSON.parse(decodeURIComponent(meds));
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error("Medication parsing failed:", err);
      return [];
    }
  }, [location.search]);

  const handleSearch = async (value) => {
    setSearch(value);

    if (!value.trim()) {
      setSuggestions([]);
      return;
    }

    try {
      const res = await fetch(
        `${BASE_URL}/api/autocomplete?q=${value}`
      );
      const data = await res.json();
      setSuggestions(data);
    } catch (err) {
      console.error(err);
    }
  };

  const selectSuggestion = (drug) => {
    setSearch(drug);
    setSuggestions([]);
  };

  const handleAddMedication = () => {
    if (!search.trim()) return;

    if (!medications.includes(search)) {
      setMedications([...medications, search]);
    }

    setSearch("");
    setSuggestions([]);
  };

  const handleRemove = (index) => {
    setMedications(
      medications.filter((_, i) => i !== index)
    );
  };

  const handleCheck = async () => {
    setFormError("");

    if (medications.length === 0) {
      setFormError("Add at least one medication before checking interactions.");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(
        `${BASE_URL}/api/analyze-interactions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            chronic: [],
            current: medications,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to analyze interactions. Please try again.";
        setResult({ error: message });
        setLoading(false);
        return;
      }

      setResult(data);

      setActiveSection(
        Array.isArray(data?.pgx) && data.pgx.length > 0
          ? "pgx"
          : "interaction"
      );

    } catch (err) {
      console.error(err);
      setResult({ error: "Unable to reach the server. Check your connection and try again." });
    }

    setLoading(false);
  };

  const extractSections = (html) => {
    if (!html) return {};

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const text = doc.body.innerText;

    const sections = {
      interactions: [],
      mechanism: [],
      recommendations: [],
      advice: [],
    };

    const toPoints = (block) => {
      if (!block) return [];
      return block
        .split(/\n|\*|•|-/)
        .map((line) => line.trim())
        .filter((line) => line.length > 5);
    };

    const interactionMatch = text.match(/Potential.*?Interactions([\s\S]*?)(?=Mechanisms|Clinical|Actionable|$)/i);
    const mechanismMatch = text.match(/Mechanisms.*?Interaction([\s\S]*?)(?=Clinical|Actionable|$)/i);
    const recommendationMatch = text.match(/Clinical.*?Monitoring([\s\S]*?)(?=Actionable|$)/i);
    const adviceMatch = text.match(/Actionable.*?Patient([\s\S]*?)$/i);

    if (interactionMatch) sections.interactions = toPoints(interactionMatch[1]);
    if (mechanismMatch) sections.mechanism = toPoints(mechanismMatch[1]);
    if (recommendationMatch) sections.recommendations = toPoints(recommendationMatch[1]);
    if (adviceMatch) sections.advice = toPoints(adviceMatch[1]);

    return sections;
  };

  const sections = result ? extractSections(result.insight) : {};

  return (
    <div className="cp-container">

      <h2 className="cp-title">Current Prescription</h2>

      <p className="cp-subtitle">
        Review interactions within the patient's existing medications
      </p>

      <div className="cp-card">

        <div className="cp-search-row">

          <div className="cp-search-box">

            <input
              type="text"
              placeholder="Search medication..."
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
            />

            {suggestions.length > 0 && (
              <div className="cp-suggestions">
                {suggestions.map((drug, index) => (
                  <div
                    key={index}
                    className="cp-suggestion-item"
                    onClick={() => selectSuggestion(drug)}
                  >
                    {drug}
                  </div>
                ))}
              </div>
            )}

          </div>

          <button className="add-btn" onClick={handleAddMedication}>
            +
          </button>

        </div>

        <div className="cp-list">

          {medications.length === 0 ? (
            <p className="empty-text">No medications added yet</p>
          ) : (
            medications.map((med, index) => (
              <div key={index} className="cp-pill">
                {med}

                <span
                  className="remove-btn"
                  onClick={() => handleRemove(index)}
                >
                  &times;
                </span>

              </div>
            ))
          )}

        </div>

        <button className="cp-check-btn" onClick={handleCheck}>
          {loading ? "Checking..." : "Check Interaction"}
        </button>

        {formError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{formError}</p>
        )}

        {result?.error && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{result.error}</p>
        )}

        {result && !result.error && (
          <div className="cp-result-grid">

            <div className="result-tabs">

              <button
                className={`tab-btn ${activeSection === "interaction" ? "active-tab" : ""}`}
                onClick={() => setActiveSection("interaction")}
              >
                Drug Interactions
              </button>

              <button
                className={`tab-btn ${activeSection === "pgx" ? "active-tab" : ""}`}
                onClick={() => setActiveSection("pgx")}
              >
                Pharmacogenomics
              </button>

            </div>

            {activeSection === "interaction" && (
              <>
                <div className={`risk-badge ${result.risk_level}`}>
                  Risk Level: {result.risk_level}
                </div>

                {sections.interactions?.length > 0 && (
                  <div className="cp-info-card">
                    <div className="cp-info-title">Potential Interactions</div>
                    <ul className="cp-bullets">
                      {sections.interactions.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sections.mechanism?.length > 0 && (
                  <div className="cp-info-card">
                    <div className="cp-info-title">Mechanism of Interaction</div>
                    <ul className="cp-bullets">
                      {sections.mechanism.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sections.recommendations?.length > 0 && (
                  <div className="cp-info-card">
                    <div className="cp-info-title">Clinical Recommendations</div>
                    <ul className="cp-bullets">
                      {sections.recommendations.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sections.advice?.length > 0 && (
                  <div className="cp-info-card">
                    <div className="cp-info-title">Patient Advice</div>
                    <ul className="cp-bullets">
                      {sections.advice.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {activeSection === "pgx" && (
              <div className="pgx-details">
                {Array.isArray(result?.pgx) && result.pgx.length > 0 ? (
                  result.pgx.map((pgx, index) => (
                    <div key={index} className="pgx-info-card">

                      <div className="pgx-header">
                        <span className="gene-badge">{pgx?.gene_symbols || "N/A"}</span>
                        <span className="drug-badge">{pgx?.matched_drug || "N/A"}</span>
                        <span className="pgx-year">{pgx?.year || pgx?.publication_year || "N/A"}</span>
                      </div>

                      <p className="pgx-variant">{pgx?.variation_name || "No variant"}</p>

                      <p className="pgx-description">
                        {pgx?.publication_text || "No detailed annotation available"}
                      </p>

                      <div className="pgx-footer">
                        PMID: {pgx?.pmid || "N/A"}
                      </div>

                    </div>
                  ))
                ) : (
                  <div className="empty-text">
                    No pharmacogenomics data available
                  </div>
                )}
              </div>
            )}

          </div>
        )}

      </div>
    </div>
  );
}

export default CurrentPrescription;
