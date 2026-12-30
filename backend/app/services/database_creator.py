from contextlib import contextmanager

import psycopg
from psycopg import sql

from app.config import GenerationError, ProjectRequest


@contextmanager
def connection(req: ProjectRequest, *, project: bool = False):
    req.validate_connection(check_name=project)
    try:
        with psycopg.connect(
            host=req.db_host,
            hostaddr="::1" if req.db_host == "::1" else "127.0.0.1",
            port=req.db_port,
            dbname=req.db_name if project else "postgres",
            user=req.db_user,
            password=req.db_password.get_secret_value(),
            connect_timeout=5,
            autocommit=True,
        ) as conn:
            yield conn
    except psycopg.errors.DuplicateDatabase:
        raise GenerationError("이미 존재하는 DB입니다. 다른 DB명을 선택하세요.") from None
    except psycopg.errors.InsufficientPrivilege:
        raise GenerationError("PostgreSQL 작업 권한을 확인하세요.") from None
    except psycopg.Error:
        raise GenerationError("PostgreSQL 연결 또는 쿼리 실패. 서버와 접속 정보를 확인하세요.") from None


def test_connection(req: ProjectRequest) -> None:
    with connection(req) as conn:
        conn.execute("SELECT 1")


def _oid(conn, name: str) -> int | None:
    row = conn.execute("SELECT oid FROM pg_database WHERE datname = %s", (name,)).fetchone()
    return row[0] if row else None


def check_available(req: ProjectRequest) -> None:
    req.validate_connection()
    with connection(req) as conn:
        if _oid(conn, req.db_name) is not None:
            raise GenerationError("이미 존재하는 DB입니다. 다른 DB명을 선택하세요.")


def create(req: ProjectRequest) -> int:
    req.validate_connection()
    with connection(req) as conn:
        # CREATE itself rejects a concurrent creator. Never attach to an existing DB.
        conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(req.db_name)))
        oid = _oid(conn, req.db_name)
        if oid is None:
            raise GenerationError("새 DB를 확인할 수 없습니다.")
        return oid


def verify(req: ProjectRequest, oid: int, *, migrated: bool) -> None:
    with connection(req, project=True) as conn:
        if _oid(conn, req.db_name) != oid:
            raise GenerationError("작업에서 만든 DB가 바뀌었습니다. 중단합니다.")
        if migrated:
            notices = bool(req.notice_roles())
            catalog = req.entity_catalog()
            head = "0004" if catalog else "0003" if notices else "0002"
            if catalog:
                existing = conn.execute(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
                ).fetchall()
                required = {"users", "alembic_version", *catalog}
                if notices:
                    required.add("notices")
                if {row[0] for row in existing} != required:
                    raise GenerationError("선택한 엔티티 테이블과 DB가 일치하지 않습니다.")
            tables = conn.execute(
                "SELECT to_regclass('public.alembic_version'), to_regclass('public.users'), "
                "(to_regclass('public.notices') IS NOT NULL) = %s", (notices,),
            ).fetchone()
            if not tables or not all(tables) or conn.execute(
                "SELECT version_num FROM public.alembic_version"
            ).fetchall() != [(head,)]:
                raise GenerationError("선택한 테이블 또는 Alembic 버전 확인에 실패했습니다.")
            # Return just the format check, never a credential or its hash.
            admin = conn.execute(
                "SELECT password ~ %s FROM public.users WHERE username = 'admin' AND role = 'admin' AND is_active",
                (r"^\$2[aby]\$(0[4-9]|[12][0-9]|3[01])\$[./A-Za-z0-9]{53}$",),
            ).fetchone()
            if admin != (True,):
                raise GenerationError("관리자 계정 또는 bcrypt 비밀번호 형식 확인에 실패했습니다.")
