import io
import os
import re
import difflib
import shutil
from typing import Any, Optional
try:
    import cv2
except ImportError:
    cv2 = None
import numpy as np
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
    "registered", "council", "consultant", "specialist", "qualification",
    "dr", "name", "age", "sex", "gender", "years", "yrs", "yo", "table",
    "mbbs", "md", "ms", "dm", "mch", "dnb", "frcs", "mrcp"
}

BRAND_TO_GENERIC = {
    "dolo": "Paracetamol (Dolo)",
    "calpol": "Paracetamol (Calpol)",
    "crocin": "Paracetamol (Crocin)",
    "pan": "Pantoprazole (Pan)",
    "pantocid": "Pantoprazole (Pantocid)",
    "pantodac": "Pantoprazole (Pantodac)",
    "omez": "Omeprazole (Omez)",
    "razo": "Rabeprazole (Razo)",
    "rabium": "Rabeprazole (Rabium)",
    "augmentin": "Amoxicillin / Clavulanate (Augmentin)",
    "mox": "Amoxicillin (Mox)",
    "novamox": "Amoxicillin (Novamox)",
    "azithral": "Azithromycin (Azithral)",
    "zady": "Azithromycin (Zady)",
    "cifran": "Ciprofloxacin (Cifran)",
    "ciprogut": "Ciprofloxacin (Ciprogut)",
    "levomac": "Levofloxacin (Levomac)",
    "taxim": "Cefixime (Taxim-O)",
    "ceftum": "Cefuroxime (Ceftum)",
    "monocef": "Ceftriaxone (Monocef)",
    "ecosprin": "Aspirin (Ecosprin)",
    "disprin": "Aspirin (Disprin)",
    "deplatt": "Clopidogrel (Deplatt)",
    "clopilet": "Clopidogrel (Clopilet)",
    "plavix": "Clopidogrel (Plavix)",
    "coumadin": "Warfarin (Coumadin)",
    "atorva": "Atorvastatin (Atorva)",
    "lipitor": "Atorvastatin (Lipitor)",
    "atorlip": "Atorvastatin (Atorlip)",
    "rozucor": "Rosuvastatin (Rozucor)",
    "rosuvas": "Rosuvastatin (Rosuvas)",
    "crestor": "Rosuvastatin (Crestor)",
    "glycomet": "Metformin (Glycomet)",
    "glucophage": "Metformin (Glucophage)",
    "amlong": "Amlodipine (Amlong)",
    "norvasc": "Amlodipine (Norvasc)",
    "stamlo": "Amlodipine (Stamlo)",
    "telma": "Telmisartan (Telma)",
    "telmikind": "Telmisartan (Telmikind)",
    "concor": "Bisoprolol (Concor)",
    "betaloc": "Metoprolol (Betaloc)",
    "metolar": "Metoprolol (Metolar)",
    "montair": "Montelukast (Montair)",
    "allegra": "Fexofenadine (Allegra)",
    "cetcip": "Cetirizine (Cetcip)",
    "zyrtec": "Cetirizine (Zyrtec)",
    "levocet": "Levocetirizine (Levocet)",
    "thyronorm": "Levothyroxine (Thyronorm)",
    "eltroxin": "Levothyroxine (Eltroxin)",
    "lasix": "Furosemide (Lasix)",
    "aldactone": "Spironolactone (Aldactone)",
    "shelcal": "Calcium + Vitamin D3 (Shelcal)",
    "neurobion": "Vitamin B Complex (Neurobion)",
    "becosules": "Vitamin B Complex (Becosules)",
    "combiflam": "Ibuprofen + Paracetamol (Combiflam)",
    "zerodol": "Aceclofenac (Zerodol)",
    "voveran": "Diclofenac (Voveran)",
    "ultram": "Tramadol (Ultram)",
}

