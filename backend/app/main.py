from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.projects import job_error, router
from app.config import LOCAL_HOSTS

app = FastAPI(title="Project Builder", version="0.1.0")
app.include_router(router, prefix="/api")


def local_request(request: Request) -> bool:
    if request.client and request.client.host not in LOCAL_HOSTS:
        return False
    if request.headers.get("sec-fetch-site") == "cross-site":
        return False
    try:
        host = urlsplit("//" + request.headers.get("host", ""))
        if host.hostname not in LOCAL_HOSTS or host.username or host.path:
            return False
        origin = request.headers.get("origin")
        if origin is None:
            return True
        source = urlsplit(origin)
        return (
            source.scheme in {"http", "https"} and source.hostname in LOCAL_HOSTS
            and not source.username and not source.path and not source.query and not source.fragment
            and source.port in {host.port, 5173}
        )
    except ValueError:
        return False


@app.middleware("http")
async def restrict_origin(request: Request, call_next):
    if not local_request(request):
        return JSONResponse({"ok": False, "message": "로컬 요청만 허용합니다."}, 403)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    # FastAPI's default validation details echo input, including submitted secrets.
    message = "입력 형식과 필수 항목, 포트 범위, 화면 설정을 확인하세요."
    if request.url.path.endswith(("/generate", "/retry")):
        return job_error(422, message)
    return JSONResponse({"ok": False, "message": message}, 422)


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, Literal["ok"]]:
    """Check the API process without requiring PostgreSQL."""
    return {"status": "ok"}
