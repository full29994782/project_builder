import os
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

import bcrypt
import jwt
from dotenv import dotenv_values
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, SecretStr
from sqlalchemy import Engine, create_engine, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import User

router = APIRouter(prefix="/api")


class Login(BaseModel):
    username: str
    password: SecretStr


class PasswordChange(BaseModel):
    current_password: SecretStr
    new_password: SecretStr


class PublicUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: str
    must_change_password: bool


class LoginResult(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: PublicUser


def setting(name: str) -> str:
    value = os.getenv(name)
    if value is None:
        value = dotenv_values(Path(__file__).resolve().parents[1] / ".env").get(name)
    if not value or not value.strip():
        raise HTTPException(503, f"서버에 {name} 설정이 필요합니다.")
    return value


def secret_key() -> str:
    return setting("SECRET_KEY")


@lru_cache(maxsize=1)
def engine() -> Engine:
    return create_engine(setting("DATABASE_URL"), pool_pre_ping=True, hide_parameters=True)


def get_session() -> Iterator[Session]:
    try:
        with Session(engine()) as session:
            yield session
    except (SQLAlchemyError, ValueError, ImportError):
        raise HTTPException(503, "인증 데이터베이스 연결과 마이그레이션을 확인하세요.") from None


Key = Annotated[str, Depends(secret_key)]
Database = Annotated[Session, Depends(get_session)]
Bearer = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


def unauthorized(detail: str = "유효한 인증 토큰이 필요합니다.") -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


def matches(password: SecretStr, user: User | None) -> bool:
    raw = password.get_secret_value().encode()
    if len(raw) > 72:
        return False
    if user is None:
        # Keep a missing username on the same bcrypt work factor as a failed login.
        bcrypt.hashpw(raw, bcrypt.gensalt())
        return False
    try:
        return bcrypt.checkpw(raw, user.password.encode())
    except ValueError:
        return False


@router.post("/auth/login")
def login(body: Login, response: Response, key: Key, db: Database) -> LoginResult:
    user = db.scalar(select(User).where(User.username == body.username))
    if not matches(body.password, user) or user is None or not user.is_active:
        raise unauthorized("아이디 또는 비밀번호를 확인하세요.")
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {"sub": str(user.id), "role": user.role, "tv": user.token_version,
         "iat": now, "exp": now + timedelta(minutes=60)},
        key, algorithm="HS256",
    )
    response.headers["Cache-Control"] = "no-store"
    return LoginResult(access_token=token, user=PublicUser.model_validate(user))


def current_user(credentials: Bearer, key: Key, db: Database) -> User:
    if not credentials:
        raise unauthorized()
    try:
        claims = jwt.decode(
            credentials.credentials, key, algorithms=["HS256"],
            options={"require": ["sub", "role", "tv", "exp"]},
        )
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError, OverflowError):
        raise unauthorized() from None
    if not 0 < user_id <= 2**31 - 1 or type(claims["tv"]) is not int:
        raise unauthorized()
    user = db.get(User, user_id)
    if (not user or not user.is_active or user.token_version != claims["tv"]
            or user.role != claims["role"]):
        raise unauthorized()
    return user


AuthenticatedUser = Annotated[User, Depends(current_user)]


@router.get("/auth/me", response_model=PublicUser)
def me(user: AuthenticatedUser) -> User:
    return user


@router.post("/auth/change-password", status_code=204)
def change_password(body: PasswordChange, user: AuthenticatedUser, db: Database) -> None:
    if not matches(body.current_password, user):
        raise HTTPException(400, "현재 비밀번호가 일치하지 않습니다.")
    new = body.new_password.get_secret_value()
    if not new.strip() or len(new) < 8 or len(new.encode()) > 72:
        raise HTTPException(400, "새 비밀번호는 공백만 사용할 수 없으며 8자 이상, UTF-8 72바이트 이하여야 합니다.")
    if body.current_password == body.new_password:
        raise HTTPException(400, "현재 비밀번호와 다른 비밀번호를 입력하세요.")
    # Only one concurrent request can change the password at this token version.
    changed = db.scalar(
        update(User)
        .where(User.id == user.id, User.token_version == user.token_version, User.is_active)
        .values(password=bcrypt.hashpw(new.encode(), bcrypt.gensalt()).decode("ascii"),
                must_change_password=False, token_version=User.token_version + 1)
        .returning(User.id)
    )
    if changed is None:
        raise unauthorized()
    db.commit()


def require_admin(user: AuthenticatedUser) -> User:
    if user.role != "admin":
        raise HTTPException(403, "admin_required")
    if user.must_change_password:
        raise HTTPException(403, "password_change_required")
    return user


@router.get("/admin/ping", dependencies=[Depends(require_admin)])
def admin_ping() -> dict[str, str]:
    return {"status": "ok"}
