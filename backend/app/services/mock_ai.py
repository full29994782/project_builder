"""Deterministic, local-only fixtures for testing the editor against a running server."""

import asyncio
import json
import re
import time

from app.config import PARTNERS, admin_entity
from app.services.chat import SMS, pending


EXCEL = "모의:안내확인"
EXCEL_PROPOSAL = "업로드 방법과 엑셀 양식 예시를 담은 안내 페이지 추가"


def excel_guide(payload: dict) -> dict:
    reply = payload.get("pending")
    question = "실제 엑셀 업로드 기능 대신 업로드 방법과 엑셀 양식 예시를 안내하는 페이지를 만들어 드릴까요?"
    answer = re.sub(r"\s+", "", payload["request"].casefold()).rstrip(".!~…")
    agree = r"(?:네+|예|넵|응|좋아(?:요)?|그래(?:요)?|ok|yes)"
    proceed = r"(?:그렇게|그대로)?(?:진행|추가|작성)?(?:해|만들어)(?:줘|주세요)"
    yes = re.fullmatch(fr"{agree}|(?:{agree}[,.!]?)?{proceed}", answer)
    only_table = re.search(r"(?:양식|예시|표)만|(?:설명|안내|방법)(?:은|는|을|를)?(?:빼|제외|없이)", answer)
    only_steps = re.search(r"(?:설명|안내|방법)만|(?:양식|예시|표)(?:은|는|을|를)?(?:빼|제외|없이)", answer)
    if not reply or (not yes and bool(only_table) == bool(only_steps)):
        if reply:
            question = "기본 안내 페이지에 업로드 방법과 양식 예시를 모두 넣을까요? 방법만 또는 예시만 선택해도 됩니다."
        return {
            "status": "needs_confirmation", "summary": EXCEL_PROPOSAL, "screen": None, "management": None,
            "question": question, "applied": [],
            "deferred": [pending("엑셀 업로드", "파일 처리 기능이 연결되지 않았습니다.", "안내 페이지를 만들 수 있습니다.")],
        }

    screen = payload["screen"]
    ids = {page["id"] for page in screen["pages"]}
    ids.update(block["id"] for page in screen["pages"] for block in page["blocks"])
    name = "excel-guide"
    suffix = 2
    while ids.intersection((name, f"{name}-steps", f"{name}-example")):
        name = f"excel-guide-{suffix}"
        suffix += 1
    blocks = []
    if not only_table:
        blocks.append({
            "id": f"{name}-steps", "type": "list", "text": "업로드 방법 (이 페이지에서는 파일을 받지 않습니다.)",
            "items": ["첫 행에 열 이름을 입력합니다.", "두 번째 행부터 데이터를 채워 .xlsx 파일로 저장합니다.",
                      "업로드 기능이 있는 서비스에서 파일을 선택하고 미리보기로 데이터를 확인합니다."],
            "columns": [], "rows": [], "targetPageId": "",
        })
    if not only_steps:
        blocks.append({
            "id": f"{name}-example", "type": "table", "text": "엑셀 양식 예시", "items": [],
            "columns": ["품목", "수량"], "rows": [["연필", "10"], ["노트", "5"]], "targetPageId": "",
        })
    title = "엑셀 업로드 안내"
    screen["pages"].append({"id": name, "title": title, "menuLabel": title, "blocks": blocks})
    screen["activePageId"] = name
    content = "양식 예시만" if only_table else "업로드 방법만" if only_steps else "업로드 방법과 양식 예시를"
    return {"status": "applied", "summary": f"{content} 담은 엑셀 안내 페이지를 추가했습니다.",
            "applied": [title], "screen": screen, "management": None, "deferred": [], "question": None}


def management(payload: dict, command: str) -> dict | None:
    admin = payload["role"] == "admin"
    sms = SMS.search(command)
    followup = "초기화" in command and "공지 관리센터" in command
    if "거래처" in command and re.search(r"관리|CRUD", command, re.I):
        entity, label = "partners", "거래처 관리"
    elif "공지" in command and ("관리" in command or not admin and re.search("게시|보여|조회", command)):
        entity, label = "notices", "공지 관리" if admin else "공지사항"
    else:
        return None
    deferred = []
    if sms:
        deferred.append(pending("문자 발송", "발송 서비스가 연결되지 않았습니다.", "문자 발송 서비스를 연결하세요."))
    if followup:
        label = "공지 관리센터"
        summary = "메뉴명을 공지 관리센터로 바꾸고 상태 필터 옆에 초기화 버튼을 배치했습니다."
    else:
        existing = any(p.get("entity") == entity for p in payload["screen"]["pages"])
        summary = f"기존 {label} 화면을 재사용했습니다." if existing else f"{label} 화면을 추가했습니다."
        if admin and entity == "notices":
            summary += " 제목·본문 검색, 등록, 수정, 삭제와 게시 전환을 사용할 수 있습니다."
        summary += " 지금은 샘플 데이터입니다."
    return {
        "status": "partial" if deferred else "applied", "summary": summary, "screen": None,
        "question": None, "applied": [label], "deferred": deferred,
        "management": {"entity": entity, "menuLabel": label if followup else None,
                       "resetPosition": "afterStatus" if followup else None},
    }


