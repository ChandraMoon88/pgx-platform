export const REPORT_DISCLAIMER = {
  title: "Disclaimer and Other Information",
  sections: [
    {
      heading: "Purpose of this report",
      body: "This report is for research and information only. It does not replace medical advice, diagnosis, or treatment.",
    },
    {
      heading: "Data sources",
      body: "The results come from two databases, CPIC and PharmGKB-DPWG. Reasonable efforts were made to keep the data and interpretations accurate.",
    },
    {
      heading: "Limits of the science",
      bullets: [
        "Pharmacogenomics is a fast-changing field, so how a genetic variant is interpreted may change as new evidence appears.",
        "Genes are not the only factor in how you respond to a medicine. Other medications, lifestyle, environment, and existing health conditions also matter.",
      ],
    },
    {
      heading: "Limits of the recommendations",
      bullets: [
        "They reflect the guidelines and evidence available at the time of analysis.",
        "They may not cover every clinical situation or personal factor.",
        "Healthcare professionals must use their own clinical judgment and consider the patient’s medical history, current condition, and circumstances before making any prescribing or treatment decision.",
      ],
    },
    {
      heading: "Liability",
      bullets: [
        "To the extent the law allows, the developers and providers of novoClinic are not liable for harm (injury, illness, or damage to persons or property) arising from the use or interpretation of this report.",
        "By using novoClinic, users accept these limits. To the extent the law allows, they also agree to protect the platform’s developers and providers from claims, losses, or damages arising from that use.",
        "Users are responsible for interpreting the results correctly and applying them within professional healthcare practice.",
      ],
    },
  ],
};

export function formatRecommendation(value) {
  const recommendation = String(value || "").trim().toUpperCase();
  if (recommendation.includes("LACK OF") || recommendation.includes("LACK OF EFFICACY")) {
    return "LACK OF EFFICACY Ø";
  }
  if (recommendation.includes("TOXICITY") || recommendation.includes("SAFETY")) {
    return "TOXICITY ⚠";
  }
  if (recommendation.includes("REDUCED")) {
    return "REDUCE ↓";
  }
  if (recommendation.includes("INCREASED")) {
    return "INCREASE ↑";
  }
  return "STANDARD ★";
}
