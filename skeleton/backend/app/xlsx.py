"""Bounded, in-memory spreadsheet preview. No filesystem, network or database access."""

import math
from datetime import date, datetime
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from defusedxml.ElementTree import iterparse
from fastapi import APIRouter, HTTPException, Request, Response
from openpyxl import load_workbook
from openpyxl.utils.cell import coordinate_to_tuple
from starlette.concurrency import run_in_threadpool

router = APIRouter()
MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_BYTES = 2 * 1024**2
MAX_INFLATED = 16 * 1024**2
MAX_COLUMNS = 50
MAX_ROWS = 1000


def check_archive(data: BytesIO) -> None:
    """Check actual XML coordinates too. Sheet dimensions are untrusted hints."""
    with ZipFile(data) as archive:
        entries = archive.infolist()
        if (len(entries) > 256 or len(set(archive.namelist())) != len(entries)
                or sum(e.file_size for e in entries) > MAX_INFLATED):
            raise HTTPException(413, "file_too_large")
        for entry in entries:
            name = entry.filename.lower()
            if (entry.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
                    or name.endswith(".bin") or "vba" in name or "macrosheet" in name
                    or name.startswith(("xl/externallinks/", "xl/embeddings/"))):
                raise ValueError
            if not name.endswith((".xml", ".rels")):
                continue
            sheet = name.startswith("xl/worksheets/")
            rows = cells = 0
            with archive.open(entry) as stream:
                for _, el in iterparse(stream, forbid_dtd=True):
                    tag = el.tag.rsplit("}", 1)[-1]
                    if tag in {"f", "formula", "formula1", "formula2"} or (
                        tag in {"Override", "Default"} and "macro" in el.get("ContentType", "").lower()
                    ):
                        raise ValueError
                    if sheet and tag == "row":
                        rows += 1
                        if max(rows, int(el.get("r", rows))) > MAX_ROWS + 1:
                            raise HTTPException(422, "too_many_rows")
                        cells = 0
                    if sheet and tag == "c":
                        cells += 1
                        row, col = coordinate_to_tuple(el.get("r")) if el.get("r") else (rows + 1, cells)
                        if max(col, cells) > MAX_COLUMNS:
                            raise HTTPException(422, "too_many_columns")
                        if row > MAX_ROWS + 1:
                            raise HTTPException(422, "too_many_rows")
                    el.clear()


def cell_value(cell):
    value = cell.value
    if cell.data_type in ("f", "e"):
        raise ValueError
    if isinstance(value, datetime):
        return value.date().isoformat() if not value.time() else value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if value is None or isinstance(value, (bool, str, int)) or isinstance(value, float) and math.isfinite(value):
        return value
    raise ValueError


def read_sheet(raw: bytes) -> dict:
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "file_too_large")
    try:
        data = BytesIO(raw)
        check_archive(data)
        workbook = load_workbook(data, read_only=True, data_only=False, keep_links=False)
        try:
            if len(workbook.sheetnames) != 1 or len(workbook.worksheets) != 1:
                raise ValueError
            sheet = workbook.worksheets[0]
            sheet.reset_dimensions()
            records = []
            for index, row in enumerate(sheet.iter_rows()):
                if index > MAX_ROWS:
                    raise HTTPException(422, "too_many_rows")
                if len(row) > MAX_COLUMNS:
                    raise HTTPException(422, "too_many_columns")
                records.append([cell_value(cell) for cell in row])
        finally:
            workbook.close()
    except HTTPException:
        raise
    except Exception:
        # XML, ZIP and workbook readers have different errors. Never return the original bytes or diagnostics.
        raise HTTPException(422, "invalid_xlsx") from None
    headers = records[0] if records else []
    if not headers or any(not isinstance(v, str) or not v.strip() for v in headers):
        raise HTTPException(422, "invalid_headers")
    columns = [v.strip() for v in headers]
    if len(set(columns)) != len(columns) or any(len(row) > len(columns) for row in records):
        raise HTTPException(422, "invalid_headers")
    rows = [row + [None] * (len(columns) - len(row)) for row in records[1:]]
    return {"columns": columns, "rows": rows, "total": len(rows)}


async def upload(request: Request) -> dict:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != MIME:
        raise HTTPException(422, "invalid_xlsx")
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "file_too_large")
        raw.extend(chunk)
    return await run_in_threadpool(read_sheet, bytes(raw))


@router.post("/api/xlsx/preview")
async def preview(request: Request, response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return await upload(request)
