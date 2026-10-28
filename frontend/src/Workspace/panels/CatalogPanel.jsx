import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import BASE_URL from "../../api";
import { useMedications } from "../../context/MedicationContext";
import { useToast } from "../../context/ToastContext";
import { Button, Card, EmptyState, ErrorNote, Spinner } from "../../components/ui/Primitives";
import "./CatalogPanel.css";

const PAGE_SIZE = 24;

export default function CatalogPanel() {
  const { add } = useMedications();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get("search") || "";

  const [query, setQuery] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState(""); // "", "DRUG", "OTC"
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    setPage(1);
  }, [query, typeFilter]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fetchProducts, 300);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, typeFilter, page]);

  const fetchProducts = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        product_type: typeFilter,
        page: String(page),
        page_size: String(PAGE_SIZE),
      });
      const res = await fetch(`${BASE_URL}/api/products/meta?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || "Unable to load the catalog. Please try again.");
        return;
      }
      if (page === 1) setItems(data.items);
      else setItems((prev) => [...prev, ...data.items]);
      setTotal(data.total || 0);
    } catch (err) {
      console.error(err);
      setError("Unable to reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const quickAdd = (product) => {
    const result = add("current", product.name);
    if (result.ok) {
      toast.success(`Added "${product.name}" to your chart.`);
    } else if (result.reason === "duplicate" || result.reason === "duplicate_other_list") {
      toast.info(`"${product.name}" is already on your chart.`);
    } else {
      toast.error("Couldn't add that medication.");
    }
  };

  const hasMore = items.length < total;

  return (
    <div className="catalog-panel">
      <header className="panel-header">
        <h2>Drug catalog</h2>
        <p>Search 644,000+ products by name, brand, or composition.</p>
      </header>

      <div className="catalog-controls">
        <input
          type="text"
          className="catalog-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, brand, or composition…"
        />
      </div>

      <ErrorNote>{error}</ErrorNote>

      {!loading && items.length === 0 && !error && (
        <EmptyState
          icon="⌕"
          title={query ? "No products matched that search" : "Start typing to search the catalog"}
          description={query ? "Try a shorter or differently spelled term." : "Search by product name, brand, or active ingredient."}
        />
      )}

      <div className="catalog-grid">
        {items.map((p) => (
          <Card key={p.uid || p.id} className="catalog-card">
            <div className="catalog-card-media">
              {p.image_url ? (
                <img src={p.image_url} alt={p.name} onError={(e) => { e.target.style.display = "none"; }} />
              ) : (
                <span className="catalog-card-placeholder">Rx</span>
              )}
            </div>
            <div className="catalog-card-body">
              <div className="catalog-card-head">
                <h4>{p.name}</h4>
                <span className={`type-pill type-${(p.tag || p.product_type || "drug").toLowerCase()}`}>
                  {(p.tag || p.product_type || "").toUpperCase()}
                </span>
              </div>
              {p.brand && <p className="catalog-card-brand">{p.brand}</p>}
              {p.mrp && <p className="catalog-card-mrp mono">₹{p.mrp}</p>}

              {expanded === (p.uid || p.id) && (
                <div className="catalog-card-expanded">
                  {p.generic_name && <p><strong>Composition:</strong> {p.generic_name}</p>}
                  {p.uses && <p><strong>Uses:</strong> {p.uses}</p>}
                  {p.side_effects && <p><strong>Side effects:</strong> {p.side_effects}</p>}
                </div>
              )}

              <div className="catalog-card-actions">
                <button
                  className="catalog-card-link"
                  onClick={() => setExpanded(expanded === (p.uid || p.id) ? null : (p.uid || p.id))}
                >
                  {expanded === (p.uid || p.id) ? "Show less" : "Details"}
                </button>
                <Button variant="secondary" size="sm" onClick={() => quickAdd(p)}>
                  + Add to chart
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {loading && (
        <div className="catalog-loading">
          <Spinner /> <span>Loading…</span>
        </div>
      )}

      {!loading && hasMore && (
        <div className="catalog-loadmore">
          <Button variant="secondary" onClick={() => setPage((p) => p + 1)}>
            Load more ({items.length} of {total})
          </Button>
        </div>
      )}
    </div>
  );
}
