import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import {
  cmToFtIn,
  convertAgeToYears,
  convertHeightDisplay,
  convertLabUnitDisplay,
  convertWeightDisplay,
  formatDisplayDate,
  ftInToCm,
  handleAlphaInput,
  handleNumericInput,
  isAlphabeticOnly,
  isNumericOnly,
  kgToLb,
  lbToKg,
  normalizeMrn,
  normalizePersonName,
  normalizePhoneE164,
  parseLocaleDecimal,
  validateAge,
  validateAlphanumericId,
  validateDob,
  validateEmail,
  validateMobile,
  validateMrn,
  validateName,
  validateNumeric,
} from "../utils/validators";
import {
  LANGUAGE_CATALOG,
  LOCALE_CATALOG_METADATA,
  REASON_CODE_CATALOG,
  SECTION_10_2_REASON_CODES,
  getAvailableLocales,
  getDisplayPreferences,
  getReasonCodeDetails,
  getReasonCodeLabel,
  isClinicalTranslationReviewed,
  setDisplayPreferences,
  setUiLanguage,
  t,
} from "../i18n";

const mockSavePatientProfile = vi.fn();
const mockSignup = vi.fn();
const mockUpdateProfile = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams()],
  Link: ({ children, to, ...props }) => React.createElement("a", { href: to, ...props }, children),
}));

vi.mock("../context/PatientContext", () => ({
  usePatient: () => ({
    patientInfo: null,
    savePatientProfile: mockSavePatientProfile,
  }),
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: 42,
      name: "Dr. Synthetic Clinician",
      email: "synth@clinic.example",
      role: "user",
      mobile: "+442079460958",
      clinical_center: "Synthetic Care Center",
      analysis_count: 1,
      analysis_limit: 5,
    },
    isAdmin: false,
    signup: mockSignup,
    updateProfile: mockUpdateProfile,
  }),
}));

import PatientRegistration from "../Registration/PatientRegistration";
import Signup from "../Home/Signup";
import UserProfileModal from "../Layout/UserProfileModal";

