"""Deterministic, local-only fixtures for testing the editor against a running server."""

import asyncio
import json
import time


async def mock_response(payload: dict) -> tuple[dict, dict]:
    # payload is a fresh dump. Never retain user data or access provider settings here.
    screen = payload["screen"]
    result = {"status": "unsupported", "screen": screen}
    if "request" in payload:
        command = payload["request"].strip().splitlines()[0].strip()
        result["summary"] = "모의 명령을 확인하세요."
        if command == "모의:지연":
            await asyncio.sleep(3)
            command = "모의:페이지"
        if command == "모의:한도":
            return {"status": "failed", "error": {"code": "rate_limit_exceeded"}}, {}
        if command == "모의:입력초과":
            return {"status": "failed", "error": {"code": "context_length_exceeded"}}, {}
        if command == "모의:잘림":
            return {"status": "incomplete", "incomplete_details": {"reason": "max_output_tokens"}}, {}
        if command == "모의:오류":
            screen["pages"] = []
            result["status"] = "ok"
        if command == "모의:페이지" and not any(p["id"] == "news" for p in screen["pages"]):
            base = {"items": [], "columns": [], "rows": [], "targetPageId": ""}
            screen["pages"].append({
                "id": "news", "title": "공지사항", "menuLabel": "새 소식", "blocks": [
                    {**base, "id": "news-intro", "type": "text", "text": "이번 주 소식입니다."},
                    {**base, "id": "news-list", "type": "list", "text": "알림", "items": ["개관", "행사"]},
                    {**base, "id": "news-hours", "type": "table", "text": "운영 시간",
                     "columns": ["구분", "시간"], "rows": [["평일", "09~18시"]]},
                    {**base, "id": "news-back", "type": "button", "text": "홈으로", "targetPageId": "home"},
                ],
            })
            screen.update(activePageId="news", showProfile=False)
            result.update(status="ok", summary="[모의] 공지사항 페이지와 블록 4개를 추가하고 프로필을 숨겼습니다.")
        if command == "모의:후속" and payload["previous"]:
            for page in screen["pages"]:
                for block in page["blocks"]:
                    if page["id"] == "news" and block["id"] == "news-hours" and block["type"] == "table":
                        block["rows"].append(["주말", "10~16시"])
                        result.update(status="ok", summary="[모의] 운영 시간 표에 주말 일정을 추가했습니다.")
    return {
        "status": "completed",
        "output": [{"type": "message", "status": "completed", "role": "assistant",
                    "content": [{"type": "output_text", "text": json.dumps(result, ensure_ascii=False)}]}],
        "usage": {"input_tokens": 120, "output_tokens": 40, "total_tokens": 160},
    }, {"limit_tokens": 10000, "remaining_tokens": 9840, "reset_at_ms": int(time.time() * 1000) + 60000}
