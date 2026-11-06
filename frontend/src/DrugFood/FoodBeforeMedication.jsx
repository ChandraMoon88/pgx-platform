
import BASE_URL from "../api";































































































































































































































































































































































































































































































































































































































































































































































































































import React, { useState } from "react";
import "./FoodBeforeMedication.css";

function FoodBeforeMedication() {

  const [foods, setFoods] = useState([""]);
  const [drugs, setDrugs] = useState([""]);

  const [foodSuggestions, setFoodSuggestions] = useState({});
  const [drugSuggestions, setDrugSuggestions] = useState({});

  const [result, setResult] = useState("");
  const [resultError, setResultError] = useState("");
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  const [pgxData, setPgxData] = useState([]);

  const [showPGX, setShowPGX] = useState(false);
  const [showInteractions, setShowInteractions] = useState(false);


  const DUMMY_FOODS = [
    "Apple",
    "Banana",
    "Orange",
    "Milk",
    "Eggs",
    "Chicken",
    "Rice",
    "Bread",
    "Cheese",
    "Yogurt",
    "Spinach",
    "Broccoli",
    "Carrot",
    "Potato",
    "Tomato",
    "Fish",
    "Almonds",
    "Peanuts",
    "Oats",
    "Grapes",
  ];

  const formatResult = (text) => {

    if (!text) return "";

    const cleaned = text
      .replace(/<\/?[^>]+(>|$)/g, "")
      .replace(/\r/g, "")
      .trim();

    const lines = cleaned
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      return `
        <div class="summary-card">
          No meaningful data found.
        </div>
      `;
    }

    let summary = "";

    const sections = {
      interactions: [],
      schedule: [],
      avoid: [],
      supplements: [],
    };

    let currentSection = null;

    lines.forEach((line, index) => {

      const lower = line.toLowerCase();

      if (lower.includes("major food-drug interactions")) {
        currentSection = "interactions";
      }

      else if (lower.includes("eating schedule recommendations")) {
        currentSection = "schedule";
      }

      else if (lower.includes("foods to avoid")) {
        currentSection = "avoid";
      }

      else if (
        lower.includes("nutrient supplementation advice") ||
        lower.includes("supplement advice")
      ) {
        currentSection = "supplements";
      }

      else if (index === 0) {
        summary = line;
      }

      else if (currentSection) {
        sections[currentSection].push(
          line.replace(/^\d+\.\s*/, "")
        );
      }
    });

    const buildSection = (title, items) => {

      if (!items || items.length === 0) return "";

      return `
        <div class="section-card">
          <h3>${title}</h3>

          <ul>
            ${items.map((i) => `<li>${i}</li>`).join("")}
          </ul>
        </div>
      `;
    };

    return `
      <div class="result-container">

        ${
          summary
            ? `<div class="summary-card">${summary}</div>`
            : ""
        }

        ${buildSection(
          "Major Food-Drug Interactions",
          sections.interactions
        )}

        ${buildSection(
          "Eating Schedule Recommendations",
          sections.schedule
        )}

        ${buildSection(
          "Foods to Avoid",
          sections.avoid
        )}

        ${buildSection(
          "Nutrient Supplementation Advice",
          sections.supplements
        )}

      </div>
    `;
  };

  const addFood = () => {

    const lastFood = foods[foods.length - 1].trim();

    if (lastFood === "") return;

    setFoods([...foods]);
  };

  const addDrug = () => {

    const lastDrug = drugs[drugs.length - 1].trim();

    if (lastDrug === "") return;

    setDrugs([...drugs]);
  };

  const removeFood = (index) => {
    setFoods(foods.filter((_, i) => i !== index));
  };

  const removeDrug = (index) => {
    setDrugs(drugs.filter((_, i) => i !== index));
  };

  const fetchFoodSuggestions = (value, index) => {

    if (!value.trim()) {

      setFoodSuggestions((prev) => ({
        ...prev,
        [index]: [],
      }));

      return;
    }

    const filtered = DUMMY_FOODS.filter((item) =>
      item.toLowerCase().includes(value.toLowerCase())
    );

    setFoodSuggestions((prev) => ({
      ...prev,
      [index]: filtered,
    }));
  };

  const fetchDrugSuggestions = async (value, index) => {

    if (value.length < 2) {

      setDrugSuggestions((prev) => ({
        ...prev,
        [index]: [],
      }));

      return;
    }

    try {

      const res = await fetch(
        `${BASE_URL}/api/autocomplete?q=${value}`
      );

      const data = await res.json();

      setDrugSuggestions((prev) => ({
        ...prev,
        [index]: data || [],
      }));

    } catch (err) {
      console.error(err);
    }
  };

  const handleFoodChange = (index, value) => {

    const updated = [...foods];

    updated[index] = value;

    setFoods(updated);

    fetchFoodSuggestions(value, index);
  };

  const handleDrugChange = (index, value) => {

    const updated = [...drugs];

    updated[index] = value;

    setDrugs(updated);

    fetchDrugSuggestions(value, index);
  };

  const selectFood = (value, index) => {

    const updated = [...foods];

    updated[index] = value;

    setFoods(updated);

    setFoodSuggestions((prev) => ({
      ...prev,
      [index]: [],
    }));
  };

  const selectDrug = (value, index) => {

    const updated = [...drugs];

    updated[index] = value;

    setDrugs(updated);

    setDrugSuggestions((prev) => ({
      ...prev,
      [index]: [],
    }));
  };

  const analyzeInteractions = async () => {

    setFormError("");
    setResultError("");

    const cleanFoods = foods.filter((f) => f.trim() !== "");
    const cleanDrugs = drugs.filter((d) => d.trim() !== "");

    if (cleanDrugs.length === 0) {
      setFormError("Add at least one medication before checking food interactions.");
      return;
    }

    setLoading(true);

    setResult("");

    setPgxData([]);

    setShowPGX(false);

    setShowInteractions(false);

    try {

      const res = await fetch(
        `${BASE_URL}/api/analyze-food`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            food: cleanFoods,
            drugs: cleanDrugs,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to analyze food interactions. Please try again.";
        setResultError(message);
        setLoading(false);
        return;
      }

      setResult(
        data.insight || "No interaction data found."
      );

      setPgxData(data.pgx || []);

    } catch (err) {

      console.error(err);

      setResultError("Unable to reach the server. Check your connection and try again.");

      setPgxData([]);
    }

    setLoading(false);
  };

  return (

    <div className="fbm-container">

      <h2 className="fbm-title">
        Food Before Medication
      </h2>

      <div className="fbm-card">

        <div className="fbm-section">

          <h3>Food Items</h3>

          {foods.map((food, index) => (

            <div
              key={index}
              className="row autocomplete-wrapper"
            >

              <input
                type="text"
                value={food}
                placeholder="Enter food item..."
                onChange={(e) =>
                  handleFoodChange(index, e.target.value)
                }
              />

              {foods.length > 1 && (
                <button
                  className="remove-btn"
                  onClick={() => removeFood(index)}
                >
                  ✕
                </button>
              )}

              {index === foods.length - 1 && (
                <button
                  className="add-btn-side"
                  onClick={addFood}
                >
                  +
                </button>
              )}

              {foodSuggestions[index]?.length > 0 && (
                <ul className="dropdown">

                  {foodSuggestions[index].map(
                    (item, i) => (

                      <li
                        key={i}
                        onClick={() =>
                          selectFood(item, index)
                        }
                      >
                        {item}
                      </li>

                    )
                  )}

                </ul>
              )}

            </div>
          ))}

        </div>

        <div className="fbm-section">

          <h3>Drug Names</h3>

          {drugs.map((drug, index) => (

            <div
              key={index}
              className="row autocomplete-wrapper"
            >

              <input
                type="text"
                value={drug}
                placeholder="Enter drug name..."
                onChange={(e) =>
                  handleDrugChange(index, e.target.value)
                }
              />

              {drugs.length > 1 && (
                <button
                  className="remove-btn"
                  onClick={() => removeDrug(index)}
                >
                  ✕
                </button>
              )}

              {index === drugs.length - 1 && (
                <button
                  className="add-btn-side"
                  onClick={addDrug}
                >
                  +
                </button>
              )}

              {drugSuggestions[index]?.length > 0 && (
                <ul className="dropdown">

                  {drugSuggestions[index].map(
                    (item, i) => (

                      <li
                        key={i}
                        onClick={() =>
                          selectDrug(item, index)
                        }
                      >
                        {item}
                      </li>

                    )
                  )}

                </ul>
              )}

            </div>
          ))}

        </div>

        <button
          className="analyze-btn"
          onClick={analyzeInteractions}
        >
          {loading
            ? "Analyzing..."
            : "Analyze Interactions"}
        </button>

        {formError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{formError}</p>
        )}

        {resultError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{resultError}</p>
        )}

        {result && !resultError && (

          <div className="top-result-buttons">

            <button
              className={`toggle-btn ${
                showInteractions
                  ? "active-btn"
                  : ""
              }`}
              onClick={() => {

                setShowInteractions(
                  !showInteractions
                );

                setShowPGX(false);
              }}
            >
              Interactions
            </button>

            {pgxData.length > 0 && (
              <button
                className={`toggle-btn ${
                  showPGX
                    ? "active-btn"
                    : ""
                }`}
                onClick={() => {

                  setShowPGX(!showPGX);

                  setShowInteractions(false);
                }}
              >
                Pharmacogenomics
              </button>
            )}

          </div>
        )}

        {showInteractions && result && (

          <div className="result-section">

            <div
              dangerouslySetInnerHTML={{
                __html: formatResult(result),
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

                  <div className="pgx-footer">

                    {pgx?.pmid ? (
                      <a
                        href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`}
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
              ))}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}

export default FoodBeforeMedication;
