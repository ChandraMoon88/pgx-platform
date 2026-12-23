const MARKUP_ANGLE_RE = /[<>]/;
const PARTIAL_YEAR_RE = /^\d{4}$/;
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function hasControlChars(value) {
  const s = String(value ?? "");
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function stripControlChars(value) {
  const s = String(value ?? "");
  let out = "";
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) {
      out += s[i];
    }
  }
  return out;
}

const ARABIC_DIGIT_MAP = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

export const VALID_AGE_UNITS = ["years", "months", "weeks", "days"];

const AGE_MAX_BY_UNIT = {
  years: 130,
  months: 130 * 12,
  weeks: 130 * 53,
  days: 130 * 366,
};

function normalizeDigitsAndSeparators(raw) {
  return String(raw)
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .replace(/٫/g, ".")
    .replace(/٬/g, "")
    .replace(/\u2212/g, "-")
    .replace(/[\u00A0\u202F\s]/g, "");
}

export function normalizePersonName(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim().normalize("NFC");
}

export function normalizeMrn(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim().normalize("NFC");
}

export function isAlphabeticOnly(value) {
  if (!value) return true;
  const normalized = normalizePersonName(value);
  return !hasControlChars(normalized) && !MARKUP_ANGLE_RE.test(normalized);
}

export function isValidPersonName(value) {
  const normalized = normalizePersonName(value);
  if (!normalized) return false;
  return !hasControlChars(normalized) && !MARKUP_ANGLE_RE.test(normalized) && normalized.length <= 255;
}

export function parseLocaleDecimal(val) {
  if (val === null || val === undefined || typeof val === "boolean") return null;
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }

  let s = normalizeDigitsAndSeparators(val);
  if (!s) return null;

  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }

  if (!s || !/^[\d.,]+$/.test(s)) return null;

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    const commaCount = (s.match(/,/g) || []).length;
    if (commaCount === 1) {
      s = s.replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasDot) {
    const dotCount = (s.match(/\./g) || []).length;
    if (dotCount > 1) {
      s = s.replace(/\./g, "");
    }
  }

  if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s)) {
    return null;
  }

  const parsed = Number(negative ? `-${s}` : s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isNumericOnly(value, allowDecimal = false) {
  if (value === null || value === undefined || String(value).trim() === "") return true;
  const parsed = parseLocaleDecimal(value);
  if (parsed === null || parsed < 0) return false;
  if (!allowDecimal) return Number.isInteger(parsed);
  return true;
}

export function validateName(value, fieldLabel = "Name", { required = true, maxLength = 255 } = {}) {
  const normalized = normalizePersonName(value);
  if (!normalized) {
    return required ? `${fieldLabel} is required.` : "";
  }
  if (hasControlChars(normalized) || MARKUP_ANGLE_RE.test(normalized)) {
    return `${fieldLabel} cannot contain control characters or '<'/'>' markup.`;
  }
  if (normalized.length > maxLength) {
    return `${fieldLabel} must not exceed ${maxLength} characters.`;
  }
  return "";
}

export function validateMrn(value, fieldLabel = "Patient ID / MRN", { required = true, maxLength = 64 } = {}) {
  const normalized = normalizeMrn(value);
  if (!normalized) {
    return required ? `${fieldLabel} is required.` : "";
  }
  if (hasControlChars(normalized)) {
    return `${fieldLabel} cannot contain control characters.`;
  }
  if (normalized.length > maxLength) {
    return `${fieldLabel} must not exceed ${maxLength} characters.`;
  }
  return "";
}

export function validateAlphanumericId(value, fieldLabel = "Identifier", options = {}) {
  return validateMrn(value, fieldLabel, { required: true, maxLength: 64, ...options });
}

export function convertAgeToYears(ageValue, ageUnit = "years") {
  const num = parseLocaleDecimal(ageValue);
  if (num === null || num < 0) return null;
  const unit = String(ageUnit || "years").trim().toLowerCase();
  if (unit === "years") return Math.floor(num);
  if (unit === "months") return Math.floor(num / 12);
  if (unit === "weeks") return Math.floor((num * 7) / 365.25);
  if (unit === "days") return Math.floor(num / 365.25);
  return null;
}

export function validateAge(value, ageUnitOrOptions = "years", maybeOptions = {}) {
  let ageUnit = "years";
  let options = maybeOptions;
  if (ageUnitOrOptions && typeof ageUnitOrOptions === "object") {
    options = ageUnitOrOptions;
    ageUnit = options.ageUnit || "years";
  } else if (typeof ageUnitOrOptions === "string") {
    ageUnit = ageUnitOrOptions;
  }

  const { required = true } = options;
  const rawStr = value === null || value === undefined ? "" : String(value).trim();
  if (!rawStr) {
    return required ? "Age is required." : "";
  }

  const normalizedUnit = String(ageUnit || "years").trim().toLowerCase();
  if (!VALID_AGE_UNITS.includes(normalizedUnit)) {
    return "Age unit must be years, months, weeks, or days.";
  }

  const num = parseLocaleDecimal(rawStr);
  if (num === null || !Number.isFinite(num)) {
    return "Age must be a valid number.";
  }
  if (num < 0) {
    return "Age cannot be negative.";
  }
  const maxForUnit = AGE_MAX_BY_UNIT[normalizedUnit];
  if (num > maxForUnit) {
    return `Age cannot exceed 130 years (${maxForUnit} ${normalizedUnit}).`;
  }
  return "";
}

export function validateDob(value, { required = false } = {}) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return required ? "Date of Birth is required." : "";
  }

  const currentYear = new Date().getUTCFullYear();
  if (PARTIAL_YEAR_RE.test(raw)) {
    const year = Number(raw);
    if (year < 1900 || year > currentYear) {
      return `Birth year must be between 1900 and ${currentYear}.`;
    }
    return "";
  }

  const match = ISO_DATE_ONLY_RE.exec(raw);
  if (!match) {
    return "Date of Birth must be YYYY-MM-DD or a 4-digit year (YYYY).";
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  const isRealCalendarDate =
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() + 1 === month &&
    candidate.getUTCDate() === day;

  if (!isRealCalendarDate || year < 1900) {
    return "Please enter a valid calendar date from 1900 onwards.";
  }

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (candidate.getTime() > todayUtc) {
    return "Date of Birth cannot be in the future.";
  }

  if (now.getUTCFullYear() - year > 130) {
    return "Date of Birth cannot reflect an age greater than 130 years.";
  }

  return "";
}

