from io import BytesIO
from unittest import IsolatedAsyncioTestCase
from zipfile import ZipFile

from httpx import ASGITransport, AsyncClient
from openpyxl import Workbook

from app.main import app
from app.xlsx import MAX_BYTES, MAX_INFLATED, MIME


def workbook(*rows):
    book = Workbook()
    for row in rows:
        book.active.append(row)
    buf = BytesIO()
    book.save(buf)
    return buf.getvalue()


class SpreadsheetTest(IsolatedAsyncioTestCase):
    async def test_preview_without_auth_or_database(self):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            async def preview(content):
                return await client.post("/api/xlsx/preview", content=content, headers={"Content-Type": MIME})

            result = await preview(workbook(["품목", "수량"], ["연필", 10], ["종이"]))
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json(), {"columns": ["품목", "수량"], "rows": [["연필", 10], ["종이", None]], "total": 2})
            macro = BytesIO(workbook(["보안"]))
            with ZipFile(macro, "a") as archive:
                archive.writestr("xl/vbaProject.bin", b"fake")
            packed = BytesIO(workbook(["용량"]))
            with ZipFile(packed, "a") as archive:
                archive.writestr("xl/data.xml", b"0" * MAX_INFLATED, compress_type=8)
            for data, error in [
                (b"invalid", "invalid_xlsx"), (workbook(["A"], ["=1+1"]), "invalid_xlsx"),
                (macro.getvalue(), "invalid_xlsx"), (packed.getvalue(), "file_too_large"),
                (b"a" * (MAX_BYTES + 1), "file_too_large"),
                (workbook(["A", "A"]), "invalid_headers"), (workbook([None, "B"]), "invalid_headers"),
                (workbook(["A"] * 51), "too_many_columns"), (workbook(*[["A"]] * 1002), "too_many_rows"),
            ]:
                failed = await preview(data)
                self.assertEqual(failed.status_code, 413 if error == "file_too_large" else 422)
                self.assertEqual(failed.json(), {"detail": error})
