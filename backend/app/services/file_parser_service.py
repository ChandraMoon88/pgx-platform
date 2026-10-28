"""
Multi-format file parser.

Supported formats → how each is parsed:

  CSV   → pandas.read_csv with delimiter auto-detection
  XLSX  → pandas.read_excel (all sheets merged if multiple)
  XLS   → pandas.read_excel
  JSON  → normalised: handles array, {data:[...]}, or single object
  TXT   → pandas.read_csv with delimiter sniffing (tab / pipe / comma)
  PDF   → pdfplumber table extraction; falls back to Gemini Vision
           if no structured tables found (scanned prescription)
  DOCX  → python-docx: extracts tables first, then paragraph text

All parsers return a flat list[dict] where each dict is one row,
with string values (or None). The column mapper service handles
normalisation and target-field assignment after this.

Temp files are written to /tmp/pharma_uploads/{upload_id}/ and cleaned
up by the upload router after a successful commit (or after 1 hour via
a background task).
"""
from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import os
import tempfile
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import pandas as pd

logger = logging.getLogger(__name__)

TEMP_DIR = Path(tempfile.gettempdir()) / "pharma_uploads"
TEMP_DIR.mkdir(parents=True, exist_ok=True)

MAX_ROWS = 500_000          # hard ceiling per upload (prevents OOM on huge files)
PREVIEW_ROWS = 10


@dataclass
class ParsedFile:
    upload_id: str
    filename: str
    file_type: str                          # CSV | XLSX | JSON | TXT | PDF | DOCX
    rows: list[dict[str, Any]]              # all rows (up to MAX_ROWS)
    total_rows: int
    columns: list[str]
    temp_path: str                          # absolute path to saved temp file
    redirect_to_prescription: bool = False  # True when PDF is a scanned image
    message: Optional[str] = None


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

async def parse_uploaded_file(raw_bytes: bytes, filename: str) -> ParsedFile:
    """
    Detects format from filename extension, parses into rows, saves temp file.
    Runs the blocking I/O in a thread pool so the async event loop stays free.
    """
    upload_id = str(uuid.uuid4())
    ext = Path(filename).suffix.lower().lstrip(".")

    return await asyncio.to_thread(_parse_sync, raw_bytes, filename, upload_id, ext)


# ---------------------------------------------------------------------------
# Sync dispatcher (runs in thread pool)
# ---------------------------------------------------------------------------

def _parse_sync(raw_bytes: bytes, filename: str, upload_id: str, ext: str) -> ParsedFile:
    # Save temp file first (needed by PDF parser + confirm re-parse)
    temp_dir = TEMP_DIR / upload_id
    temp_dir.mkdir(parents=True, exist_ok=True)
    temp_path = str(temp_dir / f"original.{ext}")
    Path(temp_path).write_bytes(raw_bytes)

    dispatcher = {
        "csv":  _parse_csv,
        "xlsx": _parse_xlsx,
        "xls":  _parse_xlsx,
        "json": _parse_json,
        "txt":  _parse_txt,
        "tsv":  _parse_txt,
        "pdf":  _parse_pdf,
        "docx": _parse_docx,
        "doc":  _parse_docx,
    }

    parser = dispatcher.get(ext)
    if parser is None:
        raise ValueError(
            f"Unsupported file type '.{ext}'. "
            f"Supported: {', '.join('.' + k for k in dispatcher)}"
        )

    rows, redirect, message = parser(raw_bytes, temp_path)
    rows = rows[:MAX_ROWS]

    columns = list(rows[0].keys()) if rows else []

    return ParsedFile(
        upload_id=upload_id,
        filename=filename,
        file_type=ext.upper(),
        rows=rows,
        total_rows=len(rows),
        columns=columns,
        temp_path=temp_path,
        redirect_to_prescription=redirect,
        message=message,
    )


# ---------------------------------------------------------------------------
# Individual format parsers
# Returns: (rows: list[dict], redirect_to_prescription: bool, message: str|None)
# ---------------------------------------------------------------------------