describe("Global Readiness Validators", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
  });

  it("accepts Unicode names across Latin diacritics, Arabic, Devanagari, CJK, apostrophes, mononyms, and suffixes while normalizing to NFC", () => {
    const unicodeNames = [
      "José María Núñez-Sánchez",
      "محمد بن سلمان",
      "आर्यन शर्मा",
      "李小龍",
      "O'Brien",
      "D’Angelo",
      "Cher", // mononym
      "Suharto", // mononym
      "अर्जुन", // non-Latin mononym
      "Jean-Luc III",
      "Patient 2",
    ];

    unicodeNames.forEach((sample) => {
      expect(validateName(sample, "Full Name")).toBe("");
      expect(isAlphabeticOnly(sample)).toBe(true);
    });

    // NFD decomposed e + combining acute accent normalizes to NFC é
    const nfd = "Jose\u0301";
    const nfc = normalizePersonName(nfd);
    expect(nfc).toBe("José");
    expect(nfc.length).toBe(4);
    expect(validateName(nfd, "Full Name")).toBe("");

    // Rejects only control characters and < / > markup
    expect(validateName("Bad\u0000Name", "Full Name")).toMatch(/control characters/i);
    expect(validateName("<script>alert(1)</script>", "Full Name")).toMatch(/markup/i);
    expect(validateName("Jane>Doe", "Full Name")).toMatch(/markup/i);
    expect(validateName("   ", "Full Name")).toMatch(/required/i);

    // handleAlphaInput never calls alert and does not strip digits or Unicode
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const setter = vi.fn();
    handleAlphaInput({ target: { value: "María 2" } }, setter);
    expect(setter).toHaveBeenCalledWith("María 2");
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("validates neonatal age 0, days/weeks/months/years, upper limit 130, and partial YYYY DOB", () => {
    expect(validateAge(0, "years")).toBe("");
    expect(validateAge("0", "years")).toBe("");
    expect(validateAge(14, "days")).toBe("");
    expect(validateAge("6", "weeks")).toBe("");
    expect(validateAge("1,5", "months")).toBe("");
    expect(validateAge(130, "years")).toBe("");

    expect(validateAge(-1, "years")).toMatch(/negative/i);
    expect(validateAge(131, "years")).toMatch(/130 years/i);
    expect(validateAge("abc", "years")).toMatch(/valid number/i);

    expect(convertAgeToYears(0, "years")).toBe(0);
    expect(convertAgeToYears(14, "days")).toBe(0);
    expect(convertAgeToYears(18, "months")).toBe(1);

    expect(validateDob("")).toBe("");
    expect(validateDob("1988")).toBe("");
    expect(validateDob("2026-12-15")).toBe("");
    expect(validateDob("2026-02-30")).toMatch(/valid calendar date/i);
    expect(validateDob("1850")).toMatch(/1900/);
  });

  it("parses decimal-comma, thousands separators, negative formats, and Arabic-Indic numerals", () => {
    expect(parseLocaleDecimal("1,5")).toBe(1.5);
    expect(parseLocaleDecimal("1.234,56")).toBe(1234.56);
    expect(parseLocaleDecimal("1,234.56")).toBe(1234.56);
    expect(parseLocaleDecimal("1 234,5")).toBe(1234.5);
    expect(parseLocaleDecimal("-1,5")).toBe(-1.5);
    expect(parseLocaleDecimal("−2,75")).toBe(-2.75);
    expect(parseLocaleDecimal("١٫٥")).toBe(1.5);
    expect(parseLocaleDecimal("0")).toBe(0);
    expect(parseLocaleDecimal("not-a-number")).toBeNull();

    expect(isNumericOnly("1,5", true)).toBe(true);
    expect(validateNumeric("1,5", "Weight", { min: 0.2, max: 500, allowDecimal: true })).toBe("");
    expect(validateNumeric("0", "Count", { min: 0, max: 10, required: true, allowDecimal: false })).toBe("");

    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const setter = vi.fn();
    handleNumericInput({ target: { value: "3,45" } }, setter, "Weight", true, true);
    expect(setter).toHaveBeenCalledWith("3,45");
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("accepts 64-char free-text MRN without ASCII-alphanumeric restriction", () => {
    const exact64 = "MRN-東京/2026:αβγ-" + "X".repeat(64 - "MRN-東京/2026:αβγ-".length);
    expect(exact64.length).toBe(64);
    expect(validateMrn(`  ${exact64}  `)).toBe("");
    expect(validateAlphanumericId(exact64)).toBe("");
    expect(normalizeMrn(`  ${exact64}  `)).toBe(exact64);

    const tooLong = exact64 + "Z";
    expect(validateMrn(tooLong)).toMatch(/64 characters/i);
    expect(validateMrn("MRN\u0007BAD")).toMatch(/control characters/i);
  });

  it("validates international E.164 phone numbers and IDN email addresses", () => {
    expect(validateMobile("")).toBe("");
    expect(validateMobile("", { required: true })).toMatch(/required/i);
    expect(validateMobile("+44 20 7946 0958")).toBe("");
    expect(validateMobile("+91-98765-43210")).toBe("");
    expect(validateMobile("(555) 234-5678")).toBe("");
    expect(validateMobile("123")).toMatch(/7 and 15 digits/i);
    expect(normalizePhoneE164("+44 (20) 7946-0958")).toBe("+442079460958");

    expect(validateEmail("clinician@hospital.org")).toBe("");
    expect(validateEmail("डॉक्टर@उदाहरण.भारत")).toBe("");
    expect(validateEmail("üser@münchen.de")).toBe("");
    expect(validateEmail("bad email@example.com")).toMatch(/valid email/i);
  });

  it("formats dates unambiguously and shifts timestamps cleanly across timezones around midnight UTC", () => {
    expect(formatDisplayDate("2026-12-15", "en")).toBe("15 Dec 2026");
    expect(formatDisplayDate("1985", "en")).toBe("1985");

    // 23:30 UTC on Dec 15 is still Dec 15 in UTC/America_New_York, but Dec 16 in Asia/Kolkata (+05:30)
    const midnightBoundaryIso = "2026-12-15T23:30:00Z";
    const utcFormatted = formatDisplayDate(midnightBoundaryIso, "en", { timeZone: "UTC" });
    const nyFormatted = formatDisplayDate(midnightBoundaryIso, "en", { timeZone: "America/New_York" });
    const istFormatted = formatDisplayDate(midnightBoundaryIso, "en", { timeZone: "Asia/Kolkata" });

    expect(utcFormatted).toBe("15 Dec 2026");
    expect(nyFormatted).toBe("15 Dec 2026");
    expect(istFormatted).toBe("16 Dec 2026");
  });

  it("converts height, weight, and lab units cleanly and flags unknown lab units", () => {
    const hImperial = convertHeightDisplay(172, "ft/in");
    expect(hImperial.unit).toBe("ft/in");
    expect(hImperial.feet).toBe(5);
    expect(hImperial.inches).toBeCloseTo(7.7, 1);
    expect(ftInToCm(5, 7.7)).toBeCloseTo(172, 0);
    expect(cmToFtIn(172).feet).toBe(5);

    const wImperial = convertWeightDisplay(68, "lb");
    expect(wImperial.unit).toBe("lb");
    expect(wImperial.value).toBeCloseTo(149.9, 1);
    expect(lbToKg(kgToLb(68))).toBeCloseTo(68, 0);

    const glucoseConv = convertLabUnitDisplay("5,5", "mmol/L", "mg/dL", "glucose");
    expect(glucoseConv.converted).toBe(true);
    expect(glucoseConv.unknownUnit).toBe(false);
    expect(glucoseConv.value).toBeCloseTo(99.09, 1);

    const unknownLab = convertLabUnitDisplay("10", "", "mg/dL", "glucose");
    expect(unknownLab.unknownUnit).toBe(true);
    expect(unknownLab.unit).toBe("unknown");
  });
});

describe("Global Readiness i18n, RTL & Section 10.2 Reason Codes", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
  });

  it("exposes all 9 configured locales and marks unreviewed languages as pending human review", () => {
    const locales = getAvailableLocales();
    expect(locales).toEqual(["en", "hi", "es", "fr", "pt", "ar", "zh", "bn", "ta"]);

    expect(isClinicalTranslationReviewed("en")).toBe(true);
    ["es", "fr", "pt", "ar", "zh", "bn", "ta"].forEach((code) => {
      expect(LOCALE_CATALOG_METADATA[code].clinicalTranslationReviewed).toBe(false);
      expect(isClinicalTranslationReviewed(code)).toBe(false);
      expect(LANGUAGE_CATALOG[code].clinicalTranslationReviewed).toBe(false);
    });
  });

  it("toggles document RTL direction for Arabic and persists display preferences", () => {
    expect(setUiLanguage("ar")).toBe("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(t("patient_demographics")).toBe("البيانات الديموغرافية للمريض");

    const updated = setDisplayPreferences({
      language: "en",
      weightUnit: "lb",
      heightUnit: "ft_in",
      labUnitSystem: "conventional",
      timezone: "Asia/Kolkata",
    });
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(updated).toEqual({
      language: "en",
      weightUnit: "lb",
      heightUnit: "ft_in",
      labUnitSystem: "conventional",
      timezone: "Asia/Kolkata",
    });
    expect(getDisplayPreferences()).toEqual(updated);
  });

  it("ships all 14 Section 10.2 reason codes in en and hi and falls back cleanly for unreviewed locales", () => {
    expect(SECTION_10_2_REASON_CODES).toHaveLength(14);
    expect(Object.keys(REASON_CODE_CATALOG)).toHaveLength(14);

    SECTION_10_2_REASON_CODES.forEach((code) => {
      const enText = getReasonCodeLabel(code, "en");
      const hiText = getReasonCodeLabel(code, "hi");
      expect(typeof enText).toBe("string");
      expect(enText.length).toBeGreaterThan(15);
      expect(enText).not.toBe(code);

      expect(typeof hiText).toBe("string");
      expect(hiText.length).toBeGreaterThan(15);
      expect(hiText).not.toBe(enText);

      // Unreviewed languages (e.g. Arabic / Spanish) fall back cleanly to English without machine-translated clinical text
      const arDetails = getReasonCodeDetails(code, "ar");
      expect(arDetails.label).toBe(enText);
      expect(arDetails.fallbackUsed).toBe(true);
      expect(arDetails.effectiveLanguage).toBe("en");
      expect(arDetails.clinicalTranslationReviewed).toBe(false);
      expect(arDetails.pendingHumanReview).toBe(true);
    });
  });
});

