from datetime import datetime

from sqlalchemy import DateTime, String, false, func, true
# optional notices
from sqlalchemy import CheckConstraint, Text
# end optional
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
# optional entities
from app.entity_tables import definitions, entity_table
# end optional


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True)
    password: Mapped[str] = mapped_column(String(255))  # bcrypt hash only
    role: Mapped[str] = mapped_column(String(20), server_default="user")
    is_active: Mapped[bool] = mapped_column(server_default=true())
    must_change_password: Mapped[bool] = mapped_column(server_default=false())
    token_version: Mapped[int] = mapped_column(server_default="0")
    email: Mapped[str | None] = mapped_column(String(255), unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


# optional notices
class Notice(Base):
    __tablename__ = "notices"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published', 'unpublished')", name="ck_notice_status"),
        CheckConstraint("(status = 'published') = (published_at IS NOT NULL)", name="ck_notice_publication"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
# end optional

# optional entities
catalog = definitions()
tables = {name: entity_table(Base.metadata, name, spec["fields"]) for name, spec in catalog.items()}
# end optional
