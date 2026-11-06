import BASE_URL from "../api";



























































































































































































import React, { useState } from "react";
import "./Symptoms.css";

function Symptoms() {
  const [symptoms, setSymptoms] = useState([""]);
  const [suggestions, setSuggestions] = useState({});
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);

  const [pgxData, setPgxData] = useState([]);
  const [showPGX, setShowPGX] = useState(false);

  const [showMedicine, setShowMedicine] = useState(false);


  const DUMMY_SYMPTOMS = [
    "Fever",
    "Headache",
    "Nausea",
    "Vomiting",
    "Fatigue",
    "Cough",
    "Cold",
    "Sore throat",
    "Dizziness",
    "Chest pain",
    "Shortness of breath",
    "Diarrhea",
    "Constipation",
    "Muscle pain",
    "Joint pain",
  ];

  const formatResult = (htmlText) => {
    if (!htmlText) return "";

    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = htmlText;

    const text = tempDiv.innerText;

    const sections = {
      "Likely Medication Categories": [],
      "Symptomatic Relief": [],
      "Safety Precautions": [],
      "When to See a Doctor": [],
    };

    let current = null;

    text.split("\n").forEach((line) => {
      const l = line.toLowerCase().trim();

      if (l.includes("likely medication")) {
        current = "Likely Medication Categories";
      } else if (l.includes("symptomatic")) {
        current = "Symptomatic Relief";
      } else if (l.includes("precaution") || l.includes("safety")) {
        current = "Safety Precautions";
      } else if (l.includes("doctor")) {
        current = "When to See a Doctor";
      } else if (current && line.trim()) {
        sections[current].push(line.trim());
      }
    });

    const build = (title, items, type) => `
      <div class="section-card ${type}">
        <h3>${title}</h3>

        ${
          items.length > 0
            ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`
            : `<p>No data available</p>`
        }
      </div>
    `;

    return `
      <div class="result-container">

        ${build(
          "Likely Medication Categories",
          sections["Likely Medication Categories"],
          "green"
        )}

        ${build(
          "Symptomatic Relief",
          sections["Symptomatic Relief"],
          "blue"
        )}

        ${build(
          "Safety Precautions",
          sections["Safety Precautions"],
          "yellow"
        )}

        ${build(
          "When to See a Doctor",
          sections["When to See a Doctor"],
          "red"
        )}

      </div>
    `;
  };

  const addSymptom = () => {
    setSymptoms([...symptoms, ""]);
  };

  const removeSymptom = (index) => {
    setSymptoms(symptoms.filter((_, i) => i !== index));
  };

  const fetchSuggestions = (value, index) => {
    if (!value) {
      setSuggestions((prev) => ({
        ...prev,
        [index]: [],
      }));

      return;
    }

    const filtered = DUMMY_SYMPTOMS.filter((item) =>
      item.toLowerCase().includes(value.toLowerCase())
    );

    setSuggestions((prev) => ({
      ...prev,
      [index]: filtered,
    }));
  };

  const handleChange = (index, value) => {
    const updated = [...symptoms];

    updated[index] = value;

    setSymptoms(updated);

    fetchSuggestions(value, index);
  };

  const selectSymptom = (value, index) => {
    const updated = [...symptoms];

    updated[index] = value;

    setSymptoms(updated);

    setSuggestions((prev) => ({
      ...prev,
      [index]: [],
    }));
  };

  const analyzeSymptoms = async () => {
    const filtered = symptoms.filter(
      (s) => s.trim() !== ""
    );

    if (filtered.length === 0) {
      setResult("<p>Please enter at least one symptom.</p>");
      return;
    }

    setLoading(true);

    setResult("");

    setPgxData([]);

    setShowMedicine(false);

    setShowPGX(false);

    try {
      const res = await fetch(
        `${BASE_URL}/api/search-symptoms`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            symptoms: filtered,
          }),
        }
      );

      const data = await res.json();

      setResult(formatResult(data.insight || ""));

      setPgxData(data.pgx || []);
    } catch (err) {
      console.error(err);

      setResult("<p>Error fetching data.</p>");
    }

    setLoading(false);
  };

  return (
    <div className="sym-container">

      <h2 className="sym-title">
        Search by Symptoms
      </h2>

      <div className="sym-card">

        <div className="sym-section">

          <h3>Clinical Symptoms</h3>

          {symptoms.map((symptom, index) => (

            <div
              key={index}
              className="row autocomplete-wrapper"
            >

              <div className="input-add-wrapper">

                <input
                  type="text"
                  placeholder="Enter symptom..."
                  value={symptom}
                  onChange={(e) =>
                    handleChange(index, e.target.value)
                  }
                />

                {index === symptoms.length - 1 && (
                  <button
                    className="add-btn"
                    onClick={addSymptom}
                  >
                    +
                  </button>
                )}

              </div>

              {symptoms.length > 1 && (
                <button
                  className="remove-btn"
                  onClick={() =>
                    removeSymptom(index)
                  }
                >
                  Remove
                </button>
              )}

              {suggestions[index]?.length > 0 && (
                <ul className="dropdown">

                  {suggestions[index].map((item, i) => (
                    <li
                      key={i}
                      onClick={() =>
                        selectSymptom(item, index)
                      }
                    >
                      {item}
                    </li>
                  ))}

                </ul>
              )}

            </div>
          ))}

        </div>

        <button
          className="analyze-btn"
          onClick={analyzeSymptoms}
        >
          {loading
            ? "Analyzing..."
            : "Find Medications"}
        </button>

        {result && (
          <div className="top-result-buttons">

            <button
              className={`toggle-btn ${
                showMedicine ? "active-btn" : ""
              }`}
              onClick={() => {
                setShowMedicine(!showMedicine);

                setShowPGX(false);
              }}
            >
              Medicine
            </button>

            {pgxData.length > 0 && (
              <button
                className={`toggle-btn ${
                  showPGX ? "active-btn" : ""
                }`}
                onClick={() => {
                  setShowPGX(!showPGX);

                  setShowMedicine(false);
                }}
              >
                Pharmacogenomics
              </button>
            )}

          </div>
        )}

        {showMedicine && result && (
          <div className="result-section">

            <div
              dangerouslySetInnerHTML={{
                __html: result,
              }}
            />

          </div>
        )}

        {showPGX && pgxData.length > 0 && (

          <div className="pgx-container">

            <div className="pgx-details">

              {pgxData.map((pgx, index) => (

                <div
                  key={index}
                  className="pgx-info-card"
                >

                  <div className="pgx-header">

                    <div className="pgx-tags">

                      <span className="gene-badge">
                        {pgx?.gene_symbols || "N/A"}
                      </span>

                      <span className="drug-badge">
                        {pgx?.matched_drug || "N/A"}
                      </span>

                    </div>

                    <span className="pgx-year">
                      {pgx?.year ||
                        pgx?.publication_year ||
                        "N/A"}
                    </span>

                  </div>

                  <p className="pgx-variant">
                    {pgx?.variation_name ||
                      "No variant"}
                  </p>

                  <p className="pgx-description">
                    {pgx?.publication_text ||
                      "No detailed annotation available"}
                  </p>

                </div>
              ))}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}

export default Symptoms;