export function validateNumeric(
  value,
  fieldLabel = "Field",
  { min = 0, max = Infinity, required = false, allowDecimal = true } = {}
) {
  const str = String(value ?? "").trim();
  if (!str) {
    if (required) return `${fieldLabel} is required.`;
    return "";
  }
  const num = parseLocaleDecimal(str);
  if (num === null || !Number.isFinite(num)) {
    return `${fieldLabel} must be a valid number.`;
  }
  if (!allowDecimal && !Number.isInteger(num)) {
    return `${fieldLabel} must be a whole number.`;
  }
  if (num < min) {
    return `${fieldLabel} must be at least ${min}.`;
  }
  if (num > max) {
    return `${fieldLabel} cannot exceed ${max}.`;
  }
  return "";
}

export function normalizePhoneE164(value) {
  const str = String(value ?? "").trim();
  if (!str) return "";
  const digits = str.replace(/\D/g, "");
  if (!digits) return "";
  return str.startsWith("+") ? `+${digits}` : digits;
}

export function validateMobile(value, { required = false } = {}) {
  const str = String(value ?? "").trim();
  if (!str) {
    return required ? "Phone number is required." : "";
  }
  if (hasControlChars(str) || !/^\+?[\d\s\-().]+$/.test(str)) {
    return "Please enter a valid international phone number (digits, optional leading +, spaces, hyphens, or parentheses).";
  }
  if (str.slice(1).includes("+")) {
    return "The '+' prefix may only appear at the beginning of a phone number.";
  }
  const digits = str.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return "Phone number must contain between 7 and 15 digits (international E.164 format).";
  }
  return "";
}

