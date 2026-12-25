import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  UserCheck,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import {
  getDisplayPreferences,
  t,
} from "../i18n";
import {
  cmToFtIn,
  convertAgeToYears,
  formatDisplayDate,
  ftInToCm,
  kgToLb,
  lbToKg,
  normalizeMrn,
  normalizePersonName,
  parseLocaleDecimal,
  validateAge,
  validateDob,
  validateMrn,
  validateName,
  validateNumeric,
} from "../utils/validators";
import "./PatientRegistration.css";

function computeAgeFromDob(dobStr) {
  const raw = String(dobStr ?? "").trim();
  if (/^\d{4}$/.test(raw)) {
    const birthYear = Number(raw);
    const nowYear = new Date().getUTCFullYear();
    const diff = nowYear - birthYear;
    if (diff >= 0 && diff <= 130) {
      return { value: String(diff), unit: "years" };
    }
    return null;
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const birthUtc = Date.UTC(year, month - 1, day);
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (birthUtc > todayUtc) return null;

  let years = now.getUTCFullYear() - year;
  const beforeBday =
    now.getUTCMonth() + 1 < month ||
    (now.getUTCMonth() + 1 === month && now.getUTCDate() < day);
  if (beforeBday) years -= 1;

  if (years >= 1 && years <= 130) {
    return { value: String(years), unit: "years" };
  }
  if (years === 0) {
    const diffDays = Math.max(0, Math.floor((todayUtc - birthUtc) / (1000 * 60 * 60 * 24)));
    if (diffDays < 28) {
      return { value: String(diffDays), unit: "days" };
    }
    const months = Math.max(1, Math.floor(diffDays / 30.4375));
    return { value: String(months), unit: "months" };
  }
  return null;
}

export default function PatientRegistration() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromWorkflow = searchParams.get("from");

  const { patientInfo, savePatientProfile, clearPatientInfo } = usePatient();
  const { user } = useAuth();
  const [prefs] = useState(() => getDisplayPreferences());

  const [patientId, setPatientId] = useState(() => patientInfo?.patientId || patientInfo?.mrn || patientInfo?.id || "");
  const [name, setName] = useState(() => patientInfo?.patientName || patientInfo?.name || "");
  const [age, setAge] = useState(() => {
    if (patientInfo?.age_value !== undefined && patientInfo?.age_value !== null && patientInfo?.age_value !== "") {
      return String(patientInfo.age_value);
    }
    if (patientInfo?.age !== undefined && patientInfo?.age !== null && patientInfo?.age !== "") {
      return String(patientInfo.age);
    }
    return "";
  });
  const [ageUnit, setAgeUnit] = useState(() => patientInfo?.age_unit || patientInfo?.ageUnit || "years");
  const [sexAtBirth, setSexAtBirth] = useState(() => patientInfo?.sex_at_birth || patientInfo?.gender || patientInfo?.sex || "");
  const [genderIdentity, setGenderIdentity] = useState(() => patientInfo?.gender_identity || "");
  const [dob, setDob] = useState(() => patientInfo?.dob || patientInfo?.date_of_birth_partial || "");

  const [heightUnit, setHeightUnit] = useState(() => (prefs.heightUnit === "ft_in" ? "ft_in" : "cm"));
  const [weightUnit, setWeightUnit] = useState(() => (prefs.weightUnit === "lb" ? "lb" : "kg"));

  const [heightCmInput, setHeightCmInput] = useState(() => {
    if (patientInfo?.height !== undefined && patientInfo?.height !== null && patientInfo?.height !== "") {
      return String(patientInfo.height);
    }
    return "";
  });
  const [heightFeet, setHeightFeet] = useState(() => {
    if (prefs.heightUnit === "ft_in" && patientInfo?.height) {
      const conv = cmToFtIn(patientInfo.height);
      return conv.feet !== "" ? String(conv.feet) : "";
    }
    return "";
  });
  const [heightInches, setHeightInches] = useState(() => {
    if (prefs.heightUnit === "ft_in" && patientInfo?.height) {
      const conv = cmToFtIn(patientInfo.height);
      return conv.inches !== "" ? String(conv.inches) : "";
    }
    return "";
  });

  const [weightInput, setWeightInput] = useState(() => {
    if (patientInfo?.weight !== undefined && patientInfo?.weight !== null && patientInfo?.weight !== "") {
      if (prefs.weightUnit === "lb") {
        const lbs = kgToLb(patientInfo.weight);
        return lbs !== null ? String(lbs) : "";
      }
      return String(patientInfo.weight);
    }
    return "";
  });

  const [grantPgxConsent, setGrantPgxConsent] = useState(() => fromWorkflow === "gene_to_drug");
  const [reportDate, setReportDate] = useState(() => formatDisplayDate(new Date(), prefs.language));

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [submitErrorBanner, setSubmitErrorBanner] = useState([]);
  const [formErrors, setFormErrors] = useState({});

  useEffect(() => {
    if (!patientInfo) return;
    setPatientId((prev) => prev || patientInfo.patientId || patientInfo.mrn || patientInfo.id || "");
    setName((prev) => prev || patientInfo.patientName || patientInfo.name || "");
    setAge((prev) => {
      if (prev !== "") return prev;
      if (patientInfo.age_value !== undefined && patientInfo.age_value !== null && patientInfo.age_value !== "") {
        return String(patientInfo.age_value);
      }
      if (patientInfo.age !== undefined && patientInfo.age !== null && patientInfo.age !== "") {
        return String(patientInfo.age);
      }
      return "";
    });
    setAgeUnit((prev) => prev || patientInfo.age_unit || patientInfo.ageUnit || "years");
    setSexAtBirth((prev) => prev || patientInfo.sex_at_birth || patientInfo.gender || patientInfo.sex || "");
    setGenderIdentity((prev) => prev || patientInfo.gender_identity || "");
    setDob((prev) => prev || patientInfo.dob || patientInfo.date_of_birth_partial || "");
  }, [patientInfo]);

  const computeHeightCm = (unitOverride = heightUnit, cmVal = heightCmInput, ftVal = heightFeet, inVal = heightInches) => {
    if (unitOverride === "cm") {
      if (!String(cmVal ?? "").trim()) return null;
      return parseLocaleDecimal(cmVal);
    }
    const hasFt = String(ftVal ?? "").trim() !== "";
    const hasIn = String(inVal ?? "").trim() !== "";
    if (!hasFt && !hasIn) return null;
    return ftInToCm(hasFt ? ftVal : 0, hasIn ? inVal : 0);
  };

  const computeWeightKg = (unitOverride = weightUnit, wVal = weightInput) => {
    if (!String(wVal ?? "").trim()) return null;
    const parsed = parseLocaleDecimal(wVal);
    if (parsed === null) return null;
    return unitOverride === "lb" ? lbToKg(parsed) : parsed;
  };

  const validateField = (field, value, overrides = {}) => {
    let err = "";
    if (field === "name") {
      err = validateName(value, "Full Name");
    } else if (field === "patientId") {
      err = validateMrn(value, "Patient ID / MRN", { required: true, maxLength: 64 });
    } else if (field === "age") {
      const effectiveDob = overrides.dob !== undefined ? overrides.dob : dob;
      const effectiveUnit = overrides.ageUnit !== undefined ? overrides.ageUnit : ageUnit;
      const dobProvided = Boolean(String(effectiveDob ?? "").trim()) && !validateDob(effectiveDob);
      err = validateAge(value, effectiveUnit, { required: !dobProvided });
    } else if (field === "dob") {
      err = validateDob(value, { required: false });
    } else if (field === "height") {
      const unit = overrides.heightUnit !== undefined ? overrides.heightUnit : heightUnit;
      if (unit === "cm") {
        const cmVal = overrides.heightCmInput !== undefined ? overrides.heightCmInput : value;
        if (String(cmVal ?? "").trim()) {
          err = validateNumeric(cmVal, "Height (cm)", { min: 15, max: 300, required: false, allowDecimal: true });
        }
      } else {
        const ft = overrides.heightFeet !== undefined ? overrides.heightFeet : heightFeet;
        const inc = overrides.heightInches !== undefined ? overrides.heightInches : heightInches;
        if (String(ft ?? "").trim() || String(inc ?? "").trim()) {
          const ftErr = String(ft ?? "").trim()
            ? validateNumeric(ft, "Height (feet)", { min: 0, max: 9, required: false, allowDecimal: false })
            : "";
          const inErr = String(inc ?? "").trim()
            ? validateNumeric(inc, "Height (inches)", { min: 0, max: 11.99, required: false, allowDecimal: true })
            : "";
          const totalCm = ftInToCm(ft || 0, inc || 0);
          if (ftErr || inErr) {
            err = ftErr || inErr;
          } else if (totalCm !== null && (totalCm < 15 || totalCm > 300)) {
            err = "Height must correspond to between 15 cm and 300 cm.";
          }
        }
      }
    } else if (field === "weight") {
      const unit = overrides.weightUnit !== undefined ? overrides.weightUnit : weightUnit;
      const wVal = overrides.weightInput !== undefined ? overrides.weightInput : value;
      if (String(wVal ?? "").trim()) {
        if (unit === "kg") {
          err = validateNumeric(wVal, "Weight (kg)", { min: 0.2, max: 500, required: false, allowDecimal: true });
        } else {
          err = validateNumeric(wVal, "Weight (lb)", { min: 0.4, max: 1102, required: false, allowDecimal: true });
        }
      }
    }

    setFormErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleToggleHeightUnit = (nextUnit) => {
    if (nextUnit === heightUnit) return;
    if (nextUnit === "ft_in") {
      const cm = parseLocaleDecimal(heightCmInput);
      if (cm !== null && cm > 0) {
        const conv = cmToFtIn(cm);
        setHeightFeet(String(conv.feet));
        setHeightInches(String(conv.inches));
        validateField("height", "", { heightUnit: "ft_in", heightFeet: String(conv.feet), heightInches: String(conv.inches) });
      }
    } else {
      const hasFt = String(heightFeet ?? "").trim() !== "";
      const hasIn = String(heightInches ?? "").trim() !== "";
      if (hasFt || hasIn) {
        const cm = ftInToCm(hasFt ? heightFeet : 0, hasIn ? heightInches : 0);
        const cmStr = cm !== null ? String(cm) : "";
        setHeightCmInput(cmStr);
        validateField("height", cmStr, { heightUnit: "cm", heightCmInput: cmStr });
      }
    }
    setHeightUnit(nextUnit);
  };

  const handleToggleWeightUnit = (nextUnit) => {
    if (nextUnit === weightUnit) return;
    const parsed = parseLocaleDecimal(weightInput);
    if (parsed !== null && parsed > 0) {
      const converted = nextUnit === "lb" ? kgToLb(parsed) : lbToKg(parsed);
      const nextStr = converted !== null ? String(converted) : "";
      setWeightInput(nextStr);
      validateField("weight", nextStr, { weightUnit: nextUnit, weightInput: nextStr });
    }
    setWeightUnit(nextUnit);
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setSubmitErrorBanner([]);

    const nameErr = validateField("name", name);
    const idErr = validateField("patientId", patientId);
    const dobErr = validateField("dob", dob);
    const ageErr = validateField("age", age);
    const heightErr = validateField("height", heightCmInput);
    const weightErr = validateField("weight", weightInput);

    const errors = [nameErr, idErr, ageErr, dobErr, heightErr, weightErr].filter(Boolean);
    if (errors.length > 0) {
      setSubmitErrorBanner(errors);
      return;
    }

    const normalizedName = normalizePersonName(name);
    const normalizedMrn = normalizeMrn(patientId);
    const trimmedDob = String(dob ?? "").trim();
    const isPartialYear = /^\d{4}$/.test(trimmedDob);

    const parsedAgeValue = String(age ?? "").trim() !== ""
      ? parseLocaleDecimal(age)
      : (() => {
          const derived = computeAgeFromDob(trimmedDob);
          return derived ? parseLocaleDecimal(derived.value) : null;
        })();

    const effectiveAgeUnit = String(age ?? "").trim() !== ""
      ? ageUnit
      : (computeAgeFromDob(trimmedDob)?.unit || "years");

    const ageYears = parsedAgeValue !== null ? convertAgeToYears(parsedAgeValue, effectiveAgeUnit) : null;
    const storedHeightCm = computeHeightCm();
    const storedWeightKg = computeWeightKg();

    const effectiveSex = sexAtBirth || "Unknown";

    setSaving(true);
    try {
      const patientData = {
        id: normalizedMrn,
        patientId: normalizedMrn,
        mrn: normalizedMrn,
        name: normalizedName,
        patientName: normalizedName,
        age: ageYears,
        age_value: parsedAgeValue,
        age_unit: effectiveAgeUnit,
        ageUnit: effectiveAgeUnit,
        gender: effectiveSex,
        sex: effectiveSex,
        sex_at_birth: effectiveSex,
        gender_identity: genderIdentity || null,
        dob: isPartialYear ? "" : trimmedDob,
        date_of_birth_partial: isPartialYear ? trimmedDob : null,
        height: storedHeightCm,
        weight: storedWeightKg,
        height_unit: "cm",
        weight_unit: "kg",
        grantPgxConsent: Boolean(grantPgxConsent),
        reportDate,
        ownerUserId: user?.id,
        timestamp: Date.now(),
      };

      await savePatientProfile(patientData);

      if (fromWorkflow === "gene_to_drug") {
        navigate("/pgx-report?step=upload");
      } else if (fromWorkflow === "drug_to_gene") {
        navigate(`/drug-to-gene-report?patientId=${encodeURIComponent(patientData.patientId)}&name=${encodeURIComponent(patientData.name)}&view=flow`);
      } else {
        setSuccessMsg(`Patient Demographics saved successfully for ${patientData.name}.`);
        setTimeout(() => setSuccessMsg(""), 4000);
      }
    } finally {
      setSaving(false);
    }
  };

  const liveHeightCm = computeHeightCm();
  const liveWeightKg = computeWeightKg();
  const isPartialDobYear = /^\d{4}$/.test(String(dob ?? "").trim());

  const handleNewPatient = () => {
    clearPatientInfo();
    setPatientId("");
    setName("");
    setAge("");
    setAgeUnit("years");
    setSexAtBirth("");
    setGenderIdentity("");
    setDob("");
    setHeightCmInput("");
    setHeightFeet("");
    setHeightInches("");
    setWeightInput("");
    setGrantPgxConsent(fromWorkflow === "gene_to_drug");
    setFormErrors({});
    setSubmitErrorBanner([]);
    setSuccessMsg("Form cleared — enter details for a new patient.");
    setTimeout(() => setSuccessMsg(""), 3000);
  };

  return (
    <div className="registration-container">
      <div className="registration-card">
        <div className="reg-header">
          <div className="reg-badge">
            <UserCheck size={18} color="#059669" aria-hidden="true" />
            <span>{t("patient_demographics", "Patient Demographics")}</span>
          </div>
          <h1 className="reg-title">{t("patient_demographics", "Patient Demographics")}</h1>
          <p className="reg-subtitle">
            Enter patient demographics to attach to your pharmacogenomics evaluation reports. This never changes your admin/clinician account details.
          </p>
          {patientInfo && (
            <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                Active patient: <strong>{patientInfo.patientName || patientInfo.name}</strong>
              </span>
              <button
                type="button"
                onClick={handleNewPatient}
                style={{
                  padding: "0.35rem 0.75rem",
                  borderRadius: "6px",
                  border: "1px solid #059669",
                  background: "var(--accent-soft)",
                  color: "#065f46",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                + New Patient
              </button>
            </div>
          )}
        </div>

        {submitErrorBanner.length > 0 && (
          <div className="reg-alert error" role="alert" aria-live="assertive" data-testid="registration-error-banner">
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              <strong>Please review the following fields:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingInlineStart: "1.2rem" }}>
                {submitErrorBanner.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {successMsg && (
          <div className="reg-alert success" role="status" aria-live="polite">
            <CheckCircle2 size={18} color="#059669" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <form className="reg-form" onSubmit={handleSubmit} noValidate>
          <div className="reg-section">
            <h3 className="section-heading">
              <UserCheck size={18} color="#059669" aria-hidden="true" />
              <span>Core Demographics</span>
            </h3>

            <div className="reg-grid cols-2">
              <div className="form-group">
                <label htmlFor="reg-full-name">{t("full_name", "Full Name")} *</label>
                <input
                  id="reg-full-name"
                  type="text"
                  className="reg-input"
                  required
                  value={name}
                  aria-invalid={Boolean(formErrors.name)}
                  aria-describedby={formErrors.name ? "reg-full-name-error" : "reg-full-name-hint"}
                  style={formErrors.name ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    validateField("name", val);
                  }}
                  onBlur={(e) => {
                    const normalized = normalizePersonName(e.target.value);
                    setName(normalized);
                    validateField("name", normalized);
                  }}
                  placeholder="e.g. José Núñez / आर्यन / 李明 / Cher"
                />
                <span id="reg-full-name-hint" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginTop: "3px" }}>
                  Any Unicode script, diacritics, apostrophes, hyphens, suffixes, or single name (mononym) accepted.
                </span>
                {formErrors.name && (
                  <div id="reg-full-name-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.name}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reg-patient-mrn">{t("patient_id_mrn", "Patient ID / MRN")} *</label>
                <input
                  id="reg-patient-mrn"
                  type="text"
                  className="reg-input"
                  required
                  maxLength={64}
                  value={patientId}
                  aria-invalid={Boolean(formErrors.patientId)}
                  aria-describedby={formErrors.patientId ? "reg-patient-mrn-error" : "reg-patient-mrn-hint"}
                  style={formErrors.patientId ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPatientId(val);
                    validateField("patientId", val);
                  }}
                  onBlur={(e) => {
                    const trimmed = normalizeMrn(e.target.value);
                    setPatientId(trimmed);
                    validateField("patientId", trimmed);
                  }}
                  placeholder="e.g. MRN-2026/001 or national ID"
                />
                <span id="reg-patient-mrn-hint" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginTop: "3px" }}>
                  Free-text identifier up to 64 characters.
                </span>
                {formErrors.patientId && (
                  <div id="reg-patient-mrn-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.patientId}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reg-age-value">{t("age", "Age")} (0–130 / Neonatal)</label>
                <div style={{ display: "flex", gap: "8px", alignItems: "stretch" }}>
                  <input
                    id="reg-age-value"
                    type="text"
                    inputMode="decimal"
                    className="reg-input"
                    value={age}
                    aria-invalid={Boolean(formErrors.age)}
                    aria-describedby={formErrors.age ? "reg-age-error" : "reg-age-hint"}
                    style={{
                      flex: "1 1 55%",
                      ...(formErrors.age ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}),
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAge(val);
                      validateField("age", val);
                    }}
                    onBlur={(e) => validateField("age", e.target.value)}
                    placeholder="e.g. 0, 14, 58"
                  />
                  <label htmlFor="reg-age-unit" className="sr-only" style={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0,0,0,0)" }}>
                    Age Unit
                  </label>
                  <select
                    id="reg-age-unit"
                    className="reg-input"
                    value={ageUnit}
                    style={{ flex: "0 0 auto", width: "130px" }}
                    onChange={(e) => {
                      const nextUnit = e.target.value;
                      setAgeUnit(nextUnit);
                      validateField("age", age, { ageUnit: nextUnit });
                    }}
                  >
                    <option value="years">years</option>
                    <option value="months">months</option>
                    <option value="weeks">weeks</option>
                    <option value="days">days</option>
                  </select>
                </div>
                <span id="reg-age-hint" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginTop: "3px" }}>
                  0 years and neonatal days/weeks/months supported. Optional if Date of Birth is entered.
                </span>
                {formErrors.age && (
                  <div id="reg-age-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.age}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reg-dob">{t("date_of_birth", "Date of Birth")} (Optional: YYYY-MM-DD or YYYY)</label>
                <input
                  id="reg-dob"
                  type="text"
                  className="reg-input"
                  value={dob}
                  aria-invalid={Boolean(formErrors.dob)}
                  aria-describedby={formErrors.dob ? "reg-dob-error" : "reg-dob-hint"}
                  style={formErrors.dob ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  placeholder="YYYY-MM-DD or YYYY"
                  onChange={(e) => {
                    const nextDob = e.target.value;
                    setDob(nextDob);
                    const err = validateField("dob", nextDob);
                    if (!err) {
                      const derived = computeAgeFromDob(nextDob);
                      if (derived) {
                        setAge(derived.value);
                        setAgeUnit(derived.unit);
                        setFormErrors((prev) => ({ ...prev, age: "" }));
                      }
                    }
                  }}
                  onBlur={(e) => {
                    const trimmed = e.target.value.trim();
                    setDob(trimmed);
                    validateField("dob", trimmed);
                  }}
                />
                <span id="reg-dob-hint" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginTop: "3px" }}>
                  {isPartialDobYear
                    ? "Partial birth year recorded (year only)."
                    : "Optional when age is given. Accepts full ISO date (YYYY-MM-DD) or birth year (YYYY)."}
                </span>
                {formErrors.dob && (
                  <div id="reg-dob-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.dob}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reg-sex-at-birth">{t("sex_at_birth", "Sex at Birth")}</label>
                <select
                  id="reg-sex-at-birth"
                  className="reg-input"
                  value={sexAtBirth}
                  onChange={(e) => setSexAtBirth(e.target.value)}
                >
                  <option value="">Not specified (Unknown)</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                  <option value="Unknown">Unknown</option>
                </select>
                <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginTop: "3px" }}>
                  Used for clinical dosing logic; never blocks registration.
                </span>
              </div>

              <div className="form-group">
                <label htmlFor="reg-gender-identity">{t("gender_identity", "Gender Identity")} (Optional)</label>
                <select
                  id="reg-gender-identity"
                  className="reg-input"
                  value={genderIdentity}
                  onChange={(e) => setGenderIdentity(e.target.value)}
                >
                  <option value="">Not specified (Optional)</option>
                  <option value="Female">Female / Woman</option>
                  <option value="Male">Male / Man</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Other">Other</option>
                  <option value="Unknown">Unknown / Prefer not to say</option>
                </select>
              </div>

              <div className="form-group">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", gap: "8px", flexWrap: "wrap" }}>
                  <label htmlFor={heightUnit === "cm" ? "reg-height-cm" : "reg-height-ft"} style={{ marginBottom: 0 }}>
                    {t("height", "Height")}
                  </label>
                  <div role="group" aria-label="Height unit" style={{ display: "inline-flex", border: "1px solid var(--border-subtle)", borderRadius: "6px", overflow: "hidden" }}>
                    <button
                      type="button"
                      onClick={() => handleToggleHeightUnit("cm")}
                      aria-pressed={heightUnit === "cm"}
                      style={{
                        padding: "3px 10px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        border: "none",
                        cursor: "pointer",
                        background: heightUnit === "cm" ? "#059669" : "#f8fafc",
                        color: heightUnit === "cm" ? "#ffffff" : "#334155",
                      }}
                    >
                      cm
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleHeightUnit("ft_in")}
                      aria-pressed={heightUnit === "ft_in"}
                      style={{
                        padding: "3px 10px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        border: "none",
                        cursor: "pointer",
                        background: heightUnit === "ft_in" ? "#059669" : "#f8fafc",
                        color: heightUnit === "ft_in" ? "#ffffff" : "#334155",
                      }}
                    >
                      ft/in
                    </button>
                  </div>
                </div>

                {heightUnit === "cm" ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <input
                      id="reg-height-cm"
                      type="text"
                      inputMode="decimal"
                      className="reg-input"
                      value={heightCmInput}
                      placeholder="e.g. 172 or 50,5"
                      aria-invalid={Boolean(formErrors.height)}
                      aria-describedby={formErrors.height ? "reg-height-error" : undefined}
                      style={formErrors.height ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                      onChange={(e) => {
                        const val = e.target.value;
                        setHeightCmInput(val);
                        validateField("height", val, { heightUnit: "cm", heightCmInput: val });
                      }}
                      onBlur={(e) => validateField("height", e.target.value, { heightUnit: "cm", heightCmInput: e.target.value })}
                    />
                    <span style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.88rem", whiteSpace: "nowrap" }}>cm</span>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <input
                        id="reg-height-ft"
                        type="text"
                        inputMode="numeric"
                        className="reg-input"
                        value={heightFeet}
                        placeholder="ft"
                        aria-label="Height feet"
                        aria-invalid={Boolean(formErrors.height)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHeightFeet(val);
                          validateField("height", "", { heightUnit: "ft_in", heightFeet: val });
                        }}
                      />
                      <span style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.88rem" }}>ft</span>
                      <input
                        id="reg-height-in"
                        type="text"
                        inputMode="decimal"
                        className="reg-input"
                        value={heightInches}
                        placeholder="in"
                        aria-label="Height inches"
                        aria-invalid={Boolean(formErrors.height)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHeightInches(val);
                          validateField("height", "", { heightUnit: "ft_in", heightInches: val });
                        }}
                      />
                      <span style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.88rem" }}>in</span>
                    </div>
                    {liveHeightCm !== null && (
                      <span style={{ fontSize: "0.75rem", color: "#047857", display: "block", marginTop: "3px" }}>
                        Stored in SI as {liveHeightCm} cm
                      </span>
                    )}
                  </div>
                )}

                {formErrors.height && (
                  <div id="reg-height-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.height}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", gap: "8px", flexWrap: "wrap" }}>
                  <label htmlFor="reg-weight-input" style={{ marginBottom: 0 }}>
                    {t("weight", "Weight")}
                  </label>
                  <div role="group" aria-label="Weight unit" style={{ display: "inline-flex", border: "1px solid var(--border-subtle)", borderRadius: "6px", overflow: "hidden" }}>
                    <button
                      type="button"
                      onClick={() => handleToggleWeightUnit("kg")}
                      aria-pressed={weightUnit === "kg"}
                      style={{
                        padding: "3px 10px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        border: "none",
                        cursor: "pointer",
                        background: weightUnit === "kg" ? "#059669" : "#f8fafc",
                        color: weightUnit === "kg" ? "#ffffff" : "#334155",
                      }}
                    >
                      kg
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleWeightUnit("lb")}
                      aria-pressed={weightUnit === "lb"}
                      style={{
                        padding: "3px 10px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        border: "none",
                        cursor: "pointer",
                        background: weightUnit === "lb" ? "#059669" : "#f8fafc",
                        color: weightUnit === "lb" ? "#ffffff" : "#334155",
                      }}
                    >
                      lb
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    id="reg-weight-input"
                    type="text"
                    inputMode="decimal"
                    className="reg-input"
                    value={weightInput}
                    placeholder={weightUnit === "kg" ? "e.g. 68 or 3,4" : "e.g. 150 or 7,5"}
                    aria-invalid={Boolean(formErrors.weight)}
                    aria-describedby={formErrors.weight ? "reg-weight-error" : undefined}
                    style={formErrors.weight ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWeightInput(val);
                      validateField("weight", val, { weightUnit, weightInput: val });
                    }}
                    onBlur={(e) => validateField("weight", e.target.value, { weightUnit, weightInput: e.target.value })}
                  />
                  <span style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.88rem", whiteSpace: "nowrap" }}>
                    {weightUnit}
                  </span>
                </div>
                {weightUnit === "lb" && liveWeightKg !== null && (
                  <span style={{ fontSize: "0.75rem", color: "#047857", display: "block", marginTop: "3px" }}>
                    Stored in SI as {liveWeightKg} kg
                  </span>
                )}
                {formErrors.weight && (
                  <div id="reg-weight-error" role="alert" style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} aria-hidden="true" />
                    <span>{formErrors.weight}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reg-report-date">Report Date</label>
                <input
                  id="reg-report-date"
                  type="text"
                  className="reg-input"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ marginTop: "1.15rem", padding: "0.85rem 1rem", background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "8px" }}>
            <label htmlFor="reg-pgx-consent" style={{ display: "flex", alignItems: "flex-start", gap: "0.55rem", cursor: "pointer", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              <input
                id="reg-pgx-consent"
                type="checkbox"
                checked={grantPgxConsent}
                onChange={(e) => setGrantPgxConsent(e.target.checked)}
                style={{ marginTop: "0.2rem" }}
              />
              <span>
                <strong>Genetic Data Analysis &amp; Chart Archiving Consent (v1.0):</strong> Record patient consent for pharmacogenomic DNA interpretation and encrypted report saving in PostgreSQL.
              </span>
            </label>
          </div>

          <div style={{ marginTop: "1.5rem", display: "flex", alignItems: "center", gap: "1rem" }}>
            <button
              type="submit"
              className="reg-submit-btn primary"
              disabled={saving}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem",
                padding: "0.75rem 1.5rem",
                borderRadius: "8px",
                background: "#059669",
                color: "#FFFFFF",
                fontWeight: 700,
                fontSize: "0.92rem",
                border: "none",
                cursor: "pointer",
                boxShadow: "0 2px 6px rgba(5, 150, 105, 0.2)"
              }}
            >
              <span>{saving ? "Saving Patient..." : (fromWorkflow ? "Save Patient & Continue" : "Save Patient Demographics")}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
