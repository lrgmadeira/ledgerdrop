import csv
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from PIL import Image, ImageDraw
from pypdf import PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app import main
from app import pdf_service as pdf
from app.models import Page, RawRow, money
from app.reconcile import reconcile


def statement(path: Path, scan: bool) -> None:
    c = Canvas(str(path))
    for n in range(2):
        lines = [f"Saldo inicial {100 + n * 3},00 EUR"]
        lines.extend(f"0{i + 1}/05/2025 Entrada 1,00 {101 + i + n * 3},00" for i in range(3))
        lines.append(f"Saldo final {103 + n * 3},00 EUR")
        if scan:
            image = Image.new("RGB", (800, 900), "white")
            ImageDraw.Draw(image).multiline_text((20, 30), "\n".join(lines), fill="black")
            c.drawImage(ImageReader(image), 10, 10, 500, 700)
        else:
            for i, line in enumerate(lines):
                c.drawString(40, 700 - 30 * i, line)
        c.showPage()
    c.save()


def page(n: int) -> Page:
    return Page(
        opening_balance=f"{100 + n * 3},00 €",
        closing_balance=f"{103 + n * 3},00 €",
        currency="EUR",
        uncertain=False,
        transactions=[
            RawRow(
                date=f"2025-05-0{i + 1}",
                value_date=None,
                description="=SUM(A1)",
                debit=None,
                credit="1,00",
                amount=None,
                balance=f"{101 + i + n * 3},00",
                currency=None,
            )
            for i in range(3)
        ],
    )


@pytest.mark.parametrize("scan", [False, True])
def test_pipeline(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, scan: bool) -> None:
    identifier = str(uuid4())
    base = tmp_path / identifier / identifier
    base.parent.mkdir()
    statement(base.with_suffix(".pdf"), scan)
    monkeypatch.setattr(main, "JOB_DATA_DIR", tmp_path)
    monkeypatch.setenv("EXTRACTOR_SECRET", "x" * 32)
    calls: list[bool] = []

    def model(words: str | None, png: bytes | None) -> Page:
        if scan:
            assert png and png.startswith(b"\x89PNG") and not words
        else:
            assert words and "Entrada" in words and not png
        calls.append(bool(png))
        return page(len(calls) - 1)

    monkeypatch.setattr(pdf, "extract", model)
    client = TestClient(main.app)
    payload = {"job_id": identifier, "preview_only": False, "expires": 4102444800}
    assert client.post("/convert", json=payload).status_code == 403
    response = client.post(
        "/convert", json=payload, headers={"Authorization": "Bearer " + "x" * 32}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["verification_status"] == "VERIFIED"
    assert len(data["preview"]) == 5 and data["transaction_count"] == 6
    assert data["page_count"] == 2 and calls == [scan, scan]
    book = load_workbook(base.with_suffix(".xlsx"))
    assert book["Transactions"]["A2"].value == datetime(2025, 5, 1)
    assert book["Transactions"]["F2"].data_type == "n"
    assert book["Transactions"]["C2"].data_type == "s"
    assert book["Summary"]["B1"].value == "VERIFIED"
    for suffix in [".csv", ".eu.csv", ".dot.csv", ".xero.csv", ".quickbooks.csv", ".datev.csv"]:
        raw = base.with_suffix(suffix).read_bytes()
        assert raw.startswith(b"\xef\xbb\xbf")
        sep = "," if suffix in (".xero.csv", ".quickbooks.csv") else ";"
        rows = list(csv.reader(raw.decode("utf-8-sig").splitlines(), delimiter=sep))
        assert len(rows) == 7 and len(rows[0]) == len(rows[1]) >= 3
        assert "'=SUM(A1)" in rows[1]
        assert ("1.00" if sep == "," or suffix == ".dot.csv" else "1,00") in rows[1]


@pytest.mark.parametrize("fix", [True, False])
def test_selective_retry(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fix: bool) -> None:
    path = tmp_path / "test.pdf"
    statement(path, False)
    bad = page(1)
    bad.transactions[1] = bad.transactions[1].model_copy(update={"balance": "105,22"})
    answers = iter([page(0), bad, page(1) if fix else bad])
    monkeypatch.setattr(pdf, "extract", lambda *_: next(answers))
    result, _, vision = pdf.read_pdf(path)
    assert vision == [2]
    assert bool(result.issues) != fix
    if not fix:
        assert result.issues[0].row == 2
        assert result.issues[0].difference == Decimal("0.22")


def test_validation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf, "extract", lambda *_: pytest.fail("Unexpected LLM request"))
    path = tmp_path / "invalid.pdf"
    path.write_bytes(b"bad")
    with pytest.raises(pdf.InvalidPDF, match="signature"):
        pdf.read_pdf(path)
    writer = PdfWriter()
    writer.add_blank_page(100, 100)
    writer.encrypt("secret")
    writer.write(str(path))
    with pytest.raises(pdf.InvalidPDF, match="Password"):
        pdf.read_pdf(path)
    statement(path, False)
    monkeypatch.setattr(pdf, "MAX_PAGES", 1)
    with pytest.raises(pdf.InvalidPDF, match="pages"):
        pdf.read_pdf(path)
    monkeypatch.setattr(pdf, "MAX_BYTES", 10)
    with pytest.raises(pdf.InvalidPDF, match="size"):
        pdf.read_pdf(path)


