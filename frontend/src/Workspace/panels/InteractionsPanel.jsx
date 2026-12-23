import React, { useState, useEffect, useRef } from "react";
import { apiFetch, parseApiError } from "../../api";
import { useMedications } from "../../context/MedicationContext";
import { Button, Card, EmptyState, ErrorState, LoadingState, RiskBadge } from "../../components/ui/Primitives";
import DrugDetailList from "../components/DrugDetailList";
import PgxList from "../components/PgxList";
import { Plus, X, ArrowLeft, Pill, Activity, Utensils, Stethoscope, ChevronRight, FileText, Dna } from "lucide-react";
import "./ResultPanels.css";

const sanitizeNarrativeHtml = (html) => {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
};

const AutocompleteRow = ({ value, onChange, onRemove, placeholder }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!value || value.trim().length < 2) {
      const clearTimer = setTimeout(() => setSuggestions([]), 0);
      return () => clearTimeout(clearTimer);
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/autocomplete?q=${encodeURIComponent(value.trim())}`);
        if (res.ok) {
          const data = await res.json();
          const rawList = Array.isArray(data) ? data : [];
          const seen = new Set();
          const merged = [];
          rawList.forEach((item) => {
            const name = (typeof item === "string" ? item : (item?.name || item?.term || "")).trim();
            const key = name.toLowerCase();
            if (name && !seen.has(key)) {
              seen.add(key);
              merged.push(name);
            }
          });
          setSuggestions(merged.slice(0, 10));
        } else {
          setSuggestions([]);
        }
      } catch {
        setSuggestions([]);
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

export default function InteractionsPanel() {
  const { add } = useMedications();


  const [currentView, setCurrentView] = useState("hub");

  const [chronicList, setChronicList] = useState([""]);
  const [newList, setNewList] = useState([""]);

  const [onlyCurrentList, setOnlyCurrentList] = useState([""]);

  const [foodList, setFoodList] = useState([""]);
  const [foodDrugList, setFoodDrugList] = useState([""]);

  const [dietaryDrugList, setDietaryDrugList] = useState([""]);

  const [symptomList, setSymptomList] = useState([""]);

  const [activeOutputTab, setActiveOutputTab] = useState("clinical");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const resetResult = () => {
    setResult(null);
    setError(null);
    setActiveOutputTab("clinical");
  };

  const updateList = (setter, idx, val) => {
    setter((prev) => {
      const updated = [...prev];
      updated[idx] = val;
      return updated;
    });
  };

  const addRow = (setter) => setter((prev) => [...prev, ""]);

  const removeRow = (setter, idx) => {
    setter((prev) => (prev.length <= 1 ? [""] : prev.filter((_, i) => i !== idx)));
  };


  const runChronicNewAnalysis = async () => {
    setError(null);
    setResult(null);
    const validChronic = chronicList.map((c) => c.trim()).filter(Boolean);
    const validCurrent = newList.map((n) => n.trim()).filter(Boolean);

    if (validChronic.length === 0 && validCurrent.length === 0) {
      setError({ rawMessage: "Please enter at least one medication.", action: "Add a chronic or new medication before running analysis." });
      return;
    }
    validChronic.forEach((c) => add("chronic", c));
    validCurrent.forEach((n) => add("current", n));

    setLoading(true);
    try {
      const res = await apiFetch("/api/analyze-interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chronic: validChronic, current: validCurrent }),
      });
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to analyze drug interactions."));
        return;
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Network error", action: "Check your connection and retry." });
    } finally {
      setLoading(false);
    }
  };

  const runCurrentOnlyAnalysis = async () => {
    setError(null);
    setResult(null);
    const validCurrent = onlyCurrentList.map((n) => n.trim()).filter(Boolean);

    if (validCurrent.length === 0) {
      setError({ rawMessage: "Please enter at least one medication.", action: "Add at least one medication." });
      return;
    }
    validCurrent.forEach((n) => add("current", n));

    setLoading(true);
    try {
      const res = await apiFetch("/api/analyze-interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chronic: [], current: validCurrent }),
      });
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to analyze drug interactions."));
        return;
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Network error", action: "Check your connection and retry." });
    } finally {
      setLoading(false);
    }
  };

  const runFoodBeforeAnalysis = async () => {
    setError(null);
    setResult(null);
    const validFoods = foodList.map((f) => f.trim()).filter(Boolean);
    const validDrugs = foodDrugList.map((d) => d.trim()).filter(Boolean);

    if (validDrugs.length === 0) {
      setError({ rawMessage: "Please enter at least one medication.", action: "Add at least one medication." });
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch("/api/analyze-food", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ food: validFoods, drugs: validDrugs }),
      });
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to analyze food interactions."));
        return;
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Network error", action: "Check your connection and retry." });
    } finally {
      setLoading(false);
    }
  };

  const runDietaryAnalysis = async () => {
    setError(null);
    setResult(null);
    const validDrugs = dietaryDrugList.map((d) => d.trim()).filter(Boolean);

    if (validDrugs.length === 0) {
      setError({ rawMessage: "Please enter at least one medication.", action: "Add at least one medication." });
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch("/api/dietary-suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drugs: validDrugs }),
      });
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to fetch dietary recommendations."));
        return;
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Network error", action: "Check your connection and retry." });
    } finally {
      setLoading(false);
    }
  };

  const runSymptomsAnalysis = async () => {
    setError(null);
    setResult(null);
    const validSymptoms = symptomList.map((s) => s.trim()).filter(Boolean);

    if (validSymptoms.length === 0) {
      setError({ rawMessage: "Please enter at least one clinical symptom.", action: "Add at least one symptom." });
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch("/api/search-symptoms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symptoms: validSymptoms }),
      });
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to search symptoms."));
        return;
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError({ rawMessage: err.message || "Network error", action: "Check your connection and retry." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="result-panel pgx-input-layout-panel">
      {currentView === "hub" && (
        <div className="pgx-hub-container">
          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Drug Interactions</h1>
            <p className="pgx-hero-subtitle">
              Select the type of clinical interaction or symptom analysis you require.
            </p>
          </div>

          <div className="pgx-nav-rows-stack">
            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("drug_drug_sub");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Activity size={24} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Drug–Drug Interactions</h2>
                  <p className="nav-row-desc">
                    Analyze chronic medications with new prescriptions or check interactions among current drugs.
                  </p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>

            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("drug_food_sub");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Utensils size={24} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Drug–Food Interactions</h2>
                  <p className="nav-row-desc">
                    Check compatibility with foods consumed prior to medication or get dietary guidance.
                  </p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>

            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("symptoms_page");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Stethoscope size={24} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Symptom Based Search</h2>
                  <p className="nav-row-desc">
                    Find appropriate medications and treatment recommendations based on clinical symptoms.
                  </p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>
          </div>
        </div>
      )}

      {currentView === "drug_drug_sub" && (
        <div className="pgx-hub-container">
          <button className="pgx-back-btn" onClick={() => setCurrentView("hub")}>
            <ArrowLeft size={16} /> Back to Drug interactions
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Drug–Drug Interactions</h1>
            <p className="pgx-hero-subtitle">Select the type of drug analysis you require.</p>
          </div>

          <div className="pgx-nav-rows-stack">
            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("chronic_new_page");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Pill size={22} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Chronic Disease &amp; New Prescriptions</h2>
                  <p className="nav-row-desc">Analyze chronic medications with new prescriptions for potential interactions.</p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>

            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("current_prescriptions_page");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Activity size={22} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Current Prescriptions</h2>
                  <p className="nav-row-desc">Check interactions among currently prescribed medications.</p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>
          </div>
        </div>
      )}

      {currentView === "drug_food_sub" && (
        <div className="pgx-hub-container">
          <button className="pgx-back-btn" onClick={() => setCurrentView("hub")}>
            <ArrowLeft size={16} /> Back to Drug interactions
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Drug–Food Interactions</h1>
            <p className="pgx-hero-subtitle">Select the type of food-drug analysis you require.</p>
          </div>

          <div className="pgx-nav-rows-stack">
            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("food_before_page");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Utensils size={22} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Food Before Medication</h2>
                  <p className="nav-row-desc">Analyze food consumed prior to drug administration for potential interactions.</p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>

            <div
              className="pgx-nav-row-card"
              onClick={() => {
                resetResult();
                setCurrentView("dietary_suggestions_page");
              }}
            >
              <div className="nav-row-left">
                <div className="nav-row-icon-wrap">
                  <Activity size={22} color="#059669" />
                </div>
                <div>
                  <h2 className="nav-row-title">Dietary Recommendations</h2>
                  <p className="nav-row-desc">Get dietary recommendations during and after medication therapy.</p>
                </div>
              </div>
              <ChevronRight className="nav-row-arrow" size={22} />
            </div>
          </div>
        </div>
      )}

      {currentView === "chronic_new_page" && (
        <div>
          <button className="pgx-back-btn" onClick={() => setCurrentView("drug_drug_sub")}>
            <ArrowLeft size={16} /> Back to Drug–Drug Navigation
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Chronic Disease &amp; New Prescriptions</h1>
            <p className="pgx-hero-subtitle">
              Analyze chronic medications with new prescriptions for potential interactions.
            </p>
          </div>

          <Card className="pgx-input-card-section">
            <div className="pgx-input-group">
              <label className="pgx-group-label">Chronic Disease Medications</label>
              <div className="pgx-entries-list">
                {chronicList.map((val, idx) => (
                  <AutocompleteRow
                    key={idx}
                    value={val}
                    onChange={(newVal) => updateList(setChronicList, idx, newVal)}
                    onRemove={() => removeRow(setChronicList, idx)}
                    placeholder="Enter chronic drug name (e.g. Metformin, Amlodipine)..."
                  />
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setChronicList)}>
                <Plus size={16} /> Add Chronic Medication
              </button>
            </div>

            <div className="pgx-input-group" style={{ marginTop: 24 }}>
              <label className="pgx-group-label">New Prescriptions</label>
              <div className="pgx-entries-list">
                {newList.map((val, idx) => (
                  <AutocompleteRow
                    key={idx}
                    value={val}
                    onChange={(newVal) => updateList(setNewList, idx, newVal)}
                    onRemove={() => removeRow(setNewList, idx)}
                    placeholder="Enter new drug name (e.g. Ibuprofen, Ciprofloxacin)..."
                  />
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setNewList)}>
                <Plus size={16} /> Add New Prescription
              </button>
            </div>

            <Button
              variant="primary"
              className="pgx-analyze-submit-btn"
              onClick={runChronicNewAnalysis}
              loading={loading}
            >
              {loading ? "Analyzing Interactions…" : "Analyze Interactions"}
            </Button>
            <ErrorState error={error} />
          </Card>
        </div>
      )}

      {currentView === "current_prescriptions_page" && (
        <div>
          <button className="pgx-back-btn" onClick={() => setCurrentView("drug_drug_sub")}>
            <ArrowLeft size={16} /> Back to Drug–Drug Navigation
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Current Prescriptions</h1>
            <p className="pgx-hero-subtitle">Check interactions among currently prescribed medications.</p>
          </div>

          <Card className="pgx-input-card-section">
            <div className="pgx-input-group">
              <label className="pgx-group-label">Current Prescriptions</label>
              <div className="pgx-entries-list">
                {onlyCurrentList.map((val, idx) => (
                  <AutocompleteRow
                    key={idx}
                    value={val}
                    onChange={(newVal) => updateList(setOnlyCurrentList, idx, newVal)}
                    onRemove={() => removeRow(setOnlyCurrentList, idx)}
                    placeholder="Enter drug name (e.g. Paracetamol, Pantoprazole)..."
                  />
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setOnlyCurrentList)}>
                <Plus size={16} /> Add Medication
              </button>
            </div>

            <Button
              variant="primary"
              className="pgx-analyze-submit-btn"
              onClick={runCurrentOnlyAnalysis}
              loading={loading}
            >
              {loading ? "Checking Interactions…" : "Check Interactions"}
            </Button>
            <ErrorState error={error} />
          </Card>
        </div>
      )}

      {currentView === "food_before_page" && (
        <div>
          <button className="pgx-back-btn" onClick={() => setCurrentView("drug_food_sub")}>
            <ArrowLeft size={16} /> Back to Drug–Food Navigation
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Food Before Medication</h1>
            <p className="pgx-hero-subtitle">
              Analyze food consumed prior to drug administration for potential interactions.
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
                      placeholder="Enter food item (e.g. Grapefruit, Dairy, Alcohol)..."
                      value={val}
                      onChange={(e) => updateList(setFoodList, idx, e.target.value)}
                    />
                    <button
                      type="button"
                      className="pgx-btn-remove"
                      onClick={() => removeRow(setFoodList, idx)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setFoodList)}>
                <Plus size={16} /> Add Food Item
              </button>
            </div>

            <div className="pgx-input-group" style={{ marginTop: 24 }}>
              <label className="pgx-group-label">Drug Names</label>
              <div className="pgx-entries-list">
                {foodDrugList.map((val, idx) => (
                  <AutocompleteRow
                    key={idx}
                    value={val}
                    onChange={(newVal) => updateList(setFoodDrugList, idx, newVal)}
                    onRemove={() => removeRow(setFoodDrugList, idx)}
                    placeholder="Enter drug name (e.g. Warfarin, Simvastatin)..."
                  />
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setFoodDrugList)}>
                <Plus size={16} /> Add Drug
              </button>
            </div>

            <Button
              variant="primary"
              className="pgx-analyze-submit-btn"
              onClick={runFoodBeforeAnalysis}
              loading={loading}
            >
              {loading ? "Analyzing Food Interactions…" : "Analyze Interactions"}
            </Button>
            <ErrorState error={error} />
          </Card>
        </div>
      )}

      {currentView === "dietary_suggestions_page" && (
        <div>
          <button className="pgx-back-btn" onClick={() => setCurrentView("drug_food_sub")}>
            <ArrowLeft size={16} /> Back to Drug–Food Navigation
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Dietary Recommendations</h1>
            <p className="pgx-hero-subtitle">
              Get dietary recommendations during and after medication therapy.
            </p>
          </div>

          <Card className="pgx-input-card-section">
            <div className="pgx-input-group">
              <label className="pgx-group-label">Medications</label>
              <div className="pgx-entries-list">
                {dietaryDrugList.map((val, idx) => (
                  <AutocompleteRow
                    key={idx}
                    value={val}
                    onChange={(newVal) => updateList(setDietaryDrugList, idx, newVal)}
                    onRemove={() => removeRow(setDietaryDrugList, idx)}
                    placeholder="Enter drug name (e.g. Metformin, Levothyroxine)..."
                  />
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setDietaryDrugList)}>
                <Plus size={16} /> Add Medication
              </button>
            </div>

            <Button
              variant="primary"
              className="pgx-analyze-submit-btn"
              onClick={runDietaryAnalysis}
              loading={loading}
            >
              {loading ? "Getting Dietary Suggestions…" : "Get Suggestions"}
            </Button>
            <ErrorState error={error} />
          </Card>
        </div>
      )}

      {currentView === "symptoms_page" && (
        <div>
          <button className="pgx-back-btn" onClick={() => setCurrentView("hub")}>
            <ArrowLeft size={16} /> Back to Drug interactions
          </button>

          <div className="pgx-hero-header">
            <h1 className="pgx-hero-title">Search by Symptoms</h1>
            <p className="pgx-hero-subtitle">
              Find appropriate medications and treatment recommendations based on clinical symptoms.
            </p>
          </div>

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
                      onChange={(e) => updateList(setSymptomList, idx, e.target.value)}
                    />
                    <button
                      type="button"
                      className="pgx-btn-remove"
                      onClick={() => removeRow(setSymptomList, idx)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
              <button type="button" className="pgx-btn-add" onClick={() => addRow(setSymptomList)}>
                <Plus size={16} /> Add Symptom
              </button>
            </div>

            <Button
              variant="primary"
              className="pgx-analyze-submit-btn"
              onClick={runSymptomsAnalysis}
              loading={loading}
            >
              {loading ? "Finding Medications…" : "Find Medications"}
            </Button>
            <ErrorState error={error} />
          </Card>
        </div>
      )}

      {loading && (
        <Card style={{ marginTop: 16 }}>
          <LoadingState label="Analyzing curated database interactions and pharmacogenomic profiles..." />
        </Card>
      )}

      {result && (
        <div className="result-body pgx-results-body">
          {result.risk_level && (
            <div className="result-risk-row">
              <RiskBadge level={result.risk_level} />
            </div>
          )}

          {(!Array.isArray(result.db_interactions) || result.db_interactions.length === 0) && (
            <Card data-testid="interactions-empty-notice" style={{ marginBottom: 16, background: "#fffbeb", borderColor: "#f59e0b" }}>
              <EmptyState
                reasonCode={result.reason_code || (result.clinpgx_content_enabled === false ? "CLINPGX_CONTENT_DISABLED" : "DATA_NOT_LOADED")}
                title="No curated drug-drug interactions found"
                description={result.empty_interaction_notice || result.reason_text || "No interaction data loaded for this drug; absence is not evidence of safety."}
              />
            </Card>
          )}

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
              {(Array.isArray(result.db_interactions) && result.db_interactions.length > 0) ||
              (Array.isArray(result.curated_sources) && result.curated_sources.length > 0) ? (
                <Card className="pgx-curated-db-box" data-testid="curated-db-findings" style={{ marginBottom: 16 }}>
                  <h3 className="section-title" style={{ marginBottom: 8 }}>Curated Database Findings</h3>
                  {Array.isArray(result.db_interactions) && result.db_interactions.length > 0 && (
                    <ul style={{ margin: "0 0 8px 18px", padding: 0 }}>
                      {result.db_interactions.map((row, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>
                          <strong>{row.drug_a} + {row.drug_b}</strong>
                          {row.severity ? ` (${row.severity})` : ""}
                          {row.clinical_summary || row.mechanism ? `: ${row.clinical_summary || row.mechanism}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  {Array.isArray(result.curated_sources) && result.curated_sources.length > 0 && (
                    <div style={{ fontSize: "0.82rem", color: "#475569" }}>
                      <strong>Sources:</strong> {result.curated_sources.join(", ")}
                    </div>
                  )}
                </Card>
              ) : null}
              {result.insight && (
                <Card className="insight-card pgx-insight-box" data-testid="ai-unvalidated-narrative-card">
                  <div
                    role="note"
                    data-testid="ai-generated-notice"
                    style={{
                      marginBottom: 10,
                      padding: "8px 12px",
                      borderRadius: 6,
                      backgroundColor: "#fffbeb",
                      border: "1px solid #f59e0b",
                      color: "#92400e",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                    }}
                  >
                    {result.ai_notice || "AI-generated - not clinically validated"}
                  </div>
                  <h3 className="section-title" style={{ marginBottom: 12 }}>AI Clinical Research Synthesis (Unvalidated)</h3>
                  <div dangerouslySetInnerHTML={{ __html: sanitizeNarrativeHtml(result.insight) }} />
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
