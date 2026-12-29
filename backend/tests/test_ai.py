import asyncio
import json
import os
import unittest
from unittest.mock import patch

import httpx

from app.main import app
from app.services import project_generator


PATH = "/api/ai/screen"
MODELS = "/api/ai/models"
REQUEST = {"instruction": "제목을 별빛 정원으로", "screen": {"title": "홈"}}
PROPOSAL = {"status": "ok", "screen": {"title": "별빛 정원"}}
ASTRA = "gpt-6.3-astra"
USAGE = {"input_tokens": 1250, "output_tokens": 300, "total_tokens": 1550}
LIMIT = {"x-ratelimit-limit-tokens": "150000", "x-ratelimit-remaining-tokens": "148000",
         "x-ratelimit-reset-tokens": "6m0s"}


def catalog(*ids):
    return httpx.Response(200, json={"data": [{"id": model} for model in ids]})


def completed(data=PROPOSAL):
    return {
        "status": "completed",
        "output": [
            {"type": "reasoning"},
            {"type": "message", "status": "completed", "role": "assistant",
             "content": [{"type": "output_text", "text": json.dumps(data)}]},
        ],
    }


class ProviderCase(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:8000",
        )
        self.addAsyncCleanup(self.client.aclose)
        # Replace only the provider transport. No test loads the actual file or connects to OpenAI.
        client_type = httpx.AsyncClient
        self.handler = self.send
        self.enterContext(patch("app.services.ai.httpx.AsyncClient", side_effect=lambda **kwargs:
                                client_type(transport=httpx.MockTransport(self.handler), **kwargs)))
        self.enterContext(patch("app.services.ai.dotenv_values", return_value={}))
        self.calls = []
        self.lookups = []
        self.catalog = catalog(ASTRA, "gpt-5.4-mini", "gpt-4.1-mini")
        self.reply = httpx.Response(200, json=completed())
        self.enterContext(patch.dict(os.environ, {
            "OPENAI_API_KEY": "mock-credential", "OPENAI_MODEL": "", "OPENAI_MOCK": "",
        }))

    async def send(self, request):
        if request.method == "GET":
            self.lookups.append(request)
            if isinstance(self.catalog, Exception):
                raise self.catalog
            return self.catalog
        self.calls.append(request)
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


