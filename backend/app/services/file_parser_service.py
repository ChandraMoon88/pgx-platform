from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import os
import tempfile
import uuid
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import pandas as pd

from app.services.crypto_service import secure_shred_path

logger = logging.getLogger(__name__)

TEMP_DIR = Path(tempfile.gettempdir()) / "pharma_uploads_private"
TEMP_DIR.mkdir(parents=True, exist_ok=True)
try:
    os.chmod(TEMP_DIR, 0o700)
except OSError:
    pass

MAX_ROWS = 500_000
MAX_DECOMPRESSED_BYTES = 100 * 1024 * 1024
MAX_ZIP_ENTRIES = 500
MAX_COMPRESSION_RATIO = 100.0
PREVIEW_ROWS = 10


def _validate_upload_content(raw_bytes: bytes, ext: str) -> None:
    if ext in ("csv", "json", "txt", "tsv"):
        if b"\x00" in raw_bytes[:8192]:
            raise ValueError(f"Invalid binary payload for text-based .{ext} upload.")
    elif ext == "pdf":
        if not raw_bytes.startswith(b"%PDF-"):
            raise ValueError("Invalid PDF signature header.")
    elif ext in ("xlsx", "docx"):
        if not raw_bytes.startswith(b"PK\x03\x04"):
            raise ValueError(f"Invalid ZIP container header for .{ext} upload.")
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                infos = zf.infolist()
                if len(infos) > MAX_ZIP_ENTRIES:
                    raise ValueError("Archive exceeds maximum allowed entry count.")
                total_uncompressed = sum(max(0, info.file_size) for info in infos)
                if total_uncompressed > MAX_DECOMPRESSED_BYTES:
                    raise ValueError("Archive exceeds maximum allowed uncompressed size.")
                compressed_total = max(1, len(raw_bytes))
                if (total_uncompressed / compressed_total) > MAX_COMPRESSION_RATIO:
                    raise ValueError("Archive rejected due to excessive compression ratio.")
        except zipfile.BadZipFile as exc:
            raise ValueError(f"Corrupted .{ext} archive.") from exc
    elif ext in ("xls", "doc"):
        if not raw_bytes.startswith((b"\xd0\xcf\x11\xe0", b"PK\x03\x04")):
            raise ValueError(f"Invalid binary office signature for .{ext} upload.")


@dataclass
class ParsedFile:
    upload_id: str
    filename: str
    file_type: str
    rows: list[dict[str, Any]]
    total_rows: int
    columns: list[str]
    temp_path: str
    redirect_to_prescription: bool = False
    message: Optional[str] = None



async def parse_uploaded_file(raw_bytes: bytes, filename: str) -> ParsedFile:
    upload_id = str(uuid.uuid4())
    ext = Path(filename).suffix.lower().lstrip(".")

    return await asyncio.to_thread(_parse_sync, raw_bytes, filename, upload_id, ext)



def _parse_sync(raw_bytes: bytes, filename: str, upload_id: str, ext: str) -> ParsedFile:
    _validate_upload_content(raw_bytes, ext)
    temp_dir = TEMP_DIR / upload_id
    temp_dir.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(temp_dir, 0o700)
    except OSError:
        pass
    temp_path = str(temp_dir / f"original.{ext}")
    Path(temp_path).write_bytes(raw_bytes)
    try:
        os.chmod(temp_path, 0o600)
    except OSError:
        pass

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
        secure_shred_path(temp_path)
        raise ValueError(
            f"Unsupported file type '.{ext}'. "
            f"Supported: {', '.join('.' + k for k in dispatcher)}"
        )

    try:
        rows, redirect, message = parser(raw_bytes, temp_path)
    except Exception:
        cleanup_temp_file(upload_id)
        raise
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



def _df_to_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    df = df.where(pd.notna(df), None)
    df.columns = [str(c).strip() for c in df.columns]
    df = df.dropna(axis=1, how="all")
    rows = []
    for rec in df.to_dict(orient="records"):
        rows.append({k: (str(v).strip() if v is not None else None) for k, v in rec.items()})
    return rows