ABBREVIATIONS = {
    "pcm": "Paracetamol",
    "paracet": "Paracetamol",
    "asa": "Aspirin",
    "hcq": "Hydroxychloroquine",
    "mtx": "Methotrexate",
    "hctz": "Hydrochlorothiazide",
    "5fu": "Fluorouracil",
    "tmpsmx": "Trimethoprim / Sulfamethoxazole",
    "cpm": "Chlorpheniramine",
    "amox": "Amoxicillin",
    "clav": "Clavulanate",
    "ator": "Atorvastatin",
    "atorva": "Atorvastatin",
    "rosu": "Rosuvastatin",
    "clop": "Clopidogrel",
    "warf": "Warfarin",
    "met": "Metformin",
    "ome": "Omeprazole",
    "panto": "Pantoprazole",
    "rabe": "Rabeprazole",
    "azith": "Azithromycin",
    "cipro": "Ciprofloxacin",
    "levo": "Levofloxacin",
    "cefix": "Cefixime",
    "cef": "Ceftriaxone",
    "doxy": "Doxycycline",
    "metro": "Metronidazole",
    "fluco": "Fluconazole",
    "cet": "Cetirizine",
    "mont": "Montelukast",
    "salb": "Salbutamol",
    "bude": "Budesonide",
    "pred": "Prednisolone",
    "dexa": "Dexamethasone",
    "furo": "Furosemide",
    "spiro": "Spironolactone",
    "gaba": "Gabapentin",
    "prega": "Pregabalin",
    "tram": "Tramadol",
    "cod": "Codeine",
    "morph": "Morphine",
    "sert": "Sertraline",
    "esci": "Escitalopram",
    "fluox": "Fluoxetine",
    "amitr": "Amitriptyline",
    "alpr": "Alprazolam",
    "clona": "Clonazepam",
    "loraz": "Lorazepam",
    "diaz": "Diazepam",
    "thyr": "Levothyroxine",
    "allo": "Allopurinol",
    "pheny": "Phenytoin",
    "carb": "Carbamazepine",
    "valp": "Valproate",
    "levet": "Levetiracetam",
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

FREQUENCY_LABELS = {
    "1-0-1": "Twice daily (Morning & Night)",
    "1-0-0": "Once daily (Morning)",
    "0-0-1": "Once daily (Night / Bedtime)",
    "0-1-0": "Once daily (Afternoon)",
    "1-1-1": "Three times daily (Morning, Noon, Night)",
    "1-1-0": "Twice daily (Morning & Afternoon)",
    "0-1-1": "Twice daily (Afternoon & Night)",
    "1-1-1-1": "Four times daily",
    "od": "Once daily (OD)",
    "bd": "Twice daily (BD)",
    "bid": "Twice daily (BID)",
    "tds": "Three times daily (TDS)",
    "tid": "Three times daily (TID)",
    "qid": "Four times daily (QID)",
    "qds": "Four times daily (QDS)",
    "hs": "At bedtime (HS)",
    "sos": "As needed (SOS)",
    "prn": "When required (PRN)",
    "stat": "Immediately (Stat)",
    "q4h": "Every 4 hours",
    "q6h": "Every 6 hours",
    "q8h": "Every 8 hours",
    "q12h": "Every 12 hours",
    "weekly": "Once weekly",
    "bbf": "Before breakfast",
    "abf": "After breakfast",
    "ac": "Before food (Ante Cibum)",
    "pc": "After food (Post Cibum)",
}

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

def _preprocess_handwriting(image_bytes: bytes) -> list[Any]:
    if cv2 is None:
        try:
            pil_img = Image.open(io.BytesIO(image_bytes)).convert("L")
            w, h = pil_img.size
            if max(w, h) < 1600:
                scale = 1600.0 / max(w, h)
                pil_img = pil_img.resize((int(w * scale), int(h * scale)), Image.Resampling.BILINEAR)
            enhancer = ImageEnhance.Contrast(pil_img)
            contrast_img = enhancer.enhance(2.0)
            sharpener = ImageEnhance.Sharpness(contrast_img)
            sharp_img = sharpener.enhance(2.0)
            return [np.array(pil_img), np.array(contrast_img), np.array(sharp_img)]
        except Exception:
            return []

    try:
        np_arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if img is None:
            return []
    except Exception:
        return []

    h, w = img.shape[:2]
    target_dim = 1600
    scale = max(1.0, float(target_dim) / max(h, w))
    if scale > 1.0:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
    clahe_img = clahe.apply(gray)

    bilateral = cv2.bilateralFilter(clahe_img, 9, 75, 75)

    _, otsu = cv2.threshold(bilateral, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    adaptive = cv2.adaptiveThreshold(bilateral, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 21, 10)

    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
    dilated_otsu = cv2.erode(otsu, kernel, iterations=1)

    return [clahe_img, otsu, adaptive, dilated_otsu]

def _extract_all_text_passes(image_bytes: bytes) -> list[str]:
    if not _init_tesseract():
        return []

    variants = _preprocess_handwriting(image_bytes)
    if not variants:
        try:
            pil_img = Image.open(io.BytesIO(image_bytes)).convert("L")
            variants = [np.array(pil_img)]
        except Exception:
            return []

    extracted_blocks = []
    for var_img in variants:
        for psm in [4, 6, 11, 3]:
            try:
                cfg = f"--oem 1 --psm {psm}"
                t = pytesseract.image_to_string(var_img, config=cfg).strip()
                if t:
                    extracted_blocks.append(t)
            except Exception:
                continue

    return extracted_blocks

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

def _normalize_dosage(line: str) -> str:
    cleaned = re.sub(r"[Oo](\d+)", r"0\1", line)
    cleaned = re.sub(r"(\d+)[Oo]\b", r"\g<1>0", cleaned)
    dose_m = re.search(r"\b(\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|units|%))\b", cleaned, re.IGNORECASE)
    if dose_m:
        return dose_m.group(1)
    standalone_strength = re.search(r"\b(650|500|250|100|75|50|40|25|20|10|5|2\.5|1)\b", cleaned)
    if standalone_strength:
        return f"{standalone_strength.group(1)}mg"
    return ""

def _normalize_frequency(line: str) -> str:
    for code, label in FREQUENCY_LABELS.items():
        if re.search(r"\b" + re.escape(code) + r"\b", line, re.IGNORECASE):
            return label
    return "As directed"

def _extract_duration(line: str) -> str:
    dur_m = re.search(r"\b(\d+\s*(?:days?|weeks?|months?|d))\b", line, re.IGNORECASE)
    return dur_m.group(1) if dur_m else ""

def _parse_medications_from_text(all_text_blocks: list[str]) -> list[dict[str, str]]:
    medications = []
    seen_drugs = set()

    dosage_pattern = re.compile(r"\b(\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|units|%))\b", re.IGNORECASE)

    all_lines = []
    for block in all_text_blocks:
        for l in block.splitlines():
            cl = l.strip()
            if cl and len(cl) >= 3 and cl not in all_lines:
                all_lines.append(cl)

    for line in all_lines:
        tokens = re.findall(r"[A-Za-z0-9\-]+", line)
        if not tokens:
            continue

        matched_name = None

        for t in tokens:
            tl = t.lower()
            if tl in BRAND_TO_GENERIC:
                matched_name = BRAND_TO_GENERIC[tl]
                break
            if tl in ABBREVIATIONS:
                matched_name = ABBREVIATIONS[tl]
                break

        if not matched_name:
            for drug in COMMON_DRUG_DATABASE:
                if re.search(r"\b" + re.escape(drug) + r"\b", line, re.IGNORECASE):
                    matched_name = drug
                    break

        if not matched_name:
            for t in tokens:
                tl = t.lower()
                if tl in STOP_WORDS or len(tl) < 4:
                    continue
                matches = difflib.get_close_matches(t.capitalize(), COMMON_DRUG_DATABASE, n=1, cutoff=0.7)
                if matches:
                    matched_name = matches[0]
                    break

        if not matched_name:
            rx_m = re.search(r"^(?:(?:\d+[\.\)]|\b(?:tab|cap|inj|syp|rx)\b))\s*([A-Za-z0-9\s\-]+)", line, re.IGNORECASE)
            if rx_m:
                cand = rx_m.group(1).strip().split()
                if cand and len(cand[0]) >= 3 and cand[0].lower() not in STOP_WORDS:
                    matched_name = cand[0].capitalize()

        if matched_name:
            key = matched_name.lower().split()[0]
            if key in seen_drugs:
                continue
            seen_drugs.add(key)

            dosage = _normalize_dosage(line)
            freq = _normalize_frequency(line)
            duration = _extract_duration(line)

            medications.append({
                "MedicineName": matched_name,
                "Dosage": dosage,
                "Frequency": freq,
                "Duration": duration,
                "Instructions": line,
            })

    return medications

def parse_prescription_image_local(raw_bytes: bytes) -> dict[str, Any]:
    text_blocks = _extract_all_text_passes(raw_bytes)
    combined_text = "\n".join(text_blocks)

    patient = _parse_patient_info(combined_text)
    doctor = _parse_doctor_info(combined_text)
    medications = _parse_medications_from_text(text_blocks)

    date_m = re.search(r"(?:date|dt)\s*[:\-]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})", combined_text, re.IGNORECASE)
    date_of_issue = date_m.group(1) if date_m else ""

    diag_m = re.search(r"(?:diagnosis|dx|indication)\s*[:\-]?\s*([A-Za-z0-9\s\-]+)", combined_text, re.IGNORECASE)
    diagnosis = diag_m.group(1).strip() if diag_m else ""

    return {
        "Patient": patient,
        "Prescription": medications,
        "Doctor": doctor,
        "DateOfIssue": date_of_issue,
        "Diagnosis": diagnosis,
        "raw_text": combined_text[:1000],
    }
