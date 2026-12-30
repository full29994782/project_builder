from unittest.mock import patch

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import MetaData

from app.auth import get_session
from app.entity_tables import entity_table
from app.models import User
from app.records import routes
from app.xlsx import MIME
from test_auth import AuthCase
from test_xlsx import workbook

SPEC = {
    "admin": {"read": True, "write": True}, "user": {"read": True, "write": False},
    "fields": [
        dict(name="name", type="text", required=True, unique=True, maxLength=12),
        dict(name="amount", type="number", required=False, min=0, max=10),
        dict(name="due", type="date", required=False), dict(name="done", type="checkbox", required=False),
        dict(name="size", type="select", options=["S", "L"], required=False),
    ],
}
SPEC["mapping"] = [{"column": f["name"], "field": f["name"]} for f in SPEC["fields"]]
ADMIN = "/api/admin/test_rows"
PUBLIC = "/api/test_rows"


class RecordsTest(AuthCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        table = entity_table(MetaData(), "isolated_records", SPEC["fields"])
        table.create(self.engine)
        self.enterContext(patch.dict("app.records.tables", test_rows=table))
        app = FastAPI()
        app.dependency_overrides[get_session] = lambda: self.db
        for role in ("user", "admin"):
            app.include_router(routes("test_rows", SPEC, role))
        self.api = await self.enterAsyncContext(AsyncClient(transport=ASGITransport(app=app), base_url="http://test"))

    async def authorize(self):
        self.db.get(User, 1).must_change_password = False
        self.db.commit()
        self.api.headers.update(await self.headers())

    async def test_access_and_crud(self):
        for auth, error in [({}, "unauthorized"), (await self.headers(username="member"), "admin_required"),
                            (await self.headers(), "password_change_required")]:
            for path in ["", "/import/preview", "/import/confirm"]:
                response = await self.api.post(ADMIN + path, headers=auth, json={"name": "x"})
                self.assertEqual(response.json(), {"detail": error})
        self.assertEqual((await self.api.post(PUBLIC, json={})).status_code, 405)
        await self.authorize()
        for bad in [{"name": ""}, {"id": 1}, {"name": "x" * 13}, {"amount": 11}, {"amount": True},
                    {"due": "2026-02-30"}, {"size": "XL"}, {"done": "yes"}]:
            result = await self.api.post(ADMIN, json={"name": "x", **bad})
            self.assertEqual(result.json(), {"detail": "invalid_record"})
        data = {"name": "  가온 ", "amount": 0, "done": False, "due": "2026-01-01", "size": "S"}
        row = await self.api.post(ADMIN, json=data)
        self.assertEqual(row.status_code, 201)
        path = "/" + str(row.json()["id"])
        self.assertIs(row.json()["done"], False)
        self.assertEqual(row.json()["amount"], 0)
        self.assertEqual((await self.api.get(PUBLIC + path)).json(), row.json())
        self.assertEqual((await self.api.get(ADMIN, params={"q": "가온"})).json()["total"], 1)
        self.assertEqual((await self.api.post(ADMIN, json=data)).status_code, 409)
        changed = (await self.api.put(ADMIN + path, json={"name": "나래", "due": None, "amount": " "})).json()
        self.assertEqual([changed[k] for k in ("due", "amount", "done", "size")], [None] * 4)
        self.assertEqual((await self.api.delete(ADMIN + path)).status_code, 204)
        self.assertEqual((await self.api.get(PUBLIC + path)).json(), {"detail": "record_not_found"})

    async def test_atomic_import(self):
        await self.authorize()
        columns = ["size", "name", "due", "amount", "done"]

        async def upload(*rows, preview=False):
            return await self.api.post(ADMIN + "/import/" + ("preview" if preview else "confirm"),
                                       content=workbook(columns, *rows), headers={"Content-Type": MIME})

        good = ["L", "첫째", "2026-05-30", 5, False]
        bad = ["XL", "", None, -1, 1]
        result = (await upload(good, bad, preview=True)).json()
        self.assertEqual(result["rows"][1]["row"], 3)
        self.assertFalse(result["valid"])
        self.assertEqual(result["rows"][1]["errors"], ["name:required", "amount:invalid", "done:invalid", "size:invalid"])
        self.assertEqual((await upload(good, bad)).json(), {"detail": "invalid_rows"})
        self.assertEqual((await upload(good, good)).status_code, 422)
        self.assertEqual((await self.api.get(ADMIN)).json()["total"], 0)
        self.assertEqual((await upload(good)).json(), {"inserted": 1})
        self.assertEqual((await upload(good, preview=True)).json()["rows"][0]["errors"], ["name:duplicate"])
        self.assertEqual((await upload(good)).status_code, 422)
        self.assertEqual((await self.api.get(ADMIN)).json()["total"], 1)