export function validateEmail(value, { required = true } = {}) {
  const str = String(value ?? "").trim().normalize("NFC");
  if (!str) {
    return required ? "Email address is required." : "";
  }
  if (hasControlChars(str) || /[\s<>]/.test(str)) {
    return "Please enter a valid email address without spaces or brackets.";
  }
  const parts = str.split("@");
  if (parts.length !== 2) {
    return "Please enter a valid email address (e.g. name@domain.com).";
  }
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return "Please enter a valid email address.";
  }
  if (
    !domain ||
    domain.length > 253 ||
    !domain.includes(".") ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.includes("..")
  ) {
    return "Please enter a valid email domain (e.g. name@hospital.org).";
  }
  const labels = domain.split(".");
  if (labels.some((lbl) => !lbl || lbl.startsWith("-") || lbl.endsWith("-"))) {
    return "Please enter a valid email domain.";
  }
  return "";
}

export function handleAlphaInput(e, setter) {
  const val = e && e.target !== undefined ? e.target.value : e;
  const safeVal = stripControlChars(val);
  if (typeof setter === "function") {
    setter(safeVal);
  }
  return safeVal;
}

export function handleNumericInput(e, setter, fieldLabel = "Field", showAlert = false, allowDecimal = false) {
  void fieldLabel;
  void showAlert;
  const val = e && e.target !== undefined ? e.target.value : e;
  const raw = String(val ?? "");
  const cleaned = allowDecimal
    ? raw.replace(/[^\d.,\s+\-\u2212٠-٩۰-۹٫٬]/g, "")
    : raw.replace(/[^\d\s٠-٩۰-۹]/g, "");
  if (typeof setter === "function") {
    setter(cleaned);
  }
  return cleaned;
}

export function formatDisplayDate(isoOrDate, locale = "en-GB", options = {}) {
  if (isoOrDate === null || isoOrDate === undefined || isoOrDate === "") {
    return options.fallback ?? "";
  }

  const normalizedLocale =
    locale === "en" ? "en-GB" : locale || "en-GB";

  if (typeof isoOrDate === "string") {
    const trimmed = isoOrDate.trim();
    if (!trimmed) return options.fallback ?? "";
    if (PARTIAL_YEAR_RE.test(trimmed)) {
      return trimmed;
    }
    const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      const utcDate = new Date(Date.UTC(year, month - 1, day));
      if (
        utcDate.getUTCFullYear() === year &&
        utcDate.getUTCMonth() + 1 === month &&
        utcDate.getUTCDate() === day
      ) {
        try {
          return new Intl.DateTimeFormat(normalizedLocale, {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }).format(utcDate);
        } catch {
          return new Intl.DateTimeFormat("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }).format(utcDate);
        }
      }
      return trimmed;
    }
  }

  const parsed = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return typeof isoOrDate === "string" ? isoOrDate : options.fallback ?? "";
  }

  const fmtOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(options.timeZone ? { timeZone: options.timeZone } : {}),
  };

  try {
    return new Intl.DateTimeFormat(normalizedLocale, fmtOptions).format(parsed);
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(parsed);
  }
}

