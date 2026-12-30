import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock
from urllib.parse import quote, quote_plus
from uuid import uuid4

from app.config import GenerationError, ProjectRequest, SKELETON
from app.services import database_creator as db
from app.services.env_generator import database_url, environment_files
from app.services.template_renderer import Workspace

STEPS = (
    "입력 검증", "PostgreSQL 연결 확인", "폴더 생성", "스켈레톤 복사",
    "프론트엔드 복사", "화면 설정 저장", "템플릿 치환", "환경 예시 생성",
    "로컬 환경 생성", "백엔드 설치", "DB 생성", "마이그레이션",
    "프론트엔드 설치", "Git 초기화", "최종 검증",
)
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="generator")
_lock = Lock()


def child_environment() -> dict[str, str]:
    # Keep Builder credentials and overrides out of installers and the folder picker.
    return {
        key: value for key, value in os.environ.items()
        if not key.upper().startswith(("PG", "GIT_", "DATABASE_URL", "PYTHONPATH", "PYTHONHOME", "OPENAI_", "SECRET_KEY"))
    }


def run_command(folder: Path, *args: str, url: str | None = None) -> None:
    env = child_environment()
    if url is not None:
        env["DATABASE_URL"] = url
    subprocess.run(
        args, cwd=folder, env=env, stdin=subprocess.DEVNULL, capture_output=True,
        check=True, timeout=600,
    )


def safe_tail(output: bytes | str | None, password: str) -> str:
    """Redact before truncating so the cutoff cannot expose part of a secret."""
    if not output:
        return ""
    text = output.decode("utf-8", errors="replace") if isinstance(output, bytes) else output
    text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    text = re.sub(r"(?i)postgres(?:ql)?(?:\+\w+)?://\S+", "[DB 주소 숨김]", text)
    text = re.sub(r"(?i)(https?://)[^\s/]*@", r"\1***@", text)
    text = re.sub(
        r"(?i)(?:database_url|\w*password|비밀번호|api[_-]?key|secret_key|token)\s*[:=].*",
        "[자격 증명 숨김]", text,
    )
    text = re.sub(r"\$2[aby]\$\d\d\$[./A-Za-z0-9]+", "[해시 숨김]", text)
    if password:
        encoded = {quote(password, safe=""), quote_plus(password, safe="")}
        for value in sorted(encoded, key=len, reverse=True):
            text = re.sub(re.escape(value), "***", text, flags=re.IGNORECASE)
        text = text.replace(password, "***")
    lines = [line for line in text.splitlines() if not line.startswith("Traceback ")]
    return "\n".join(lines[-40:]).encode()[-4096:].decode(errors="ignore").strip()


