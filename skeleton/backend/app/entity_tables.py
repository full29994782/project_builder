"""Schema for revision 0004. Keep the snapshot and this version's column rules immutable."""

import json
from pathlib import Path

import sqlalchemy as sa

SNAPSHOT = Path(__file__).resolve().parents[1] / "alembic/versions/0004_entities.json"


def definitions() -> dict:
    return json.loads(SNAPSHOT.read_text(encoding="utf-8")) if SNAPSHOT.exists() else {}


def entity_table(metadata: sa.MetaData, name: str, fields: list[dict]) -> sa.Table:
    columns = [sa.Column("id", sa.Integer, primary_key=True)]
    for field in fields:
        kind = field["type"]
        data_type = {
            "text": sa.String(field.get("maxLength", 10000)),
            "textarea": sa.String(field.get("maxLength", 10000)),
            "select": sa.String(120), "checkbox": sa.Boolean(), "number": sa.Float(), "date": sa.Date(),
        }[kind]
        columns.append(sa.Column(field["name"], data_type, nullable=not field["required"],
                                 unique=field.get("unique", False)))
    columns.append(sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    return sa.Table(name, metadata, *columns)
