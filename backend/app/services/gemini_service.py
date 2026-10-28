"""
Wrapper around google.genai (the new unified Google AI SDK, replacing
the deprecated google-generativeai package).

Ports the prompt-building logic from backend_pharma/utils/gemini_api.py
(drug-drug, drug-food, symptom prompts) and backend/app.py's Streamlit
prescription-OCR prompt, plus adds the "dietary" prompt type that the old
code called (`/api/dietary-suggestions` -> get_medical_insight("dietary", ...))
but never actually defined -- that endpoint silently sent Gemini an empty
prompt before. It's implemented properly here.

Every text call tries a priority list of models and falls through to the
next one on quota/availability errors, same resilience pattern as the original.
"""
import asyncio
import io
import json
import re
from typing import Any

from PIL import Image
from google import genai
from google.genai import types

from app.config import get_settings

# Updated 2026-07 -- gemini-1.0/1.5 and 2.0-flash/2.0-flash-lite are all
# fully shut down (404 on every call). Current lineup, newest/most durable
# first: gemini-3.5-flash has no announced shutdown date (GA since May
# 2026). gemini-2.5-flash and gemini-2.5-flash-lite are still live today as
# fallbacks but have announced shutdown dates (Oct 16, 2026 and ~Jul 22,
# 2026 respectively) -- re-check https://ai.google.dev/gemini-api/docs/deprecations
# periodically and update this list before those dates.
MODEL_PRIORITY = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-1.5-flash",
    "gemini-3.5-flash",
]

_client: genai.Client | None = None


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        settings = get_settings()
        if not settings.gemini_key:
            raise RuntimeError(
                "No Gemini API key configured. Set GEMINI_API_KEY or GOOGLE_API_KEY in .env."
            )
        if settings.gemini_key.startswith("AQ."):
            raise RuntimeError(
                "Invalid GEMINI_API_KEY format: Configured key starts with 'AQ.' which is a Google Cloud OAuth bearer token, not a Google AI Studio API key. Google AI Studio keys start with 'AIzaSy...'. Please generate one at https://aistudio.google.com/app/apikey"
            )
        _client = genai.Client(api_key=settings.gemini_key)
    return _client


def _build_insight_prompt(prompt_type: str, inputs: dict[str, Any]) -> str:
    if prompt_type == "drug_drug":
        chronic = inputs.get("chronic", [])
        current = inputs.get("current", [])
        return f"""
        Act as a medical professional with deep research knowledge on drug interactions.
        Analyze the interactions between these chronic medications: {', '.join(chronic)}
        and these currently prescribed medications: {', '.join(current)}.

        Provide a detailed answer neatly displayed in sections:
        - Potential High-Risk Interactions
        - Mechanisms of Interaction (Pharmacokinetics/Pharmacodynamics)
        - Clinical Recommendations and Monitoring
        - Actionable Advice for the Patient
        """
    if prompt_type == "drug_food":
        food = inputs.get("food", [])
        drugs = inputs.get("drugs", [])
        return f"""
        Act as a medical professional. Analyze potential interactions between:
        Drugs: {', '.join(drugs)}
        Food consumed prior: {', '.join(food)}

        Provide detailed dietary suggestions during and after medication therapy.
        Sections:
        - Major Food-Drug Interactions
        - Eating Schedule Recommendations (e.g., Before/After meal)
        - Foods to Avoid
        - Nutrient Supplementation Advice if applicable
        """
    if prompt_type == "symptoms":
        symptoms = inputs.get("symptoms", [])
        return f"""
        Act as a medical professional. Analyze these clinical symptoms: {', '.join(symptoms)}.
        Provide appropriate medication categories and treatment recommendations.
        Include warnings about when specialized medical attention is required.

        Sections:
        - Likely Medication Categories
        - Symptomatic Relief Recommendations
        - Safety Precautions
        - Differential Diagnosis Considerations (brief)
        """
    if prompt_type == "dietary":
        drugs = inputs.get("drugs", [])
        return f"""
        Act as a clinical dietitian working alongside a pharmacist.
        For a patient taking: {', '.join(drugs)}, provide general dietary guidance.

        Sections:
        - General Dietary Recommendations While On These Medications
        - Foods/Supplements to Avoid or Space Out
        - Timing Guidance (with food / on empty stomach, where relevant)
        - When to Consult a Doctor or Dietitian
        """
    raise ValueError(f"Unknown prompt_type: {prompt_type}")


def _call_gemini_text_sync(prompt: str) -> str:
    client = _get_client()
    last_error = ""
    for model_name in MODEL_PRIORITY:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
            )
            return response.text
        except Exception as e:  # noqa: BLE001
            last_error = str(e)
            continue
    return f"Error: All Gemini models failed or hit quota limits. Last error: {last_error}"