def executable(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise GenerationError(f"{name} 실행 파일을 찾을 수 없습니다.")
    return path


@dataclass
class Job:
    params: dict
    note: str
    id: str = field(default_factory=lambda: uuid4().hex)
    status: str = "pending"
    message: str = "생성 대기 중입니다."
    steps: list[dict] = field(default_factory=lambda: [
        {"name": name, "status": "pending", "message": ""} for name in STEPS
    ])
    index: int = 0
    workspace: Workspace | None = None
    frontend: bool = False
    venv_ready: bool = False
    db_oid: int | None = None

    def snapshot(self) -> dict:
        return {
            "id": self.id, "status": self.status, "steps": [step.copy() for step in self.steps],
            "message": f"{self.message} {self.note}".strip(),
        }

    def run(self, req: ProjectRequest) -> None:
        while self.index < len(self.steps):
            step = self.steps[self.index]
            name = step["name"]
            with _lock:
                self.status = "running"
                self.message = f"{name} 진행 중입니다."
                step["status"] = "running"
            try:
                skip = self.perform(name, req)
            except GenerationError as exc:
                error = str(exc)
            except (subprocess.TimeoutExpired, subprocess.CalledProcessError) as exc:
                error = (
                    "실행 시간이 10분을 초과했습니다."
                    if isinstance(exc, subprocess.TimeoutExpired)
                    else f"명령 실행 실패(종료 코드 {exc.returncode})."
                )
                log = safe_tail(exc.stderr or exc.stdout, req.db_password.get_secret_value())
                if log:
                    error += "\n" + log
            except OSError:
                error = "파일, 실행 경로 또는 접근 권한을 확인하세요."
            except Exception:
                # Driver and subprocess diagnostics may contain passwords, URLs or local paths.
                error = "예기치 않은 오류가 발생했습니다."
            else:
                with _lock:
                    step["status"] = "skipped" if skip else "succeeded"
                    step["message"] += skip or f"{name} 완료"
                    self.index += 1
                continue
            with _lock:
                step["status"] = self.status = "failed"
                step["message"] += error
                self.message = f"{name} 실패. {error}"
            return
        with _lock:
            self.status = "succeeded"
            self.message = "프로젝트 생성이 완료되었습니다."

    def perform(self, name: str, req: ProjectRequest) -> str | None:
        disabled = "건너뜀: 선택하지 않은 옵션"
        if name == "입력 검증":
            self.workspace = Workspace(req.validate_target())
            return None

        ws = self.workspace
        assert ws is not None
        backend = ws.root / "backend"
        frontend = ws.root / "frontend"
        venv = backend / ".venv"
        python = str(venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python"))

        if name == "PostgreSQL 연결 확인":
            if not req.create_db:
                return disabled
            db.check_available(req)
        elif name == "폴더 생성":
            ws.create()
        elif name == "스켈레톤 복사":
            ws.write(".gitignore", (SKELETON / ".gitignore").read_bytes())
            if req.include_backend:
                ws.copy_tree("backend", notice_roles=req.notice_roles(), catalog=req.entity_catalog())
        elif name == "프론트엔드 복사":
            if not req.include_frontend:
                return disabled
            if not (SKELETON / "frontend").exists():
                return "건너뜀: 프론트 skeleton 없음"
            ws.copy_tree("frontend")
            self.frontend = True
        elif name == "화면 설정 저장":
            if not self.frontend:
                return disabled
            ws.save_screen(req)
        elif name == "템플릿 치환":
            ws.templates(req, frontend=self.frontend)
        elif name in {"환경 예시 생성", "로컬 환경 생성"}:
            example = name == "환경 예시 생성"
            if not example and not req.create_env:
                return disabled
            files = environment_files(req, frontend=self.frontend, example=example)
            if not files:
                return disabled
            for relative, content in files.items():
                ws.write(relative, content)
        elif name == "백엔드 설치":
            if not req.include_backend or not req.install_dependencies:
                return disabled
            ws.check()
            ws.directory(venv)
            if not self.venv_ready:
                if any(venv.iterdir()):
                    raise GenerationError("기존 가상환경을 덮어쓸 수 없습니다.")
                run_command(backend, sys.executable, "-I", "-m", "venv", ".venv")
                self.venv_ready = True
            run_command(backend, python, "-I", "-m", "pip", "install", "--no-input", "-r", "requirements.txt")
            run_command(backend, python, "-I", "-m", "pip", "check")
        elif name == "DB 생성":
            if not req.create_db:
                return disabled
            ws.check()
            self.db_oid = db.create(req)
        elif name == "마이그레이션":
            if not req.run_migrations:
                return disabled
            ws.check()
            assert self.db_oid is not None
            db.verify(req, self.db_oid, migrated=False)
            run_command(
                backend, python if self.venv_ready else sys.executable,
                "-I", "-m", "alembic", "upgrade", "head", url=database_url(req),
            )
        elif name == "프론트엔드 설치":
            if not self.frontend or not req.install_dependencies:
                return disabled
            ws.check()
            pnpm = executable("pnpm.cmd" if os.name == "nt" else "pnpm")
            run_command(frontend, pnpm, "install", "--frozen-lockfile")
        elif name == "Git 초기화":
            if not req.init_git:
                return disabled
            ws.check()
            if os.path.lexists(ws.root / ".git"):
                raise GenerationError("기존 Git 저장소를 초기화할 수 없습니다.")
            run_command(ws.root, executable("git"), "init")
        elif name == "최종 검증":
            ws.check()
            if req.include_backend and not (backend / "app/main.py").is_file():
                raise GenerationError("백엔드 시작 파일을 확인하세요.")
            if self.frontend and not (frontend / "package.json").is_file():
                raise GenerationError("프론트엔드 패키지 파일을 확인하세요.")
            if req.create_db:
                assert self.db_oid is not None
                db.verify(req, self.db_oid, migrated=req.run_migrations)
        return None


_jobs: dict[str, Job] = {}


def start(request: ProjectRequest) -> dict:
    req, note = request.normalized()
    job = Job(req.model_dump(exclude={"db_password"}), note)
    with _lock:
        if len(_jobs) >= 100:
            completed = next((key for key, j in _jobs.items() if j.status in {"failed", "succeeded"}), None)
            if completed is None:
                raise GenerationError("작업이 많습니다. 잠시 후 다시 시도하세요.")
            del _jobs[completed]
        _jobs[job.id] = job
        _pool.submit(job.run, req)
        return job.snapshot()


def progress(job_id: str) -> dict:
    with _lock:
        return _jobs[job_id].snapshot()


def retry(job_id: str, request: ProjectRequest) -> dict:
    req, _ = request.normalized()
    with _lock:
        job = _jobs[job_id]
        if job.status != "failed":
            raise GenerationError("실패한 작업만 재시도할 수 있습니다.")
        if job.params != req.model_dump(exclude={"db_password"}):
            raise GenerationError("기존 작업과 같은 설정으로 재시도하세요.")
        if job.workspace and job.workspace.directories:
            ws = job.workspace
            try:
                ws.check()
                local_env = ws.root / "backend/.env"
                if local_env in ws.files:
                    # Check the original credential without regenerating or retaining its signing key.
                    ws.check_file(local_env, expected_prefix=f"DATABASE_URL={database_url(req)}\n".encode())
            except OSError:
                raise GenerationError("생성한 파일 또는 폴더를 확인할 수 없습니다.") from None
        job.status = "pending"
        job.message = "실패한 단계부터 재시도합니다."
        step = job.steps[job.index]
        step["status"] = "pending"
        step["message"] += " → 재시도: "
        _pool.submit(job.run, req)
        return job.snapshot()
