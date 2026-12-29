import secrets
from urllib.parse import quote

from app.config import ProjectRequest


def database_url(req: ProjectRequest, *, example: bool = False) -> str:
    host = "[::1]" if req.db_host == "::1" else req.db_host
    password = "YOUR_PASSWORD" if example else req.db_password.get_secret_value()
    credentials = f"{quote(req.db_user, safe='')}:{quote(password, safe='')}"
    return f"postgresql+psycopg://{credentials}@{host}:{req.db_port}/{req.db_name}"


def environment_files(req: ProjectRequest, *, frontend: bool, example: bool) -> dict[str, str]:
    filename = ".env.example" if example else ".env"
    files = {}
    if frontend:
        files[f"frontend/{filename}"] = (
            f"# DB: {req.db_name}\n"
            f"VITE_API_PROXY_TARGET=http://127.0.0.1:{req.backend_port}\n"
        )
    # Write the randomised file last so a partial retry never rotates a saved key.
    if req.include_backend:
        key = (
            "# 이 프로젝트의 서버에서만 사용할 JWT 서명 키를 생성하세요. README를 참고하세요.\nSECRET_KEY="
            if example else f"SECRET_KEY={secrets.token_urlsafe(48)}"
        )
        files[f"backend/{filename}"] = f"DATABASE_URL={database_url(req, example=example)}\n{key}\n"
    return files
