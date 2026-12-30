"""Notice storage is only available through the generated application's database."""

from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import Database, require_admin
from app.models import Notice


class NoticeRoute(APIRoute):
    """Use stable errors on these endpoints without changing the login API."""

    def get_route_handler(self):
        handle = super().get_route_handler()

        async def endpoint(request: Request) -> Response:
            try:
                response = await handle(request)
            except RequestValidationError:
                raise HTTPException(422, "invalid_notice") from None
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


admin = APIRouter(prefix="/api/admin/notices", dependencies=[Depends(require_admin)], route_class=NoticeRoute)
public = APIRouter(prefix="/api/notices", route_class=NoticeRoute)
Status = Literal["draft", "published", "unpublished"]
NoticeId = Annotated[int, Path(gt=0, le=2**31 - 1)]


class NoticeInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    title: str
    body: str
    publish: bool = False

    @field_validator("title", "body")
    @classmethod
    def required_text(cls, value: str) -> str:
        if not value.strip() or "\0" in value:
            raise ValueError("Required text")
        return value.strip()


class NoticeView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    body: str
    status: Status
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None

    @field_validator("created_at", "updated_at", "published_at")
    @classmethod
    def utc(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


class NoticeList(BaseModel):
    items: list[NoticeView]
    total: int


def search(db: Session, q: str, status: Status | None) -> NoticeList:
    if "\0" in q:
        raise HTTPException(422, "invalid_notice")
    query = select(Notice)
    if status:
        query = query.where(Notice.status == status)
    if term := q.strip():
        query = query.where(or_(
            Notice.title.icontains(term, autoescape=True), Notice.body.icontains(term, autoescape=True)
        ))
    rows = db.scalars(query.order_by(Notice.updated_at.desc(), Notice.id.desc())).all()
    return NoticeList(items=rows, total=len(rows))


def find(db: Session, notice_id: int, *, published_only: bool = False, lock: bool = False) -> Notice:
    query = select(Notice).where(Notice.id == notice_id)
    if published_only:
        query = query.where(Notice.status == "published")
    if lock:
        query = query.with_for_update()
    record = db.scalar(query)
    if record is None:
        raise HTTPException(404, "notice_not_found")
    return record


@public.get("")
def published_list(db: Database, q: str = "") -> NoticeList:
    return search(db, q, "published")


@public.get("/{notice_id}", response_model=NoticeView)
def published_detail(notice_id: NoticeId, db: Database) -> Notice:
    return find(db, notice_id, published_only=True)


@admin.get("")
def admin_list(db: Database, q: str = "", status: Status | None = None) -> NoticeList:
    return search(db, q, status)


@admin.get("/{notice_id}", response_model=NoticeView)
def admin_detail(notice_id: NoticeId, db: Database) -> Notice:
    return find(db, notice_id)


def save(db: Session, record: Notice, *, transition: Status | None = None) -> NoticeView:
    now = datetime.now(timezone.utc)
    if transition is not None:
        if (record.status, transition) not in {
            ("draft", "published"), ("published", "unpublished"), ("unpublished", "published")
        }:
            raise HTTPException(409, "invalid_transition")
        record.status = transition
        record.published_at = now if transition == "published" else None
    record.updated_at = now
    db.add(record)
    db.flush()
    view = NoticeView.model_validate(record)
    db.commit()
    return view


@admin.post("", status_code=201)
def create(data: NoticeInput, db: Database) -> NoticeView:
    record = Notice(title=data.title, body=data.body, status="draft")
    return save(db, record, transition="published" if data.publish else None)


@admin.put("/{notice_id}")
def update(notice_id: NoticeId, data: NoticeInput, db: Database) -> NoticeView:
    record = find(db, notice_id, lock=True)
    record.title, record.body = data.title, data.body
    return save(db, record, transition="published" if data.publish else None)


@admin.post("/{notice_id}/publish")
def publish(notice_id: NoticeId, db: Database) -> NoticeView:
    return save(db, find(db, notice_id, lock=True), transition="published")


@admin.post("/{notice_id}/unpublish")
def unpublish(notice_id: NoticeId, db: Database) -> NoticeView:
    return save(db, find(db, notice_id, lock=True), transition="unpublished")


@admin.delete("/{notice_id}", status_code=204)
def delete(notice_id: NoticeId, db: Database) -> None:
    db.delete(find(db, notice_id, lock=True))
    db.commit()
