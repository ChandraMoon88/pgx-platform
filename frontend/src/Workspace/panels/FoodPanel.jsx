import React, { useState, useEffect, useRef } from "react";
import { apiFetch } from "../../api";
import { searchMedications } from "../../data/medicationCatalog";
import { useMedications } from "../../context/MedicationContext";
import { Button, Card, ErrorNote } from "../../components/ui/Primitives";
import DrugDetailList from "../components/DrugDetailList";
import PgxList from "../components/PgxList";
import { Plus, X, Pill, FileText, Dna } from "lucide-react";
import "./ResultPanels.css";

const AutocompleteRow = ({ value, onChange, onRemove, placeholder }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!value || value.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const local = searchMedications(value.trim(), 10);
    if (local.length > 0) {
      setSuggestions(local);
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/autocomplete?q=${encodeURIComponent(value.trim())}`);
        if (res.ok) {
          const data = await res.json();
          const rawList = Array.isArray(data) ? data : [];
          const seen = new Set(local.map((s) => s.toLowerCase()));
          const merged = [...local];
          rawList.forEach((item) => {
            const name = (typeof item === "string" ? item : (item?.name || item?.term || "")).trim();
            const key = name.toLowerCase();
            if (name && !seen.has(key)) {
              seen.add(key);
              merged.push(name);
            }
          });
          setSuggestions(merged.slice(0, 10));
        }
      } catch (err) {
        if (local.length > 0) {
          setSuggestions(local);
        }
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  return (
    <div className="pgx-entry-row" ref={containerRef}>
      <div className="pgx-autocomplete-wrapper">
        <input
          type="text"
          className="pgx-styled-input"
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setShowSuggestions(true);
          }}
          onFocus={() => setShowSuggestions(true)}
        />
        {showSuggestions && suggestions.length > 0 && (
          <div className="pgx-suggestions-dropdown">
            {suggestions.map((item, idx) => {
              const term = typeof item === "string" ? item : (item.term || item.name || "");
              return (
                <div
                  key={idx}
                  className="pgx-suggestion-item"
                  onClick={() => {
                    onChange(term);
                    setShowSuggestions(false);
                  }}
                >
                  <Pill size={14} color="#059669" />
                  <span>{term}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <button type="button" className="pgx-btn-remove" onClick={onRemove} title="Remove item">
        <X size={16} />
      </button>
    </div>
  );
};

export default function FoodPanel({ goToTab }) {
  const { chronic, current, add } = useMedications();
  const initialDrugs = [...chronic, ...current];

  const [foodList, setFoodList] = useState([""]);
  const [drugList, setDrugList] = useState([""]);

  const [activeOutputTab, setActiveOutputTab] = useState("clinical");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleFoodChange = (index, val) => {
    setFoodList((prev) => {
      const updated = [...prev];
      updated[index] = val;
      return updated;
    });
  };

  const addFoodRow = () => {
    setFoodList((prev) => [...prev, ""]);
  };

  const removeFoodRow = (index) => {
    setFoodList((prev) => {
      if (prev.length <= 1) return [""];
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleDrugChange = (index, val) => {
    setDrugList((prev) => {
      const updated = [...prev];
      updated[index] = val;
      return updated;
    });
  };

  const addDrugRow = () => {
    setDrugList((prev) => [...prev, ""]);
  };

  const removeDrugRow = (index) => {
    setDrugList((prev) => {
      if (prev.length <= 1) return [""];
      return prev.filter((_, i) => i !== index);
    });
  };

  const runInteractionCheck = async () => {
    setError("");
    setResult(null);
    setActiveOutputTab("clinical");

    const validFoods = foodList.map((f) => f.trim()).filter(Boolean);
    const validDrugs = drugList.map((d) => d.trim()).filter(Boolean);

    if (validDrugs.length === 0) {
      setError("Please enter at least one medication.");
      return;
    }

    validDrugs.forEach((d) => add("current", d));

    setLoading(true);
    try {
      const res = await apiFetch("/api/analyze-food", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ food: validFoods, drugs: validDrugs }),
      });
      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to analyze food interactions.";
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

  return (
    <div className="result-panel pgx-input-layout-panel">
      <div className="pgx-hero-header">
        <h1 className="pgx-hero-title">Drug Food Interactions</h1>
        <p className="pgx-hero-subtitle">
          Analyze food items consumed prior to or alongside drug administration for potential interactions.
        </p>
      </div>

      <Card className="pgx-input-card-section">
        <div className="pgx-input-group">
          <label className="pgx-group-label">Food Items</label>
          <div className="pgx-entries-list">
            {foodList.map((val, idx) => (
              <div key={idx} className="pgx-entry-row">
                <input
                  type="text"
                  className="pgx-styled-input"
                  placeholder="Enter food item (e.g. Grapefruit, Dairy, Leafy Greens)..."
                  value={val}
                  onChange={(e) => handleFoodChange(idx, e.target.value)}
                />
                <button
                  type="button"
                  className="pgx-btn-remove"
                  onClick={() => removeFoodRow(idx)}
                  title="Remove item"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="pgx-btn-add" onClick={addFoodRow}>
            <Plus size={16} /> Add Food Item
          </button>
        </div>

        <div className="pgx-input-group" style={{ marginTop: 24 }}>
          <label className="pgx-group-label">Drug Names</label>
          <div className="pgx-entries-list">
            {drugList.map((val, idx) => (
              <AutocompleteRow
                key={idx}
                value={val}
                onChange={(newVal) => handleDrugChange(idx, newVal)}
                onRemove={() => removeDrugRow(idx)}
                placeholder="Enter drug name (e.g. Warfarin, Simvastatin)..."
              />
            ))}
          </div>
          <button type="button" className="pgx-btn-add" onClick={addDrugRow}>
            <Plus size={16} /> Add Drug
          </button>
        </div>

        <Button
          variant="primary"
          className="pgx-analyze-submit-btn"
          onClick={runInteractionCheck}
          loading={loading}
        >
          {loading ? "Analyzing Food Interactions…" : "Analyze Food Interactions"}
        </Button>

        <ErrorNote>{error}</ErrorNote>
      </Card>

      {result && (
        <div className="result-body pgx-results-body">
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

          {activeOutputTab === "clinical" && (
            <div className="pgx-toggle-content">
              {result.insight && (
                <Card className="insight-card pgx-insight-box">
                  <h3 className="section-title" style={{ marginBottom: 12 }}>Clinical Research Insight</h3>
                  <div dangerouslySetInnerHTML={{ __html: result.insight }} />
                </Card>
              )}
              <DrugDetailList items={result.drug_details} />
            </div>
          )}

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