def component(key, kind, text, **extras):
    return dict(id=key, type=kind, text=text, items=[], columns=[], rows=[], targetPageId="", **extras)


def register(screen, spec):
    definitions = screen.setdefault("entities", [])
    if not any(item["name"] == spec.name for item in definitions):
        definitions.append(spec.model_dump())


def feature_page(screen, role, key, title, blocks):
    path = ("/admin/" if role == "admin" else "/") + key
    page = next((p for p in screen["pages"] if p.get("path") == path), None)
    if not page:
        page = dict(id=key, title=title, menuLabel=title, path=path, blocks=blocks)
        screen["pages"].append(page)
    screen["activePageId"] = page["id"]


def implement(payload, command):
    screen, role = payload["screen"], payload["role"]
    active = next(p for p in screen["pages"] if p["id"] == screen["activePageId"])
    blocks = active["blocks"]

    def applied(label, entity=None):
        edit = dict(entity=entity, menuLabel=None, resetPosition=None) if entity else None
        return dict(status="applied", summary=f"{label}을 적용했습니다.", applied=[label],
                    screen=screen, management=edit, question=None, deferred=[])

    if command == "모의:재시도초과" or command == "모의:재시도" and "validation_error" not in payload:
        screen["activePageId"] = "missing-reference"
        return applied("잘못된 대상")
    if command == "모의:재시도":
        command = "긴 텍스트 입력란 추가해줘"
    original = payload.get("pending", {}).get("request", command)
    if "삭제" in original and "페이지" in original:
        if active["id"] == "home":
            return None
        screen["pages"].remove(active)
        screen["activePageId"] = "home"
        if "entities" in screen:
            def references(page):
                yield page.get("entity")
                for block in page.get("blocks", []):
                    yield block.get("entity")
                    if block.get("action", {}).get("type") == "create":
                        yield block["action"]["target"]
                    yield from references({"blocks": block.get("children", [])})

            used = {name for p in screen["pages"] for name in references(p)}
            screen["entities"] = [e for e in screen["entities"] if e["name"] in used]
        return applied("현재 페이지 삭제")
    if re.search("엑셀|xlsx", command, re.I) and "업로드" in command:
        bound = "거래처" in command
        extras = {}
        if bound:
            register(screen, PARTNERS)
            extras = dict(entity="partners", mapping=[dict(column=f.label, field=f.name) for f in PARTNERS.fields])
        key = "partners-upload" if bound else "xlsx-preview"
        title = "거래처 엑셀 업로드" if bound else "엑셀 업로드"
        feature_page(screen, role, key, title, [component(key + "-file", "xlsx", title, **extras)])
        return applied(title)
    if "거래처" in command and "폼" in command:
        register(screen, PARTNERS)
        form = component("partner-form", "form", "거래처 등록", fields=[f.model_dump() for f in PARTNERS.fields],
                         action=dict(type="create", target="partners"))
        save = component("partner-submit", "button", "저장", action=dict(type="submit", target=form["id"]))
        feature_page(screen, role, "partner-create", "거래처 등록", [form, save])
        return applied("거래처 등록 폼")
    if "상품" in command and "관리" in command:
        register(screen, admin_entity("products", "상품", [
            dict(name="name", label="상품명", type="text", required=True, maxLength=100, unique=True),
            dict(name="price", label="가격", type="number", required=True, min=0),
        ]))
        return applied("상품 관리", "products")
    if "폼" in command or "레이아웃" in command:
        fields = [dict(name="name", label="이름", type="text", required=True, maxLength=60),
                  dict(name="quantity", label="수량", type="number", required=True, min=1, max=100)]
        form = component("order-form", "form", "신청", fields=fields)
        submit = component("order-check", "button", "확인", action=dict(type="submit", target=form["id"]))
        card = component("order-card", "layout", "신청서", layout="card", children=[form, submit],
                         style=dict(gap="md", tone="muted"))
        feature_page(screen, role, "order-form", "신청서", [card])
        return applied("카드 레이아웃과 폼")
    area = next((b for b in blocks if b.get("field", {}).get("type") == "textarea"
                 or b.get("fields") and b["fields"][0]["type"] == "textarea"), None)
    if area and ("높이" in command or "배경색" in command):
        if match := re.search(r"(\d+)\s*px", command):
            area.setdefault("style", {})["height"] = int(match[1])
        if match := re.search(r"#[0-9a-fA-F]{6}", command):
            area.setdefault("style", {})["background"] = match[0]
        return applied("입력란 스타일")
    if "입력한 내용" in command and "저장" in command:
        if not area or role != "admin":
            return None
        if area["type"] == "input":
            fields = [area.pop("field")]
            register(screen, admin_entity("notes", "메모", fields))
            area.update(type="form", fields=fields, action=dict(type="create", target="notes"))
            blocks.append(component(area["id"] + "-submit", "button", "저장",
                                    action=dict(type="submit", target=area["id"])))
        return applied("메모 저장")
    if re.search(r"텍스트\s*area|textarea|입력란|입력창|텍스트 입력|입력할 수", command, re.I):
        kind = next((k for token, k in (("파일", "file"), ("숫자", "number"), ("날짜", "date"),
                    ("선택", "select"), ("체크", "checkbox")) if token in command), "text")
        if re.search("area|긴 텍스트|여러 줄|멀티라인", command, re.I):
            kind = "textarea"
        field = dict(name="content", label="내용", type=kind, required=False)
        if kind == "select":
            field["options"] = ["선택 1", "선택 2"]
        if not any(b.get("field") == field or b.get("fields") == [field] for b in blocks):
            new = component(active["id"] + "-" + kind, "input", "내용", field=field)
            if active.get("kind") == "manage":
                feature_page(screen, role, "write", "입력", [new])
            else:
                blocks.append(new)
        return applied("독립 입력란")
    return None


