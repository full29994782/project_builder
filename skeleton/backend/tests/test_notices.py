import os
from datetime import datetime, timezone
from unittest import skipUnless
from unittest.mock import patch

from sqlalchemy.orm import Session

from app.auth import get_session
from app.main import app
from app.models import Notice, User
from test_auth import AuthCase

ADMIN = "/api/admin/notices"
PUBLIC = "/api/notices"
PATHS = app.openapi()["paths"]
DATA = {"title": "  서비스 점검  ", "body": "  금요일 10% 할인  "}


class NoticesTest(AuthCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()

        def session():
            with Session(self.engine) as db:
                yield db

        self.enterContext(patch.dict(app.dependency_overrides, {get_session: session}))

    async def ready(self):
        self.db.get(User, 1).must_change_password = False
        self.db.commit()
        self.client.headers.update(await self.headers())

    def error(self, response, status, detail):
        self.assertEqual(response.status_code, status)
        self.assertEqual(response.json(), {"detail": detail})

    @skipUnless(ADMIN in PATHS, "No management screen")
    async def test_all_writes_and_reads_require_changed_admin(self):
        member, first = await self.headers(username="member"), await self.headers()
        for method, path in (("GET", ""), ("GET", "/1"), ("POST", ""), ("PUT", "/1"),
                             ("POST", "/1/publish"), ("POST", "/1/unpublish"), ("DELETE", "/1")):
            for headers, status, code in (({}, 401, "unauthorized"), (member, 403, "admin_required"),
                                          (first, 403, "password_change_required")):
                response = await self.client.request(method, ADMIN + path, headers=headers, json=DATA)
                self.error(response, status, code)
        self.assertEqual(self.db.query(Notice).count(), 0)

    @skipUnless(ADMIN in PATHS, "No management screen")
    async def test_required_fields_and_atomic_publish(self):
        await self.ready()
        for patch_data in ({"title": "\t "}, {"body": " \n "}, {"body": None}, {"publish": 1},
                           {"status": "published"}, {"id": 4}, {"title": "x\0y"}):
            self.error(await self.client.post(ADMIN, json={**DATA, **patch_data}), 422, "invalid_notice")
        self.error(await self.client.get(ADMIN + "?status=hidden"), 422, "invalid_notice")
        created = await self.client.post(ADMIN, json={**DATA, "publish": True})
        self.assertEqual(created.status_code, 201)
        record = created.json()
        self.assertEqual(record["status"], "published")
        path = ADMIN + "/" + str(record["id"])
        self.error(await self.client.put(path, json={**DATA, "title": " "}), 422, "invalid_notice")
        self.error(await self.client.put(path, json={**DATA, "title": "변경", "publish": True}),
                   409, "invalid_transition")
        self.assertEqual((await self.client.get(path)).json()["title"], "서비스 점검")
        self.assertEqual((await self.client.put(path, json=DATA)).json()["published_at"], record["published_at"])
        self.assertEqual((await self.client.post(path + "/unpublish")).status_code, 200)
        updated = await self.client.put(path, json={**DATA, "title": "변경", "publish": True})
        self.assertEqual((updated.json()["title"], updated.json()["status"]), ("변경", "published"))

    @skipUnless(ADMIN in PATHS, "No management screen")
    async def test_crud_search_and_transitions(self):
        await self.ready()
        self.assertEqual((await self.client.get(ADMIN)).json(), {"total": 0, "items": []})
        response = await self.client.post(ADMIN, json=DATA)
        self.assertEqual(response.status_code, 201)
        item = response.json()
        self.assertEqual((item["title"], item["body"], item["status"]), ("서비스 점검", "금요일 10% 할인", "draft"))
        self.assertIsNone(item["published_at"])
        self.assertIsNotNone(datetime.fromisoformat(item["updated_at"]).tzinfo)
        path = ADMIN + "/" + str(item["id"])
        self.assertEqual((await self.client.get(path)).json(), item)
        self.error(await self.client.post(path + "/unpublish"), 409, "invalid_transition")
        await self.client.post(ADMIN, json={"title": "서비스", "body": "토요일", "publish": True})
        for q, status, count in (("서비스", "draft", 1), ("금요일", "published", 0),
                                 ("금요일", "draft", 1), ("%", "", 1), ("_", "", 0)):
            params = {"q": q, **({"status": status} if status else {})}
            self.assertEqual((await self.client.get(ADMIN, params=params)).json()["total"], count)
        updated = await self.client.put(path, json={**DATA, "title": "새 공지"})
        self.assertEqual(updated.json()["id"], item["id"])
        self.assertEqual((await self.client.get(ADMIN)).json()["items"][0]["title"], "새 공지")
        for action, status in (("publish", "published"), ("unpublish", "unpublished"), ("publish", "published")):
            changed = (await self.client.post(f"{path}/{action}")).json()
            self.assertEqual(changed["status"], status)
            self.assertEqual(changed["published_at"] is None, status != "published")
            self.error(await self.client.post(f"{path}/{action}"), 409, "invalid_transition")
            if PUBLIC in PATHS:
                detail = await self.client.get(PUBLIC + "/" + str(item["id"]))
                self.assertEqual(detail.status_code, 200 if status == "published" else 404)
        deleted = await self.client.delete(path)
        self.assertEqual((deleted.status_code, deleted.content), (204, b""))
        self.error(await self.client.get(path), 404, "notice_not_found")
        if PUBLIC in PATHS:
            self.error(await self.client.get(PUBLIC + "/" + str(item["id"])), 404, "notice_not_found")

    @skipUnless(PUBLIC in PATHS, "No public screen")
    async def test_only_published_on_direct_access(self):
        for status in ("draft", "published", "unpublished"):
            self.db.add(Notice(title=status, body="검색", status=status,
                               published_at=datetime.now(timezone.utc) if status == "published" else None))
        self.db.commit()
        for notice_id in (1, 3, 4):
            self.error(await self.client.get(f"{PUBLIC}/{notice_id}"), 404, "notice_not_found")
        visible = (await self.client.get(PUBLIC + "/2")).json()
        for params in ({}, {"q": "검색"}, {"q": "PUBLISHED", "status": "draft"}):
            result = await self.client.get(PUBLIC, params=params)
            self.assertEqual(result.json(), {"total": 1, "items": [visible]})
            self.assertEqual(result.headers["cache-control"], "no-store")
        self.assertEqual((await self.client.post(PUBLIC, json=DATA)).status_code, 405)

    async def test_configuration_required(self):
        with patch.dict(app.dependency_overrides, clear=True), patch.dict(os.environ, DATABASE_URL=""):
            for path in (ADMIN, PUBLIC):
                if path in PATHS:
                    self.error(await self.client.get(path), 503, "database_unavailable")
            if ADMIN in PATHS:
                with patch.dict(os.environ, SECRET_KEY=""):
                    self.error(await self.client.get(ADMIN), 503, "auth_unavailable")
