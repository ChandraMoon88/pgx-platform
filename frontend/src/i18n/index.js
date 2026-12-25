import enJson from "./en.json";
import {
  LANGUAGE_CATALOG,
  REASON_CODE_CATALOG,
  SECTION_10_2_REASON_CODES,
  getReasonCodeDetails,
  getReasonCodeLabel,
  normalizeLangCode,
} from "./reasonCodes";

export {
  LANGUAGE_CATALOG,
  REASON_CODE_CATALOG,
  SECTION_10_2_REASON_CODES,
  getReasonCodeDetails,
  getReasonCodeLabel,
  normalizeLangCode,
};

const UI_LANGUAGE_STORAGE_KEY = "pgx_ui_language";
const DISPLAY_PREFS_STORAGE_KEY = "pgx_display_preferences";

const VALID_WEIGHT_UNITS = new Set(["kg", "lb"]);
const VALID_HEIGHT_UNITS = new Set(["cm", "ft_in"]);
const VALID_LAB_UNIT_SYSTEMS = new Set(["si", "conventional"]);

/**
 * UI chrome catalogs.
 * Note: For es, fr, pt, ar, zh, bn, ta, only UI chrome strings are provided;
 * clinical PGx rule text and unreviewed reason codes fall back to `en` and carry
 * `clinicalTranslationReviewed: false` pending qualified human clinical review.
 */
