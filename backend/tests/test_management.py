import json
import os
from copy import deepcopy
from unittest.mock import patch

import httpx

from app.config import management_page
from tests.test_ai import ProviderCase, completed
from tests.test_chat import CHAT, EDIT, HOME, RESULT, SCREEN

NOTICE = "관리자 화면에서는 공지를 관리할 수 있어야해"
PUBLIC = "사용자에게도 게시한 공지를 보여줘"
PARTIAL = "공지 관리와 문자 발송을 추가해줘"
FOLLOW = "상태 필터 옆에 초기화 버튼을 두고 메뉴명을 공지 관리센터로 바꿔줘"
BOTH = "관리자에는 공지 관리를 추가하고 사용자에게도 게시한 공지를 보여줘"
SCREENS = {"admin": EDIT, "user": SCREEN}
REQUEST = {"role": "user", "screens": SCREENS, "request": NOTICE, "previous": None}


class ManagementTest(ProviderCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        os.environ["OPENAI_MOCK"] = "1"

    async def send_chat(self, text, **changes):
        response = await self.client.post(CHAT, json={**REQUEST, "request": text, **changes})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    async def test_original_request_selects_admin_reuses_and_completes_screen(self):
        with patch("app.services.ai.settings", side_effect=AssertionError):
            first = await self.send_chat(NOTICE)
        self.assertFalse(self.lookups or self.calls)
        self.assertEqual((first["status"], first["role"]), ("applied", "admin"))
        screen = first["screen"]
        page = screen["pages"][-1]
        self.assertEqual(screen["pages"][:-1], EDIT["pages"])
        self.assertEqual(page["id"], screen["activePageId"])
        self.assertEqual(page["path"], "/admin/notices")
        self.assertEqual(page["search"]["fields"], ["title", "body"])
        self.assertEqual(page["actions"], ["create", "update", "delete", "publish", "unpublish"])
        self.assertEqual(page["transitions"][-1]["from"], "unpublished")
        self.assertNotIn("screens", first)
        self.assertIn("샘플", first["summary"])
        again = await self.send_chat(NOTICE, screens={**SCREENS, "admin": screen})
        self.assertEqual(again["screen"], screen)
        incomplete = deepcopy(screen)
        incomplete["pages"][-1].update(actions=["create"], transitions=[])
        repair = await self.send_chat(NOTICE, screens={**SCREENS, "admin": incomplete})
        self.assertEqual(repair["screen"], screen)

    async def test_followup_preserves_custom_id_menu_and_other_pages(self):
        first = await self.send_chat(NOTICE)
        screen = first["screen"]
        screen["pages"][-1]["id"] = screen["activePageId"] = "existing-id"
        result = await self.send_chat(FOLLOW, role="admin", screens={**SCREENS, "admin": screen},
                                      previous={"request": NOTICE, "summary": first["summary"]})
        screen["pages"][-1]["menuLabel"] = "공지 관리센터"
        screen["pages"][-1]["search"]["resetPosition"] = "afterStatus"
        self.assertEqual(result["screen"], screen)
        again = await self.send_chat(NOTICE, screens={**SCREENS, "admin": screen})
        self.assertEqual(again["screen"], screen)

    async def test_reuse_empty_placeholder_and_preserve_static_id_collision(self):
        placeholder = {**HOME, "id": "old", "title": "공지 관리", "menuLabel": "게시판"}
        screen = {**SCREEN, "pages": [HOME, placeholder]}
        result = await self.send_chat(NOTICE, screens={**SCREENS, "admin": screen})
        page = result["screen"]["pages"][-1]
        self.assertEqual((page["id"], page["menuLabel"], page["entity"]), ("old", "게시판", "notices"))
        screen["pages"][-1] = {**HOME, "id": "notice-management"}
        result = await self.send_chat(NOTICE, screens={**SCREENS, "admin": screen})
        self.assertEqual(result["screen"]["pages"][:-1], screen["pages"])
        self.assertEqual(result["screen"]["activePageId"], "notice-management-2")

    async def test_published_only_and_generic_partners(self):
        public = await self.send_chat(PUBLIC, role="admin")
        self.assertEqual(public["role"], "user")
        page = public["screen"]["pages"][-1]
        self.assertEqual((page["path"], page["actions"], page["form"], page["transitions"]),
                         ("/notices", [], [], []))
        partner = await self.send_chat("거래처 관리 화면도 만들어줘")
        page = partner["screen"]["pages"][-1]
        self.assertEqual((partner["role"], page["entity"], page["source"]), ("admin", "partners", "sample"))
        self.assertEqual(page["form"], ["name", "contact"])

    async def test_partial_independent_operations_and_single_role(self):
        for text, item in ((PARTIAL, "문자 발송"), (BOTH, "사용자 화면 변경")):
            result = await self.send_chat(text)
            self.assertEqual((result["role"], result["status"]), ("admin", "partial"))
            self.assertEqual(result["screen"]["pages"][-1]["entity"], "notices")
            self.assertTrue(result["applied"])
            self.assertNotIn("사용자", result["summary"] + str(result["applied"]))
            self.assertEqual(result["deferred"][0]["item"], item)
            self.assertTrue(all(result["deferred"][0][key] for key in ("reason", "next")))
            self.assertIsNone(result["question"])

    async def test_confirmation_for_dependent_ambiguous_excluded_or_unsupported(self):
        duplicates = {**SCREEN, "pages": [HOME, *[
            {**HOME, "title": "공지 관리", "id": str(i)} for i in range(2)
        ]]}
        for text, changes in (
            ("승인된 글만 게시해줘", {}), ("문자 발송에 성공해야 공지를 게시해줘", {}),
            (BOTH + " 반드시 동시에", {}), ("사용자에게 공지 관리를 추가해줘", {}),
            (NOTICE, {"include_admin": False}), (PUBLIC, {"include_user": False}),
            (NOTICE, {"screens": {**SCREENS, "admin": duplicates}}),
            ("모의:모호", {}), ("모의:지원불가", {}),
        ):
            with self.subTest(text=text):
                result = await self.send_chat(text, **changes)
                self.assertEqual(result["status"], "needs_confirmation")
                self.assertTrue(result["question"])
                self.assertFalse(result["applied"])
                self.assertEqual(result["screen"], changes.get("screens", SCREENS)[result["role"]])
        legacy = await self.client.post(CHAT, json={"role": "user", "screen": SCREEN, "request": NOTICE,
                                                    "previous": None})
        self.assertEqual(legacy.json()["status"], "needs_confirmation")
        self.assertEqual(legacy.json()["screen"], SCREEN)

    async def test_forbidden_definitions_and_mixed_inputs(self):
        page = management_page("admin", "notices").model_dump()
        for changes in ({"source": "db"}, {"actions": ["sql"]}, {"columns": ["bad"]},
                        {"path": "/notices"}, {"form": []}, {"records": []},
                        {"transitions": []}, {"actions": ["delete", "delete"]}):
            bad = {**SCREEN, "pages": [HOME, {**page, **changes}]}
            response = await self.client.post(CHAT, json={**REQUEST, "screens": {**SCREENS, "admin": bad}})
            self.assertEqual(response.status_code, 422)
        for changes in ({"screen": SCREEN}, {"screens": None}, {"include_admin": "yes"},
                        {"screens": {**SCREENS, "user": {**SCREEN, "pages": [HOME, page]}}}):
            response = await self.client.post(CHAT, json={**REQUEST, **changes})
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("screen", response.json())

    async def test_provider_contract_and_no_other_role_context(self):
        os.environ["OPENAI_MOCK"] = ""
        result = {**RESULT, "summary": "공지 관리", "applied": ["공지 관리"], "screen": None,
                  "management": {"entity": "notices", "menuLabel": None, "resetPosition": None}}
        self.reply = httpx.Response(200, json=completed(result))
        response = await self.send_chat(NOTICE, previous={"request": "다른 역할", "summary": "다른 대화"})
        self.assertEqual(response["screen"]["pages"][-1]["path"], "/admin/notices")
        body = json.loads(self.calls[0].content)
        self.assertEqual(json.loads(body["input"]), {"role": "admin", "screen": EDIT,
                                                     "request": NOTICE, "previous": None})
        self.assertIn("notices", body["instructions"])
        self.assertNotIn("tools", body)
        self.assertFalse(body["store"])
        self.reply = httpx.Response(200, json=completed({**result, "applied": ["문자 발송", "사용자 공지"],
                                                       "summary": "둘 다 적용했습니다."}))
        for text in (PARTIAL, BOTH):
            guarded = await self.send_chat(text)
            self.assertEqual(guarded["status"], "partial")
            self.assertNotIn("둘 다", guarded["summary"])
            self.assertNotIn("사용자", str(guarded["applied"]))
            self.assertNotIn("문자 발송", str(guarded["applied"]))
        for bad in ({"role": "user"}, {"status": "partial"}, {"applied": []},
                    {"management": {**result["management"], "entity": "other"}},
                    {"management": {**result["management"], "entity": "partners"}},
                    {"screen": SCREEN},
                    {"screen": {**SCREEN, "pages": [HOME, management_page("admin", "notices").model_dump()]}},
                    {"screen": {**EDIT, "activePageId": "missing"}},
                    {"status": "needs_confirmation", "question": "확인?", "applied": []}):
            self.reply = httpx.Response(200, json=completed({**result, **bad}))
            failed = await self.client.post(CHAT, json=REQUEST)
            self.assertEqual(failed.status_code, 502)
            self.assertEqual(failed.json()["status"], "failed")
            self.assertNotIn("screen", failed.json())
        self.reply = httpx.Response(200, json=completed({**result,
            "management": {"entity": "partners", "menuLabel": None, "resetPosition": None}}))
        forbidden = await self.client.post(CHAT, json={**REQUEST, "request": PUBLIC})
        self.assertEqual(forbidden.status_code, 502)
        self.assertNotIn("screen", forbidden.json())
