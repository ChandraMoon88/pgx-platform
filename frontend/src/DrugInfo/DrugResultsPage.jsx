import React, { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import BASE_URL from "../api";
import { Search as SearchIcon, ArrowLeft, Pill, AlertCircle, RefreshCw } from "lucide-react";
import "./DrugResultsPage.css";

// Component to handle drug product image using ONLY extracted Image_URL from CSV (No Stock Images)
const DrugProductImage = ({ drug }) => {
  const [imgError, setImgError] = useState(false);

  const rawUrl = drug.image_url && typeof drug.image_url === "string" ? drug.image_url.trim() : "";
  const hasValidUrl =
    rawUrl.length > 0 &&
    rawUrl !== "nan" &&
    rawUrl.startsWith("http");

  const initial = (drug.name || drug.brand || "P").charAt(0).toUpperCase();

  if (hasValidUrl && !imgError) {
    return (
      <div className="card-img-wrap">
        <img
          src={rawUrl}
          alt={drug.name || drug.brand}
          className="drug-product-image"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  // Clean Medical Pill Badge Fallback when image is missing or offline (NO stock images)
  return (
    <div className="card-img-wrap medical-pill-badge-wrap" title={drug.name || "Medication"}>
      <div className="medical-pill-badge">
        <Pill size={30} className="pill-icon" />
        <span className="pill-initial">{initial}</span>
      </div>
    </div>
  );
};

export default function DrugResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const searchVal = searchParams.get("search") || searchParams.get("q") || "";
  const alphaVal = searchParams.get("alpha") || "";
  const categoryVal = searchParams.get("category") || "";

  const [query, setQuery] = useState(searchVal);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const searchBoxRef = useRef(null);

  useEffect(() => {
    setQuery(searchVal);
    fetchProducts(searchVal, alphaVal, categoryVal);
  }, [searchVal, alphaVal, categoryVal]);

  // Autocomplete fetch
  useEffect(() => {
    if (query.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Autocomplete fetch error:", err);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  const fetchProducts = async (q, alpha, category) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (alpha) params.set("alpha", alpha);
      if (category) params.set("category", category);
      params.set("page_size", "60");

      const res = await fetch(`${BASE_URL}/api/products?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.detail || "Unable to fetch drug records.");
        setProducts([]);
        return;
      }
      const data = await res.json();
      setProducts(Array.isArray(data) ? data : (data.items || []));
    } catch (err) {
      console.error(err);
      setError("Network connection error. Please check backend API.");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (query.trim()) {
      setSearchParams({ search: query.trim() });
    } else {
      setSearchParams({});
    }
  };

  const handleSuggestionSelect = (term) => {
    setQuery(term);
    setShowSuggestions(false);
    setSearchParams({ search: term });
  };

  const getFilterLabel = () => {
    const parts = [];
    if (searchVal) parts.push(`Search: "${searchVal}"`);
    if (alphaVal) parts.push(`Alphabet: "${alphaVal}"`);
    if (categoryVal) parts.push(`Classification: "${categoryVal}"`);
    return parts.length > 0 ? parts.join(" • ") : "All Catalog Records";
  };

  return (
    <div className="drug-results-page">
      {/* Search Header Banner */}
      <section className="results-hero">
        <div className="results-hero-container">
          <div className="results-nav-bar">
            <button className="back-to-browse-btn" onClick={() => navigate("/find-drugs")}>
              <ArrowLeft size={18} /> Back to Find Drugs
            </button>
          </div>

          <h1 className="results-title">Drug Information Results</h1>

          <form onSubmit={handleSearchSubmit} className="results-search-form" ref={searchBoxRef}>
            <div className="results-search-input-group">
              <SearchIcon className="search-input-icon" size={20} />
              <input
                type="text"
                className="results-search-input"
                placeholder="Search by Drug Name, Brand Name, or Composition..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
              />
            </div>

            <button type="submit" className="results-search-btn">
              SEARCH
            </button>

            {/* Suggestions dropdown */}
            {showSuggestions && query.trim().length >= 2 && (
              <div className="results-suggestions-dropdown">
                {suggestions.length === 0 ? (
                  <div className="no-suggestion">No matching drug names found</div>
                ) : (
                  suggestions.map((item, idx) => (
                    <div
                      key={idx}
                      className="suggestion-item"
                      onClick={() => handleSuggestionSelect(item.term || item.name || item)}
                    >
                      <Pill size={14} color="#059669" />
                      <span className="suggestion-text">{item.term || item.name || item}</span>
                      {item.type && <span className="suggestion-type">({item.type})</span>}
                    </div>
                  ))
                )}
              </div>
            )}
          </form>
        </div>
      </section>

      {/* Main Results Container */}
      <div className="results-body-container">
        <div className="results-meta-bar">
          <div className="filter-summary">
            <span className="summary-label">Showing results for:</span>
            <span className="active-filter-badge">{getFilterLabel()}</span>
            {!loading && <span className="results-count">({products.length} records found)</span>}
          </div>

          <button className="browse-all-link" onClick={() => navigate("/find-drugs")}>
            Browse All Classifications &amp; A-Z
          </button>
        </div>

        {/* Results List: 1 Column Row Layout */}
        <section className="results-list-section">
          {loading ? (
            <div className="results-loading-state">
              <RefreshCw className="spinning-icon" size={28} color="#059669" />
              <p>Fetching drug details...</p>
            </div>
          ) : error ? (
            <div className="results-error-state">
              <AlertCircle size={28} color="#059669" />
              <p>{error}</p>
            </div>
          ) : products.length === 0 ? (
            <div className="results-empty-state">
              <Pill size={40} color="#94a3b8" />
              <h4>No Drug Information Found</h4>
              <p>We couldn't find any medications matching your query.</p>
              <button className="retry-browse-btn" onClick={() => navigate("/find-drugs")}>
                Return to Find Drugs Catalog
              </button>
            </div>
          ) : (
            <div className="drug-rows-container">
              {products.map((drug, idx) => {
                const isOTC = drug.product_type === 'OTC';
                const brand = drug.brand && drug.brand !== 'nan' ? drug.brand : 'Unknown Brand';
                const generic = drug.generic_name && drug.generic_name !== 'nan' ? drug.generic_name : '';
                const mrp = drug.mrp && drug.mrp !== 'nan' ? drug.mrp : 'N/A';
                const uses = drug.uses && drug.uses !== 'nan' ? drug.uses : 'Not specified';
                const extraTitle = isOTC ? 'Directions for Use' : 'Possible Side Effects';
                const extraVal = drug.extra_info && drug.extra_info !== 'nan' ? drug.extra_info : (drug.side_effects && drug.side_effects !== 'nan' ? drug.side_effects : 'Not specified');

                return (
                  <div key={drug.id || drug.uid || idx} className="drug-row-card">
                    <div className="row-card-header">
                      <div className="header-left">
                        {/* Drug Product Image extracted directly from CSV */}
                        <DrugProductImage drug={drug} />

                        <div className="title-block">
                          <div className="name-and-type">
                            <h3 className="row-drug-name">{drug.name || drug.brand || "Unnamed Product"}</h3>
                            {drug.product_type && (
                              <span className={`pill-badge ${isOTC ? 'otc-badge' : 'rx-badge'}`}>
                                {drug.product_type}
                              </span>
                            )}
                          </div>
                          {brand && (
                            <span className="row-brand-tag">Brand / Manufacturer: {brand}</span>
                          )}
                          {drug.category && (
                            <span className="row-category-pill">Class: {drug.category}</span>
                          )}
                        </div>
                      </div>

                      <div className="header-right">
                        <span className="row-mrp-tag">MRP: ₹ {mrp}</span>
                      </div>
                    </div>

                    <div className="row-card-body">
                      {!isOTC && generic && (
                        <div className="detail-item">
                          <span className="detail-label">Generic Composition:</span>
                          <span className="detail-value composition-text">{generic}</span>
                        </div>
                      )}

                      <div className="detail-item">
                        <span className="detail-label">Primary Use:</span>
                        <span className="detail-value">{uses}</span>
                      </div>

                      <div className="detail-item side-effects-box">
                        <span className="detail-label">{extraTitle}:</span>
                        <span className="detail-value">{extraVal}</span>
                      </div>
                    </div>

                    <div className="row-card-footer">
                      <button
                        className="action-link-btn"
                        onClick={() => navigate(`/workspace?search=${encodeURIComponent(drug.name || drug.brand || "")}`)}
                      >
                        Check Interactions &amp; PGx Guidance →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