def test_amounts() -> None:
    assert money("1.250,45 €") == Decimal("1250.45")
    assert money("(1 250,45)") == Decimal("-1250.45")
    p = page(0)
    assert any(
        i.reason == "rounding_delta"
        for i in reconcile([p.model_copy(update={"closing_balance": "103,01"})]).issues
    )
    assert reconcile([p.model_copy(update={"closing_balance": "103,02"})]).issues
    assert reconcile([p.model_copy(update={"opening_balance": None})]).issues
    p.transactions[0] = p.transactions[0].model_copy(update={"debit": "1,00", "credit": None})
    assert reconcile([p]).calculated == Decimal("101.00")


def test_first_page_and_review(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    identifier = str(uuid4())
    base = tmp_path / identifier / identifier
    base.parent.mkdir()
    statement(base.with_suffix(".pdf"), False)
    monkeypatch.setattr(main, "JOB_DATA_DIR", tmp_path)
    monkeypatch.setenv("EXTRACTOR_SECRET", "x" * 32)
    calls: list[int] = []

    def model(*args: object) -> Page:
        calls.append(1)
        return page(0)

    monkeypatch.setattr(pdf, "extract", model)
    client = TestClient(main.app)
    payload = {"job_id": identifier, "preview_only": True, "expires": 4102444800}
    headers = {"Authorization": "Bearer " + "x" * 32}
    data = client.post("/convert", json=payload, headers=headers).json()
    assert data["verification_status"] == "PREVIEW" and data["page_count"] == 2
    assert len(calls) == 1 and not base.with_suffix(".xlsx").exists()
    for field in ("opening_balance", "closing_balance"):
        monkeypatch.setattr(
            pdf, "extract", lambda *_, field=field: page(0).model_copy(update={field: None})
        )
        payload["preview_only"] = False
        assert (
            client.post("/convert", json=payload, headers=headers).json()["verification_status"]
            == "BALANCES_MISSING"
        )
    p = page(0).model_copy(update={"uncertain": True})
    p.transactions[0] = p.transactions[0].model_copy(
        update={"date": "01/02/2025", "balance": None, "credit": None, "amount": "1.00"}
    )
    assert {"low_confidence_ocr", "missing_running", "ambiguous_date", "missing_direction"} <= {
        i.reason for i in reconcile([p], {1}).issues if i.row == 1
    }
    from app.privacy import redact

    assert redact("PT50001234567890123456789 private row") == "[redacted]"
