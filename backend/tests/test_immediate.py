import json
import os
from copy import deepcopy
from io import BytesIO
from unittest.mock import patch

import httpx
from openpyxl import Workbook
from pydantic import ValidationError

from app.api.xlsx import reader
from app.config import PARTNERS, RoleScreen, Screens, management_page
from tests.test_ai import ProviderCase, completed
from tests.test_chat import BLOCK, CHAT, HOME, RESULT, SCREEN

ORIGINAL = "텍스트 area 영역이 있고 그 안에서 내가 텍스트를 입력할 수 있는 영역을 만들어줘"
SAVE = "입력한 내용을 저장할 수 있게 해줘"
HEIGHT = "높이를 240px로 바꿔줘"
COLOR = "배경색을 #EAF2FF로 바꿔줘"
UPLOAD = "거래처 엑셀 업로드 페이지 만들어줘"
MANAGE = "거래처 관리 화면 만들어줘"
PREVIEW = "엑셀 업로드 하는 페이지를 만들어줘"


class ImmediateTests(ProviderCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        os.environ["OPENAI_MOCK"] = "1"

    async def ask(self, text, screen=SCREEN, role="admin", status="applied", **extra):
        request = dict(request=text, screen=screen, role=role, previous=None, **extra)
        response = await self.client.post(CHAT, json=request)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["status"], status, text)
        return data

    async def test_textarea_followups_and_immediate_save(self):
        for role in ["user", "admin"]:
            first = (await self.ask(ORIGINAL, role=role))["screen"]
            self.assertNotIn("entities", first)
            area, = first["pages"][0]["blocks"]
            self.assertEqual((area["type"], area["field"]["type"]), ("input", "textarea"))
            self.assertNotIn("action", area)
            self.assertEqual((await self.ask(ORIGINAL, first, role))["screen"], first)
            if role == "user":
                await self.ask(SAVE, first, role, "needs_confirmation")
                continue
            styled = (await self.ask(HEIGHT, first))["screen"]
            self.assertEqual(styled["pages"][0]["blocks"], [{**area, "style": {"height": 240}}])
            styled = (await self.ask(COLOR, styled))["screen"]
            style = {"height": 240, "background": "#EAF2FF"}
            self.assertEqual(styled["pages"][0]["blocks"], [{**area, "style": style}])
            for previous in [first, styled]:
                saved = (await self.ask(SAVE, previous))["screen"]
                form, button = saved["pages"][0]["blocks"]
                self.assertEqual(form["id"], area["id"])
                self.assertEqual(form.get("style"), previous["pages"][0]["blocks"][0].get("style"))
                self.assertEqual(form["fields"], [area["field"]])
                self.assertEqual(button["action"], {"type": "submit", "target": area["id"]})
                self.assertEqual(form["action"], {"type": "create", "target": "notes"})
                self.assertEqual(saved["entities"][0]["fields"], form["fields"])
                self.assertEqual((await self.ask(SAVE, saved))["screen"], saved)
        self.assertFalse(self.lookups or self.calls)

    async def test_same_followups_with_provider_transport_and_strict_schema(self):
        screen = SCREEN
        for command in [ORIGINAL, HEIGHT, COLOR, SAVE]:
            expected = (await self.ask(command, screen))["screen"]
            self.reply = httpx.Response(200, json=completed({**RESULT, "screen": expected}))
            with patch.dict(os.environ, OPENAI_MOCK=""):
                response = await self.ask(command, screen)
            self.assertEqual(response["screen"], expected)
            body = json.loads(self.calls[-1].content)
            self.assertIn("textarea", body["instructions"])
            self.assertNotIn("tools", body)
            schema = body["text"]["format"]["schema"]["$defs"]
            self.assertIn("maxLength", schema["InputField"]["properties"])
            screen = expected

    async def test_provider_cannot_substitute_a_guide_or_hide_an_extra_write(self):
        local = (await self.ask(PREVIEW))["screen"]
        mapped = (await self.ask(UPLOAD))["screen"]
        area = (await self.ask(ORIGINAL))["screen"]
        styled = (await self.ask(HEIGHT, area))["screen"]
        saved = (await self.ask(SAVE, area))["screen"]
        renamed = deepcopy(saved)
        renamed["pages"][0]["blocks"][0]["id"] = "changed"
        renamed["pages"][0]["blocks"][1]["action"]["target"] = "changed"
        os.environ["OPENAI_MOCK"] = ""
        for command, before, bad in [(PREVIEW, SCREEN, RESULT["screen"]), (PREVIEW, SCREEN, mapped),
                                     (UPLOAD, SCREEN, local), (ORIGINAL, SCREEN, saved),
                                     (COLOR, styled, area), (SAVE, styled, saved)]:
            self.calls.clear()
            self.reply = httpx.Response(200, json=completed({**RESULT, "screen": bad}))
            response = await self.client.post(CHAT, json=dict(request=command, role="admin", screen=before, previous=None))
            self.assertEqual(response.status_code, 502, command)
            self.assertEqual(len(self.calls), 2)
            self.assertNotIn("screen", response.json())
        self.reply = httpx.Response(200, json=completed({**RESULT, "screen": renamed}))
        result = await self.ask(SAVE, area, status="needs_confirmation")
        self.assertEqual(result["screen"], area)

    async def test_destructive_table_change_and_changed_target_are_not_silently_applied(self):
        from tests.test_chat import EDIT

        os.environ["OPENAI_MOCK"] = ""
        removed = deepcopy(EDIT)
        removed["pages"][1]["blocks"][2]["rows"] = []
        self.reply = httpx.Response(200, json=completed({**RESULT, "screen": removed}))
        first = await self.ask("표 행을 지워줘", EDIT, status="needs_confirmation")
        self.assertEqual(first["screen"], EDIT)
        old = first["pending"]
        self.reply = httpx.Response(200, json=completed({**RESULT, "screen": SCREEN}))
        second = await self.ask("네", EDIT, status="needs_confirmation", pending=old, active_confirmation_id=old["id"])
        self.assertEqual(second["screen"], EDIT)
        self.assertNotEqual(second["pending"]["id"], old["id"])

    async def test_repair_once_and_original_context(self):
        self.assertEqual((await self.ask("모의:재시도"))["usage"]["total_tokens"], 320)
        body = dict(request="모의:재시도초과", screen=SCREEN, role="admin", previous=None)
        response = await self.client.post(CHAT, json=body)
        self.assertEqual((response.status_code, response.json()["code"]), (502, "invalid"))
        self.assertNotIn("screen", response.json())
        self.assertEqual(response.json()["usage"]["total_tokens"], 320)
        os.environ["OPENAI_MOCK"] = ""

        async def repair(request):
            self.reply = httpx.Response(200, json=completed(RESULT if self.calls else {
                **RESULT, "screen": {**SCREEN, "activePageId": "unsafe-value"},
            }))
            return await self.send(request)

        self.handler = repair
        await self.ask("소식 페이지 만들어줘")
        self.assertEqual((len(self.calls), len(self.lookups)), (2, 1))
        first, again = [json.loads(json.loads(r.content)["input"]) for r in self.calls]
        self.assertIn("Invalid home", again.pop("validation_error"))
        self.assertEqual(again, first)
        self.assertNotIn("unsafe-value", str(again))

    async def test_ambiguous_and_destructive_confirmations(self):
        await self.ask("모의:모호", status="needs_confirmation")
        screen = (await self.ask(MANAGE))["screen"]
        result = await self.ask("현재 페이지 삭제해줘", screen, status="needs_confirmation")
        self.assertEqual(result["screen"], screen)
        pending = result["pending"]
        followup = dict(pending=pending, active_confirmation_id=pending["id"])
        result = await self.ask("네", screen, **followup)
        self.assertEqual(result["screen"]["pages"], [HOME])
        self.assertFalse(result["screen"]["entities"])
        replay = await self.client.post(CHAT, json=dict(role="admin", request="네", screen=screen,
                                                         previous=None, **followup))
        self.assertEqual(replay.status_code, 409)

    async def test_features_reuse_registered_entities_and_blocks(self):
        screen = SCREEN
        for text in [MANAGE, UPLOAD, "거래처 등록 폼 만들어줘", "상품 관리 화면 만들어줘",
                     "카드 레이아웃에 폼 추가해줘", PREVIEW]:
            screen = (await self.ask(text, screen))["screen"]
            self.assertEqual((await self.ask(text, screen))["screen"], screen)
        self.assertEqual([item["name"] for item in screen["entities"]], ["partners", "products"])
        self.assertEqual(screen["pages"][2]["blocks"][0]["entity"], "partners")
        self.assertEqual(screen["pages"][-2]["blocks"][0]["children"][0]["type"], "form")
        for role in ("admin", "user"):
            local = (await self.ask(PREVIEW, role=role))["screen"]
            self.assertNotIn("entities", local)
            block, = local["pages"][-1]["blocks"]
            self.assertEqual(block["type"], "xlsx")
            self.assertNotIn("mapping", block)
            file = (await self.ask("파일 입력란 추가해줘", role=role))["screen"]
            self.assertEqual(file["pages"][0]["blocks"][0]["field"]["type"], "file")
        for text in [MANAGE, UPLOAD]:
            result = await self.client.post(CHAT, json=dict(role="user", screens=dict(user=SCREEN, admin=SCREEN),
                                                             request=text, previous=None))
            self.assertEqual(result.json()["role"], "admin")

    async def test_allowlists_and_nested_references(self):
        def check(blocks, role="admin", **extra):
            return RoleScreen.model_validate({**SCREEN, "pages": [{**HOME, "blocks": blocks}], **extra}).validate_role(role)

        modal = {**BLOCK, "id": "modal", "type": "layout", "layout": "modal", "children": [BLOCK]}
        button = {**BLOCK, "id": "btn", "type": "button", "action": {"type": "openModal", "target": "modal"}}
        check([modal, button])
        for blocks in [[modal, BLOCK], [button], [{**button, "action": {"type": "sql", "target": "modal"}}],
                       [{**modal, "layout": "iframe"}], [{**BLOCK, "style": {"css": "display:none"}}],
                       *[[{**BLOCK, "style": {k: v}}] for k, v in [
                           ("width", 101), ("height", 23), ("fontSize", 97), ("color", "red"),
                           ("radius", -1), ("background", "url(x)"), ("width", "100%")]]]:
            with self.assertRaises(ValueError):
                check(blocks)
        for path in ["/admin/login", "/admin/../app", "/user", "/admin/health", "/admin/auth"]:
            with self.assertRaises(ValueError):
                RoleScreen.model_validate({**SCREEN, "pages": [HOME, {**HOME, "id": "x", "path": path}]}).validate_role("admin")
        screen = (await self.ask(UPLOAD))["screen"]
        for invalid in ["users", "admin", "select", "x\n", "a;b", "pg_data", "id", "password", "constructor"]:
            for field in [False, True]:
                changed = deepcopy(screen)
                entity = changed["entities"][0]
                (entity["fields"][0] if field else entity)["name"] = invalid
                with self.assertRaises(ValidationError):
                    RoleScreen.model_validate(changed)
        for role in ["admin", "user"]:
            invalid = deepcopy(screen)
            invalid["entities"][0]["permissions"][role]["write"] = role == "user"
            with self.assertRaises(ValueError):
                RoleScreen.model_validate(invalid).validate_role("admin")
        invalid = deepcopy(screen)
        invalid["pages"][-1]["blocks"][0]["mapping"][1]["field"] = "name"
        with self.assertRaises(ValueError):
            RoleScreen.model_validate(invalid).validate_role("admin")

    async def test_public_read_requires_matching_specs(self):
        spec = PARTNERS.model_copy(deep=True)
        spec.permissions.user.read = True
        pair = {role: {**SCREEN, "entities": [spec.model_dump()],
                       "pages": [HOME, management_page(role, "partners", spec).model_dump()]}
                for role in ("user", "admin")}
        Screens.model_validate(pair)
        pair["user"]["entities"][0]["label"] = "다른 정의"
        with self.assertRaises(ValidationError):
            Screens.model_validate(pair)

    async def test_preview_has_no_database_or_provider(self):
        book = Workbook()
        book.active.append(["항목", "수량"])
        book.active.append(["연필", 10])
        raw = BytesIO()
        book.save(raw)
        path = "/api/xlsx/preview"
        headers = {"content-type": reader.MIME}
        with patch("psycopg.connect", side_effect=AssertionError):
            response = await self.client.post(path, content=raw.getvalue(), headers=headers)
            self.assertEqual(response.json(), {"columns": ["항목", "수량"], "rows": [["연필", 10]], "total": 1})
            invalid = await self.client.post(path, content=b"bad", headers=headers)
            self.assertEqual(invalid.json(), {"detail": "invalid_xlsx"})
        self.assertFalse(self.calls or self.lookups)