export function cmToFtIn(cmValue) {
  const cm = parseLocaleDecimal(cmValue);
  if (cm === null || cm < 0) return { feet: "", inches: "" };
  const totalInches = cm / 2.54;
  let feet = Math.floor(totalInches / 12);
  let inches = Number((totalInches - feet * 12).toFixed(1));
  if (inches >= 12) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

export function ftInToCm(feetValue, inchesValue = 0) {
  const feet = parseLocaleDecimal(feetValue) ?? 0;
  const inches = parseLocaleDecimal(inchesValue) ?? 0;
  if (feet < 0 || inches < 0) return null;
  return Number(((feet * 12 + inches) * 2.54).toFixed(1));
}

export function kgToLb(kgValue) {
  const kg = parseLocaleDecimal(kgValue);
  if (kg === null || kg < 0) return null;
  return Number((kg * 2.2046226218).toFixed(1));
}

export function lbToKg(lbValue) {
  const lb = parseLocaleDecimal(lbValue);
  if (lb === null || lb < 0) return null;
  return Number((lb / 2.2046226218).toFixed(1));
}

export function convertHeightDisplay(cmValue, targetUnit = "cm") {
  const cm = parseLocaleDecimal(cmValue);
  if (cm === null) return null;
  const normUnit = String(targetUnit || "cm").toLowerCase();
  if (normUnit === "ft_in" || normUnit === "ft/in" || normUnit === "imperial") {
    const { feet, inches } = cmToFtIn(cm);
    const totalInches = Number((cm / 2.54).toFixed(1));
    return {
      value: totalInches,
      feet,
      inches,
      unit: "ft/in",
      siValue: cm,
      siUnit: "cm",
      formatted: `${feet} ft ${inches} in`,
    };
  }
  const rounded = Number(cm.toFixed(1));
  return {
    value: rounded,
    unit: "cm",
    siValue: rounded,
    siUnit: "cm",
    formatted: `${rounded} cm`,
  };
}

export function convertWeightDisplay(kgValue, targetUnit = "kg") {
  const kg = parseLocaleDecimal(kgValue);
  if (kg === null) return null;
  const normUnit = String(targetUnit || "kg").toLowerCase();
  if (normUnit === "lb" || normUnit === "lbs" || normUnit === "imperial") {
    const lbs = kgToLb(kg);
    return {
      value: lbs,
      unit: "lb",
      siValue: Number(kg.toFixed(1)),
      siUnit: "kg",
      formatted: `${lbs} lb`,
    };
  }
  const rounded = Number(kg.toFixed(1));
  return {
    value: rounded,
    unit: "kg",
    siValue: rounded,
    siUnit: "kg",
    formatted: `${rounded} kg`,
  };
}

const LAB_CONVERSION_FACTORS = {
  glucose: { siUnit: "mmol/L", convUnit: "mg/dL", factorSiToConv: 18.016 },
  cholesterol: { siUnit: "mmol/L", convUnit: "mg/dL", factorSiToConv: 38.67 },
  triglycerides: { siUnit: "mmol/L", convUnit: "mg/dL", factorSiToConv: 88.57 },
  creatinine: { siUnit: "umol/L", convUnit: "mg/dL", factorSiToConv: 0.01131 },
  bilirubin: { siUnit: "umol/L", convUnit: "mg/dL", factorSiToConv: 0.05848 },
};

export function convertLabUnitDisplay(value, fromUnit, toUnit, analyte = "glucose") {
  const num = parseLocaleDecimal(value);
  const srcUnit = String(fromUnit || "").trim();
  const dstUnit = String(toUnit || srcUnit).trim();

  if (num === null) {
    return { value: null, unit: srcUnit || "unknown", formatted: "", converted: false, unknownUnit: !srcUnit };
  }
  if (!srcUnit || srcUnit.toLowerCase() === "unknown") {
    return {
      value: num,
      unit: "unknown",
      formatted: `${num} (unit unknown)`,
      converted: false,
      unknownUnit: true,
    };
  }
  if (!dstUnit || srcUnit.toLowerCase() === dstUnit.toLowerCase()) {
    return {
      value: num,
      unit: srcUnit,
      formatted: `${num} ${srcUnit}`,
      converted: false,
      unknownUnit: false,
    };
  }

  const rule = LAB_CONVERSION_FACTORS[String(analyte || "").trim().toLowerCase()];
  if (!rule) {
    return {
      value: num,
      unit: srcUnit,
      formatted: `${num} ${srcUnit}`,
      converted: false,
      unknownUnit: true,
    };
  }

  const srcLow = srcUnit.toLowerCase().replace("µ", "u");
  const dstLow = dstUnit.toLowerCase().replace("µ", "u");
  const siLow = rule.siUnit.toLowerCase();
  const convLow = rule.convUnit.toLowerCase();

  if (srcLow === siLow && dstLow === convLow) {
    const convertedVal = Number((num * rule.factorSiToConv).toFixed(2));
    return {
      value: convertedVal,
      unit: rule.convUnit,
      formatted: `${convertedVal} ${rule.convUnit}`,
      converted: true,
      unknownUnit: false,
    };
  }
  if (srcLow === convLow && dstLow === siLow) {
    const convertedVal = Number((num / rule.factorSiToConv).toFixed(2));
    return {
      value: convertedVal,
      unit: rule.siUnit,
      formatted: `${convertedVal} ${rule.siUnit}`,
      converted: true,
      unknownUnit: false,
    };
  }

  return {
    value: num,
    unit: srcUnit,
    formatted: `${num} ${srcUnit}`,
    converted: false,
    unknownUnit: true,
  };
}