export const TRANSLATIONS = {
  en: {
    clinical_decision_reporting: "Clinical Decision & Reporting",
    case_worklist: "Case Worklist",
    clinical_decision_support: "Clinical Decision Support",
    review_and_signoff: "Review & Sign-Off",
    reports_and_patient_outputs: "Reports & Patient Outputs",
    consult_note: "Consult Note",
    patient_wallet_card: "Patient Wallet Card",
    patient_demographics: "Patient Demographics",
    full_name: "Full Name",
    patient_id_mrn: "Patient ID / MRN",
    age: "Age",
    sex_at_birth: "Sex at Birth",
    gender_identity: "Gender Identity",
    date_of_birth: "Date of Birth",
    height: "Height",
    weight: "Weight",
    save: "Save",
    cancel: "Cancel",
    close: "Close",
    language_and_units: "Language, Display Units & Timezone",
    clinical_review_pending_notice:
      "Clinical dosing text remains in English until qualified human translation review is completed.",
  },
  hi: {
    clinical_decision_reporting: "क्लिनिकल निर्णय और रिपोर्टिंग",
    case_worklist: "केस कार्यसूची",
    clinical_decision_support: "क्लिनिकल निर्णय सहायता",
    review_and_signoff: "समीक्षा और अनुमोदन",
    reports_and_patient_outputs: "रिपोर्ट और रोगी सारांश",
    consult_note: "परामर्श नोट",
    patient_wallet_card: "रोगी वॉलेट कार्ड",
    patient_demographics: "रोगी जनसांख्यिकी",
    full_name: "पूरा नाम",
    patient_id_mrn: "रोगी आईडी / MRN",
    age: "आयु",
    sex_at_birth: "जन्म के समय लिंग",
    gender_identity: "लैंगिक पहचान",
    date_of_birth: "जन्म तिथि",
    height: "ऊंचाई",
    weight: "वजन",
    save: "सहेजें",
    cancel: "रद्द करें",
    close: "बंद करें",
    language_and_units: "भाषा, प्रदर्शन इकाइयाँ और समय क्षेत्र",
    clinical_review_pending_notice:
      "क्लिनिकल खुराक नियम पाठ योग्य मानव समीक्षा पूरी होने तक मूल स्रोत भाषा में प्रदर्शित रहता है।",
  },
  es: {
    clinical_decision_reporting: "Decisión Clínica e Informes",
    case_worklist: "Lista de Casos",
    clinical_decision_support: "Soporte de Decisiones Clínicas",
    review_and_signoff: "Revisión y Firma",
    reports_and_patient_outputs: "Informes y Salidas para Pacientes",
    consult_note: "Nota de Consulta",
    patient_wallet_card: "Tarjeta de Cartera del Paciente",
    patient_demographics: "Datos Demográficos del Paciente",
    full_name: "Nombre Completo",
    patient_id_mrn: "ID del Paciente / MRN",
    age: "Edad",
    sex_at_birth: "Sexo asignado al nacer",
    gender_identity: "Identidad de género",
    date_of_birth: "Fecha de nacimiento",
    height: "Estatura",
    weight: "Peso",
    save: "Guardar",
    cancel: "Cancelar",
    close: "Cerrar",
    language_and_units: "Idioma, Unidades y Zona Horaria",
    clinical_review_pending_notice:
      "El texto clínico de dosificación permanece en inglés hasta completar la revisión humana calificada.",
  },
  fr: {
    clinical_decision_reporting: "Décision Clinique et Rapports",
    case_worklist: "Liste des Cas",
    clinical_decision_support: "Aide à la Décision Clinique",
    review_and_signoff: "Révision et Signature",
    reports_and_patient_outputs: "Rapports et Documents Patient",
    consult_note: "Note de Consultation",
    patient_wallet_card: "Carte Pharmacogénomique Patient",
    patient_demographics: "Données Démographiques du Patient",
    full_name: "Nom Complet",
    patient_id_mrn: "Identifiant Patient / IPP",
    age: "Âge",
    sex_at_birth: "Sexe assigné à la naissance",
    gender_identity: "Identité de genre",
    date_of_birth: "Date de naissance",
    height: "Taille",
    weight: "Poids",
    save: "Enregistrer",
    cancel: "Annuler",
    close: "Fermer",
    language_and_units: "Langue, Unités et Fuseau Horaire",
    clinical_review_pending_notice:
      "Le texte clinique de posologie reste en anglais jusqu'à validation par une traduction humaine qualifiée.",
  },
  pt: {
    clinical_decision_reporting: "Decisão Clínica e Relatórios",
    case_worklist: "Lista de Casos",
    clinical_decision_support: "Suporte à Decisão Clínica",
    review_and_signoff: "Revisão e Assinatura",
    reports_and_patient_outputs: "Relatórios e Documentos do Paciente",
    consult_note: "Nota de Consulta",
    patient_wallet_card: "Cartão do Paciente",
    patient_demographics: "Dados Demográficos do Paciente",
    full_name: "Nome Completo",
    patient_id_mrn: "ID do Paciente / Prontuário",
    age: "Idade",
    sex_at_birth: "Sexo biológico ao nascer",
    gender_identity: "Identidade de gênero",
    date_of_birth: "Data de nascimento",
    height: "Altura",
    weight: "Peso",
    save: "Salvar",
    cancel: "Cancelar",
    close: "Fechar",
    language_and_units: "Idioma, Unidades e Fuso Horário",
    clinical_review_pending_notice:
      "O texto clínico de dosagem permanece em inglês até a conclusão da revisão humana qualificada.",
  },
  ar: {
    clinical_decision_reporting: "القرار السريري والتقارير",
    case_worklist: "قائمة الحالات",
    clinical_decision_support: "دعم القرار السريري",
    review_and_signoff: "المراجعة والاعتماد",
    reports_and_patient_outputs: "التقارير ومخرجات المريض",
    consult_note: "مذكرة الاستشارة",
    patient_wallet_card: "بطاقة المريض",
    patient_demographics: "البيانات الديموغرافية للمريض",
    full_name: "الاسم الكامل",
    patient_id_mrn: "رقم الملف الطبي / المعرف",
    age: "العمر",
    sex_at_birth: "الجنس عند الولادة",
    gender_identity: "الهوية الجندرية",
    date_of_birth: "تاريخ الميلاد",
    height: "الطول",
    weight: "الوزن",
    save: "حفظ",
    cancel: "إلغاء",
    close: "إغلاق",
    language_and_units: "اللغة ووحدات العرض والمنطقة الزمنية",
    clinical_review_pending_notice:
      "تبقى النصوص السريرية للجرعات باللغة الإنجليزية حتى تكتمل المراجعة البشرية المختصة.",
  },
  zh: {
    clinical_decision_reporting: "临床决策与报告",
    case_worklist: "病例工作列表",
    clinical_decision_support: "临床决策支持",
    review_and_signoff: "审核与签署",
    reports_and_patient_outputs: "报告与患者资料",
    consult_note: "会诊记录",
    patient_wallet_card: "患者随身卡",
    patient_demographics: "患者人口学信息",
    full_name: "姓名",
    patient_id_mrn: "患者编号 / 病历号",
    age: "年龄",
    sex_at_birth: "出生性别",
    gender_identity: "性别认同",
    date_of_birth: "出生日期",
    height: "身高",
    weight: "体重",
    save: "保存",
    cancel: "取消",
    close: "关闭",
    language_and_units: "语言、显示单位与时区",
    clinical_review_pending_notice: "临床用药剂量文本在完成专业人工翻译审核前保持英文显示。",
  },
  bn: {
    clinical_decision_reporting: "ক্লিনিকাল সিদ্ধান্ত ও প্রতিবেদন",
    case_worklist: "কেস কার্যতালিকা",
    clinical_decision_support: "ক্লিনিকাল সিদ্ধান্ত সহায়তা",
    review_and_signoff: "পর্যালোচনা ও স্বাক্ষর",
    reports_and_patient_outputs: "প্রতিবেদন ও রোগীর তথ্য",
    consult_note: "পরামর্শ নোট",
    patient_wallet_card: "রোগীর ওয়ালেট কার্ড",
    patient_demographics: "রোগীর তথ্য",
    full_name: "পূর্ণ নাম",
    patient_id_mrn: "রোগীর আইডি / MRN",
    age: "বয়স",
    sex_at_birth: "জন্মকালীন লিঙ্গ",
    gender_identity: "লিঙ্গ পরিচয়",
    date_of_birth: "জন্ম তারিখ",
    height: "উচ্চতা",
    weight: "ওজন",
    save: "সংরক্ষণ করুন",
    cancel: "বাতিল",
    close: "বন্ধ করুন",
    language_and_units: "ভাষা, প্রদর্শন একক এবং সময় অঞ্চল",
    clinical_review_pending_notice:
      "যোগ্য মানব অনুবাদ পর্যালোচনা সম্পন্ন না হওয়া পর্যন্ত ক্লিনিকাল ডোজিং পাঠ্য ইংরেজিতে প্রদর্শিত হবে।",
  },
  ta: {
    clinical_decision_reporting: "மருத்துவ முடிவு மற்றும் அறிக்கைகள்",
    case_worklist: "வழக்குப் பட்டியல்",
    clinical_decision_support: "மருத்துவ முடிவு ஆதரவு",
    review_and_signoff: "மதிப்பாய்வு மற்றும் கையொப்பம்",
    reports_and_patient_outputs: "அறிக்கைகள் மற்றும் நோயாளி விவரங்கள்",
    consult_note: "ஆலோசனைக் குறிப்பு",
    patient_wallet_card: "நோயாளி அட்டை",
    patient_demographics: "நோயாளி விவரங்கள்",
    full_name: "முழுப் பெயர்",
    patient_id_mrn: "நோயாளி எண் / MRN",
    age: "வயது",
    sex_at_birth: "பிறப்பு பாலினம்",
    gender_identity: "பாலின அடையாளம்",
    date_of_birth: "பிறந்த தேதி",
    height: "உயரம்",
    weight: "எடை",
    save: "சேமி",
    cancel: "ரத்து செய்",
    close: "மூடு",
    language_and_units: "மொழி, அளவீட்டு அலகுகள் மற்றும் நேர மண்டலம்",
    clinical_review_pending_notice:
      "தகுதிவாய்ந்த மனித மொழிபெயர்ப்பு மதிப்பாய்வு முடியும் வரை மருத்துவ மருந்தளவு உரை ஆங்கிலத்தில் காட்டப்படும்.",
  },
};

