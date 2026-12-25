import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Search, ArrowRight, Dna, FileText, LayoutDashboard, Sliders, X } from "lucide-react";
import { apiFetch } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { t } from "../../i18n";

const QUICK_ROUTES = [
  { path: "/pgx-report", label: "Gene-to-Drug Profile Analyzer", group: "Navigation", icon: Dna, moduleKey: "gene_to_drug" },
  { path: "/drug-to-gene-report", label: "Drug-to-Gene CDS Report", group: "Navigation", icon: FileText, moduleKey: "drug_to_gene" },
  { path: "/pgx-monographs", label: "PGx Monographs Explorer", group: "Navigation", icon: Dna, moduleKey: "drug_to_gene" },
  { path: "/dashboard", label: "Patient Dashboard", group: "Navigation", icon: LayoutDashboard, moduleKey: "dashboard" },
  { path: "/admin/kba", label: "Knowledge Base Administration", group: "Admin", icon: Sliders, adminOnly: true },
  { path: "/admin", label: "Admin Overview", group: "Admin", icon: LayoutDashboard, adminOnly: true },
];

export default function CommandPalette({ isOpen, onClose }) {
  const navigate = useNavigate();
  const { token, isAdmin, hasAccess } = useAuth();
  const [query, setQuery] = useState("");
  const [liveResults, setLiveResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    const q = query.trim();
    if (!isOpen || q.length < 2) {
      setLiveResults([]);
      return undefined;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch(
          `/api/pgx/monographs?q=${encodeURIComponent(q)}&limit=6`,
          { signal: ctrl.signal },
          token
        );
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.items || data.monographs || [];
          setLiveResults(list.slice(0, 6));
        }
      } catch {
        // ignore abort or offline errors
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, isOpen, token]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return QUICK_ROUTES.filter((r) => {
      if (r.adminOnly && !isAdmin) return false;
      if (r.moduleKey && !isAdmin && !hasAccess(r.moduleKey)) return false;
      return !q || r.label.toLowerCase().includes(q) || r.group.toLowerCase().includes(q);
    });
  }, [query, isAdmin, hasAccess]);

  const go = (path) => {
    onClose?.();
    setQuery("");
    navigate(path);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={t("app.searchPlaceholder")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1300,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: "min(12vh, 88px) 12px 16px",
            background: "rgba(15, 23, 42, 0.38)",
            backdropFilter: "blur(10px)",
            WebkitBackdropFilter: "blur(10px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "560px",
              background: "var(--apple-surface)",
              border: "1px solid var(--apple-hairline-strong)",
              borderRadius: "var(--radius-xl)",
              boxShadow: "var(--apple-shadow-lg)",
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "12px 16px", borderBottom: "1px solid var(--apple-hairline)" }}>
              <Search size={18} strokeWidth={1.6} color="var(--text-tertiary)" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("app.searchPlaceholder")}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: "none",
                  background: "transparent",
                  outline: "none",
                  fontSize: "0.95rem",
                  color: "var(--text-primary)",
                }}
              />
              <button
                type="button"
                className="touch-target"
                onClick={onClose}
                aria-label={t("common.close")}
                style={{ border: "none", background: "transparent", cursor: "pointer", color: "var(--text-tertiary)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
              >
                <X size={18} strokeWidth={1.6} />
              </button>
            </div>

            <div style={{ maxHeight: "60vh", overflowY: "auto", padding: "8px" }}>
              {searching && (
                <div style={{ padding: "8px 12px", fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
                  Searching live database…
                </div>
              )}

              {liveResults.length > 0 && (
                <div style={{ marginBottom: "8px" }}>
                  <div style={{ padding: "6px 12px", fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-tertiary)" }}>
                    Live Database Results
                  </div>
                  {liveResults.map((item, idx) => {
                    const name = item?.drug_name || item?.canonical_name || item?.name || "";
                    const gene = item?.gene_symbol || (Array.isArray(item?.genes) ? item.genes.join(", ") : "");
                    return (
                      <button
                        key={item?.id || name || idx}
                        type="button"
                        onClick={() => go(`/pgx-monographs?q=${encodeURIComponent(name)}`)}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "10px 12px",
                          minHeight: "44px",
                          borderRadius: "10px",
                          border: "none",
                          background: "transparent",
                          color: "var(--text-primary)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{name}</div>
                          {gene && <div className="tabular-nums" style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>{gene}</div>}
                        </div>
                        <ArrowRight size={15} strokeWidth={1.6} color="var(--text-tertiary)" />
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredRoutes.length > 0 && (
                <div>
                  <div style={{ padding: "6px 12px", fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-tertiary)" }}>
                    Quick Jump
                  </div>
                  {filteredRoutes.map((route) => {
                    const Icon = route.icon;
                    return (
                      <button
                        key={route.path}
                        type="button"
                        onClick={() => go(route.path)}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "10px 12px",
                          minHeight: "44px",
                          borderRadius: "10px",
                          border: "none",
                          background: "transparent",
                          color: "var(--text-primary)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", fontSize: "0.88rem", fontWeight: 500 }}>
                          <Icon size={16} strokeWidth={1.6} color="var(--editorial-accent)" />
                          <span>{route.label}</span>
                        </span>
                        <ArrowRight size={15} strokeWidth={1.6} color="var(--text-tertiary)" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
