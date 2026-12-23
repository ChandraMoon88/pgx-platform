import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { apiFetch } from "../api";

const PatientContext = createContext(null);

function normalizePatient(raw, userId = null) {
  if (!raw || typeof raw !== "object") return null;
  const name = raw.patientName || raw.name || "";
  const id = raw.patientId || raw.id || raw.profileId || "";
  const age = raw.age != null && raw.age !== "" ? String(raw.age) : "";
  const ageValue = raw.age_value != null && raw.age_value !== "" ? Number(raw.age_value) : (age ? Number(age) : null);
  const ageUnit = raw.age_unit || (age ? "years" : null);
  const gender = raw.gender || raw.sex || "";
  const sexAtBirth = raw.sex_at_birth || raw.sex || gender || "";
  const genderIdentity = raw.gender_identity || "";
  const dob = raw.dob || "";
  const dateOfBirthPartial = raw.date_of_birth_partial || "";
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

  const clinicalPatientId = raw.clinical_patient_id || raw.clinicalPatientId || null;
  const consentStatus = raw.consent_status || raw.consentStatus || "Not recorded";
  const mrn = raw.mrn || raw.patientId || (clinicalPatientId ? String(clinicalPatientId) : "");

  return {
    id: String(id || clinicalPatientId || ""),
    patientId: String(mrn || id || clinicalPatientId || ""),
    mrn: String(mrn || ""),
    clinical_patient_id: clinicalPatientId ? String(clinicalPatientId) : null,
    consentStatus: String(consentStatus),
    consent_status: String(consentStatus),
    name: name.trim(),
    patientName: name.trim(),
    age,
    age_value: ageValue,
    age_unit: ageUnit,
    gender,
    sex: gender,
    sex_at_birth: sexAtBirth,
    gender_identity: genderIdentity,
    dob,
    date_of_birth_partial: dateOfBirthPartial,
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

export function PatientProvider({ children }) {
  const { user, token } = useAuth();
  const userId = user?.id || null;

  const [patientInfo, setPatientInfoState] = useState(null);
  const [savedPatients, setSavedPatients] = useState([]);
  const [loadingPatients, setLoadingPatients] = useState(false);

  const loadPatients = useCallback(async () => {
    if (!userId || !token) {
      setSavedPatients([]);
      setLoadingPatients(false);
      return [];
    }
    setLoadingPatients(true);
    let remote = [];
    try {
      const res = await apiFetch("/api/auth/patient-list", {}, token);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.patients)) {
          remote = data.patients.map((p) => normalizePatient(p, userId)).filter(Boolean);
        }
      }
    } catch (err) {
      void err;
    }
    setSavedPatients(remote);
    setLoadingPatients(false);
    return remote;
  }, [token, userId]);

  useEffect(() => {
    let active = true;
    async function syncPatients() {
      if (!userId || !token || !active) return;
      await loadPatients();
    }
    syncPatients();
    return () => {
      active = false;
    };
  }, [loadPatients, token, userId]);

  const setPatientInfo = useCallback((info) => {
    const normalized = normalizePatient(info, userId);
    setPatientInfoState(normalized);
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
      return copy;
    });

    setPatientInfo(normalized);

    if (userId && token) {
      try {
        const res = await apiFetch("/api/auth/register-patient", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: userId,
            registration_type: "patient",
            name: normalized.name,
            dob: normalized.dob || null,
            date_of_birth_partial: profile?.date_of_birth_partial || normalized.date_of_birth_partial || null,
            age: normalized.age ? Number(normalized.age) : null,
            age_value:
              profile?.age_value != null && profile.age_value !== ""
                ? Number(profile.age_value)
                : normalized.age_value != null
                  ? Number(normalized.age_value)
                  : normalized.age
                    ? Number(normalized.age)
                    : null,
            age_unit: profile?.age_unit || normalized.age_unit || (normalized.age ? "years" : null),
            gender: normalized.gender,
            sex_at_birth: profile?.sex_at_birth || normalized.sex_at_birth || normalized.gender || null,
            gender_identity: profile?.gender_identity || normalized.gender_identity || null,
            height: normalized.height ? Number(normalized.height) : null,
            weight: normalized.weight ? Number(normalized.weight) : null,
            address: normalized.primaryDrug || normalized.comorbidities || null,
            grant_pgx_consent: Boolean(profile?.grantPgxConsent || profile?.grant_pgx_consent),
            consent_version: profile?.consentVersion || "v1.0",
          }),
        }, token);
        if (res.ok) {
          const data = await res.json();
          const enriched = normalizePatient(
            {
              ...normalized,
              clinical_patient_id: data.clinical_patient_id || normalized.clinical_patient_id,
              consent_status: data.consent_status || normalized.consent_status,
            },
            userId
          );
          if (enriched) {
            setPatientInfoState(enriched);
            setSavedPatients((prev) =>
              prev.map((p) =>
                (p.name || "").toLowerCase() === enriched.name.toLowerCase() ? { ...p, ...enriched } : p
              )
            );
            return enriched;
          }
        }
      } catch (err) {
        void err;
      }
    }

    return normalized;
  }, [setPatientInfo, token, userId]);

  const selectPatient = useCallback((profile) => {
    const normalized = normalizePatient(profile, userId);
    setPatientInfo(normalized);
    return normalized;
  }, [setPatientInfo, userId]);

  const clearPatientInfo = useCallback(() => {
    setPatientInfoState(null);
  }, []);

  const effectivePatientInfo = useMemo(() => {
    if (!patientInfo) return null;
    if (userId && patientInfo.ownerUserId && String(patientInfo.ownerUserId) !== String(userId)) {
      return null;
    }
    return patientInfo;
  }, [patientInfo, userId]);

  const effectiveSavedPatients = useMemo(() => (userId ? savedPatients : []), [savedPatients, userId]);

  const value = useMemo(
    () => ({
      patientInfo: effectivePatientInfo,
      isRegistered: !!effectivePatientInfo,
      savedPatients: effectiveSavedPatients,
      loadingPatients,
      loadPatients,
      setPatientInfo,
      savePatientProfile,
      selectPatient,
      clearPatientInfo,
    }),
    [
      effectivePatientInfo,
      effectiveSavedPatients,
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

// eslint-disable-next-line react-refresh/only-export-components
export function usePatient() {
  const ctx = useContext(PatientContext);
  if (!ctx) {
    throw new Error("usePatient must be used inside a PatientProvider");
  }
  return ctx;
}
