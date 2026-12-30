import asyncio
import json
import subprocess
import sys
import tempfile
import time
from copy import deepcopy
from pathlib import Path
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import patch
from urllib.parse import quote, quote_plus

import psycopg
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from app.config import GenerationError, ProjectRequest, management_page
from app.main import app
from app.services import database_creator as db, project_generator as jobs
from app.services.env_generator import database_url, environment_files
from app.services.template_renderer import DOCUMENTS, Workspace, render
from tests.test_chat import EDIT, SCREEN, bad_screens
from tests.verify_generator import sample


class GenerationTests(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.parent = Path(directory.name)
        self.data = sample(directory.name)
        self.root = self.parent / self.data["folder_name"]

    def request(self, **updates):
        return ProjectRequest.model_validate({**self.data, **updates})

    def wait(self, job):
        for _ in range(500):
            state = jobs.progress(job["id"])
            if state["status"] in {"failed", "succeeded"}:
                return state
            time.sleep(0.01)
        self.fail("Job did not finish")

    def test_name_and_suggestions(self):
        for name in ("a", "_", "db_0", "a" * 63):
            self.request(db_name=name).validate_target()
        for name in ("1abc", "Test", "a-b", "한글", "db\n", "a" * 64, "a b", "a;"):
            with self.subTest(name=name), self.assertRaises(GenerationError):
                self.request(db_name=name).validate_target()
        req, _ = self.request(project_name=" 9 Hello! ", folder_name="", db_name="").normalized()
        self.assertEqual(req.folder_name, "9_Hello")
        self.assertEqual(req.db_name, "project_9_hello")
        self.assertEqual(self.request(project_name="한글").suggestions()["suggested_db_name"], "my_project")
        with self.assertRaises(GenerationError):
            self.request(project_name="  ").normalized()[0].validate_target()

    def test_escape_and_duplicate(self):
        for name in ("..", "../escape", "..\\escape", "a/b", "C:folder", "LPT1.txt", "a.", "a ", "a&echo"):
            with self.subTest(folder=name), self.assertRaises(GenerationError):
                self.request(folder_name=name).validate_target()
        for parent in (".", str(self.parent / ".."), r"\\remote\folder", str(self.parent / "absent")):
            with self.subTest(parent=parent), self.assertRaises(GenerationError):
                self.request(parent_dir=parent).validate_target()
        self.root.mkdir()
        with self.assertRaises(GenerationError):
            self.request().validate_target()

    def test_exclusive_files(self):
        ws = Workspace(self.root)
        ws.create()
        ws.write("x", b"original")
        with self.assertRaises(GenerationError):
            ws.write("x", b"replacement")
        with self.assertRaises(GenerationError):
            ws.write("../outside", b"bad")
        self.assertEqual((self.root / "x").read_bytes(), b"original")
        self.assertFalse((self.parent / "outside").exists())

    def test_strict_screen_and_ports(self):
        for field, value in (("title", "x" * 25), ("greeting", "x" * 51), ("collapsed", "true"),
                             ("showProfile", 1), ("unknown", "x"), ("title", None)):
            with self.subTest(field=field), self.assertRaises(ValidationError):
                self.request(screen={**self.data["screen"], field: value})
        for value in (False, -1, 65536, "5432"):
            with self.assertRaises(ValidationError):
                self.request(db_port=value)

    def test_render_and_env(self):
        password = "YOUR_PASSWORD" + "@:/%# +한글"
        req = self.request(db_user="local user", db_host="::1", db_password=password)
        self.assertEqual(render("{{PROJECT_NAME}} {{DATABASE_NAME}} {{FRONTEND_PORT}}", req), "Sample App custom_db 5174")
        with self.assertRaises(GenerationError):
            render("{{UNKNOWN}}", req)
        files = environment_files(req, frontend=True, example=True)
        self.assertIn(":YOUR_PASSWORD@[::1]:5432/custom_db", files["backend/.env.example"])
        self.assertNotIn("YOUR_PASSWORD", files["frontend/.env.example"])
        self.assertNotIn(quote(password, safe=""), repr(files))
        self.assertEqual(make_url(database_url(req)).password, password)
        self.assertEqual(make_url(database_url(req)).username, "local user")
        self.assertNotIn(password, repr(req))

    def test_signing_key_only_in_backend_local_env(self):
        req = self.request()
        with patch("app.services.env_generator.secrets.token_urlsafe", side_effect=["first", "second"]) as token:
            examples = environment_files(req, frontend=True, example=True)
            token.assert_not_called()
            self.assertIn("\nSECRET_KEY=\n", examples["backend/.env.example"])
            self.assertNotIn("SECRET_KEY", examples["frontend/.env.example"])
            for key in ("first", "second"):
                files = environment_files(req, frontend=True, example=False)
                token.assert_called_with(48)
                self.assertIn(f"SECRET_KEY={key}\n", files["backend/.env"])
                self.assertNotIn("SECRET_KEY", files["frontend/.env"])
        with patch.dict("os.environ", SECRET_KEY="hidden"):
            self.assertNotIn("SECRET_KEY", jobs.child_environment())

    def test_redact_before_bounding_by_lines_and_bytes(self):
        password = "YOUR_PASSWORD" + "@:/%# +한글"
        raw = "\n".join(str(i) for i in range(75)) + "\n"
        raw += f"denied {password}\n{quote(password, safe='')}\n{quote_plus(password)}\n"
        raw += "DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost/custom_db\n"
        raw += "postgresql://postgres:YOUR_PASSWORD@localhost/custom_db\npassword=YOUR_PASSWORD\n"
        raw += "SECRET_KEY=YOUR_PASSWORD\n$2b$12$YOUR_PASSWORD\n"
        raw += "ERROR: permission denied"
        safe = jobs.safe_tail(raw.encode(), password)
        self.assertNotIn("YOUR_PASSWORD", safe)
        self.assertNotIn("postgres", safe)
        self.assertIn("permission denied", safe)
        self.assertEqual(len(safe.splitlines()), 40)
        self.assertLessEqual(len(jobs.safe_tail("한" * 6000, password).encode()), 4096)
        self.assertEqual(jobs.safe_tail(None, ""), "")

    def test_nonzero_command_captures_stderr(self):
        with self.assertRaises(subprocess.CalledProcessError) as error:
            jobs.run_command(self.parent, sys.executable, "-c", "import sys;sys.exit('diagnostic')")
        self.assertIn(b"diagnostic", error.exception.stderr)

    def test_connection_restriction_and_duplicate_race(self):
        with patch.object(psycopg, "connect") as connect:
            for host in ("remote.invalid", "127.0.0.2", "localhost:5432", "localhost@remote"):
                with self.assertRaises(GenerationError):
                    db.test_connection(self.request(db_host=host))
            connect.assert_not_called()
            connect.return_value.__enter__.return_value.execute.side_effect = psycopg.errors.DuplicateDatabase()
            with self.assertRaisesRegex(GenerationError, "이미 존재"):
                db.create(self.request())

    def test_backend_without_frontend_or_db(self):
        with patch.object(psycopg, "connect") as connect:
            job = self.wait(jobs.start(self.request(include_frontend=False, create_env=False, create_db=False)))
            self.assertEqual(job["status"], "succeeded", job)
            self.assertIn("include_user=false", job["message"])
            self.assertIn("run_migrations=false", job["message"])
            self.assertFalse((self.root / "frontend").exists())
            self.assertFalse((self.root / "backend/.env").exists())
            for name in DOCUMENTS:
                content = (self.root / name).read_text(encoding="utf-8")
                self.assertIn("custom_db", content)
                self.assertNotIn("{{", content)
            connect.assert_not_called()

    def test_frontend_only_safe_serialization(self):
        screen = {**self.data["screen"], "title": '"\\ 홈', "greeting": "{{DB_PORT}}\n안녕"}
        with patch.object(psycopg, "connect") as connect:
            job = self.wait(jobs.start(self.request(include_backend=False, screen=screen)))
            self.assertEqual(job["status"], "succeeded", job)
            self.assertIn("create_db=false", job["message"])
            connect.assert_not_called()
        self.assertFalse((self.root / "backend").exists())
        self.assertTrue((self.root / "frontend/.env").is_file())
        generated = json.loads((self.root / "frontend/src/generated.json").read_text(encoding="utf-8"))
        self.assertEqual(set(generated), {"project_name", "include_user", "include_admin", "screen"})
        self.assertEqual(generated["screen"], screen)

    def test_builder_ai_is_not_copied(self):
        req = self.request(create_db=False, create_env=False)
        with patch("app.services.ai.settings") as settings:
            job = self.wait(jobs.start(req))
            self.assertEqual(job["status"], "succeeded", job)
            settings.assert_not_called()
        for path in self.root.rglob("*"):
            if path.is_file():
                data = path.read_bytes().lower()
                self.assertNotIn(b"openai", data, path.name)
                self.assertNotIn(b"/api/ai/", data, path.name)

    def test_only_selected_notice_screens_enable_storage_and_matching_routes(self):
        screens = {
            role: {**SCREEN, "pages": [*SCREEN["pages"], management_page(role, "notices").model_dump()]}
            for role in ("admin", "user")
        }
        screens["admin"]["pages"].append(management_page("admin", "partners").model_dump())
        for name, roles in (("both", {"admin", "user"}), ("public", {"user"}), ("manage", {"admin"}),
                            ("partners", set()), ("static", set())):
            selected = deepcopy(screens)
            if name == "partners":
                selected["admin"]["pages"].pop(1)
            if name == "static":
                selected = {"admin": EDIT, "user": SCREEN}
            req = self.request(folder_name=name, create_db=False, create_env=False, screens=selected,
                               include_admin=name != "public", include_user=name not in ("partners", "manage"))
            with patch("app.services.ai.settings", side_effect=AssertionError), patch.object(psycopg, "connect") as db:
                state = self.wait(jobs.start(req))
                self.assertEqual(state["status"], "succeeded", state)
                db.assert_not_called()
            root = self.parent / name
            backend = root / "backend"
            saved = json.loads((root / "frontend/src/generated.json").read_text(encoding="utf-8"))
            for role, screen in saved["screens"].items():
                for page in screen["pages"]:
                    if page.get("entity") == "notices":
                        self.assertEqual(page["source"], "db")
                        self.assertIn(role, roles)
                    elif page.get("entity") == "partners":
                        self.assertEqual(page["source"], "sample")
            main = (backend / "app/main.py").read_text(encoding="utf-8")
            model = (backend / "app/models.py").read_text(encoding="utf-8")
            self.assertEqual("class Notice(" in model, bool(roles))
            self.assertEqual("include_router(notices.admin)" in main, "admin" in roles)
            self.assertEqual("include_router(notices.public)" in main, "user" in roles)
            for relative in ("alembic/versions/0003_notices.py", "app/notices.py", "tests/test_notices.py"):
                self.assertEqual((backend / relative).is_file(), bool(roles))
            for path in root.rglob("*"):
                if path.is_file():
                    content = path.read_bytes().lower()
                    self.assertFalse(any(k in content for k in (b"openai", b"/api/ai/", b"gpt-", b"previous\":")),
                                     path.name)

    def test_entity_snapshot_routes_and_single_revision_parent(self):
        from app.config import PARTNERS

        page = management_page("admin", "partners").model_dump()
        for notices in (False, True):
            screens = {"user": SCREEN, "admin": {**SCREEN, "pages": [*SCREEN["pages"], page],
                                                   "entities": [PARTNERS.model_dump()]}}
            if notices:
                screens["admin"]["pages"].append(management_page("admin", "notices").model_dump())
            req = self.request(folder_name="snapshot" + str(notices), screens=screens, create_db=False, create_env=False)
            state = self.wait(jobs.start(req))
            self.assertEqual(state["status"], "succeeded", state)
            root = self.parent / req.folder_name
            versions = root / "backend/alembic/versions"
            snapshot = json.loads((versions / "0004_entities.json").read_text(encoding="utf-8"))
            self.assertEqual(snapshot, req.entity_catalog())
            self.assertNotIn("user", snapshot["partners"])
            revision = (versions / "0004_entities.py").read_text(encoding="utf-8")
            self.assertIn('down_revision = "0003"' if notices else 'down_revision = "0002"', revision)
            self.assertNotIn("거래처명", revision)
            saved = json.loads((root / "frontend/src/generated.json").read_text(encoding="utf-8"))
            self.assertEqual(saved["screens"]["admin"]["pages"][1]["source"], "db")
            self.assertEqual(page["source"], "sample")
        req = self.request(folder_name="excluded", screens=screens, include_admin=False,
                           create_db=False, create_env=False)
        self.assertEqual(self.wait(jobs.start(req))["status"], "succeeded")
        self.assertFalse((self.parent / req.folder_name / "backend/alembic/versions/0004_entities.py").exists())

    def test_failed_migration_log_and_resume(self):
        req = self.request(include_frontend=False)
        failure = subprocess.CalledProcessError(
            1, ["alembic"], stderr=b"postgresql://postgres:YOUR_PASSWORD@localhost/custom_db\npermission denied"
        )
        with (
            patch.object(db, "check_available") as check,
            patch.object(db, "create", return_value=71) as create,
            patch.object(db, "verify") as verify,
            patch.object(jobs, "run_command", side_effect=[failure, None]) as command,
        ):
            job = self.wait(jobs.start(req))
            self.assertEqual(job["status"], "failed")
            self.assertIn("permission denied", job["steps"][11]["message"])
            self.assertNotIn("YOUR_PASSWORD", json.dumps(job))
            self.assertNotIn("YOUR_PASSWORD", repr(jobs._jobs[job["id"]]))
            with self.assertRaises(GenerationError):
                jobs.retry(job["id"], self.request(include_frontend=False, db_name="other"))
            with self.assertRaises(GenerationError):
                jobs.retry(job["id"], self.request(include_frontend=False, db_password="changed"))
            before = (self.root / "README.md").stat().st_mtime_ns
            with patch("app.services.env_generator.secrets.token_urlsafe") as token:
                done = self.wait(jobs.retry(job["id"], req))
                token.assert_not_called()
            self.assertEqual(done["status"], "succeeded", done)
            self.assertIn("permission denied", done["steps"][11]["message"])
            self.assertEqual(before, (self.root / "README.md").stat().st_mtime_ns)
            self.assertEqual(command.call_count, 2)
            check.assert_called_once()
            create.assert_called_once()
            verify.assert_called_with(req.normalized()[0], 71, migrated=True)
            with self.assertRaises(GenerationError):
                jobs.retry(job["id"], req)

    def test_retry_rejects_tampering(self):
        req = self.request(include_frontend=False)
        with patch.object(db, "check_available"), patch.object(db, "create", side_effect=GenerationError("충돌")):
            failed = self.wait(jobs.start(req))
        self.assertEqual(failed["status"], "failed")
        readme = self.root / "README.md"
        readme.write_text("edited", encoding="utf-8")
        with self.assertRaises(GenerationError):
            jobs.retry(failed["id"], req)
        self.assertEqual(readme.read_text(encoding="utf-8"), "edited")

    def test_retry_requires_identical_role_screens(self):
        options = {"create_db": False, "create_env": False, "screens": {"user": SCREEN, "admin": EDIT}}
        req = self.request(**options)
        with patch.object(Workspace, "save_screen", side_effect=GenerationError("모의 저장 실패")):
            failed = self.wait(jobs.start(req))
        self.assertEqual(failed["steps"][5]["status"], "failed")
        changed = self.request(**{**options, "screens": {"user": EDIT, "admin": EDIT}})
        with self.assertRaisesRegex(GenerationError, "같은 설정"):
            jobs.retry(failed["id"], changed)
        done = self.wait(jobs.retry(failed["id"], req))
        self.assertEqual(done["status"], "succeeded", done)
        saved = json.loads((self.root / "frontend/src/generated.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["screens"], options["screens"])

    def test_duplicate_stops_before_folder_and_database_creation(self):
        req = self.request()
        with (
            patch.object(db, "check_available", side_effect=GenerationError("이미 존재하는 DB입니다.")),
            patch.object(db, "create") as create,
        ):
            failed = self.wait(jobs.start(req))
            self.assertEqual(failed["steps"][1]["status"], "failed")
            create.assert_not_called()
        self.assertFalse(self.root.exists())

    def test_db_identity_change_is_rejected(self):
        with patch.object(psycopg, "connect") as connect:
            conn = connect.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = (72,)
            with self.assertRaisesRegex(GenerationError, "바뀌었습니다"):
                db.verify(self.request(), 71, migrated=False)

    def test_migration_requires_head_and_bcrypt_admin(self):
        with patch.object(psycopg, "connect") as connect:
            query = connect.return_value.__enter__.return_value.execute.return_value
            query.fetchall.return_value = [("0001",)]
            query.fetchone.side_effect = [(71,), ("alembic_version", "users", True)]
            with self.assertRaisesRegex(GenerationError, "Alembic"):
                db.verify(self.request(), 71, migrated=True)
            query.fetchall.return_value = [("0002",)]
            for row in (None, (False,), (True,)):
                query.fetchone.side_effect = [(71,), ("alembic_version", "users", True), row]
                if row == (True,):
                    db.verify(self.request(), 71, migrated=True)
                else:
                    with self.assertRaisesRegex(GenerationError, "관리자"):
                        db.verify(self.request(), 71, migrated=True)

    def test_missing_frontend_and_backend_options(self):
        with patch.object(jobs, "SKELETON", self.parent):
            job = jobs.Job({}, "")
            job.workspace = Workspace(self.root)
            job.workspace.create()
            self.assertEqual(job.perform("프론트엔드 복사", self.request()), "건너뜀: 프론트 skeleton 없음")
            self.assertFalse(job.frontend)
            self.assertFalse((self.root / "frontend").exists())

    def test_folder_race_does_not_reuse_or_overwrite(self):
        ws = Workspace(self.request().validate_target())
        self.root.mkdir()
        marker = self.root / "README.md"
        marker.write_text("original", encoding="utf-8")
        with self.assertRaises(GenerationError):
            ws.create()
        self.assertEqual(marker.read_text(encoding="utf-8"), "original")


class LocalAPITests(IsolatedAsyncioTestCase):
    async def test_role_screens_are_validated_before_start_or_retry(self):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:18081") as client:
            with patch.object(jobs, "start") as start, patch.object(jobs, "retry") as retry:
                for screens in (None, {"user": EDIT}, {"user": EDIT, "admin": SCREEN, "extra": EDIT},
                                *({"user": SCREEN, "admin": bad} for bad in bad_screens())):
                    for suffix in ("validate", "generate", "job/retry"):
                        response = await client.post("/api/projects/" + suffix, json={
                            **sample(""), "screens": screens, "create_db": False, "create_env": False,
                        })
                        self.assertEqual(response.status_code, 422)
                        self.assertNotIn("YOUR_PASSWORD", response.text)
                start.assert_not_called()
                retry.assert_not_called()

    async def test_role_screens_generation(self):
        screens = {"user": SCREEN, "admin": EDIT}
        with tempfile.TemporaryDirectory() as parent, patch.object(psycopg, "connect") as connect:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:18081") as client:
                for name, roles in (("both", ["user", "admin"]), ("user", ["user"]), ("admin", ["admin"])):
                    data = {**sample(parent), "screens": screens, "create_db": False, "create_env": False,
                            "folder_name": name, "include_user": "user" in roles, "include_admin": "admin" in roles}
                    self.assertTrue((await client.post("/api/projects/validate", json=data)).json()["ok"])
                    response = await client.post("/api/projects/generate", json=data)
                    self.assertEqual(response.status_code, 202)
                    job_id = response.json()["id"]
                    for _ in range(500):
                        done = (await client.get(f"/api/projects/{job_id}/progress")).json()
                        if done["status"] in {"failed", "succeeded"}:
                            break
                        await asyncio.sleep(0.01)
                    self.assertEqual(done["status"], "succeeded", done)
                    self.assertEqual(len(done["steps"]), 15)
                    root = Path(parent) / name
                    saved = json.loads((root / "frontend/src/generated.json").read_text(encoding="utf-8"))
                    self.assertEqual(saved, {
                        **{key: data[key] for key in ("project_name", "screen", "include_user", "include_admin")},
                        "screens": {role: screens[role] for role in roles},
                    })
                    for path in root.rglob("*"):
                        if path.is_file():
                            content = path.read_bytes().lower()
                            self.assertFalse(any(m in content for m in (b"openai", b"/api/ai/", b"gpt-")), path.name)
            connect.assert_not_called()

    async def test_origin_and_invalid_body_never_echo_credentials(self):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:18081") as client:
            for headers in ({"origin": "https://remote.invalid"}, {"origin": "null"}, {"host": "remote.invalid"},
                            {"sec-fetch-site": "cross-site"}, {"origin": "http://localhost:3010"}):
                response = await client.post("/api/projects/generate", json={}, headers=headers)
                self.assertEqual(response.status_code, 403)
            response = await client.post("/api/projects/generate", json={"db_password": "YOUR_PASSWORD"})
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("YOUR_PASSWORD", response.text)
            self.assertEqual(response.json()["status"], "failed")
            self.assertEqual((await client.get("/api/projects/absent/progress")).status_code, 404)
