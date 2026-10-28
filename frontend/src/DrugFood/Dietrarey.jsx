
import React, { useState, useEffect } from "react";
import "./Dietrarey.css";
import BASE_URL from "../api";

function DietarySuggestions() {

  const [medications, setMedications] = useState([]);
  const [input, setInput] = useState("");

  
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);

  
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");

  
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showPGX, setShowPGX] = useState(false);

  // 🔍 AUTOCOMPLETE API CALL
  useEffect(() => {

    if (input.length < 2) {
      return;
    }

    const fetchSuggestions = async () => {

      try {

        const res = await fetch(
          `${BASE_URL}/api/autocomplete?q=${input}`
        );

        const data = await res.json();

        const formatted = Array.isArray(data)
          ? data.map((item) => item.term || item)
          : [];

        setSuggestions(formatted);

      } catch (err) {

        console.error("Autocomplete error:", err);
      }
    };

    const delay = setTimeout(fetchSuggestions, 300);

    return () => clearTimeout(delay);

  }, [input]);

  const visibleSuggestions = input.length < 2 ? [] : suggestions;

  // ➕ ADD MEDICATION
  const addMedication = () => {

    if (!input.trim()) return;

    setMedications([...medications, input.trim()]);

    setInput("");

    setSuggestions([]);
  };

  const removeMedication = (index) => {

    setMedications(
      medications.filter((_, i) => i !== index)
    );
  };

  
  const getSuggestions = async () => {

    setFormError("");

    if (medications.length === 0) {
      setFormError("Add at least one medication before getting dietary suggestions.");
      return;
    }

    setLoading(true);

    setResult(null);


    setShowSuggestions(false);
    setShowPGX(false);

    try {

      const res = await fetch(
        `${BASE_URL}/api/analyze-food`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            food: [],
            drugs: medications,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to get dietary suggestions. Please try again.";
        setResult({ error: message });
        setLoading(false);
        return;
      }

      setResult(data);

      setShowSuggestions(true);

    } catch (err) {

      console.error("Error:", err);

      setResult({ error: "Unable to reach the server. Check your connection and try again." });
    }

    setLoading(false);
  };

  return (

    <div className="diet-container">

      <h2 className="diet-title">
        Dietary Suggestions
      </h2>

      <div className="diet-card">

        {/* INPUT */}
        <label>Medications</label>

        <div className="input-box">

          <input
            type="text"
            placeholder="Enter drug name..."
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setShowDropdown(true);
            }}
          />

          <button
            className="add-small"
            onClick={addMedication}
          >
            +
          </button>

        </div>

        {/* DROPDOWN */}
        {showDropdown && visibleSuggestions.length > 0 && (

          <div className="dropdown">

            {visibleSuggestions.map((item, i) => (

              <div
                key={i}
                className="dropdown-item"
                onClick={() => {
                  setInput(item);
                  setSuggestions([]);
                  setShowDropdown(false);
                }}
              >
                {item}
              </div>

            ))}

          </div>
        )}

        {/* LIST */}
        <div className="list">

          {medications.map((med, index) => (

            <div key={index} className="list-item">

              {med}

              <span
                onClick={() => removeMedication(index)}
              >
                ✕
              </span>

            </div>

          ))}

        </div>

   
        <button
          className="analyze-btn"
          onClick={getSuggestions}
        >
          {loading
            ? "Loading..."
            : "Get Suggestions"}
        </button>

       
        {loading && (
          <p style={{ marginTop: "15px" }}>
            Loading...
          </p>
        )}

        {formError && (
          <p style={{ color: "#b91c1c", fontWeight: 500, marginTop: "15px" }}>
            {formError}
          </p>
        )}

        {result?.error && (
          <p style={{ color: "#b91c1c", fontWeight: 500, marginTop: "15px" }}>
            {result.error}
          </p>
        )}

      
        {result && !result.error && (

          <div className="top-result-buttons">

           
            <button
              className={`toggle-btn ${
                showSuggestions
                  ? "active-btn"
                  : ""
              }`}
              onClick={() => {

                setShowSuggestions(true);

                setShowPGX(false);
              }}
            >
              Suggestions
            </button>

            {/* PGX BUTTON */}
            <button
              className={`toggle-btn ${
                showPGX
                  ? "active-btn"
                  : ""
              }`}
              onClick={() => {

                setShowPGX(true);

                setShowSuggestions(false);
              }}
            >
              Pharmacogenomics
            </button>

          </div>
        )}

      </div>

      {/* ===================== */}
      {/* SUGGESTIONS */}
      {/* ===================== */}
      {showSuggestions && result && (

        <div className="info-section">

          {/* AI */}
          <div className="info-card">

            <h3> Clinical Recommendation</h3>

            <div
              dangerouslySetInnerHTML={{
                __html: result.insight,
              }}
            />

          </div>

          {/* DRUG INFO */}
          <div className="info-card">

            <h3> Drug Information</h3>

            {result.drug_details?.length === 0 ? (

              <p>No data</p>

            ) : (

              result.drug_details.map((drug, i) => (

                <p key={i}>

                  <strong>
                    {drug.product_name || drug.name}
                  </strong>

                  {" - "}

                  {drug.primary_use || drug.uses}

                </p>

              ))
            )}

          </div>

        </div>
      )}

      {/* ===================== */}
      {/* PGX */}
      {/* ===================== */}
      {showPGX && result && (

        <div className="pgx-container">

          <div className="pgx-details">

            {result.pgx?.length === 0 ? (

              <div className="empty-text">

                No pharmacogenomic annotations were found
                for the selected medication.

              </div>

            ) : (

              result.pgx.map((item, i) => (

                <div
                  key={i}
                  className="pgx-info-card"
                >

                  <div className="pgx-header">

                    <div className="pgx-tags">

                      <span className="gene-badge">
                        {item.gene_symbols || "N/A"}
                      </span>

                      <span className="drug-badge">
                        {item.matched_drug || "N/A"}
                      </span>

                    </div>

                    <span className="pgx-year">

                      {item.year ||
                        item.publication_year ||
                        "N/A"}

                    </span>

                  </div>

                  <p className="pgx-variant">

                    {item.variation_name ||
                      "No variant"}

                  </p>

                  <p className="pgx-description">

                    {item.publication_text ||
                      "No detailed annotation available"}

                  </p>

                  <div className="pgx-footer">

                    {item.pmid ? (

                      <a
                        href={`https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View Publication
                      </a>

                    ) : (

                      "No PMID"
                    )}

                  </div>

                </div>

              ))
            )}

          </div>

        </div>
      )}

    </div>
  );
}

export default DietarySuggestions;
