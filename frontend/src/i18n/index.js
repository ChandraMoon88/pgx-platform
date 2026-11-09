const TRANSLATIONS = {
  en: {
    clinical_decision_reporting: "Clinical Decision & Reporting",
    case_worklist: "Case Worklist",
    clinical_decision_support: "Clinical Decision Support",
    review_and_signoff: "Review & Sign-Off",
    reports_and_patient_outputs: "Reports & Patient Outputs",
    consult_note: "Consult Note",
    patient_wallet_card: "Patient Wallet Card",
  },
};

export function t(key, fallback = "") {
  const lang = (typeof localStorage !== "undefined" && localStorage.getItem("pgx_ui_language")) || "en";
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  return dict[key] || fallback || key;
}

export default t;