export const LOCALE_CATALOG_METADATA = Object.fromEntries(
  Object.keys(TRANSLATIONS).map((code) => [
    code,
    {
      ...(LANGUAGE_CATALOG[code] || {}),
      code,
      clinicalTranslationReviewed: Boolean(LANGUAGE_CATALOG[code]?.clinicalTranslationReviewed),
      uiChromeKeysCount: Object.keys(TRANSLATIONS[code]).length,
    },
  ])
);

function detectBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function getAvailableLocales() {
  return Object.keys(TRANSLATIONS);
}

export function isClinicalTranslationReviewed(lang) {
  const norm = normalizeLangCode(lang);
  return Boolean(LANGUAGE_CATALOG[norm]?.clinicalTranslationReviewed);
}

export function getUiLanguage() {
  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
      if (stored) return normalizeLangCode(stored);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return "en";
}

export function applyDocumentLocaleAttributes(lang) {
  const norm = normalizeLangCode(lang);
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = norm;
    document.documentElement.dir = norm === "ar" ? "rtl" : "ltr";
  }
  return norm;
}

function readRawDisplayPrefs() {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    }
  } catch {
    // Ignore invalid JSON in storage
  }
  return {};
}

export function getDisplayPreferences() {
  const stored = readRawDisplayPrefs();
  const language = normalizeLangCode(stored.language || getUiLanguage());
  const weightUnit = VALID_WEIGHT_UNITS.has(stored.weightUnit) ? stored.weightUnit : "kg";
  const heightUnit = VALID_HEIGHT_UNITS.has(stored.heightUnit) ? stored.heightUnit : "cm";
  const labUnitSystem = VALID_LAB_UNIT_SYSTEMS.has(stored.labUnitSystem) ? stored.labUnitSystem : "si";
  const timezone = typeof stored.timezone === "string" && stored.timezone.trim()
    ? stored.timezone.trim()
    : detectBrowserTimezone();

  return {
    language,
    weightUnit,
    heightUnit,
    labUnitSystem,
    timezone,
  };
}