def _parse_csv(raw_bytes: bytes, _temp_path: str):
    try:
        for enc in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = raw_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue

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

        if isinstance(data, list):
            records = data
        elif isinstance(data, dict):
            list_key = next((k for k, v in data.items() if isinstance(v, list)), None)
            if list_key:
                records = data[list_key]
            else:
                records = [data]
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
            sep = "\t"

        df = pd.read_csv(io.StringIO(text), sep=sep, dtype=str, low_memory=False)
        return _df_to_rows(df), False, None
    except Exception as e:
        raise ValueError(f"Could not parse text file: {e}") from e


def _parse_pdf(raw_bytes: bytes, temp_path: str):
    try:
        import pdfplumber
    except ImportError:
        raise RuntimeError("pdfplumber not installed. Run: pip install pdfplumber")

    try:
        all_rows: list[dict] = []
        total_text_words = 0

        with pdfplumber.open(temp_path) as pdf:
            for page in pdf.pages:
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

        if all_rows and len(all_rows[0]) >= 3:
            return all_rows, False, None
        elif total_text_words > 80:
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
        return [], True, (
            "This PDF appears to be a scanned image (no extractable tables found). "
            "Use POST /api/prescription/analyze to process it as a prescription image instead."
        )

    except Exception as e:
        raise ValueError(f"Could not parse PDF: {e}") from e


def _parse_docx(raw_bytes: bytes, _temp_path: str):
    try:
        from docx import Document
    except ImportError:
        raise RuntimeError("python-docx not installed. Run: pip install python-docx")

    try:
        doc = Document(io.BytesIO(raw_bytes))
        all_rows: list[dict] = []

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



def cleanup_temp_file(upload_id: str | uuid.UUID) -> None:
    temp_dir = TEMP_DIR / str(upload_id)
    if temp_dir.exists():
        import shutil
        for entry in temp_dir.rglob("*"):
            if entry.is_file():
                secure_shred_path(entry)
        shutil.rmtree(str(temp_dir), ignore_errors=True)
        logger.debug("Shredded and cleaned up temp files for upload %s", upload_id)


def reparse_from_temp(temp_path: str) -> list[dict[str, Any]]:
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


def _decode(raw_bytes: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("latin-1", errors="replace")


def _parse_vcf(raw_bytes: bytes, _temp_path: str):
    text = _decode(raw_bytes)
    rows = []
    headers = ["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO", "FORMAT"]
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("##"):
            continue
        if line.startswith("#CHROM"):
            parts = line.split("\t")
            if len(parts) > 9:
                headers = parts[:9] + [parts[9]]
            elif len(parts) >= 8:
                headers = parts[:min(len(parts), 9)]
            continue
        parts = line.split("\t")
        if len(parts) >= 5:
            row_dict = {}
            for idx, h in enumerate(headers):
                if idx < len(parts):
                    row_dict[h] = parts[idx]
            rows.append(row_dict)
            if len(rows) >= 500:
                break
    return rows, headers, len(rows)


def _parse_fastq(raw_bytes: bytes, _temp_path: str):
    text = _decode(raw_bytes)
    lines = text.splitlines()
    rows = []
    headers = ["read_id", "sequence_preview", "length_bp", "quality_score_preview"]
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if line.startswith("@") and i + 3 < len(lines):
            read_id = line[1:].split()[0]
            seq = lines[i + 1].strip()
            qual = lines[i + 3].strip()
            rows.append({
                "read_id": read_id,
                "sequence_preview": seq[:60] + ("..." if len(seq) > 60 else ""),
                "length_bp": str(len(seq)),
                "quality_score_preview": qual[:60] + ("..." if len(qual) > 60 else ""),
            })
            if len(rows) >= 500:
                break
            i += 4
        else:
            i += 1
    return rows, headers, len(rows)
