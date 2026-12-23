import asyncio
import io
import json
import random
import re
import threading
import time
from typing import Any

from PIL import Image
from google import genai
from google.genai import types

from app.config import get_settings
from app.services.prescription_ocr_service import parse_prescription_image_local

_CIRCUIT_LOCK = threading.Lock()
_CIRCUIT_STATE: dict[str, Any] = {
    "consecutive_failures": 0,
    "opened_until": 0.0,
    "last_error": "",
    "last_model": "",
}


def get_model_priority() -> list[str]:
    settings = get_settings()
    primary = (getattr(settings, "GEMINI_PRIMARY_MODEL", None) or "gemini-2.5-flash").strip()
    fallbacks_raw = getattr(settings, "GEMINI_FALLBACK_MODELS", "gemini-2.5-flash-lite,gemini-2.0-flash") or ""
    candidates = [primary] + [m.strip() for m in fallbacks_raw.split(",") if m.strip()]
    deduped: list[str] = []
    for m in candidates:
        if "1.5" in m:
            continue
        if m not in deduped:
            deduped.append(m)
    return deduped or ["gemini-2.5-flash", "gemini-2.0-flash"]


MODEL_PRIORITY = get_model_priority()


def get_ai_runtime_status() -> dict[str, Any]:
    settings = get_settings()
    now = time.monotonic()
    with _CIRCUIT_LOCK:
        is_open = float(_CIRCUIT_STATE["opened_until"]) > now
        return {
            "configured": bool(settings.gemini_key),
            "models": get_model_priority(),
            "circuit_state": "open" if is_open else "closed",
            "consecutive_failures": int(_CIRCUIT_STATE["consecutive_failures"]),
            "timeout_seconds": float(getattr(settings, "GEMINI_TIMEOUT_SECONDS", 30.0)),
        }


def reset_ai_circuit_breaker() -> None:
    with _CIRCUIT_LOCK:
        _CIRCUIT_STATE["consecutive_failures"] = 0
        _CIRCUIT_STATE["opened_until"] = 0.0
        _CIRCUIT_STATE["last_error"] = ""


def _circuit_is_open() -> bool:
    with _CIRCUIT_LOCK:
        return float(_CIRCUIT_STATE["opened_until"]) > time.monotonic()


def _record_ai_success(model_name: str) -> None:
    with _CIRCUIT_LOCK:
        _CIRCUIT_STATE["consecutive_failures"] = 0
        _CIRCUIT_STATE["opened_until"] = 0.0
        _CIRCUIT_STATE["last_model"] = model_name
        _CIRCUIT_STATE["last_error"] = ""


def _record_ai_failure(err: str) -> None:
    settings = get_settings()
    threshold = max(1, int(getattr(settings, "GEMINI_CIRCUIT_BREAKER_THRESHOLD", 5)))
    reset_secs = max(5, int(getattr(settings, "GEMINI_CIRCUIT_RESET_SECONDS", 60)))
    with _CIRCUIT_LOCK:
        _CIRCUIT_STATE["consecutive_failures"] = int(_CIRCUIT_STATE["consecutive_failures"]) + 1
        _CIRCUIT_STATE["last_error"] = err[:300]
        if _CIRCUIT_STATE["consecutive_failures"] >= threshold:
            _CIRCUIT_STATE["opened_until"] = time.monotonic() + reset_secs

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


_PHI_PATTERNS = (
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    (re.compile(r"\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{10})\b"), "[REDACTED_PHONE]"),
    (re.compile(r"\b(?:MRN|ID|SSN)\s*[:#-]?\s*[A-Za-z0-9-]{4,20}\b", re.IGNORECASE), "[REDACTED_ID]"),
    (re.compile(r"\b(?:Patient|Name|DOB|Date of Birth)\s*[:=-]\s*[^\n,;]{2,60}", re.IGNORECASE), "[REDACTED_PHI]"),
)


def redact_identifiers(text: str) -> str:
    cleaned = text or ""
    for pattern, repl in _PHI_PATTERNS:
        cleaned = pattern.sub(repl, cleaned)
    return cleaned


