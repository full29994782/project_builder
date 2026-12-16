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
    if req.include_backend:
        files[f"backend/{filename}"] = f"DATABASE_URL={database_url(req, example=example)}\n"
    if frontend:
        files[f"frontend/{filename}"] = (
            f"# DB: {req.db_name}\n"
            f"VITE_API_PROXY_TARGET=http://127.0.0.1:{req.backend_port}\n"
        )
    return files
