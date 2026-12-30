from threading import Lock

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.services.ai import AIError, ChatRequest, ScreenRequest, model_settings, propose

router = APIRouter()
_busy = Lock()
_headers = {"Cache-Control": "no-store"}
CHAT_PATH = "/api/ai/chat"
MAX_CHAT_BYTES = 8 * 1024 * 1024
MESSAGES = {
    "invalid_request": "요청 문구와 역할, 현재 화면과 이전 대화의 형식을 확인하세요.",
    "too_large": "화면과 직전 대화를 포함한 요청 본문이 서버의 8 MiB 안전 한도를 넘었습니다.",
    "sensitive": "요청, 현재 화면과 이전 대화에서 키, 접속 정보, 로컬 경로나 제어 문자를 제거하세요.",
    "busy": "이전 AI 요청을 처리 중입니다. 완료 후 다시 시도하세요.",
    "stale_confirmation": "이미 종료되었거나 현재 화면과 다른 확인입니다. 요청을 새로 보내세요.",
    "config": "서버의 OpenAI 설정을 확인하세요.",
    "no_key": "서버에 OpenAI API 키가 없습니다. 키를 설정한 뒤 다시 시도하세요.",
    "auth": "OpenAI 인증에 실패했습니다. 서버의 키와 모델 접근 권한을 확인하세요.",
    "models_invalid": "계정의 모델 목록을 읽을 수 없습니다. AI 설정에서 다시 조회하세요.",
    "model_unsupported": "지원하지 않는 모델입니다. AI 설정에서 다른 모델을 선택하세요.",
    "model_unavailable": "선택한 모델을 사용할 수 없습니다. AI 설정에서 모델 목록을 다시 조회하세요.",
    "context_length_exceeded": "현재 화면과 대화가 모델의 입력 한도를 넘었습니다. 더 큰 입력을 지원하는 모델을 선택하세요.",
    "limit": "OpenAI 호출 또는 사용량 한도에 도달했습니다. 한도를 확인한 후 다시 시도하세요.",
    "incomplete": "모델 응답이 끝까지 도착하지 않았습니다. 요청을 나누거나 다른 모델을 선택하세요.",
    "timeout": "모델 응답 시간이 초과되었습니다. 화면을 변경하지 않았습니다.",
    "provider": "OpenAI 요청에 실패했습니다. 서버의 모델 설정과 연결 상태를 확인하세요.",
    "refused": "모델이 요청을 거절했습니다. 변경할 내용을 다르게 설명해 보세요.",
    "invalid": "모델 응답의 형식이나 화면 연결이 올바르지 않아 변경을 적용하지 않았습니다.",
}


class ChatTooLarge(HTTPException):
    def __init__(self):
        super().__init__(413)


class ChatBodyLimit:
    """Bound the actual bytes before JSON decoding, including chunked requests."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["path"] != CHAT_PATH:
            return await self.app(scope, receive, send)
        remaining = MAX_CHAT_BYTES

        async def read():
            nonlocal remaining
            chunk = await receive()
            remaining -= len(chunk.get("body", b""))
            if remaining < 0:
                raise ChatTooLarge()
            return chunk

        await self.app(scope, read, send)


def chat_error(exc: AIError) -> JSONResponse:
    return JSONResponse(
        {"status": "failed", "code": exc.code, "message": MESSAGES[exc.code], **exc.metrics},
        exc.status, headers=_headers,
    )


@router.get("/ai/models")
async def models(check: bool = False):
    try:
        return JSONResponse(await model_settings(check), headers=_headers)
    except AIError as exc:
        return JSONResponse({"code": exc.code}, exc.status, headers=_headers)


@router.post("/ai/screen")
async def screen_edit(request: ScreenRequest):
    return await edit(request)


@router.post("/ai/chat")
async def chat(request: ChatRequest):
    return await edit(request)


async def edit(request: ScreenRequest | ChatRequest):
    if not _busy.acquire(blocking=False):
        if isinstance(request, ChatRequest):
            return chat_error(AIError("busy", 409))
        return JSONResponse({"code": "busy"}, 409, headers=_headers)
    try:
        result = await propose(request)
        response = JSONResponse(result, headers=_headers)
        # Only commit a validated, serializable outcome while still holding the edit lock.
        if isinstance(request, ChatRequest) and request.pending and (
            result["status"] in ("applied", "partial", "unchanged")
            or (result["status"] == "needs_confirmation" and result["pending"]["id"] != request.pending.id)
        ):
            request.pending.consume()
        return response
    except AIError as exc:
        if isinstance(request, ChatRequest):
            return chat_error(exc)
        return JSONResponse({"code": exc.code, **exc.metrics}, exc.status, headers=_headers)
    finally:
        _busy.release()