async def mock_response(payload: dict) -> tuple[dict, dict]:
    # payload is a fresh dump. Never retain user data or access provider settings here.
    screen = payload["screen"]
    result = {"status": "unsupported", "screen": screen}
    if "request" in payload:
        command = payload["request"].strip().splitlines()[0].strip()
        result = {"status": "needs_confirmation", "summary": "요청한 기능을 확인해 주세요.",
                  "screen": None, "management": None, "question": "페이지 또는 관리 화면을 추가할까요?",
                  "applied": [], "deferred": [pending("요청 기능", "지원하지 않는 모의 명령입니다.",
                                                    "지원하는 화면 변경을 요청하세요.")]}
        if command == "모의:공지지연":
            await asyncio.sleep(3)
            command = "관리자 화면에서는 공지를 관리할 수 있어야해"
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
            result.update(status="applied", screen=screen)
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
            result.update(status="applied", screen=screen, applied=["공지사항 페이지", "프로필 숨김"],
                          question=None, deferred=[], summary="[모의] 공지사항 페이지와 블록 4개를 추가하고 프로필을 숨겼습니다.")
        if command == "모의:후속" and payload["previous"]:
            for page in screen["pages"]:
                for block in page["blocks"]:
                    if page["id"] == "news" and block["id"] == "news-hours" and block["type"] == "table":
                        block["rows"].append(["주말", "10~16시"])
                        result.update(status="applied", screen=screen, applied=["주말 일정"],
                                      question=None, deferred=[], summary="[모의] 운영 시간 표에 주말 일정을 추가했습니다.")
        if command == "모의:모호":
            result.update(question="어느 공지 관리 페이지를 변경할까요?", deferred=[])
        original = payload.get("pending", {}).get("request", payload["request"])
        if original.strip().rstrip(".") == EXCEL and command != "모의:오류":
            result = excel_guide(payload)
        elif command != "모의:오류":
            result = implement(payload, command) or management(payload, command) or result
    return {
        "status": "completed",
        "output": [{"type": "message", "status": "completed", "role": "assistant",
                    "content": [{"type": "output_text", "text": json.dumps(result, ensure_ascii=False)}]}],
        "usage": {"input_tokens": 120, "output_tokens": 40, "total_tokens": 160},
    }, {"limit_tokens": 10000, "remaining_tokens": 9840, "reset_at_ms": int(time.time() * 1000) + 60000}
