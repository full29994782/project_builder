"""Run from backend with python -m tests.verify_generator. No PostgreSQL or desktop required."""

import json
import tempfile
import time
from pathlib import Path
from threading import Thread
from unittest.mock import patch

import httpx
import psycopg
import uvicorn

from app.main import app
from app.services.project_generator import STEPS
from app.services.template_renderer import DOCUMENTS


def sample(parent: str) -> dict:
    return {
        "project_name": "Sample App", "description": "테스트", "parent_dir": parent,
        "folder_name": "sample_app", "db_host": "localhost", "db_port": 5432,
        "db_name": "custom_db", "db_user": "postgres", "db_password": "YOUR_PASSWORD",
        "create_db": True, "run_migrations": True, "create_env": True,
        "install_dependencies": False, "init_git": False, "include_frontend": True,
        "include_backend": True, "include_user": True, "include_admin": True,
        "frontend_port": 5174, "backend_port": 8001,
        "screen": {"title": "홈", "greeting": "안녕하세요,", "showGreeting": True,
                   "showEmpty": True, "showProfile": True, "collapsed": False},
    }


def wait_for_job(client: httpx.Client, job_id: str, timeout: int = 20) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        response = client.get(f"/api/projects/{job_id}/progress").raise_for_status()
        assert "YOUR_PASSWORD" not in response.text
        job = response.json()
        if job["status"] in ("failed", "succeeded"):
            print("progress", job["status"], job["message"])
            return job
        time.sleep(0.1)
    raise TimeoutError("Project job did not finish")


def verify(client: httpx.Client, parent: str) -> None:
    data = sample(parent)
    target = Path(parent) / data["folder_name"]

    def post(endpoint, request=data):
        response = client.post("/api/" + endpoint, json=request).raise_for_status()
        assert "YOUR_PASSWORD" not in response.text
        result = response.json()
        preview = {k: v for k, v in result.items() if k != "steps"}
        print(endpoint, response.status_code, json.dumps(preview, ensure_ascii=False))
        return result

    for path in ("/health", "/api/health"):
        response = client.get(path).raise_for_status()
        assert response.json() == {"status": "ok"}
        print(path, response.status_code, response.text)
    with patch("app.api.projects.subprocess.run") as dialog:
        dialog.return_value.stdout = ""
        assert client.post("/api/projects/pick-folder").json() == {"path": ""}
        print("pick-folder", {"path": ""})
    assert post("projects/validate")["ok"]
    assert not post("projects/validate", {**data, "db_name": "9bad"})["ok"]
    assert not post("projects/validate", {**data, "folder_name": "../outside"})["ok"]
    assert not post("projects/validate", {**data, "db_host": "remote.invalid"})["ok"]
    assert client.post("/api/projects/validate", json=data, headers={"Origin": "https://remote.invalid"}).status_code == 403
    with patch("app.services.database_creator.psycopg.connect") as connect:
        connection = connect.return_value.__enter__.return_value
        connection.execute.return_value.fetchone.return_value = None
        assert post("database/test")["ok"]
        assert post("database/check")["ok"]
        connection.execute.return_value.fetchone.return_value = (71,)
        assert not post("database/check")["ok"]
        connect.side_effect = psycopg.OperationalError("YOUR_PASSWORD")
        assert not post("database/test")["ok"]
        job_id = post("projects/generate")["id"]
        failed = wait_for_job(client, job_id)
        assert failed["status"] == "failed" and not target.exists()
        assert failed["steps"][1]["status"] == "failed"
        connect.side_effect = None
        connection.execute.return_value.fetchone.side_effect = [
            None, (72,), (72,), (72,), ("alembic_version", "users", True), (True,),
        ]
        connection.execute.return_value.fetchall.return_value = [("0002",)]
        with patch("app.services.project_generator.run_command") as command:
            assert post(f"projects/{job_id}/retry")["id"] == job_id
            done = wait_for_job(client, job_id)
            assert done["status"] == "succeeded", done
            assert command.call_count == 1 and command.call_args.args[-3:] == ("alembic", "upgrade", "head")
        assert tuple(s["name"] for s in done["steps"]) == STEPS
        print(json.dumps(done["steps"], ensure_ascii=False))
        assert not post("projects/validate")["ok"]
        duplicate = wait_for_job(client, post("projects/generate")["id"])
        assert duplicate["steps"][0]["status"] == "failed"
    for filename in DOCUMENTS:
        content = (target / filename).read_text(encoding="utf-8")
        assert "{{" not in content and "}}" not in content and "custom_db" in content
    for folder in ("backend", "frontend"):
        assert "custom_db" in (target / folder / ".env.example").read_text(encoding="utf-8")
        assert (target / folder / ".env").is_file()
    generated = json.loads((target / "frontend/src/generated.json").read_text(encoding="utf-8"))
    assert generated == {key: data[key] for key in ("project_name", "include_admin", "include_user", "screen")}
    assert not any(b"OPENAI" in f.read_bytes().upper() for f in target.rglob("*") if f.is_file())
    print("Verified documents, env examples, generated screen and absence of provider keys.")


if __name__ == "__main__":
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=18081, log_level="error"))
    thread = Thread(target=server.run, daemon=True)
    thread.start()
    try:
        while not server.started:
            if not thread.is_alive():
                raise RuntimeError("Cannot start test server")
            time.sleep(0.05)
        with tempfile.TemporaryDirectory() as parent, httpx.Client(
            base_url="http://127.0.0.1:18081", trust_env=False,
            headers={"Origin": "http://127.0.0.1:5173"},
        ) as client:
            verify(client, parent)
    finally:
        server.should_exit = True
        thread.join(timeout=10)
