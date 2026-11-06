import io
import os
import re
import difflib
import shutil
from typing import Any, Optional
from PIL import Image, ImageEnhance, ImageFilter

try:
    import pytesseract
except ImportError:
    pytesseract = None

TESSERACT_CANDIDATES = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    r"C:\Users\chand\AppData\Local\Programs\Tesseract-OCR\tesseract.exe",
    shutil.which("tesseract") or "",
    "/usr/bin/tesseract",
    "/usr/local/bin/tesseract",
]

STOP_WORDS = {
    "medical", "centre", "center", "clinic", "hospital", "patient",
    "doctor", "address", "phone", "contact", "date", "signature",
    "shutterstock", "preview", "image", "copyright", "prescription",
    "pharmacy", "dispensary", "healthcare", "department", "license",
    "registered", "council", "consultant", "specialist"
}

COMMON_DRUG_DATABASE = [
    "Paracetamol", "Acetaminophen", "Amoxicillin", "Augmentin", "Clopidogrel",
    "Warfarin", "Atorvastatin", "Simvastatin", "Rosuvastatin", "Pravastatin",
    "Metformin", "Glimepiride", "Gliclazide", "Sitagliptin", "Empagliflozin",
    "Omeprazole", "Pantoprazole", "Esomeprazole", "Rabeprazole", "Lansoprazole",
    "Lisinopril", "Ramipril", "Enalapril", "Losartan", "Telmisartan", "Valsartan",
    "Amlodipine", "Nifedipine", "Atenolol", "Metoprolol", "Bisoprolol", "Carvedilol",
    "Aspirin", "Ibuprofen", "Naproxen", "Diclofenac", "Celecoxib", "Aceclofenac",
    "Azithromycin", "Ciprofloxacin", "Levofloxacin", "Cephalexin", "Cefixime",
    "Cefuroxime", "Ceftriaxone", "Doxycycline", "Metronidazole", "Fluconazole",
    "Cetirizine", "Levocetirizine", "Loratadine", "Fexofenadine", "Montelukast",
    "Salbutamol", "Budesonide", "Formoterol", "Fluticasone", "Prednisolone",
    "Dexamethasone", "Hydrochlorothiazide", "Furosemide", "Spironolactone", "Torsemide",
    "Gabapentin", "Pregabalin", "Tramadol", "Codeine", "Morphine", "Tapentadol",
    "Sertraline", "Escitalopram", "Fluoxetine", "Paroxetine", "Duloxetine",
    "Venlafaxine", "Amitriptyline", "Alprazolam", "Clonazepam", "Lorazepam",
    "Diazepam", "Zolpidem", "Levothyroxine", "Thyroxine", "Tacrolimus",
    "Cyclosporine", "Methotrexate", "Allopurinol", "Colchicine", "Febuxostat",
    "Fluorouracil", "Capecitabine", "Tamoxifen", "Anastrozole", "Letrozole",
    "Abacavir", "Carbamazepine", "Oxcarbazepine", "Phenytoin", "Valproate",
    "Lamotrigine", "Levetiracetam", "Ranitidine", "Famotidine", "Ondansetron",
    "Domperidone", "Metoclopramide", "Vitamin D3", "Calcium", "Iron",
    "Folic Acid", "Cyanocobalamin", "Multivitamin"
]

def _init_tesseract() -> bool:
    if not pytesseract:
        return False
    for path in TESSERACT_CANDIDATES:
        if path and os.path.exists(path):
            pytesseract.pytesseract.tesseract_cmd = path
            return True
    try:
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False

def _preprocess_image(image: Image.Image) -> list[Image.Image]:
    w, h = image.size
    scale = max(1.0, 1600.0 / max(w, h))
    if scale > 1.0:
        target_w, target_h = int(w * scale), int(h * scale)
        base = image.resize((target_w, target_h), Image.Resampling.LANCZOS)
    else:
        base = image.copy()

    gray = base.convert("L")
    enhanced = ImageEnhance.Contrast(gray).enhance(2.2)
    sharpened = enhanced.filter(ImageFilter.SHARPEN)

    return [gray, enhanced, sharpened]

def _extract_text_tesseract(image: Image.Image) -> str:
    if not _init_tesseract():
        return ""

    variants = _preprocess_image(image)
    best_text = ""

    for img_variant in variants:
        for psm in [6, 4, 3, 11]:
            try:
                t = pytesseract.image_to_string(img_variant, config=f"--psm {psm}").strip()
                if len(t) > len(best_text):
                    best_text = t
            except Exception:
                continue

    return best_text

def _parse_patient_info(text: str) -> dict[str, str]:
    patient = {
        "Name": "",
        "Age": "",
        "Gender": "",
        "Contact": "",
    }
    
    name_m = re.search(r"(?:patient\s*(?:name)?|pt\s*name|name)\s*[:\-]?\s*([A-Za-z\s\.]{3,30})", text, re.IGNORECASE)
    if name_m:
        raw_name = name_m.group(1).strip()
        cleaned = re.sub(r"\b(age|sex|gender|date|dr|rx|years|yrs|yo)\b.*", "", raw_name, flags=re.IGNORECASE).strip()
        if len(cleaned) >= 3 and not re.search(r"medical|centre|center|clinic|hospital", cleaned, re.IGNORECASE):
            patient["Name"] = cleaned

    age_m = re.search(r"(?:age|yrs|years|yo)\s*[:\-]?\s*(\d{1,3})\s*(?:yrs|years|yo)?", text, re.IGNORECASE)
    if age_m:
        patient["Age"] = age_m.group(1)

    gender_m = re.search(r"\b(male|female|m\b|f\b)\b", text, re.IGNORECASE)
    if gender_m:
        g = gender_m.group(1).upper()
        patient["Gender"] = "Male" if g in ("M", "MALE") else "Female"

    return patient