describe("Global Readiness Forms & Preferences UI", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
    mockSavePatientProfile.mockReset().mockResolvedValue({});
    mockSignup.mockReset().mockResolvedValue({ pending_approval: true, message: "Pending approval." });
    mockUpdateProfile.mockReset().mockResolvedValue({});
    mockNavigate.mockReset();
  });

  it("PatientRegistration accepts Unicode mononym, 64-char MRN, neonatal age 0 days, decimal-comma weight, unit toggle, and uses inline role=alert", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});

    render(React.createElement(PatientRegistration));

    // Submitting blank triggers inline role="alert" banner instead of window.alert
    fireEvent.click(screen.getByRole("button", { name: /Save Patient Demographics/i }));
    expect(screen.getByTestId("registration-error-banner")).toHaveAttribute("role", "alert");
    expect(alertSpy).not.toHaveBeenCalled();

    const mrn64 = "MRN-東京/2026:" + "A".repeat(64 - "MRN-東京/2026:".length);
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "अर्जुन" } });
    fireEvent.change(screen.getByLabelText(/Patient ID \/ MRN/i), { target: { value: mrn64 } });
    fireEvent.change(screen.getByLabelText(/^Age \(/i), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/Age Unit/i), { target: { value: "days" } });
    fireEvent.change(screen.getByLabelText(/Sex at Birth/i), { target: { value: "Unknown" } });
    fireEvent.change(screen.getByLabelText(/Gender Identity/i), { target: { value: "Non-binary" } });
    fireEvent.change(screen.getByLabelText(/^Height$/i), { target: { value: "50,5" } });
    fireEvent.change(screen.getByLabelText(/^Weight$/i), { target: { value: "3,4" } });

    // Toggle height unit to ft/in and back to cm
    fireEvent.click(screen.getByRole("button", { name: "ft/in" }));
    expect(screen.getByText(/Stored in SI as/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "cm" }));

    // Toggle weight unit to lb and back to kg to confirm edge conversion
    fireEvent.click(screen.getByRole("button", { name: "lb" }));
    expect(screen.getByText(/Stored in SI as/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "kg" }));

    fireEvent.click(screen.getByRole("button", { name: /Save Patient Demographics/i }));

    await waitFor(() => expect(mockSavePatientProfile).toHaveBeenCalledTimes(1));
    const saved = mockSavePatientProfile.mock.calls[0][0];
    expect(saved.name).toBe("अर्जुन");
    expect(saved.mrn).toBe(mrn64);
    expect(saved.age).toBe(0);
    expect(saved.age_value).toBe(0);
    expect(saved.age_unit).toBe("days");
    expect(saved.sex_at_birth).toBe("Unknown");
    expect(saved.gender_identity).toBe("Non-binary");
    expect(saved.height).toBeCloseTo(50.5, 0);
    expect(saved.weight).toBeCloseTo(3.4, 1);
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("Signup accepts Unicode name, international E.164 phone, optional empty address, and uses inline role=alert", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(React.createElement(Signup));

    fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));
    expect(screen.getByTestId("signup-error-banner")).toHaveAttribute("role", "alert");
    expect(alertSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "José María Núñez" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "jose.nunez@hospital.org" } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: "+34 911 23 45 67" } });
    fireEvent.change(screen.getByLabelText(/^Password \*/i), { target: { value: "SecurePass!9" } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: "SecurePass!9" } });

    fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));

    await waitFor(() => expect(mockSignup).toHaveBeenCalledTimes(1));
    expect(mockSignup).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "José María Núñez",
        email: "jose.nunez@hospital.org",
        mobile: "+34911234567",
        address: "",
      })
    );
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("UserProfileModal toggles Arabic RTL immediately, saves display units/timezone, and accepts Unicode names + E.164 phone", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(React.createElement(UserProfileModal, { isOpen: true, onClose: vi.fn() }));

    const langSelect = screen.getByLabelText(/^Language \(/i);
    fireEvent.change(langSelect, { target: { value: "ar" } });
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");

    fireEvent.change(screen.getByLabelText(/Height \/ Weight Units/i), { target: { value: "imperial" } });
    fireEvent.change(screen.getByLabelText(/Lab Units/i), { target: { value: "conventional" } });
    fireEvent.change(screen.getByLabelText(/Timezone/i), { target: { value: "Asia/Riyadh" } });

    expect(getDisplayPreferences()).toEqual({
      language: "ar",
      heightUnit: "ft_in",
      weightUnit: "lb",
      labUnitSystem: "conventional",
      timezone: "Asia/Riyadh",
    });

    fireEvent.click(screen.getByRole("button", { name: /Edit Profile Details/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "محمد الفاروق" } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: "+966 11 234 5678" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile Changes/i }));

    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "محمد الفاروق",
        mobile: "+966112345678",
      })
    );
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});