def _df_to_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    """Converts a DataFrame to list[dict], coercing everything to str | None."""
    df = df.where(pd.notna(df), None)
    df.columns = [str(c).strip() for c in df.columns]
    # Drop completely empty columns
    df = df.dropna(axis=1, how="all")
    rows = []
    for rec in df.to_dict(orient="records"):
        rows.append({k: (str(v).strip() if v is not None else None) for k, v in rec.items()})
    return rows


def _parse_csv(raw_bytes: bytes, _temp_path: str):
    try:
        # Try UTF-8 first, fall back to latin-1 (common in pharma exports)
        for enc in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = raw_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue

        # Detect delimiter
        sample = text[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",\t|;")
            sep = dialect.delimiter
        except csv.Error:
            sep = ","

        df = pd.read_csv(io.StringIO(text), sep=sep, dtype=str, low_memory=False)
        return _df_to_rows(df), False, None
    except Exception as e:
        raise ValueError(f"Could not parse CSV: {e}") from e


def _parse_xlsx(raw_bytes: bytes, _temp_path: str):
    try:
        xl = pd.ExcelFile(io.BytesIO(raw_bytes))
        dfs = []
        for sheet in xl.sheet_names:
            df = pd.read_excel(xl, sheet_name=sheet, dtype=str)
            if not df.empty:
                dfs.append(df)
        if not dfs:
            return [], False, "No data found in spreadsheet."
        combined = pd.concat(dfs, ignore_index=True)
        return _df_to_rows(combined), False, None
    except Exception as e:
        raise ValueError(f"Could not parse Excel file: {e}") from e


def _parse_json(raw_bytes: bytes, _temp_path: str):
    try:
        text = raw_bytes.decode("utf-8-sig")
        data = json.loads(text)

        # Normalise: array, {data:[...]}, {results:[...]}, or single object
        if isinstance(data, list):
            records = data
        elif isinstance(data, dict):
            # Find first key whose value is a list
            list_key = next((k for k, v in data.items() if isinstance(v, list)), None)
            if list_key:
                records = data[list_key]
            else:
                records = [data]   # single-record JSON
        else:
            raise ValueError("JSON must be an array or object, got: " + type(data).__name__)

        rows = []
        for rec in records:
            if isinstance(rec, dict):
                rows.append({k: (str(v).strip() if v is not None else None) for k, v in rec.items()})
        return rows, False, None
    except (json.JSONDecodeError, ValueError) as e:
        raise ValueError(f"Could not parse JSON: {e}") from e


def _parse_txt(raw_bytes: bytes, _temp_path: str):
    """Tab / pipe / comma delimited plain text."""
    try:
        for enc in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = raw_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue

        sample = text[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters="\t|,;")
            sep = dialect.delimiter
        except csv.Error:
            sep = "\t"     # default to tab for .txt

        df = pd.read_csv(io.StringIO(text), sep=sep, dtype=str, low_memory=False)
        return _df_to_rows(df), False, None
    except Exception as e:
        raise ValueError(f"Could not parse text file: {e}") from e


