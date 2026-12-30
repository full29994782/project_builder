"""Role-specific routes for selected, validated entity definitions."""

import math
import re
from datetime import date, datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import String, Table, cast, delete, insert, or_, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import Database, require_admin
from app.models import catalog, tables
from app.xlsx import upload

RecordId = Annotated[int, Path(gt=0, le=2**31 - 1)]


class RecordRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def endpoint(request: Request) -> Response:
            try:
                response = await handle(request)
            except RequestValidationError:
                raise HTTPException(422, "invalid_record") from None
            except HTTPException as exc:
                if exc.status_code == 401:
                    raise HTTPException(401, "unauthorized", headers=exc.headers) from None
                if exc.status_code == 503:
                    code = "auth_unavailable" if "SECRET_KEY" in str(exc.detail) else "database_unavailable"
                    raise HTTPException(503, code) from None
                raise
            except SQLAlchemyError:
                raise HTTPException(503, "database_unavailable") from None
            response.headers["Cache-Control"] = "no-store"
            return response

        return endpoint


def normalize(field: dict, value):
    if isinstance(value, str):
        value = value.strip()
    if value is None or value == "" or field["type"] == "checkbox" and value is False and field["required"]:
        if field["required"]:
            raise ValueError("required")
        return None
    kind = field["type"]
    if kind in {"text", "textarea", "select"}:
        if (not isinstance(value, str) or "\0" in value or len(value) > field.get("maxLength", 10000)
                or kind == "select" and value not in field["options"]):
            raise ValueError("invalid")
    elif kind == "number":
        if (type(value) not in (int, float) or abs(value) > 2**53 - 1 or not math.isfinite(value)
                or "min" in field and value < field["min"] or "max" in field and value > field["max"]):
            raise ValueError("invalid")
    elif kind == "date":
        if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise ValueError("invalid")
        value = date.fromisoformat(value)
    elif kind == "checkbox" and type(value) is not bool:
        raise ValueError("invalid")
    return value


def validate(fields: list[dict], submitted: dict) -> tuple[dict, list[str]]:
    values, errors = {}, []
    for field in fields:
        name = field["name"]
        try:
            values[name] = normalize(field, submitted.get(name))
        except ValueError as exc:
            values[name] = None
            errors.append(name + (":required" if str(exc) == "required" else ":invalid"))
    if submitted.keys() - values.keys():
        errors.append("unexpected")
    return values, errors


def save(db: Session, statement):
    try:
        result = db.execute(statement)
        row = result.mappings().first() if result.returns_rows else None
        if result.returns_rows and row is None:
            raise HTTPException(404, "record_not_found")
        db.commit()
        return dict(row) if row else None
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "duplicate_value") from None


def check_rows(db: Session, table: Table, spec: dict, sheet: dict) -> list[dict]:
    mapping = {item["column"]: item["field"] for item in spec["mapping"]}
    if set(sheet["columns"]) != mapping.keys():
        raise HTTPException(422, "invalid_headers")
    if not sheet["rows"]:
        raise HTTPException(422, "invalid_rows")
    names = [mapping[column] for column in sheet["columns"]]
    rows = []
    for index, data in enumerate(sheet["rows"], start=2):
        values, errors = validate(spec["fields"], dict(zip(names, data, strict=True)))
        rows.append({"row": index, "values": values, "errors": errors})
    for field in spec["fields"]:
        if not field.get("unique"):
            continue
        name = field["name"]
        values = {r["values"][name] for r in rows} - {None}
        col = table.c[name]
        seen = set(db.scalars(select(col).where(col.in_(values))))
        for row in rows:
            value = row["values"][name]
            if value is not None:
                if value in seen:
                    row["errors"].append(name + ":duplicate")
                seen.add(value)
    return rows


def routes(name: str, spec: dict, role: str) -> APIRouter:
    table = tables[name]
    admin = role == "admin"
    router = APIRouter(prefix=("/api/admin/" if admin else "/api/") + name, route_class=RecordRoute,
                       dependencies=[Depends(require_admin)] if admin else [])

    @router.get("")
    def listing(db: Database, q: str = "") -> dict:
        if "\0" in q or len(q) > 1000:
            raise HTTPException(422, "invalid_record")
        query = select(table)
        if term := q.strip():
            query = query.where(or_(*(cast(table.c[f["name"]], String).icontains(term, autoescape=True)
                                      for f in spec["fields"])))
        result = db.execute(query.order_by(table.c.updated_at.desc(), table.c.id.desc()))
        rows = [dict(row) for row in result.mappings()]
        return {"items": rows, "total": len(rows)}

    @router.get("/{record_id}")
    def detail(record_id: RecordId, db: Database) -> dict:
        row = db.execute(select(table).where(table.c.id == record_id)).mappings().first()
        if row is None:
            raise HTTPException(404, "record_not_found")
        return dict(row)

    if not admin or not spec[role]["write"]:
        return router

    def data(submitted: dict) -> dict:
        values, errors = validate(spec["fields"], submitted)
        if errors:
            raise HTTPException(422, "invalid_record")
        return values

    @router.post("", status_code=201)
    def create(submitted: dict, db: Database) -> dict:
        return save(db, insert(table).values(data(submitted)).returning(table))

    @router.put("/{record_id}")
    def replace(record_id: RecordId, submitted: dict, db: Database) -> dict:
        values = data(submitted)
        values["updated_at"] = datetime.now(timezone.utc)
        return save(db, update(table).where(table.c.id == record_id).values(values).returning(table))

    @router.delete("/{record_id}", status_code=204)
    def remove(record_id: RecordId, db: Database) -> None:
        save(db, delete(table).where(table.c.id == record_id).returning(table.c.id))

    if "mapping" in spec:
        @router.post("/import/preview")
        def preview(db: Database, sheet: Annotated[dict, Depends(upload)]) -> dict:
            rows = check_rows(db, table, spec, sheet)
            return {"rows": rows, "valid": not any(r["errors"] for r in rows), "total": len(rows)}

        @router.post("/import/confirm")
        def confirm(db: Database, sheet: Annotated[dict, Depends(upload)]) -> dict:
            rows = check_rows(db, table, spec, sheet)
            if any(r["errors"] for r in rows):
                raise HTTPException(422, "invalid_rows")
            try:
                db.execute(insert(table), [r["values"] for r in rows])
                db.commit()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, "duplicate_value") from None
            return {"inserted": len(rows)}

    return router


def register_entities(app: FastAPI) -> None:
    for name, spec in catalog.items():
        for role in ("admin", "user"):
            if spec.get(role, {}).get("read"):
                app.include_router(routes(name, spec, role))