function writeDisplayPreferencesStorage(prefs) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, prefs.language);
      localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota / security errors
  }
}

function dispatchPreferencesChanged(prefs) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new CustomEvent("pgx:preferences-changed", { detail: prefs }));
    } catch {
      // Ignore event dispatch issues in non-standard environments
    }
  }
}

export function setUiLanguage(lang) {
  const norm = applyDocumentLocaleAttributes(lang);
  const current = getDisplayPreferences();
  const next = { ...current, language: norm };
  writeDisplayPreferencesStorage(next);
  dispatchPreferencesChanged(next);
  return norm;
}

export function setDisplayPreferences(partialPrefs = {}) {
  const current = getDisplayPreferences();
  const language = partialPrefs.language !== undefined
    ? normalizeLangCode(partialPrefs.language)
    : current.language;
  const weightUnit = VALID_WEIGHT_UNITS.has(partialPrefs.weightUnit)
    ? partialPrefs.weightUnit
    : current.weightUnit;
  const heightUnit = VALID_HEIGHT_UNITS.has(partialPrefs.heightUnit)
    ? partialPrefs.heightUnit
    : current.heightUnit;
  const labUnitSystem = VALID_LAB_UNIT_SYSTEMS.has(partialPrefs.labUnitSystem)
    ? partialPrefs.labUnitSystem
    : current.labUnitSystem;
  const timezone = typeof partialPrefs.timezone === "string" && partialPrefs.timezone.trim()
    ? partialPrefs.timezone.trim()
    : current.timezone;

  const next = {
    language,
    weightUnit,
    heightUnit,
    labUnitSystem,
    timezone,
  };

  applyDocumentLocaleAttributes(language);
  writeDisplayPreferencesStorage(next);
  dispatchPreferencesChanged(next);
  return next;
}

function lookupNested(obj, key) {
  if (!obj || typeof key !== "string" || !key.includes(".")) return undefined;
  let cur = obj;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in cur) cur = cur[part];
    else return undefined;
  }
  return typeof cur === "string" ? cur : undefined;
}

export function setLocale(lang) {
  return setUiLanguage(lang);
}

export function getLocale() {
  return getUiLanguage();
}

export function formatDate(value, options = { year: "numeric", month: "short", day: "numeric" }, localeOverride = null) {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const loc = localeOverride || getUiLanguage() || "en";
  return new Intl.DateTimeFormat(loc, options).format(d);
}

export function formatNumber(value, options = undefined, localeOverride = null) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  const loc = localeOverride || getUiLanguage() || "en";
  return new Intl.NumberFormat(loc, options).format(n);
}

export function t(key, fallbackOrVars = "", langOverride = null) {
  const isVars = fallbackOrVars && typeof fallbackOrVars === "object";
  const fallback = isVars ? "" : fallbackOrVars;
  const lang = langOverride ? normalizeLangCode(langOverride) : getUiLanguage();
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let out = typeof dict[key] === "string" ? dict[key] : undefined;
  if (out === undefined && typeof TRANSLATIONS.en[key] === "string") out = TRANSLATIONS.en[key];
  if (out === undefined) out = lookupNested(enJson, key);
  if (out === undefined) out = fallback || key;
  if (isVars && typeof out === "string") {
    return out.replace(/\{(\w+)\}/g, (_, k) => (fallbackOrVars[k] !== undefined ? String(fallbackOrVars[k]) : `{${k}}`));
  }
  return out;
}

if (typeof document !== "undefined" && typeof localStorage !== "undefined") {
  applyDocumentLocaleAttributes(getUiLanguage());
}

export default t;
