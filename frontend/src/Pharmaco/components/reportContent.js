export const REPORT_DISCLAIMER = {
  title: "Disclaimer and Other Information",
  sections: [
    {
      heading: "Purpose of this report",
      body: "This report is for research and clinical informational purposes only. It does not replace independent professional medical advice, clinical diagnosis, or treatment decisions.",
    },
    {
      heading: "Data sources",
      body: "The results are curated from peer-reviewed evidence and clinical guidelines published by CPIC (Clinical Pharmacogenetics Implementation Consortium) and DPWG (Dutch Pharmacogenetics Working Group). Reasonable efforts have been taken to ensure data and guideline interpretation accuracy.",
    },
    {
      heading: "Limits of the science",
      paragraphs: [
        "Pharmacogenomics is a rapidly evolving medical science; the interpretation of specific genetic variants may change as newer evidence and clinical studies are established.",
        "An individual's response to medication depends on multiple clinical factors beyond genetics alone, including concomitant medications, hepatic and renal function, lifestyle, nutrition, age, and existing comorbidities.",
      ],
    },
    {
      heading: "Limits of the recommendations",
      paragraphs: [
        "These clinical recommendations reflect evidence-based guidelines available at the time of genetic analysis.",
        "Guideline recommendations may not cover every unique clinical situation or personalized health factor.",
        "Healthcare professionals must exercise independent clinical judgment, reviewing the patient's comprehensive medical history, concurrent treatments, and acute conditions before prescribing.",
      ],
    },
    {
      heading: "Liability & Platform Terms",
      paragraphs: [
        "To the fullest extent permitted by applicable law, the developers and providers of PharmaSafe PGx™ and Tectum Techno Space Private Limited are not liable for direct, indirect, or consequential harm arising from the clinical use or interpretation of this report.",
        "By utilizing PharmaSafe PGx™, healthcare providers acknowledge these guidelines and affirm that therapeutic decisions remain the sole professional responsibility of the attending clinician.",
        "Users are responsible for validating findings against current CPIC/DPWG guidelines and institutional clinical protocols.",
      ],
    },
  ],
};

export function formatRecommendation(value) {
  const rec = String(value || "").trim().toUpperCase();
  if (rec.includes("LACK") || rec.includes("INEFFIC") || rec.includes("EFFICACY")) {
    return "LACK OF EFFICACY Ø";
  }
  if (rec.includes("TOXIC") || rec.includes("SAFETY")) {
    return "TOXICITY ⚠";
  }
  if (rec.includes("REDUC")) {
    return "REDUCE ↓";
  }
  if (rec.includes("INCREAS")) {
    return "INCREASE ↑";
  }
  return "STANDARD ★";
}

export function getRecommendationDetails(value) {
  const rec = String(value || "").trim().toUpperCase();
  if (rec.includes("LACK") || rec.includes("INEFFIC") || rec.includes("EFFICACY")) {
    return {
      label: "LACK OF EFFICACY",
      symbol: "Ø",
      fullText: "LACK OF EFFICACY Ø",
      type: "lack_of_efficacy",
      textColor: "#991B1B",
      bgColor: "#FEE2E2",
      borderColor: "#DC2626",
    };
  }
  if (rec.includes("TOXIC") || rec.includes("SAFETY")) {
    return {
      label: "TOXICITY",
      symbol: "⚠",
      fullText: "TOXICITY ⚠",
      type: "toxicity",
      textColor: "#991B1B",
      bgColor: "#FEE2E2",
      borderColor: "#DC2626",
    };
  }
  if (rec.includes("REDUC")) {
    return {
      label: "REDUCE",
      symbol: "↓",
      fullText: "REDUCE ↓",
      type: "reduce",
      textColor: "#9A3412",
      bgColor: "#FFEDD5",
      borderColor: "#EA580C",
    };
  }
  if (rec.includes("INCREAS")) {
    return {
      label: "INCREASE",
      symbol: "↑",
      fullText: "INCREASE ↑",
      type: "increase",
      textColor: "#9A3412",
      bgColor: "#FFEDD5",
      borderColor: "#EA580C",
    };
  }
  return {
    label: "STANDARD",
    symbol: "★",
    fullText: "STANDARD ★",
    type: "standard",
    textColor: "#14532D",
    bgColor: "#DCFCE7",
    borderColor: "#16A34A",
  };
}
