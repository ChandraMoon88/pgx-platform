import React, { useState } from "react";
import "./ChronicDisease.css";
import BASE_URL from "../api";

function ChronicDisease() {
  const [chronicInput, setChronicInput] = useState("");
  const [newInput, setNewInput] = useState("");
  const [chronicList, setChronicList] = useState([]);
  const [newList, setNewList] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [activeField, setActiveField] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");

  const fetchSuggestions = async (value, field) => {
    if (value.trim().length < 2) return;

    try {
      const response = await fetch(
        `${BASE_URL}/api/autocomplete?q=${encodeURIComponent(value.trim())}`
      );
      const data = await response.json();
      setSuggestions(Array.isArray(data) ? data : []);
      setActiveField(field);
    } catch (error) {
      console.error("Autocomplete error:", error);
    }
  };

  const handleAnalyze = async () => {
    setFormError("");

    if (!chronicList.length || !newList.length) {
      setFormError("Add at least one chronic medication and one new medication before checking interactions.");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const response = await fetch(`${BASE_URL}/api/analyze-interactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chronic: chronicList,
          current: newList,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        // FastAPI validation (422) and our HTTPException errors (502) both
        // return { detail: "..." } -- surface that message, not a blank panel.
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to analyze interactions. Please try again.";
        setResult({ error: message });
        return;
      }

      setResult(data);
    } catch (error) {
      console.error("Interaction analysis failed:", error);
      setResult({ error: "Unable to reach the server. Check your connection and try again." });
    } finally {
      setLoading(false);
    }
  };

  const addDrug = (value, target) => {
    const nextValue = value.trim();
    if (!nextValue) return;

    if (target === "chronic") {
      if (!chronicList.includes(nextValue)) {
        setChronicList([...chronicList, nextValue]);
      }
      setChronicInput("");
    } else {
      if (!newList.includes(nextValue)) {
        setNewList([...newList, nextValue]);
      }
      setNewInput("");
    }
    setSuggestions([]);
  };

  return (
    <div className="cd-container">
      <h1 className="cd-title">Chronic Disease Medications</h1>

      <div className="cd-card">
        <div className="cd-section">
          <h3>Chronic Medications</h3>
          <input
            placeholder="Enter chronic drug"
            value={chronicInput}
            onChange={(e) => {
              setChronicInput(e.target.value);
              fetchSuggestions(e.target.value, "chronic");
            }}
          />
          {activeField === "chronic" && suggestions.length > 0 && (
            <ul className="autocomplete-dropdown">
              {suggestions.map((item, index) => (
                <li key={`${item.term}-${index}`} onClick={() => addDrug(item.term, "chronic")}>
                  {item.term}
                </li>
              ))}
            </ul>
          )}
          <div className="tag-container">
            {chronicList.map((drug, index) => (
              <span key={`${drug}-${index}`} className="tag">
                {drug}
                <button onClick={() => setChronicList(chronicList.filter((_, i) => i !== index))}>❌</button>
              </span>
            ))}
          </div>
        </div>

        <div className="cd-section">
          <h3>New Medications</h3>
          <input
            placeholder="Enter new drug"
            value={newInput}
            onChange={(e) => {
              setNewInput(e.target.value);
              fetchSuggestions(e.target.value, "new");
            }}
          />
          {activeField === "new" && suggestions.length > 0 && (
            <ul className="autocomplete-dropdown">
              {suggestions.map((item, index) => (
                <li key={`${item.term}-${index}`} onClick={() => addDrug(item.term, "new")}>
                  {item.term}
                </li>
              ))}
            </ul>
          )}
          <div className="tag-container">
            {newList.map((drug, index) => (
              <span key={`${drug}-${index}`} className="tag">
                {drug}
                <button onClick={() => setNewList(newList.filter((_, i) => i !== index))}>❌</button>
              </span>
            ))}
          </div>
        </div>

        <button className="analyze-btn" onClick={handleAnalyze}>
          {loading ? "Analyzing..." : "Analyze"}
        </button>

        {formError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{formError}</p>
        )}

        {result?.error && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{result.error}</p>
        )}

        {result && !loading && !result.error && (
          <div className="result-container">
            <div className={`risk-card ${result.risk_level || "risk-unknown"}`}>
              Risk Level: {result.risk_level || "Unknown"}
            </div>
            <div className="summary-card">
              <p><b>Chronic:</b> {chronicList.join(", ")}</p>
              <p><b>New:</b> {newList.join(", ")}</p>
            </div>
            <div className="section-card">
              <h3>Interactions</h3>
              <div dangerouslySetInnerHTML={{ __html: result.insight || "" }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChronicDisease;
