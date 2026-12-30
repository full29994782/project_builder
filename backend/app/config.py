import os
import re
from keyword import iskeyword
from pathlib import Path, PureWindowsPath
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator
from sqlalchemy.dialects.postgresql.base import RESERVED_WORDS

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


def optional():
    # Structured model output needs nullable keys, legacy clients need absent keys.
    return Field(default=None, exclude_if=lambda value: value is None)


RESERVED_PATHS = {"api", "admin", "login", "logout", "auth", "health", "ping", "import", "docs", "redoc", "home"}
RESERVED_NAMES = RESERVED_PATHS | RESERVED_WORDS | {
    "users", "alembic_version", "metadata", "registry", "id", "created_at", "updated_at", "published_at",
    "constructor", "prototype", "password", "token", "secret", "pg_catalog", "information_schema",
    "select", "insert", "update", "delete", "drop", "alter", "create", "truncate", "table", "database",
    "oid", "xmin", "xmax", "cmin", "cmax", "ctid", "tableoid", "keys", "values", "items",
}


def identifier(name: str) -> str:
    if (not re.fullmatch("[a-z][a-z0-9_]{0,39}", name) or iskeyword(name)
            or name in RESERVED_NAMES or name.startswith("pg_")):
        raise ValueError("Invalid or reserved identifier")
    return name


Identifier = Annotated[str, AfterValidator(identifier)]
Label = Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Number = Annotated[float, Field(allow_inf_nan=False)]


class InputField(StrictModel):
    name: Identifier
    label: Label
    type: Literal["text", "textarea", "number", "date", "select", "checkbox", "file"]
    required: bool
    unique: bool | None = optional()
    maxLength: Annotated[int, Field(ge=1, le=10000)] | None = optional()
    min: Number | None = optional()
    max: Number | None = optional()
    options: Annotated[list[Label], Field(min_length=1, max_length=100)] | None = optional()
    placeholder: Label | None = optional()

    @model_validator(mode="after")
    def rules(self) -> Self:
        if self.maxLength is not None and self.type not in {"text", "textarea"}:
            raise ValueError("Length applies to strings only")
        if self.min is not None or self.max is not None:
            if self.type != "number" or (self.min is not None and self.max is not None and self.min > self.max):
                raise ValueError("Invalid numeric bounds")
        if (self.type == "select") != bool(self.options) or self.options and (
            len(set(self.options)) != len(self.options) or any(x != x.strip() for x in self.options)
        ):
            raise ValueError("Invalid select options")
        return self


FieldList = Annotated[list[InputField], Field(min_length=1, max_length=50)]


def check_fields(fields: list[InputField]) -> None:
    if len({f.name for f in fields}) != len(fields) or any(f.type == "file" for f in fields):
        raise ValueError("Invalid form fields")


class Access(StrictModel):
    read: bool
    write: bool


class Permissions(StrictModel):
    admin: Access
    user: Access


class EntitySpec(StrictModel):
    name: Identifier
    label: Label
    path: str
    fields: FieldList
    permissions: Permissions

    @model_validator(mode="after")
    def validate_definition(self) -> Self:
        check_fields(self.fields)
        if self.path != "/" + self.name or self.permissions.user.write or (
            self.permissions.admin.write and not self.permissions.admin.read
        ):
            raise ValueError("Invalid entity path or permission")
        if any(f.unique and f.type in {"text", "textarea"} and (f.maxLength or 10000) > 500 for f in self.fields):
            raise ValueError("Unique text requires maxLength <= 500")
        return self


def admin_entity(name: str, label: str, fields: list[dict]) -> EntitySpec:
    return EntitySpec(name=name, label=label, path="/" + name, fields=fields, permissions={
        "admin": {"read": True, "write": True}, "user": {"read": False, "write": False},
    })


PARTNERS = admin_entity("partners", "거래처", [
    dict(name="name", label="거래처명", type="text", required=True, unique=True, maxLength=120),
    dict(name="contact", label="연락처", type="text", required=False, maxLength=100),
])
NOTICES = admin_entity("notices", "공지", [
    dict(name="title", label="제목", type="text", required=True),
    dict(name="body", label="본문", type="textarea", required=True),
])
NOTICES.permissions.user.read = True


class Style(StrictModel):
    tone: Literal["default", "muted", "primary", "danger"] | None = optional()
    gap: Literal["sm", "md", "lg"] | None = optional()
    align: Literal["start", "center", "end"] | None = optional()
    width: Annotated[float, Field(ge=1, le=100)] | None = optional()
    height: Annotated[float, Field(ge=24, le=1200)] | None = optional()
    color: Color | None = optional()
    background: Color | None = optional()
    fontSize: Annotated[float, Field(ge=10, le=96)] | None = optional()
    radius: Annotated[float, Field(ge=0, le=64)] | None = optional()


class BlockAction(StrictModel):
    type: Literal["navigate", "submit", "openModal", "create"]
    target: str


class ColumnMapping(StrictModel):
    column: Label
    field: Identifier