def _parse_doctor_info(text: str) -> dict[str, str]:
    doctor = {
        "Name": "",
        "Specialization": "Physician",
        "ClinicName": "",
        "LicenseNumber": "",
    }

    doc_m = re.search(r"(?:dr\.|doctor)\s*([A-Za-z\s\.]{3,30})", text, re.IGNORECASE)
    if doc_m:
        doctor["Name"] = f"Dr. {doc_m.group(1).strip()}"

    clinic_m = re.search(r"([A-Za-z\s]+(?:Hospital|Clinic|Medical\s*Cent(?:er|re)|Healthcare))", text, re.IGNORECASE)
    if clinic_m:
        doctor["ClinicName"] = clinic_m.group(1).strip()

    lic_m = re.search(r"(?:reg|lic(?:ense)?|mc)\s*(?:no\.?)?\s*[:\-]?\s*([A-Za-z0-9\-]+)", text, re.IGNORECASE)
    if lic_m:
        doctor["LicenseNumber"] = lic_m.group(1).strip()

    return doctor

def _parse_medications(text: str) -> list[dict[str, str]]:
    medications = []
    lines = text.splitlines()

    dosage_pattern = re.compile(r"\b(\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|units|%))\b", re.IGNORECASE)
    freq_pattern = re.compile(r"\b(1-0-1|1-1-1|1-0-0|0-0-1|0-1-0|OD|BD|BID|TDS|TID|QDS|QID|Q4H|Q6H|Q8H|Q12H|PRN|HS|SOS|Once\s*daily|Twice\s*daily|Thrice\s*daily|Daily)\b", re.IGNORECASE)
    duration_pattern = re.compile(r"\b(\d+\s*(?:days?|weeks?|months?|d))\b", re.IGNORECASE)

    seen_drugs = set()

    for line in lines:
        cleaned_line = line.strip()
        if not cleaned_line or len(cleaned_line) < 3:
            continue

        matched_drug = None
        for drug in COMMON_DRUG_DATABASE:
            if re.search(r"\b" + re.escape(drug) + r"\b", cleaned_line, re.IGNORECASE):
                matched_drug = drug
                break

        if not matched_drug:
            words = re.findall(r"[A-Za-z]{4,}", cleaned_line)
            for w in words:
                if w.lower() in STOP_WORDS:
                    continue
                matches = difflib.get_close_matches(w.capitalize(), COMMON_DRUG_DATABASE, n=1, cutoff=0.7)
                if matches:
                    matched_drug = matches[0]
                    break

        if matched_drug:
            if matched_drug.lower() in seen_drugs:
                continue
            seen_drugs.add(matched_drug.lower())

            dose_m = dosage_pattern.search(cleaned_line)
            dosage = dose_m.group(1) if dose_m else ""

            freq_m = freq_pattern.search(cleaned_line)
            freq = freq_m.group(1) if freq_m else "As directed"

            dur_m = duration_pattern.search(cleaned_line)
            duration = dur_m.group(1) if dur_m else ""

            medications.append({
                "MedicineName": matched_drug,
                "Dosage": dosage,
                "Frequency": freq,
                "Duration": duration,
                "Instructions": cleaned_line,
            })
            continue

        rx_line_m = re.search(r"^(?:(?:\d+[\.\)]|\b(?:tab|cap|inj|syp|rx)\b))\s*([A-Za-z0-9\s\-]+)", cleaned_line, re.IGNORECASE)
        if rx_line_m:
            candidate_text = rx_line_m.group(1).strip()
            tokens = candidate_text.split()
            if tokens and len(tokens[0]) >= 3:
                first_token = tokens[0].lower()
                if first_token in STOP_WORDS:
                    continue

                drug_name = tokens[0].capitalize()
                if drug_name.lower() in seen_drugs:
                    continue
                seen_drugs.add(drug_name.lower())

                dose_m = dosage_pattern.search(cleaned_line)
                dosage = dose_m.group(1) if dose_m else ""

                freq_m = freq_pattern.search(cleaned_line)
                freq = freq_m.group(1) if freq_m else "As directed"

                dur_m = duration_pattern.search(cleaned_line)
                duration = dur_m.group(1) if dur_m else ""

                medications.append({
                    "MedicineName": drug_name,
                    "Dosage": dosage,
                    "Frequency": freq,
                    "Duration": duration,
                    "Instructions": cleaned_line,
                })

    return medications

def parse_prescription_image_local(raw_bytes: bytes) -> dict[str, Any]:
    try:
        image = Image.open(io.BytesIO(raw_bytes))
    except Exception as e:
        return {
            "Patient": {},
            "Prescription": [],
            "Doctor": {},
            "DateOfIssue": "",
            "Diagnosis": "",
            "raw_text": "",
            "error": f"Invalid image format: {e}",
        }

    extracted_text = _extract_text_tesseract(image)
    patient = _parse_patient_info(extracted_text)
    doctor = _parse_doctor_info(extracted_text)
    medications = _parse_medications(extracted_text)

    date_m = re.search(r"(?:date|dt)\s*[:\-]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})", extracted_text, re.IGNORECASE)
    date_of_issue = date_m.group(1) if date_m else ""

    diag_m = re.search(r"(?:diagnosis|dx|indication)\s*[:\-]?\s*([A-Za-z0-9\s\-]+)", extracted_text, re.IGNORECASE)
    diagnosis = diag_m.group(1).strip() if diag_m else ""

    return {
        "Patient": patient,
        "Prescription": medications,
        "Doctor": doctor,
        "DateOfIssue": date_of_issue,
        "Diagnosis": diagnosis,
        "raw_text": extracted_text,
    }
