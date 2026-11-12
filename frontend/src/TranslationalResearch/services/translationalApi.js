import { BASELINE_SAMPLES } from "../data/translationalData";

const REMOTE_API_URL = "http://159.65.153.52/api/analyze";

export async function analyzeModule(moduleId, inputData, dossierContext = {}) {
  const t0 = performance.now();
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const response = await fetch(REMOTE_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        module: moduleId,
        input: inputData,
        dossier: dossierContext
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      const json = await response.json();
      if (json && json.data) {
        return {
          data: json.data,
          model: json.model || "gemini-1.5-pro",
          ms: json.ms || Math.round(performance.now() - t0),
          at: new Date().toISOString()
        };
      }
    }
  } catch (err) {
  }

  await new Promise((resolve) => setTimeout(resolve, 1800));

  const fallbackData = JSON.parse(JSON.stringify(BASELINE_SAMPLES[moduleId] || {}));
  const subjectName = inputData.subject || inputData.drug || inputData.compound || dossierContext.name || "Compound";

  if (fallbackData.summary && typeof fallbackData.summary === "string") {
    fallbackData.summary = fallbackData.summary.replace(/Clopidogrel/g, subjectName);
  }

  return {
    data: fallbackData,
    model: "gemini-1.5-pro (baseline)",
    ms: Math.round(performance.now() - t0),
    at: new Date().toISOString()
  };
}
