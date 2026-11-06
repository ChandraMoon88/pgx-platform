














































































































import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import "./DrugInfo.css";

import API_BASE from "../api";

function DrugInfo() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [results, setResults] = useState([]);
  const [categories, setCategories] = useState({});
  const [openIndex, setOpenIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedAlpha, setSelectedAlpha] = useState("");

  const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

  useEffect(() => {
    if (search.length < 2) {
      return;
    }

    const delay = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
        );
        const data = await res.json();
        setResults(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error(err);
        setResults([]);
      }
      setLoading(false);
    }, 300);

    return () => clearTimeout(delay);
  }, [search]);

  const visibleResults = search.length < 2 ? [] : results;

  const fetchProducts = async (query = "", alpha = "", category = "") => {
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/products?q=${query}&alpha=${alpha}&category=${category}`
      );
      const data = await res.json();

      navigate("/results", {
        state: {
          products: Array.isArray(data) ? data : [],
          query,
          alpha,
          category,
        },
      });

    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/categories`);
        const data = await res.json();
        setCategories(data || {});
      } catch (err) {
        console.error("Category error:", err);
        setCategories({});
      }
    };

    fetchCategories();
  }, []);

  const handleSelect = (term) => {
    setSearch(term);
    setResults([]);
    setShowDropdown(false);
    fetchProducts(term);
  };

  const handleAlphaClick = (letter) => {
    setSelectedAlpha(letter);
    fetchProducts("", letter, "");
  };

  useEffect(() => {
    const handleClick = () => setShowDropdown(false);
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  return (
    <div className="drug-page">

      <h2 className="heading">Search Drug Information</h2>

      <div className="search-wrapper" onClick={(e) => e.stopPropagation()}>
        <input
          type="text"
          placeholder="Search Drugs..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShowDropdown(true);
          }}
          onFocus={() => setShowDropdown(true)}
        />

        {showDropdown && search.length >= 2 && (
          <div className="results-box">
            {loading ? (
              <p>Loading...</p>
            ) : visibleResults.length === 0 ? (
              <p>No results</p>
            ) : (
              visibleResults.map((item, i) => (
                <div
                  key={i}
                  className="result-item"
                  onClick={() => handleSelect(item.term)}
                >
                  <strong>{item.term}</strong>
                  <span> ({item.type})</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="az-section">
        <h3>Browse Drugs (A to Z)</h3>
      
        <div className="az-grid">
          {alphabets.map((l) => (
            <span
              key={l}
              className={`az-letter ${selectedAlpha === l ? "active" : ""}`}
              onClick={() => handleAlphaClick(l)}
            >
              {l}
            </span>
          ))}
        </div>
      </div>

      <div className="cims-section">
        <h3>CIMS Categories</h3>

        <div className="cims-grid">
          {Object.keys(categories).length === 0 ? (
            <p>No categories found</p>
          ) : (
            Object.entries(categories).map(([key, value], index) => (
              <div key={key} className="cims-item">

                <div
                  className="cims-header"
                  onClick={() =>
                    setOpenIndex(openIndex === index ? null : index)
                  }
                >
                  <span>
  {index + 1}.{" "}
  {value.name.includes(".")
    ? value.name.split(".").slice(1).join(".").trim()
    : value.name.replace(/^\d+\s*/, "").trim()}
</span>
                  <span>{openIndex === index ? "−" : "+"}</span>
                </div>

                {openIndex === index && (
                  <div className="cims-sublist">
                    {value.subs?.length > 0 ? (
                      value.subs.map((sub, i) => (
                        <div
                          key={i}
                          className="cims-subitem"
                          onClick={() => fetchProducts("", "", sub)}
                        >
                          • {sub}
                        </div>
                      ))
                    ) : (
                      <div
                        className="cims-subitem"
                        onClick={() => fetchProducts("", "", value.name)}
                      >
                        • View {value.name}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}

export default DrugInfo;
