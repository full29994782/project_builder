import asyncio
import os
import secrets
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

import bcrypt
import jwt
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import get_session
from app.main import app
from app.models import Base, User


class AuthCase(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.key = secrets.token_urlsafe(48)
        self.enterContext(patch.dict(os.environ, SECRET_KEY=self.key))
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        self.engine = engine
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        self.db = self.enterContext(Session(engine))
        password = bcrypt.hashpw(b"admin123", bcrypt.gensalt(rounds=4)).decode()
        self.db.add_all([
            User(username="admin", password=password, role="admin", must_change_password=True),
            User(username="member", password=password),
            User(username="inactive", password=password, is_active=False),
        ])
        self.db.commit()
        self.enterContext(patch.dict(app.dependency_overrides, {get_session: lambda: self.db}))
        self.client = await self.enterAsyncContext(
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
        )

    async def login(self, username="admin", password="admin123"):
        return await self.client.post("/api/auth/login", json={"username": username, "password": password})

    async def headers(self, **kwargs):
        response = await self.login(**kwargs)
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    async def change(self, headers, new, current="admin123"):
        return await self.client.post("/api/auth/change-password", headers=headers, json={
            "current_password": current, "new_password": new,
        })


class AuthTest(AuthCase):
    async def test_login_and_me(self):
        response = await self.login()
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(set(body), {"access_token", "token_type", "user"})
        self.assertEqual(body["token_type"], "bearer")
        token = body["access_token"]
        claims = jwt.decode(token, self.key, algorithms=["HS256"])
        self.assertEqual((claims["sub"], claims["role"], claims["tv"]), ("1", "admin", 0))
        self.assertEqual(claims["exp"] - claims["iat"], 3600)
        me = await self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json(), body["user"])
        self.assertEqual(me.json(), {"id": 1, "username": "admin", "role": "admin", "must_change_password": True})

    async def test_failed_login_and_private_errors(self):
        for user, password in (("admin", "wrong"), ("missing", "wrong"), ("inactive", "admin123"), ("admin", "가"*25)):
            result = await self.login(user, password)
            self.assertEqual(result.status_code, 401)
            self.assertEqual(set(result.json()), {"detail"})
        invalid = await self.client.post("/api/auth/login", json={"password": "never-echo"})
        self.assertEqual(invalid.status_code, 422)
        self.assertNotIn("never-echo", invalid.text)

    async def test_missing_key(self):
        with patch.dict(os.environ, SECRET_KEY=" "):
            response = await self.login()
            self.assertEqual(response.status_code, 503)
            self.assertIn("SECRET_KEY", response.json()["detail"])
            self.assertEqual((await self.client.get("/api/health")).status_code, 200)

    async def test_missing_database(self):
        with patch.dict(app.dependency_overrides, clear=True), patch.dict(os.environ, DATABASE_URL=""):
            response = await self.login()
            self.assertEqual(response.status_code, 503)
            self.assertIn("DATABASE_URL", response.json()["detail"])

    async def test_bad_tokens_and_disabled_account(self):
        headers = await self.headers()
        claims = {"sub": "1", "role": "admin", "tv": 0, "exp": 4102444800}
        for token in (
            "", "garbage", jwt.encode({**claims, "exp": 1}, self.key),
            jwt.encode(claims, secrets.token_urlsafe(48)), jwt.encode({**claims, "tv": False}, self.key),
            jwt.encode({**claims, "role": "user"}, self.key), jwt.encode({"sub": "1"}, self.key),
        ):
            auth = {"Authorization": "Bearer " + token} if token else {}
            self.assertEqual((await self.client.get("/api/auth/me", headers=auth)).status_code, 401)
        self.db.get(User, 1).is_active = False
        self.db.commit()
        self.assertEqual((await self.client.get("/api/auth/me", headers=headers)).status_code, 401)

    async def test_admin_requires_password_change_and_revokes_all_sessions(self):
        before = await self.headers()
        member = await self.headers(username="member")
        for headers, detail in ((before, "password_change_required"), (member, "admin_required")):
            result = await self.client.get("/api/admin/ping", headers=headers)
            self.assertEqual(result.status_code, 403)
            self.assertEqual(result.json(), {"detail": detail})
        other = await self.headers()
        changed = await self.change(before, "가" * 24)
        self.assertEqual((changed.status_code, changed.content), (204, b""))
        for headers in (before, other):
            self.assertEqual((await self.client.get("/api/auth/me", headers=headers)).status_code, 401)
            self.assertEqual((await self.client.get("/api/admin/ping", headers=headers)).status_code, 401)
            self.assertEqual((await self.change(headers, "new-password")).status_code, 401)
        user = self.db.get(User, 1)
        self.assertEqual(user.token_version, 1)
        self.assertFalse(user.must_change_password)
        self.assertTrue(await asyncio.to_thread(bcrypt.checkpw, ("가" * 24).encode(), user.password.encode()))
        self.assertEqual((await self.login()).status_code, 401)
        after = await self.headers(password="가" * 24)
        ping = await self.client.get("/api/admin/ping", headers=after)
        self.assertEqual(ping.status_code, 200)
        self.assertEqual(ping.json(), {"status": "ok"})

    async def test_password_rules(self):
        headers = await self.headers()
        for new in ("abcdefg", "admin123", "가"*25, " "*8):
            self.assertEqual((await self.change(headers, new)).status_code, 400)
        self.assertEqual((await self.change(headers, "abcdefgh", "incorrect")).status_code, 400)
        self.assertEqual((await self.change(headers, "abcdefgh")).status_code, 204)