class ScreenTests(ProviderCase):
    async def post(self, data=REQUEST, **kwargs):
        response = await self.client.post(PATH, json=data, **kwargs)
        self.assertNotIn("mock-credential", response.text)
        return response

    async def test_title_only(self):
        response = await self.post(headers={"origin": "http://127.0.0.1:5173"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "changes": {"title": "별빛 정원"}})
        self.assertEqual(len(self.calls), 1)
        request = self.calls[0]
        self.assertEqual(str(request.url), "https://api.openai.com/v1/responses")
        body = json.loads(request.content)
        self.assertEqual(json.loads(body["input"]), REQUEST)
        self.assertNotIn("mock-credential", str(body))
        self.assertEqual(body["model"], ASTRA)
        self.assertIs(body["store"], False)
        self.assertEqual(body["reasoning"], {"effort": "low"})
        self.assertEqual(body["max_output_tokens"], 2048)
        self.assertEqual(len(self.lookups), 1)
        output = body["text"]["format"]
        self.assertEqual(output["type"], "json_schema")
        self.assertIs(output["strict"], True)
        schema = output["schema"]
        self.assertIs(schema["additionalProperties"], False)
        fields = schema["properties"]["screen"]
        self.assertEqual(fields["required"], ["title"])
        self.assertEqual(list(fields["properties"]), ["title"])
        self.assertIs(fields["additionalProperties"], False)

    async def test_actual_usage_and_limit_only_from_response(self):
        usage = {**USAGE, "input_tokens_details": {"cached_tokens": 500},
                 "output_tokens_details": {"reasoning_tokens": 100}, "extra": "mock-credential"}
        data = {**completed(), "usage": usage, "model": "mock-credential", "id": "mock-credential"}
        self.reply = httpx.Response(200, json=data, headers={**LIMIT, "x-private": "mock-credential"})
        with patch("time.time", return_value=1800000000):
            response = await self.post({**REQUEST, "model": "gpt-4.1-mini"})
        self.assertEqual(response.json(), {
            "status": "ok", "changes": PROPOSAL["screen"], "model": "gpt-4.1-mini", "usage": USAGE,
            "rate_limit": {"limit_tokens": 150000, "remaining_tokens": 148000, "reset_at_ms": 1800000360000},
        })
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertNotIn("x-private", response.headers)
        self.assertEqual((len(self.lookups), len(self.calls)), (1, 1))

    async def test_limit_validation_is_independent_of_usage(self):
        self.catalog.headers.update(LIMIT)
        for value, milliseconds in (("120ms", 120), ("1.25s", 1250), ("1h2m3s4ms", 3723004)):
            headers = {**LIMIT, "x-ratelimit-reset-tokens": value, "x-ratelimit-remaining-tokens": "0"}
            self.reply = httpx.Response(200, json=completed(), headers=headers)
            with patch("time.time", return_value=1800000000):
                result = (await self.post()).json()
            self.assertNotIn("usage", result)
            self.assertEqual(result["model"], ASTRA)
            self.assertEqual(result["rate_limit"], {
                "limit_tokens": 150000, "remaining_tokens": 0, "reset_at_ms": 1800000000000 + milliseconds,
            })
        for invalid in (
            {}, {"x-ratelimit-limit-tokens": "0"}, {"x-ratelimit-remaining-tokens": "150001"},
            {"x-ratelimit-remaining-tokens": "-5"}, {"x-ratelimit-limit-tokens": "9" * 5000},
            *({"x-ratelimit-reset-tokens": value} for value in ("", "0s", "-3s", "1s mock-credential", "99999h")),
        ):
            headers = {**LIMIT, **invalid} if invalid else {}
            self.reply = httpx.Response(200, json={**completed(), "usage": USAGE}, headers=headers)
            result = (await self.post()).json()
            self.assertEqual(result["usage"], USAGE)
            self.assertNotIn("rate_limit", result)

    async def test_missing_or_invalid_usage_does_not_break_proposals(self):
        for usage in (None, [], {}, {"input_tokens": 3, "output_tokens": 5},
                      *({**USAGE, "total_tokens": n} for n in (False, "1550", -1, 1550.0, 1551, 2**53))):
            self.reply = httpx.Response(200, json={**completed(), "usage": usage, "rate_limit": LIMIT})
            self.assertEqual((await self.post()).json(), {"status": "ok", "changes": PROPOSAL["screen"]})

    async def test_real_usage_survives_rejected_output_but_limits_do_not(self):
        for data, code in (({"status": "incomplete"}, "incomplete"), ({"status": "completed"}, "invalid")):
            self.reply = httpx.Response(200, json={**data, "usage": USAGE}, headers=LIMIT)
            response = await self.post()
            self.assertEqual(response.status_code, 502)
            self.assertEqual(response.json(), {"code": code, "model": ASTRA, "usage": USAGE})
        self.reply = httpx.Response(429, headers=LIMIT, json={"error": "mock-credential"})
        self.assertEqual((await self.post()).json(), {"code": "limit"})

    async def test_local_only_and_restricted_input(self):
        for headers in ({"origin": "https://remote.invalid"}, {"host": "other.invalid"},
                        {"origin": "http://localhost:3333"}, {"sec-fetch-site": "cross-site"}):
            self.assertEqual((await self.post(headers=headers)).status_code, 403)
        for patch_data in (
            {"instruction": " "}, {"instruction": "x" * 501}, {"instruction": 2},
            {"db_password": "mock-credential"}, {"screen": {"path": "/"}},
            {"screen": {"title": "가" * 25}}, {"screen": {"greeting": "가" * 51}},
            {"screen": {}}, {"screen": {"showGreeting": 1}}, {"screen": {"collapsed": None}},
            {"instruction": "postgresql://db"}, {"instruction": r"C:\private\folder"},
            {"instruction": "mock-credential"}, {"screen": {"title": "mock-credential"}},
        ):
            with self.subTest(fields=list(patch_data)):
                self.assertEqual((await self.post({**REQUEST, **patch_data})).status_code, 422)
        self.assertFalse(self.calls)
        self.assertFalse(self.lookups)

    async def test_catalog_is_explicit_local_filtered_and_private(self):
        for headers in ({"origin": "https://remote.invalid"}, {"sec-fetch-site": "cross-site"}):
            self.assertEqual((await self.client.get(MODELS + "?check=true", headers=headers)).status_code, 403)
        os.environ["OPENAI_MODEL"] = "  GPT-6.3-Astra  "
        info = await self.client.get(MODELS)
        self.assertEqual(info.json(), {"default_model": ASTRA, "models": None, "code": None})
        self.assertEqual(info.headers["cache-control"], "no-store")
        self.assertFalse(self.lookups)
        self.catalog = catalog("gpt-4.1-mini", "tts-1", "gpt-6-unknown", "mock-credential",
                               ASTRA, "gpt-image-1", "gpt-4.1-mini", "text-embedding-3-large")
        result = await self.client.get(MODELS + "?check=true")
        self.assertEqual(result.json(), {"default_model": ASTRA, "models": [ASTRA, "gpt-4.1-mini"], "code": None})
        self.assertFalse(self.calls)
        self.assertEqual(len(self.lookups), 1)
        lookup = self.lookups[0]
        self.assertEqual(str(lookup.url), "https://api.openai.com/v1/models")
        self.assertEqual(lookup.content, b"")
        self.assertEqual(lookup.headers["authorization"], "Bearer mock-credential")

    async def test_override_normalization_does_not_change_default_or_input(self):
        os.environ["OPENAI_MODEL"] = " GPT-5.4-MINI "
        for override, expected in (("  GPT-6.3-Astra ", ASTRA), ("gpt-4.1-mini", "gpt-4.1-mini"),
                                   (None, "gpt-5.4-mini")):
            response = await self.post({**REQUEST, "model": override} if override else REQUEST)
            self.assertEqual(response.status_code, 200)
            body = json.loads(self.calls[-1].content)
            self.assertEqual(body["model"], expected)
            self.assertEqual(json.loads(body["input"]), REQUEST)
            self.assertEqual("reasoning" in body, not expected.startswith("gpt-4"))
        self.assertEqual(len(self.lookups), 3)

    async def test_never_substitute_a_model_or_echo_unknown_configuration(self):
        for invalid in ("", " ", None, True, "../models", "tts-1", "gpt-6.3", "mock-credential", "x" * 129):
            self.assertEqual((await self.post({**REQUEST, "model": invalid})).status_code, 422)
        os.environ["OPENAI_MODEL"] = "mock-credential"
        self.assertEqual((await self.post()).json()["code"], "model_unsupported")
        self.assertFalse(self.lookups)
        self.catalog = catalog("gpt-4.1-mini", "mock-credential")
        info = await self.client.get(MODELS + "?check=true")
        self.assertIsNone(info.json()["default_model"])
        self.assertNotIn("mock-credential", info.text)
        self.assertEqual((await self.post({**REQUEST, "model": ASTRA})).json()["code"], "model_unavailable")
        os.environ["OPENAI_MODEL"] = ASTRA
        self.assertEqual((await self.post()).json()["code"], "model_unavailable")
        self.assertFalse(self.calls)
        self.assertEqual((await self.post({**REQUEST, "model": "gpt-4.1-mini"})).status_code, 200)
        self.assertEqual(len(self.calls), 1)

    async def test_lookup_failure_or_empty_catalog_blocks_generation(self):
        for catalog_reply, code in (
            (httpx.Response(401, text="mock-credential"), "auth"),
            (httpx.Response(429), "limit"), (httpx.Response(302), "provider"),
            (httpx.ReadTimeout("mock-credential"), "timeout"),
            (httpx.Response(200, text="mock-credential"), "models_invalid"),
            (httpx.Response(200, json={"data": {}}), "models_invalid"),
            (httpx.Response(200, json={"data": [{"id": 123}]}), "models_invalid"),
            (catalog("tts-1"), None),
        ):
            self.catalog = catalog_reply
            info = await self.client.get(MODELS + "?check=true")
            self.assertEqual(info.json(), {"default_model": ASTRA, "models": None if code else [], "code": code})
            self.assertEqual((await self.post()).json()["code"], code or "model_unavailable")
        self.assertFalse(self.calls)

    async def test_partial_unchanged_and_unsupported(self):
        screen = {"showGreeting": True, "showEmpty": True, "collapsed": False,
                  "showProfile": True, "greeting": "안녕"}
        for status, changes in (("partial", {"collapsed": True, "showProfile": False}),
                                ("unsupported", {}), ("ok", {})):
            self.reply = httpx.Response(200, json=completed({"status": status, "screen": {**screen, **changes}}))
            result = await self.post({**REQUEST, "screen": screen})
            self.assertEqual(result.json(), {"status": status, "changes": changes})

    async def test_failure_never_echoes_provider_and_never_retries(self):
        for reply, code in (
            (httpx.Response(401, text="mock-credential"), "auth"),
            (httpx.Response(403), "auth"), (httpx.Response(429), "limit"),
            (httpx.Response(404), "model_unavailable"),
            (httpx.Response(503), "provider"), (httpx.Response(307), "provider"),
            (httpx.ReadTimeout("mock-credential"), "timeout"),
            (httpx.ConnectError("mock-credential"), "provider"),
            (httpx.Response(200, text="mock-credential"), "invalid"),
            (httpx.Response(200, json={"status": "incomplete"}), "incomplete"),
            (httpx.Response(200, json={"status": "failed"}), "provider"),
        ):
            with self.subTest(code=code):
                self.reply = reply
                self.calls.clear()
                result = await self.post()
                self.assertEqual(result.json()["code"], code)
                self.assertEqual(len(self.calls), 1)

    async def test_refused_or_invalid_response(self):
        refused = completed()
        refused["output"][1]["content"] = [{"type": "refusal", "refusal": "mock-credential"}]
        self.reply = httpx.Response(200, json=refused)
        self.assertEqual((await self.post()).json()["code"], "refused")
        for invalid in (
            {}, [], {"status": "completed", "output": []},
            completed({**PROPOSAL, "code": "alert(1)"}),
            completed({**PROPOSAL, "status": "unsupported"}),
            completed({**PROPOSAL, "screen": {"title": "안녕", "showEmpty": False}}),
            completed({**PROPOSAL, "screen": {"title": "mock-credential"}}),
            completed({**PROPOSAL, "screen": {"title": "가" * 25}}),
            completed({**PROPOSAL, "screen": {"title": "a\nb"}}),
            completed({**PROPOSAL, "screen": {"title": True}}),
            completed({**PROPOSAL, "screen": {}}),
        ):
            self.reply = httpx.Response(200, json=invalid)
            self.assertEqual((await self.post()).json()["code"], "invalid")

    async def test_settings_and_missing_key(self):
        with patch("app.services.ai.dotenv_values", return_value={
            "OPENAI_API_KEY": "file-only", "OPENAI_MODEL": " GPT-6.3-Astra ",
        }) as read:
            del os.environ["OPENAI_MODEL"]
            self.assertEqual((await self.post()).status_code, 200)
            self.assertEqual(json.loads(self.calls[-1].content)["model"], ASTRA)
            self.assertTrue(self.calls[-1].headers["authorization"].endswith("mock-credential"))
            self.assertFalse(read.call_args.kwargs["interpolate"])
            os.environ["OPENAI_API_KEY"] = ""
            self.assertEqual((await self.post()).json()["code"], "no_key")
            info = await self.client.get(MODELS + "?check=true")
            self.assertEqual(info.json(), {"default_model": ASTRA, "models": None, "code": "no_key"})
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.lookups), 1)
            del os.environ["OPENAI_API_KEY"]
            os.environ["OPENAI_MODEL"] = "gpt-5.4-mini"
            self.assertEqual((await self.post()).status_code, 200)
            self.assertEqual(json.loads(self.calls[-1].content)["model"], "gpt-5.4-mini")
            self.assertTrue(self.calls[-1].headers["authorization"].endswith("file-only"))
            self.assertNotIn("OPENAI_API_KEY", os.environ)
            del os.environ["OPENAI_MODEL"]
            read.return_value = {"OPENAI_API_KEY": "file-only"}
            self.assertEqual((await self.client.get(MODELS)).json()["default_model"], ASTRA)

    async def test_duplicate_request(self):
        entered = asyncio.Event()
        release = asyncio.Event()

        async def slow(request):
            entered.set()
            await release.wait()
            return await self.send(request)

        self.handler = slow
        first = asyncio.create_task(self.post())
        try:
            await asyncio.wait_for(entered.wait(), 2)
            self.assertEqual((await asyncio.wait_for(self.post(), 2)).status_code, 409)
        finally:
            release.set()
            await first
        self.assertEqual(len(self.calls), 1)

    def test_generation_environment_isolated(self):
        with patch("app.services.project_generator.subprocess.run") as command:
            project_generator.run_command(".", "tool")
            env = command.call_args.kwargs["env"]
            self.assertFalse(any(key.upper().startswith("OPENAI_") for key in env))

    async def test_picker_environment_isolated(self):
        with patch("app.api.projects.subprocess.run") as picker:
            picker.return_value.stdout = ""
            result = await self.client.post("/api/projects/pick-folder")
            self.assertEqual(result.json(), {"path": ""})
            self.assertFalse(any(k.upper().startswith("OPENAI_") for k in picker.call_args.kwargs["env"]))
            self.assertFalse(self.calls)
