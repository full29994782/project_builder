from unittest import IsolatedAsyncioTestCase

from httpx import ASGITransport, AsyncClient

from app.main import app


class HealthTest(IsolatedAsyncioTestCase):
    async def test_health_routes(self):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://127.0.0.1"
        ) as client:
            for path in ("/health", "/api/health"):
                with self.subTest(path=path):
                    response = await client.get(path)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json(), {"status": "ok"})
