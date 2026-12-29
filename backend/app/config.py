import os
import re
from pathlib import Path, PureWindowsPath
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

ROOT = Path(__file__).resolve().parents[2]
SKELETON = ROOT / "skeleton"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
Port = Annotated[int, Field(ge=1, le=65535)]
PageTitle = Annotated[str, Field(max_length=24)]
Greeting = Annotated[str, Field(max_length=50)]


class GenerationError(Exception):
    """Only fixed, user-visible messages may cross the API boundary."""


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Screen(StrictModel):
    title: PageTitle
    greeting: Greeting
    showGreeting: bool
    showEmpty: bool
    showProfile: bool
    collapsed: bool


class Block(StrictModel):
    id: str
    type: Literal["text", "list", "table", "button"]
    text: str
    items: list[str]
    columns: list[str]
    rows: list[list[str]]
    targetPageId: str

    @model_validator(mode="after")
    def check_content(self) -> Self:
        if self.type != "list" and self.items:
            raise ValueError("Only lists have items")
        if self.type == "table":
            if not self.columns or any(len(row) != len(self.columns) for row in self.rows):
                raise ValueError("Invalid table dimensions")
        elif self.columns or self.rows:
            raise ValueError("Only tables have columns and rows")
        if self.type != "button" and self.targetPageId:
            raise ValueError("Only buttons can navigate")
        return self


class Page(StrictModel):
    id: str
    title: str
    menuLabel: str
    blocks: list[Block]


class RoleScreen(Screen):
    activePageId: str
    pages: list[Page]

    @model_validator(mode="after")
    def check_pages(self) -> Self:
        pages = {page.id: page for page in self.pages}
        if len(pages) != len(self.pages) or any(
            not key.strip() or re.match(r"^\s*(?:[a-zA-Z][\w+.-]*:|[/\\]{2})", key) for key in pages
        ):
            raise ValueError("Invalid or duplicate page id")
        if "home" not in pages or pages["home"].title != self.title or self.activePageId not in pages:
            raise ValueError("Invalid home or active page")
        blocks = set()
        for page in self.pages:
            for block in page.blocks:
                if not block.id.strip() or block.id in blocks:
                    raise ValueError("Invalid or duplicate block id")
                blocks.add(block.id)
                if block.targetPageId and block.targetPageId not in pages:
                    raise ValueError("Unknown target page")
        return self


class Screens(StrictModel):
    user: RoleScreen
    admin: RoleScreen


class ProjectRequest(StrictModel):
    project_name: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=2000)
    parent_dir: str = Field(default="", max_length=4096)
    folder_name: str = Field(default="", max_length=100)
    db_host: str = "localhost"
    db_port: Port = 5432
    db_name: str = ""
    db_user: str = "postgres"
    db_password: SecretStr = Field(default_factory=lambda: SecretStr(""))
    create_db: bool = True
    run_migrations: bool = True
    create_env: bool = False
    install_dependencies: bool = True
    init_git: bool = False
    include_frontend: bool = True
    include_backend: bool = True
    include_user: bool = True
    include_admin: bool = True
    frontend_port: Port = 5174
    backend_port: Port = 8001
    screen: Screen
    screens: Screens | None = None

    @field_validator("screens")
    @classmethod
    def require_both_roles(cls, screens: Screens | None) -> Screens:
        if screens is None:
            raise ValueError("Omit screens or supply both roles")
        return screens

    def suggestions(self) -> dict[str, str]:
        name = self.project_name.strip()
        folder = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "_", name).strip("_-")[:80]
        if not folder or PureWindowsPath(folder).is_reserved():
            folder = "my_project"
        database = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "my_project"
        if database[0].isdigit():
            database = "project_" + database
        return {"suggested_folder_name": folder, "suggested_db_name": database[:63]}

    def normalized(self) -> tuple["ProjectRequest", str]:
        req = self.model_copy()
        req.project_name = req.project_name.strip()
        suggestions = req.suggestions()
        req.folder_name = req.folder_name or suggestions["suggested_folder_name"]
        req.db_name = req.db_name or suggestions["suggested_db_name"]
        notes = []
        if not req.include_frontend:
            req.include_user = req.include_admin = False
            notes.append("프론트엔드 제외로 include_user=false, include_admin=false 적용.")
        if not req.include_backend:
            req.create_db = req.run_migrations = False
            notes.append("백엔드 제외로 create_db=false, run_migrations=false 적용.")
        elif not req.create_db and req.run_migrations:
            req.run_migrations = False
            notes.append("DB 생성 제외로 run_migrations=false 적용.")
        return req, " ".join(notes)

    def validate_connection(self, *, check_name: bool = True) -> None:
        if self.db_host not in LOCAL_HOSTS:
            raise GenerationError("DB 호스트는 localhost, 127.0.0.1, ::1만 허용합니다.")
        if not self.db_user.strip() or len(self.db_user.encode()) > 63 or "\0" in self.db_user:
            raise GenerationError("DB 사용자 이름을 확인하세요.")
        if check_name and not re.fullmatch(r"[a-z_][a-z0-9_]{0,62}", self.db_name):
            raise GenerationError("DB명은 소문자, 숫자, 밑줄 1~63자로 입력하고 숫자로 시작할 수 없습니다.")

    def validate_target(self) -> Path:
        if not self.project_name or any(c in self.project_name for c in "\0\r\n"):
            raise GenerationError("프로젝트명을 한 줄로 입력하세요.")
        if any(x in self.project_name or x in self.description for x in ("{{", "}}", "\0")):
            raise GenerationError("프로젝트명과 설명에 템플릿 구분자나 NUL 문자를 사용할 수 없습니다.")
        self.validate_connection()
        if self.include_frontend and self.include_backend and self.frontend_port == self.backend_port:
            raise GenerationError("프론트엔드와 백엔드 포트를 다르게 지정하세요.")
        name = self.folder_name
        if (
            not re.fullmatch(r"[a-zA-Z0-9가-힣_][a-zA-Z0-9가-힣_. -]{0,79}", name)
            or ".." in name or name.endswith((" ", ".")) or PureWindowsPath(name).is_reserved()
        ):
            raise GenerationError("하위 경로 없이 안전한 폴더명 한 개를 입력하세요.")
        parent = Path(self.parent_dir)
        if (
            not parent.is_absolute() or ".." in parent.parts or "\0" in self.parent_dir
            or self.parent_dir.startswith(("\\\\", "//"))
            or (os.name == "nt" and not re.fullmatch("[A-Za-z]:", parent.drive))
        ):
            raise GenerationError("생성 위치는 로컬 절대 경로로 입력하세요.")
        try:
            base = parent.resolve(strict=True)
            if not base.is_dir() or base.is_relative_to(ROOT):
                raise GenerationError("Builder 저장소 외부의 기존 폴더를 선택하세요.")
            target = base / name
            if os.path.lexists(target):
                raise GenerationError("이미 존재하는 폴더 또는 파일입니다. 다른 폴더명을 선택하세요.")
            if target.resolve().parent != base:
                raise GenerationError("지정한 생성 위치를 벗어날 수 없습니다.")
            return target
        except (OSError, ValueError, RuntimeError) as exc:
            raise GenerationError("생성 위치가 없거나 접근할 수 없습니다.") from exc