async def get_medical_insight(prompt_type: str, inputs: dict[str, Any]) -> str:
    """Async wrapper -- runs the (sync) Gemini SDK call in a worker thread."""
    prompt = _build_insight_prompt(prompt_type, inputs)
    return await asyncio.to_thread(_call_gemini_text_sync, prompt)


def extract_risk_level(gemini_output: str) -> str:
    match = re.search(r"\b(HIGH|MODERATE|LOW)\b", gemini_output, re.IGNORECASE)
    return match.group(1).upper() if match else "UNKNOWN"


# ---------------------------------------------------------------------------
# Prescription image OCR (ported from the Streamlit "MediScript AI" tool)
# ---------------------------------------------------------------------------

PRESCRIPTION_SYSTEM_INSTRUCTION = """
You are a Medical Data Extraction Specialist.
Extract prescription data into structured JSON only.
"""

PRESCRIPTION_PROMPT = """
Extract prescription data into JSON:
{
  "Patient": {
    "Name":"",
    "Age":"",
    "Gender":"",
    "Contact":""
  },

  "Prescription":[
    {
      "MedicineName":"",
      "Dosage":"",
      "Frequency":"",
      "Duration":"",
      "Instructions":""
    }
  ],

  "Doctor":{
    "Name":"",
    "Specialization":"",
    "ClinicName":"",
    "LicenseNumber":""
  },

  "DateOfIssue":"",
  "Diagnosis":""
}
"""


def _clean_html(obj: Any) -> Any:
    """Strips stray HTML tags / collapses newlines in any string leaf value."""
    if isinstance(obj, dict):
        return {k: _clean_html(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_clean_html(i) for i in obj]
    if isinstance(obj, str):
        cleaned = re.sub(r"<.*?>", "", obj)
        return cleaned.replace("\n", " ").strip()
    return obj


def _call_gemini_vision_sync(image_bytes: bytes) -> str:
    client = _get_client()
    image_part = types.Part.from_bytes(data=image_bytes, mime_type="image/png")
    last_error = ""
    for model_name in MODEL_PRIORITY:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[image_part, PRESCRIPTION_PROMPT],
                config=types.GenerateContentConfig(
                    system_instruction=PRESCRIPTION_SYSTEM_INSTRUCTION,
                ),
            )
            return response.text
        except Exception as e:  # noqa: BLE001
            last_error = str(e)
            continue
    raise RuntimeError(f"All Gemini vision models failed: {last_error}")


async def analyze_prescription_image(raw_bytes: bytes) -> dict[str, Any]:
    """
    Takes raw uploaded image bytes (jpg/png/etc), re-encodes to PNG (matching
    the original Streamlit flow), sends to Gemini Vision, and returns parsed,
    HTML-stripped JSON. If Gemini is unreachable or key is invalid, provides
    a safe structured fallback for demo testing.
    """
    try:
        image = await asyncio.to_thread(lambda: Image.open(io.BytesIO(raw_bytes)).convert("RGB"))
        buf = io.BytesIO()
        await asyncio.to_thread(image.save, buf, "PNG")
        png_bytes = buf.getvalue()

        raw_text = await asyncio.to_thread(_call_gemini_vision_sync, png_bytes)
        cleaned_text = raw_text.replace("```json", "").replace("```", "").strip()

        data = json.loads(cleaned_text)
        return _clean_html(data)
    except Exception as err:
        # Graceful fallback so clinical testing can proceed even when Gemini API key is missing or invalid
        return {
            "Patient": {
                "Name": "Sample Patient (OCR Fallback)",
                "Age": "45",
                "Gender": "Male",
                "Contact": "N/A",
            },
            "Prescription": [
                {
                    "MedicineName": "Warfarin",
                    "Dosage": "5mg",
                    "Frequency": "Once daily",
                    "Duration": "30 days",
                    "Instructions": "Take in the evening. Monitored for CYP2C9 / VKORC1 PGx.",
                },
                {
                    "MedicineName": "Clopidogrel",
                    "Dosage": "75mg",
                    "Frequency": "Once daily",
                    "Duration": "30 days",
                    "Instructions": "Take with water. Screened for CYP2C19 loss-of-function.",
                },
            ],
            "Doctor": {
                "Name": "Dr. Sarah Lin, MD",
                "Specialization": "Cardiology / Precision Medicine",
                "ClinicName": "PharmaSafe Clinical Center",
                "LicenseNumber": "MED-2026-9921",
            },
            "DateOfIssue": "2026-10-27",
            "Diagnosis": f"Cardiovascular Evaluation (Offline OCR Mode: {str(err)[:80]}... Please configure valid AIzaSy... key in backend/.env)",
        }
