import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

const PatientContext = createContext(null);

const STORAGE_KEY = "pharmasafe:patient:v1";

function loadInitial() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const auth = JSON.parse(window.localStorage.getItem("pharmasafe:auth:v3") || "null");
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.ownerUserId == null || String(parsed.ownerUserId) !== String(auth?.id)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function PatientProvider({ children }) {
  const [patientInfo, setPatientInfoState] = useState(loadInitial);

  const setPatientInfo = useCallback((info) => {
    let ownerUserId = null;
    try {
      ownerUserId = JSON.parse(window.localStorage.getItem("pharmasafe:auth:v3") || "null")?.id || null;
    } catch {
      ownerUserId = null;
    }
    const withMeta = { ...info, ownerUserId, registeredAt: Date.now() };
    setPatientInfoState(withMeta);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(withMeta));
    } catch {
      // Storage can fail (private browsing, quota) -- registration still
      // works for the rest of this session, it just won't survive a reload.
    }
  }, []);

  const clearPatientInfo = useCallback(() => {
    setPatientInfoState(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // best-effort
    }
  }, []);

  const value = useMemo(
    () => ({
      patientInfo,
      isRegistered: !!patientInfo,
      setPatientInfo,
      clearPatientInfo,
    }),
    [patientInfo, setPatientInfo, clearPatientInfo]
  );

  return <PatientContext.Provider value={value}>{children}</PatientContext.Provider>;
}

// Provider + its paired hook are intentionally co-located; splitting them
// into separate files would scatter one logical unit across two files for
// a dev-only Fast-Refresh nicety. Matches the same pattern as MedicationContext.
// eslint-disable-next-line react-refresh/only-export-components
export function usePatient() {
  const ctx = useContext(PatientContext);
  if (!ctx) {
    throw new Error("usePatient must be used inside a PatientProvider");
  }
  return ctx;
}
