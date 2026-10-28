import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const MedicationContext = createContext(null);

const STORAGE_KEY = "pharmasafe:chart:v1";
const MAX_ITEMS = 25; // mirrors the backend's MAX_ITEMS_PER_LIST in schemas.py

function loadInitial() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { chronic: [], current: [] };
    const parsed = JSON.parse(raw);
    return {
      chronic: Array.isArray(parsed.chronic) ? parsed.chronic : [],
      current: Array.isArray(parsed.current) ? parsed.current : [],
    };
  } catch {
    return { chronic: [], current: [] };
  }
}

export function MedicationProvider({ children }) {
  const [chronic, setChronic] = useState(() => loadInitial().chronic);
  const [current, setCurrent] = useState(() => loadInitial().current);
  const [lastAutoFill, setLastAutoFill] = useState(null); // {source, items, at}

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ chronic, current }));
    } catch {
      // Storage can fail (private browsing, quota) -- the chart still works
      // for the rest of the session, it just won't persist across reloads.
    }
  }, [chronic, current]);

  /** Returns { ok, reason } instead of throwing, so callers can show a toast. */
  const add = useCallback(
    (kind, rawName) => {
      const name = (rawName || "").trim();
      if (!name) return { ok: false, reason: "empty" };
      if (name.length > 200) return { ok: false, reason: "too_long" };

      const list = kind === "chronic" ? chronic : current;
      const otherList = kind === "chronic" ? current : chronic;
      const key = name.toLowerCase();

      if (list.some((m) => m.toLowerCase() === key)) {
        return { ok: false, reason: "duplicate" };
      }
      if (otherList.some((m) => m.toLowerCase() === key)) {
        return { ok: false, reason: "duplicate_other_list" };
      }
      if (list.length >= MAX_ITEMS) {
        return { ok: false, reason: "limit" };
      }

      const setter = kind === "chronic" ? setChronic : setCurrent;
      setter((prev) => [...prev, name]);
      return { ok: true };
    },
    [chronic, current]
  );

  const remove = useCallback((kind, name) => {
    const setter = kind === "chronic" ? setChronic : setCurrent;
    setter((prev) => prev.filter((m) => m !== name));
  }, []);

  const clearAll = useCallback(() => {
    setChronic([]);
    setCurrent([]);
  }, []);

  /**
   * Bulk-add from an automated source (prescription scan). Silently skips
   * dupes/limit overflow rather than failing the whole batch, and records
   * what changed so the UI can show a "added N from your prescription" toast.
   */
  const bulkAddCurrent = useCallback(
    (names, source = "scan") => {
      const added = [];
      setCurrent((prev) => {
        const next = [...prev];
        const existingKeys = new Set([...prev, ...chronic].map((m) => m.toLowerCase()));
        for (const raw of names) {
          const name = (raw || "").trim();
          if (!name || name.length > 200) continue;
          const key = name.toLowerCase();
          if (existingKeys.has(key)) continue;
          if (next.length >= MAX_ITEMS) break;
          next.push(name);
          existingKeys.add(key);
          added.push(name);
        }
        return next;
      });
      if (added.length) {
        setLastAutoFill({ source, items: added, at: Date.now() });
      }
      return added;
    },
    [chronic]
  );

  const totalCount = chronic.length + current.length;

  const value = useMemo(
    () => ({
      chronic,
      current,
      add,
      remove,
      clearAll,
      bulkAddCurrent,
      totalCount,
      lastAutoFill,
      maxItems: MAX_ITEMS,
    }),
    [chronic, current, add, remove, clearAll, bulkAddCurrent, totalCount, lastAutoFill]
  );

  return <MedicationContext.Provider value={value}>{children}</MedicationContext.Provider>;
}

// Provider + its paired hook are intentionally co-located; splitting them
// into separate files would scatter one logical unit across two files for
// a dev-only Fast-Refresh nicety.
// eslint-disable-next-line react-refresh/only-export-components
export function useMedications() {
  const ctx = useContext(MedicationContext);
  if (!ctx) {
    throw new Error("useMedications must be used inside a MedicationProvider");
  }
  return ctx;
}
