import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { apiFetch } from "../api";

const PatientContext = createContext(null);

const STORAGE_KEY = "pharmasafe:patient:v1";

function normalizePatient(raw, userId = null) {
  if (!raw || typeof raw !== "object") return null;
  const name = raw.patientName || raw.name || "";
  const id = raw.patientId || raw.id || raw.profileId || `PT-${Date.now()}`;
  const age = raw.age != null && raw.age !== "" ? String(raw.age) : "";
  const gender = raw.gender || raw.sex || "Male";
  const dob = raw.dob || "";
  const height = raw.height != null && raw.height !== "" ? String(raw.height) : "";
  const weight = raw.weight != null && raw.weight !== "" ? String(raw.weight) : "";
  const primaryDrug = raw.primaryDrug || raw.currentMedications || raw.address || "";
  const currentMedications = raw.currentMedications || raw.primaryDrug || "";
  const specialization = raw.specialization || "Cardiovascular";
  const indicationCode = raw.indicationCode || "ACS";
  const indicationName = raw.indicationName || "";
  const comorbidities = Array.isArray(raw.comorbidities)
    ? raw.comorbidities.join(", ")
    : (raw.comorbidities || "");

  return {
    id: String(id),
    patientId: String(id),
    name: name.trim(),
    patientName: name.trim(),
    age,
    gender,
    sex: gender,
    dob,
    height,
    weight,
    primaryDrug,
    currentMedications,
    specialization,
    indicationCode,
    indicationName,
    comorbidities,
    ownerUserId: raw.ownerUserId || userId,
    updatedAt: raw.updatedAt || Date.now(),
  };
}

function loadInitialPatient(userId) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (userId && parsed.ownerUserId != null && String(parsed.ownerUserId) !== String(userId)) {
      return null;
    }
    return normalizePatient(parsed, userId);
  } catch {
    return null;
  }
}

export function PatientProvider({ children }) {
  const { user, token } = useAuth();
  const userId = user?.id || null;

  const [patientInfo, setPatientInfoState] = useState(() => loadInitialPatient(userId));
  const [savedPatients, setSavedPatients] = useState([]);
  const [loadingPatients, setLoadingPatients] = useState(false);

  const profilesKey = userId ? `pharmasafe:patient-profiles:${userId}` : "pharmasafe:patient-profiles:guest";

  const loadLocalPatients = useCallback(() => {
    try {
      const raw = window.localStorage.getItem(profilesKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((p) => normalizePatient(p, userId)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }, [profilesKey, userId]);

  const loadPatients = useCallback(async () => {
    setLoadingPatients(true);
    const local = loadLocalPatients();
    let remote = [];

    if (userId && token) {
      try {
        const res = await apiFetch(`/api/auth/patient-list?user_id=${userId}`, {}, token);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.patients)) {
            remote = data.patients.map((p) => normalizePatient(p, userId)).filter(Boolean);
          }
        }
      } catch {
      }
    }

    const merged = [...remote];
    local.forEach((loc) => {
      const exists = merged.some(
        (rem) => (rem.name && rem.name.toLowerCase() === loc.name.toLowerCase()) || (rem.id && rem.id === loc.id)
      );
      if (!exists) {
        merged.push(loc);
      }
    });

    setSavedPatients(merged);
    setLoadingPatients(false);
    return merged;
  }, [loadLocalPatients, token, userId]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients, userId]);

  const setPatientInfo = useCallback((info) => {
    const normalized = normalizePatient(info, userId);
    setPatientInfoState(normalized);
    try {
      if (normalized) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
    }
  }, [userId]);

  const savePatientProfile = useCallback(async (profile) => {
    const normalized = normalizePatient(profile, userId);
    if (!normalized || !normalized.name) return null;

    setSavedPatients((prev) => {
      const copy = [...prev];
      const idx = copy.findIndex(
        (p) => (p.name && p.name.toLowerCase() === normalized.name.toLowerCase()) || (p.id && p.id === normalized.id)
      );
      if (idx >= 0) {
        copy[idx] = { ...copy[idx], ...normalized };
      } else {
        copy.unshift(normalized);
      }
      try {
        window.localStorage.setItem(profilesKey, JSON.stringify(copy));
      } catch {
      }
      return copy;
    });

    setPatientInfo(normalized);

    if (userId && token) {
      try {
        await apiFetch("/api/auth/register-patient", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: userId,
            registration_type: "patient",
            name: normalized.name,
            dob: normalized.dob || null,
            age: normalized.age ? Number(normalized.age) : null,
            gender: normalized.gender,
            height: normalized.height ? Number(normalized.height) : null,
            weight: normalized.weight ? Number(normalized.weight) : null,
            address: normalized.primaryDrug || normalized.comorbidities || null,
          }),
        }, token);
      } catch {
      }
    }

    return normalized;
  }, [profilesKey, setPatientInfo, token, userId]);

  const selectPatient = useCallback((profile) => {
    const normalized = normalizePatient(profile, userId);
    setPatientInfo(normalized);
    return normalized;
  }, [setPatientInfo, userId]);

  const clearPatientInfo = useCallback(() => {
    setPatientInfoState(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
    }
  }, []);

  const value = useMemo(
    () => ({
      patientInfo,
      isRegistered: !!patientInfo,
      savedPatients,
      loadingPatients,
      loadPatients,
      setPatientInfo,
      savePatientProfile,
      selectPatient,
      clearPatientInfo,
    }),
    [
      patientInfo,
      savedPatients,
      loadingPatients,
      loadPatients,
      setPatientInfo,
      savePatientProfile,
      selectPatient,
      clearPatientInfo,
    ]
  );

  return <PatientContext.Provider value={value}>{children}</PatientContext.Provider>;
}

export function usePatient() {
  const ctx = useContext(PatientContext);
  if (!ctx) {
    throw new Error("usePatient must be used inside a PatientProvider");
  }
  return ctx;
}