class Block(StrictModel):
    id: str
    type: Literal["text", "list", "table", "button", "input", "form", "layout", "xlsx"]
    text: str
    items: list[str]
    columns: list[str]
    rows: list[list[str]]
    targetPageId: str
    field: InputField | None = optional()
    fields: FieldList | None = optional()
    style: Style | None = optional()
    action: BlockAction | None = optional()
    layout: Literal["row", "column", "card", "tabs", "modal"] | None = optional()
    children: list["Block"] | None = optional()
    entity: Identifier | None = optional()
    mapping: list[ColumnMapping] | None = optional()

    def walk(self, depth=0):
        if depth > 8:
            raise ValueError("Layout too deep")
        yield self
        for child in self.children or []:
            yield from child.walk(depth + 1)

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
        for key, expected in (("field", "input"), ("fields", "form"), ("layout", "layout"), ("children", "layout")):
            if (getattr(self, key) is not None) != (self.type == expected):
                raise ValueError("Missing or incompatible block property")
        if self.layout and not self.children:
            raise ValueError("Empty layout")
        if self.fields:
            check_fields(self.fields)
        if self.action and (self.targetPageId or self.type != ("form" if self.action.type == "create" else "button")):
            raise ValueError("Incompatible action")
        if self.mapping is not None or self.entity is not None:
            if self.type != "xlsx" or not self.mapping or not self.entity:
                raise ValueError("Incomplete upload mapping")
        return self


class Page(StrictModel):
    id: str
    title: str
    menuLabel: str
    blocks: list[Block]
    path: str | None = optional()

    def walk(self):
        for block in self.blocks:
            yield from block.walk()


Role = Literal["admin", "user"]
Entity = Identifier
Action = Literal["create", "update", "delete", "publish", "unpublish"]
NoticeStatus = Literal["draft", "published", "unpublished"]


class FieldSpec(StrictModel):
    name: str
    label: str
    type: Literal["number", "text", "textarea", "date", "select", "checkbox", "status", "datetime"]
    required: bool


class Search(StrictModel):
    fields: list[str]
    status: bool
    resetPosition: Literal["end", "afterStatus"]


class Transition(StrictModel):
    model_config = ConfigDict(serialize_by_alias=True)
    action: Literal["publish", "unpublish"]
    from_status: NoticeStatus = Field(alias="from")
    to: NoticeStatus


class ManagePage(Page):
    kind: Literal["manage"]
    entity: Entity
    path: str
    source: Literal["sample", "db"]
    fields: list[FieldSpec]
    search: Search
    columns: list[str]
    form: list[str]
    actions: list[Action]
    transitions: list[Transition]

    def validate_role(self, role: Role, definition: EntitySpec | None = None) -> None:
        spec = management_page(role, self.entity, definition)
        if self.id == "home" or self.blocks or self.source != "sample" or self.path != spec.path:
            raise ValueError("Invalid management page")
        if self.fields != spec.fields or self.form != spec.form or self.search.status != spec.search.status:
            raise ValueError("Invalid registered fields or form")
        if not self.search.status and self.search.resetPosition != "end":
            raise ValueError("Unknown status filter")
        for selected, available in (
            (self.search.fields, spec.search.fields), (self.columns, spec.columns), (self.actions, spec.actions)
        ):
            if len(set(selected)) != len(selected) or not set(selected) <= set(available):
                raise ValueError("Invalid field or action")
        if not self.columns or not self.search.fields:
            raise ValueError("Empty list or search")
        if self.transitions != [rule for rule in spec.transitions if rule.action in self.actions]:
            raise ValueError("Invalid state transition")


def management_page(role: Role, entity: Entity, definition: EntitySpec | None = None) -> ManagePage:
    """Server-owned definitions keep routes, permissions and form fields out of free text."""
    admin = role == "admin"
    if entity == "notices":
        definition = NOTICES
    elif entity == "partners" and definition is None:
        definition = PARTNERS
    if definition is None or not getattr(definition.permissions, role).read:
        raise ValueError("Unknown or forbidden entity")
    title = "거래처 관리" if entity == "partners" else "공지 관리" if admin else "공지사항"
    fields = [FieldSpec(name="id", label="ID", type="number", required=False)]
    updated = FieldSpec(name="updated_at", label="최종 수정일", type="datetime", required=False)
    actions = ["create", "update", "delete"] if getattr(definition.permissions, role).write else []
    transitions = []
    if entity != "notices":
        page_id = ("partner-management" if entity == "partners" else entity + "-management") if admin else entity
        title = definition.label + (" 관리" if admin else "")
        fields.extend(FieldSpec.model_validate(f.model_dump(include={"name", "label", "type", "required"}))
                      for f in definition.fields)
        fields.append(updated)
        search = [f.name for f in definition.fields]
        columns = [*search, "updated_at"]
    else:
        page_id = "notice-management" if admin else "notices"
        fields.extend([
            FieldSpec(name="title", label="제목", type="text", required=True),
            FieldSpec(name="body", label="본문", type="textarea", required=True),
            FieldSpec(name="status", label="상태", type="status", required=False),
            FieldSpec(name="created_at", label="생성일", type="datetime", required=False), updated,
            FieldSpec(name="published_at", label="게시일", type="datetime", required=False),
        ])
        search = ["title", "body"]
        columns = ["title", "status", "updated_at"] if admin else ["title", "published_at"]
        if admin:
            actions.extend(["publish", "unpublish"])
            transitions = [
                {"from": "draft", "action": "publish", "to": "published"},
                {"from": "published", "action": "unpublish", "to": "unpublished"},
                {"from": "unpublished", "action": "publish", "to": "published"},
            ]
    return ManagePage(
        id=page_id, title=title, menuLabel=title, blocks=[], kind="manage", entity=entity,
        path=("/admin/" if admin else "/") + entity, source="sample", fields=fields,
        search=Search(fields=search, status=admin and entity == "notices", resetPosition="end"),
        columns=columns, form=search if actions else [], actions=actions, transitions=transitions,
    )