def _build_insight_prompt(prompt_type: str, inputs: dict[str, Any]) -> str:
    def _clean_terms(vals: Any) -> str:
        return ", ".join(redact_identifiers(str(v)) for v in (vals or []))

    if prompt_type == "drug_drug":
        return f"""
        Act as a medical professional with deep research knowledge on drug interactions.
        Analyze the interactions between these chronic medications: {_clean_terms(inputs.get('chronic'))}
        and these currently prescribed medications: {_clean_terms(inputs.get('current'))}.

        Provide a detailed answer neatly displayed in sections:
        - Potential High-Risk Interactions
        - Mechanisms of Interaction (Pharmacokinetics/Pharmacodynamics)
        - Clinical Recommendations and Monitoring
        - Actionable Advice for the Patient
        """
    if prompt_type == "drug_food":
        return f"""
        Act as a medical professional. Analyze potential interactions between:
        Drugs: {_clean_terms(inputs.get('drugs'))}
        Food consumed prior: {_clean_terms(inputs.get('food'))}

        Provide detailed dietary suggestions during and after medication therapy.
        Sections:
        - Major Food-Drug Interactions
        - Eating Schedule Recommendations (e.g., Before/After meal)
        - Foods to Avoid
        - Nutrient Supplementation Advice if applicable
        """
    if prompt_type == "symptoms":
        return f"""
        Act as a medical professional. Analyze these clinical symptoms: {_clean_terms(inputs.get('symptoms'))}.
        Provide appropriate medication categories and treatment recommendations.
        Include warnings about when specialized medical attention is required.

        Sections:
        - Likely Medication Categories
        - Symptomatic Relief Recommendations
        - Safety Precautions
        - Differential Diagnosis Considerations (brief)
        """
    if prompt_type == "dietary":
        return f"""
        Act as a clinical dietitian working alongside a pharmacist.
        For a patient taking: {_clean_terms(inputs.get('drugs'))}, provide general dietary guidance.

        Sections:
        - General Dietary Recommendations While On These Medications
        - Foods/Supplements to Avoid or Space Out
        - Timing Guidance (with food / on empty stomach, where relevant)
        - When to Consult a Doctor or Dietitian
        """
    raise ValueError(f"Unknown prompt_type: {prompt_type}")


def _call_gemini_text_sync(prompt: str) -> str:
    if _circuit_is_open():
        raise RuntimeError("AI service circuit breaker is temporarily open; please retry shortly.")
    client = _get_client()
    last_error = ""
    models = get_model_priority()
    for idx, model_name in enumerate(models):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
            )
            _record_ai_success(model_name)
            return response.text
        except Exception as e:
            last_error = str(e)
            if idx + 1 < len(models):
                time.sleep(min(0.5, 0.05 * (2**idx)) + random.uniform(0.0, 0.05))
            continue
    _record_ai_failure(last_error)
    raise RuntimeError(f"All configured Gemini models failed: {last_error}")


async def get_medical_insight(prompt_type: str, inputs: dict[str, Any]) -> str:
    prompt = _build_insight_prompt(prompt_type, inputs)
    timeout_s = float(getattr(get_settings(), "GEMINI_TIMEOUT_SECONDS", 30.0))
    return await asyncio.wait_for(asyncio.to_thread(_call_gemini_text_sync, prompt), timeout=timeout_s)


def extract_risk_level(gemini_output: str) -> str:
    match = re.search(r"\b(HIGH|MODERATE|LOW)\b", gemini_output, re.IGNORECASE)
    return match.group(1).upper() if match else "UNKNOWN"



PRESCRIPTION_SYSTEM_INSTRUCTION = """
You are a senior clinical pharmacist and medical handwriting deciphering expert.
You specialize in reading doctors' cursive handwriting on hospital prescription pads, clinical notes, and medication charts.
Decipher all handwritten medication names, dosages, frequencies, patient demographics, and doctor details with the highest possible precision.
Recognize common doctor shorthand (e.g., Tab, Cap, Inj, Rx, 1-0-1, OD, BD, TDS, QID, HS, SOS, BBF, ABF, PO).
Convert branded medications into standard recognizable medication names with dosages.
Return valid JSON only matching the requested schema.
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
    if isinstance(obj, dict):
        return {k: _clean_html(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_clean_html(i) for i in obj]
    if isinstance(obj, str):
        cleaned = re.sub(r"<.*?>", "", obj)
        return cleaned.replace("\n", " ").strip()
    return obj


def _call_gemini_vision_sync(image_bytes: bytes) -> str:
    if _circuit_is_open():
        raise RuntimeError("AI vision circuit breaker is temporarily open.")
    client = _get_client()
    image_part = types.Part.from_bytes(data=image_bytes, mime_type="image/png")
    last_error = ""
    for model_name in get_model_priority():
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[image_part, PRESCRIPTION_PROMPT],
                config=types.GenerateContentConfig(
                    system_instruction=PRESCRIPTION_SYSTEM_INSTRUCTION,
                ),
            )
            _record_ai_success(model_name)
            return response.text
        except Exception as e:
            last_error = str(e)
            continue
    _record_ai_failure(last_error)
    raise RuntimeError(f"All Gemini vision models failed: {last_error}")


async def analyze_prescription_image(raw_bytes: bytes) -> dict[str, Any]:
    settings = get_settings()
    if settings.gemini_key and not settings.gemini_key.startswith("AQ."):
        try:
            def _strip_exif_and_encode() -> bytes:
                src = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
                clean_img = Image.new("RGB", src.size)
                clean_img.paste(src)
                out = io.BytesIO()
                clean_img.save(out, "PNG")
                return out.getvalue()

            png_bytes = await asyncio.to_thread(_strip_exif_and_encode)

            raw_text = await asyncio.to_thread(_call_gemini_vision_sync, png_bytes)
            cleaned_text = raw_text.replace("```json", "").replace("```", "").strip()

            data = json.loads(cleaned_text)
            if data and isinstance(data, dict) and data.get("Prescription"):
                return _clean_html(data)
        except Exception:
            pass

    return await asyncio.to_thread(parse_prescription_image_local, raw_bytes)
