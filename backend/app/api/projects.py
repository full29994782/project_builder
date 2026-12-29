import subprocess
import sys
from pathlib import Path
from threading import Lock

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.config import GenerationError, ProjectRequest
from app.services import database_creator as db, project_generator as jobs

router = APIRouter()
_dialog = Lock()


def job_error(code: int, message: str, job_id: str = "") -> JSONResponse:
    return JSONResponse(
        status_code=code,
        content={"id": job_id, "status": "failed", "steps": [], "message": message},
    )


@router.post("/projects/pick-folder")
def pick_folder():
    if not _dialog.acquire(blocking=False):
        return JSONResponse({"path": "", "message": "폴더 선택 창이 이미 열려 있습니다."}, 409)
    try:
        # Tk owns its main thread in a short-lived process, separate from the ASGI worker.
        result = subprocess.run(
            [sys.executable, "-I", "-X", "utf8", str(Path(__file__).with_name("picker.py"))],
            check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, encoding="utf-8", timeout=300, env=jobs.child_environment(),
        )
        return {"path": result.stdout}
    except (OSError, subprocess.SubprocessError):
        return JSONResponse({"path": "", "message": "폴더 선택 창을 열 수 없습니다. 경로를 입력하세요."}, 503)
    finally:
        _dialog.release()


@router.post("/projects/validate")
def validate(request: ProjectRequest):
    req, note = request.normalized()
    suggestions = request.suggestions()
    try:
        req.validate_target()
    except GenerationError as exc:
        return {"ok": False, "message": str(exc), **suggestions}
    return {"ok": True, "message": f"사용할 수 있는 설정입니다. {note}".strip(), **suggestions}


@router.post("/database/test")
def test_database(request: ProjectRequest):
    try:
        db.test_connection(request)
    except GenerationError as exc:
        return {"ok": False, "message": str(exc)}
    return {"ok": True, "message": "PostgreSQL에 연결했습니다."}


@router.post("/database/check")
def check_database(request: ProjectRequest):
    req, _ = request.normalized()
    try:
        db.check_available(req)
    except GenerationError as exc:
        return {"ok": False, "message": str(exc)}
    return {"ok": True, "message": "사용 가능한 DB명입니다."}


@router.post("/projects/generate", status_code=202)
def generate(request: ProjectRequest):
    try:
        return jobs.start(request)
    except GenerationError as exc:
        return job_error(503, str(exc))


@router.get("/projects/{job_id}/progress")
def progress(job_id: str):
    try:
        return jobs.progress(job_id)
    except KeyError:
        return job_error(404, "작업을 찾을 수 없습니다.")


@router.post("/projects/{job_id}/retry", status_code=202)
def retry(job_id: str, request: ProjectRequest):
    try:
        return jobs.retry(job_id, request)
    except KeyError:
        return job_error(404, "작업을 찾을 수 없습니다.")
    except GenerationError as exc:
        return job_error(409, str(exc), job_id)
