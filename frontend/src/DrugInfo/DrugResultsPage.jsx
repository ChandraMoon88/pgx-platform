import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { apiFetch, parseApiError } from "../api";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/Primitives";
import { Search as SearchIcon, ArrowLeft, Pill } from "lucide-react";
import "./DrugResultsPage.css";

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
  const [error, setError] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const searchBoxRef = useRef(null);

  const fetchProducts = useCallback(async (q, alpha, category) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (alpha) params.set("alpha", alpha);
      if (category) params.set("category", category);
      params.set("page_size", "60");

      const res = await apiFetch(`/api/products?${params.toString()}`);
      if (!res.ok) {
        setError(await parseApiError(res, "Unable to fetch drug records."));
        setProducts([]);
        return;
      }
      const data = await res.json();
      setProducts(Array.isArray(data) ? data : (data.items || []));
    } catch (err) {
      setError({ rawMessage: err.message || "Network connection error. Please check backend API.", action: "Retry or check connectivity." });
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setQuery(searchVal);
    fetchProducts(searchVal, alphaVal, categoryVal);
  }, [searchVal, alphaVal, categoryVal, fetchProducts]);

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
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

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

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
                  const next = e.target.value;
                  setQuery(next);
                  if (next.trim().length < 2) setSuggestions([]);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
              />
            </div>

            <button type="submit" className="results-search-btn">
              SEARCH
            </button>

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

        <section className="results-list-section">
          {loading ? (
            <LoadingState label="Fetching drug details..." />
          ) : error ? (
            <ErrorState error={error} onRetry={() => fetchProducts(searchVal, alphaVal, categoryVal)} />
          ) : products.length === 0 ? (
            <EmptyState
              icon={<Pill size={36} color="#94a3b8" />}
              reasonCode="DATA_NOT_LOADED"
              title="No Drug Information Found"
              description="We couldn't find any medications matching your query."
              action={
                <button className="retry-browse-btn" onClick={() => navigate("/find-drugs")}>
                  Return to Find Drugs Catalog
                </button>
              }
            />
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

                      {(drug.canonical_linked === false || drug.canonical_drug_id == null) && (
                        <div
                          role="note"
                          data-testid="no-linked-canonical-drug"
                          style={{
                            marginTop: "8px",
                            padding: "8px 10px",
                            borderRadius: "6px",
                            background: "#FFFBEB",
                            border: "1px solid #F59E0B",
                            color: "#78350F",
                            fontSize: "0.78rem",
                          }}
                        >
                          <span style={{ fontFamily: "monospace", fontWeight: 800, marginRight: "6px" }}>
                            [{drug.reason_code || "NO_LINKED_CANONICAL_DRUG"}]
                          </span>
                          <span>
                            {drug.reason_text || "This product has no verified link to a canonical drug ingredient in the knowledge base; pharmacogenomic and interaction screening cannot be assumed."}
                          </span>
                        </div>
                      )}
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
