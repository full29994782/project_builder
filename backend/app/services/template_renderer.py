import hashlib
import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

from app.config import GenerationError, ProjectRequest, Role, SKELETON

DOCUMENTS = (
    "README.md", "AGENTS.md", "CLAUDE.md", "DESIGN.md", "PLAN.md",
    "docs/DATABASE.md", "docs/BACKEND_VERIFICATION.md",
)
GENERATED = "frontend/src/generated.json"
VITE = "frontend/vite.config.ts"
EXCLUDED = {
    ".git", "node_modules", "dist", "coverage", ".venv", "venv", "__pycache__",
    ".pytest_cache", ".ruff_cache", ".mypy_cache", ".idea", ".vscode",
}
TOKEN = re.compile(r"\{\{([A-Z_]+)\}\}")
NOTICE_FILES = {
    "backend/app/notices.py", "backend/alembic/versions/0003_notices.py",
    "backend/tests/test_notices.py",
}


def render(text: str, req: ProjectRequest) -> str:
    values = {
        "PROJECT_NAME": req.project_name,
        "PROJECT_DESCRIPTION": req.description,
        "FOLDER_NAME": req.folder_name,
        "DATABASE_NAME": req.db_name,
        "DB_HOST": req.db_host,
        "DB_PORT": str(req.db_port),
        "FRONTEND_PORT": str(req.frontend_port),
        "BACKEND_PORT": str(req.backend_port),
    }
    result = TOKEN.sub(lambda match: values.get(match[1], match[0]), text)
    if "{{" in result or "}}" in result:
        raise GenerationError("치환되지 않은 템플릿 변수가 있습니다.")
    return result


def is_link(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def identity(path: Path) -> tuple[int, int]:
    info = path.stat(follow_symlinks=False)
    return info.st_dev, info.st_ino


@dataclass
class Workspace:
    """Only files and directories made by this job may be resumed."""

    root: Path
    directories: dict[Path, tuple[int, int]] = field(default_factory=dict)
    files: dict[Path, bytes] = field(default_factory=dict)

    def create(self) -> None:
        if self.root.parent.resolve(strict=True) != self.root.parent:
            raise GenerationError("생성 위치가 변경되었습니다.")
        try:
            self.root.mkdir()
        except FileExistsError:
            raise GenerationError("이미 존재하는 폴더 또는 파일입니다.") from None
        self.directories[self.root] = identity(self.root)

    def directory(self, path: Path) -> Path:
        if not path.is_relative_to(self.root) or ".." in path.parts:
            raise GenerationError("프로젝트 폴더를 벗어날 수 없습니다.")
        if path != self.root:
            self.directory(path.parent)
        if path not in self.directories:
            if path == self.root or os.path.lexists(path):
                raise GenerationError("다른 작업에서 만든 폴더를 사용할 수 없습니다.")
            path.mkdir()
            self.directories[path] = identity(path)
        if is_link(path) or identity(path) != self.directories[path] or path.resolve() != path:
            raise GenerationError("생성한 폴더가 변경되었습니다.")
        return path

    def write(self, relative: str, data: str | bytes) -> None:
        path = self.root / relative
        self.directory(path.parent)
        content = data.encode("utf-8") if isinstance(data, str) else data
        digest = hashlib.sha256(content).digest()
        if path in self.files:
            if self.files[path] != digest:
                raise GenerationError("기존 생성 파일과 내용이 다릅니다.")
            self.check_file(path)
            return
        try:
            # O_EXCL also rejects dangling symlinks. The local env is owner-only on POSIX.
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
            with os.fdopen(fd, "wb") as output:
                output.write(content)
        except FileExistsError:
            raise GenerationError("기존 파일을 덮어쓸 수 없습니다.") from None
        self.files[path] = digest

    def check_file(self, path: Path, *, expected_prefix: bytes = b"") -> None:
        if is_link(path) or not path.is_file():
            raise GenerationError("작업에서 만든 파일이 변경되었거나 사라졌습니다.")
        data = path.read_bytes()
        if hashlib.sha256(data).digest() != self.files[path] or not data.startswith(expected_prefix):
            raise GenerationError("작업에서 만든 파일이 변경되었거나 사라졌습니다.")

    def check(self) -> None:
        for path in self.directories:
            self.directory(path)
        for path in self.files:
            self.check_file(path)

    def copy_tree(self, name: str, *, notice_roles: set[Role] | None = None, catalog: dict | None = None) -> None:
        source = SKELETON / name
        if not source.is_dir() or is_link(source):
            raise GenerationError("스켈레톤 폴더를 확인하세요.")

        def copy(directory: Path) -> None:
            for path in directory.iterdir():
                key = path.name.lower()
                if key in EXCLUDED or key.startswith(".env") or key.endswith(
                    (".pyc", ".pyo", ".tsbuildinfo", ".log", ".local")
                ):
                    continue
                if is_link(path):
                    raise GenerationError("스켈레톤 내부 링크는 복사할 수 없습니다.")
                relative = path.relative_to(SKELETON).as_posix()
                if path.is_dir():
                    copy(path)
                elif relative in NOTICE_FILES and not notice_roles:
                    continue
                elif relative == "backend/alembic/versions/0004_entities.py.in":
                    if catalog:
                        source_text = path.read_text(encoding="utf-8")
                        if not notice_roles:
                            source_text = source_text.replace('down_revision = "0003"', 'down_revision = "0002"')
                        self.write(relative.removesuffix(".in"), source_text)
                        self.write(relative.removesuffix(".py.in") + ".json",
                                   json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
                elif not catalog and relative in {
                    "backend/app/entity_tables.py", "backend/app/records.py", "backend/tests/test_records.py",
                }:
                    continue
                elif relative in ("backend/app/main.py", "backend/app/models.py"):
                    # Keep the standalone skeleton runnable with all optional features.
                    source_text = path.read_text(encoding="utf-8")
                    selected = {"notices", *notice_roles} if notice_roles else set()
                    if catalog:
                        selected.add("entities")
                    content = re.sub(
                        r"^# optional (notices|admin|user|entities)\n(.*?)^# end optional\n?",
                        lambda match: match[2] if match[1] in selected else "",
                        source_text, flags=re.MULTILINE | re.DOTALL,
                    )
                    self.write(relative, content.rstrip() + "\n")
                elif relative not in (GENERATED, VITE):
                    self.write(relative, path.read_bytes())

        copy(source)

    def save_screen(self, req: ProjectRequest) -> None:
        data = req.model_dump(include={"project_name", "include_user", "include_admin", "screen"})
        if req.screens is not None:
            roles = {name for name, enabled in (("user", req.include_user), ("admin", req.include_admin)) if enabled}
            data["screens"] = req.screens.model_dump(include=roles)
            for role in roles:
                definitions = getattr(req.screens, role).definitions()
                for page in data["screens"][role]["pages"]:
                    if page.get("entity") == "notices" or page.get("entity") in definitions:
                        page["source"] = "db"
        self.write(GENERATED, json.dumps(data, ensure_ascii=False, indent=2) + "\n")

    def templates(self, req: ProjectRequest, *, frontend: bool) -> None:
        for name in DOCUMENTS:
            self.write(name, render((SKELETON / name).read_text(encoding="utf-8"), req))
        if frontend:
            # Only numeric ports are substituted into executable TypeScript.
            source = (SKELETON / VITE).read_text(encoding="utf-8")
            if set(TOKEN.findall(source)) - {"FRONTEND_PORT", "BACKEND_PORT"}:
                raise GenerationError("Vite 설정에는 포트 변수만 사용할 수 있습니다.")
            self.write(VITE, render(source, req))