def _parse_pdf(raw_bytes: bytes, temp_path: str):
    """
    Tries to extract structured tables from the PDF.
    If tables found with enough columns → drug/annotation data.
    If no tables or very little text → scanned prescription → redirect.
    """
    try:
        import pdfplumber
    except ImportError:
        raise RuntimeError("pdfplumber not installed. Run: pip install pdfplumber")

    try:
        all_rows: list[dict] = []
        total_text_words = 0

        with pdfplumber.open(temp_path) as pdf:
            for page in pdf.pages:
                # Count text to gauge if this is a real text PDF
                text = page.extract_text() or ""
                total_text_words += len(text.split())

                tables = page.extract_tables() or []
                for table in tables:
                    if not table or len(table) < 2:
                        continue
                    headers = [str(h).strip() if h else f"col_{i}"
                               for i, h in enumerate(table[0])]
                    for data_row in table[1:]:
                        if data_row:
                            row = {}
                            for col, val in zip(headers, data_row):
                                row[col] = str(val).strip() if val else None
                            if any(v for v in row.values()):
                                all_rows.append(row)

        # Decision: structured data PDF vs scanned image
        if all_rows and len(all_rows[0]) >= 3:
            return all_rows, False, None
        elif total_text_words > 80:
            # Has text but no proper tables -- might be unstructured text report
            # Try to extract as single-column text rows
            lines = []
            with pdfplumber.open(temp_path) as pdf:
                for page in pdf.pages:
                    text = page.extract_text() or ""
                    for line in text.splitlines():
                        line = line.strip()
                        if line:
                            lines.append({"text": line})
            if lines:
                return lines, False, (
                    "PDF contained text but no structured tables. "
                    "Extracted as plain text rows -- review column mapping carefully."
                )
        # Scanned image / prescription PDF → redirect
        return [], True, (
            "This PDF appears to be a scanned image (no extractable tables found). "
            "Use POST /api/prescription/analyze to process it as a prescription image instead."
        )

    except Exception as e:
        raise ValueError(f"Could not parse PDF: {e}") from e


def _parse_docx(raw_bytes: bytes, _temp_path: str):
    """
    Extracts tables first (structured data), then falls back to paragraphs.
    Word documents from pharma sources often contain formatted drug tables.
    """
    try:
        from docx import Document
    except ImportError:
        raise RuntimeError("python-docx not installed. Run: pip install python-docx")

    try:
        doc = Document(io.BytesIO(raw_bytes))
        all_rows: list[dict] = []

        # Extract from tables
        for table in doc.tables:
            if len(table.rows) < 2:
                continue
            headers = [cell.text.strip() for cell in table.rows[0].cells]
            headers = [h if h else f"col_{i}" for i, h in enumerate(headers)]
            for row in table.rows[1:]:
                cells = [cell.text.strip() for cell in row.cells]
                if any(cells):
                    all_rows.append({h: (v if v else None) for h, v in zip(headers, cells)})

        if all_rows:
            return all_rows, False, None

        # No tables -- extract as paragraph text
        paragraphs = [
            {"text": p.text.strip()} for p in doc.paragraphs if p.text.strip()
        ]
        if not paragraphs:
            raise ValueError("No readable content found in DOCX file.")
        return paragraphs, False, (
            "DOCX had no tables -- extracted as paragraph text. "
            "Review column mapping carefully."
        )
    except Exception as e:
        raise ValueError(f"Could not parse DOCX: {e}") from e


# ---------------------------------------------------------------------------
# Temp file cleanup
# ---------------------------------------------------------------------------

def cleanup_temp_file(upload_id: str) -> None:
    """Called after a successful commit to free disk space."""
    temp_dir = TEMP_DIR / upload_id
    if temp_dir.exists():
        import shutil
        shutil.rmtree(str(temp_dir), ignore_errors=True)
        logger.debug("Cleaned up temp files for upload %s", upload_id)


def reparse_from_temp(temp_path: str) -> list[dict[str, Any]]:
    """
    Re-parses the stored temp file during the confirm step.
    This avoids storing potentially millions of rows in Redis or Postgres.
    """
    path = Path(temp_path)
    if not path.exists():
        raise FileNotFoundError(
            f"Temp file not found: {temp_path}. The upload session may have expired. "
            "Please re-upload the file."
        )
    ext = path.suffix.lower().lstrip(".")
    raw_bytes = path.read_bytes()

    dispatcher = {
        "csv":  _parse_csv,
        "xlsx": _parse_xlsx,
        "xls":  _parse_xlsx,
        "json": _parse_json,
        "txt":  _parse_txt,
        "tsv":  _parse_txt,
        "pdf":  _parse_pdf,
        "docx": _parse_docx,
        "doc":  _parse_docx,
    }
    parser = dispatcher.get(ext)
    if not parser:
        raise ValueError(f"Cannot re-parse unknown extension: {ext}")

    rows, _, _ = parser(raw_bytes, temp_path)
    return rows[:MAX_ROWS]