class RoleScreen(Screen):
    activePageId: str
    pages: list[Page | ManagePage]
    entities: Annotated[list[EntitySpec], Field(max_length=32)] | None = optional()

    def definitions(self) -> dict[str, EntitySpec]:
        return {e.name: e for e in self.entities or []}

    def uploads(self) -> dict[str, list[ColumnMapping]]:
        return {b.entity: b.mapping for p in self.pages for b in p.walk() if b.entity}

    def validate_role(self, role: Role) -> None:
        specs = self.definitions()
        if len(specs) != len(self.entities or []) or specs.get("notices", NOTICES) != NOTICES:
            raise ValueError("Duplicate or incompatible entity")
        managed, mapped, used, paths = set(), set(), set(), set()
        prefix = "/admin/" if role == "admin" else "/"
        for page in self.pages:
            if page.path is not None:
                slug = page.path.removeprefix(prefix)
                if (page.id == "home" or page.path in paths or not page.path.startswith(prefix)
                        or not re.fullmatch("[a-z][a-z0-9_-]{0,39}", slug) or slug in RESERVED_PATHS):
                    raise ValueError("Invalid or duplicate page path")
                paths.add(page.path)
            if isinstance(page, ManagePage):
                page.validate_role(role, specs.get(page.entity))
                if page.entity in managed:
                    raise ValueError("Duplicate entity")
                managed.add(page.entity)
                used.add(page.entity)
            for block in page.walk():
                name = block.action.target if block.action and block.action.type == "create" else block.entity
                if name is None:
                    continue
                spec = specs.get(name)
                if role != "admin" or not spec or not spec.permissions.admin.write or name == "notices":
                    raise ValueError("Unregistered or forbidden write")
                used.add(name)
                if block.fields and block.fields != spec.fields:
                    raise ValueError("Form must match entity")
                if block.mapping:
                    columns = {m.column.strip() for m in block.mapping}
                    if (name in mapped or len(block.mapping) != len(spec.fields) or len(columns) != len(spec.fields)
                            or any(m.column != m.column.strip() for m in block.mapping)
                            or {m.field for m in block.mapping} != {f.name for f in spec.fields}):
                        raise ValueError("Invalid column map")
                    mapped.add(name)
        if specs.keys() - used:
            raise ValueError("Unused entity")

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
            local = {b.id: b for b in page.walk()}
            for block in page.walk():
                if not block.id.strip() or block.id in blocks:
                    raise ValueError("Invalid or duplicate block id")
                blocks.add(block.id)
                if block.targetPageId and block.targetPageId not in pages:
                    raise ValueError("Unknown target page")
                if action := block.action:
                    target = local.get(action.target)
                    if (action.type == "navigate" and action.target not in pages
                            or action.type == "submit" and (not target or target.type != "form")
                            or action.type == "openModal" and (not target or target.layout != "modal")):
                        raise ValueError("Unknown action target")
        return self


class Screens(StrictModel):
    user: RoleScreen
    admin: RoleScreen

    @model_validator(mode="after")
    def check_roles(self) -> Self:
        self.user.validate_role("user")
        self.admin.validate_role("admin")
        public, private = self.user.definitions(), self.admin.definitions()
        if any(public[key] != private[key] for key in public.keys() & private.keys()):
            raise ValueError("Conflicting entity definitions")
        return self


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

    def entity_catalog(self) -> dict:
        catalog = {}
        if self.include_frontend and self.screens:
            for role, enabled in (("admin", self.include_admin), ("user", self.include_user)):
                if not enabled:
                    continue
                screen = getattr(self.screens, role)
                uploads = screen.uploads()
                for spec in screen.entities or []:
                    if spec.name == "notices":
                        continue
                    entry = catalog.setdefault(spec.name, {"fields": [f.model_dump() for f in spec.fields]})
                    entry[role] = getattr(spec.permissions, role).model_dump()
                    if spec.name in uploads:
                        entry["mapping"] = [m.model_dump() for m in uploads[spec.name]]
        return catalog

    def notice_roles(self) -> set[Role]:
        if not self.include_frontend or self.screens is None:
            return set()
        return {
            role for role, enabled in (("user", self.include_user), ("admin", self.include_admin))
            if enabled and any(isinstance(p, ManagePage) and p.entity == "notices"
                               for p in getattr(self.screens, role).pages)
        }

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
