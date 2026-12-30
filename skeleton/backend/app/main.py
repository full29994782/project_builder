from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth import router
from app.xlsx import router as xlsx_router
# optional entities
from app.records import register_entities
# end optional
# optional notices
from app import notices
# end optional

app = FastAPI(title="Project API", version="0.1.0")
app.include_router(router)
app.include_router(xlsx_router)
# optional entities
register_entities(app)
# end optional
# optional admin
app.include_router(notices.admin)
# end optional
# optional user
app.include_router(notices.public)
# end optional


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Validation errors can otherwise echo a submitted password.
    return JSONResponse({"detail": "요청 형식과 필수 항목을 확인하세요."}, status_code=422)


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, Literal["ok"]]:
    """Check the API process without requiring PostgreSQL."""
    return {"status": "ok"}
