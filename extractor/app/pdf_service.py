import os
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Sequence

import pandas as pd
import pdfplumber
import pypdfium2 as pdfium
import pytesseract
from openpyxl import Workbook

from app.models import Transaction

JOB_DATA_DIR = Path(os.environ.get("JOB_DATA_DIR", "/var/lib/ledgerdrop/jobs")).resolve()
DATE_PATTERN = re.compile(r"(?P<date>\d{2}[./-]\d{2}[./-]\d{4})")
AMOUNT_PATTERN = re.compile(r"(?<!\w)[+-]?\d+(?:[ .]\d{3})*(?:,\d{2}|\.\d{2})(?!\w)")
OPENING_LABELS = ("opening balance", "balance brought forward", "balance from previous", "saldo inicial", "saldo anterior", "saldo de abertura", "solde initial", "solde d'ouverture", "anfangssaldo", "saldo iniziale", "saldo precedente", "beginsaldo", "saldo początk")
CLOSING_LABELS = ("closing balance", "balance carried forward", "saldo final", "saldo de cierre", "saldo de fecho", "solde final", "solde de clôture", "new balance", "endsaldo", "saldo finale", "eindsaldo", "saldo końcow")


def _parse_amount(raw: str) -> Decimal:
    value = raw.replace(" ", "")
    if "," in value:
        value = value.replace(".", "").replace(",", ".")
    elif value.count(".") > 1:
        value = value.replace(".", "")
    try:
        return Decimal(value)
    except InvalidOperation as error:
        raise ValueError("invalid monetary value") from error


def _parse_date(raw: str) -> date:
    normalized = raw.replace("/", ".").replace("-", ".")
    return date.fromisoformat(f"{normalized[6:10]}-{normalized[3:5]}-{normalized[0:2]}")


def extract_transactions(text: str, currency: str = "EUR", scanned_pages: set[int] | None = None) -> list[Transaction]:
    transactions: list[Transaction] = []
    for page_number, page_text in enumerate(text.split("\f"), start=1):
        for line in page_text.splitlines():
            date_match = DATE_PATTERN.search(line)
            amount_matches = list(AMOUNT_PATTERN.finditer(line))
            if date_match is None or not amount_matches:
                continue
            amount_match = amount_matches[-1]
            description = line[: amount_match.start()].strip(" |\t-")
            if not description:
                continue
            try:
                transactions.append(
                    Transaction(
                        booking_date=_parse_date(date_match.group("date")),
                        description=description,
                        amount=_parse_amount(amount_match.group(0)),
                        currency=currency,
                        page=page_number,
                        confidence=Decimal("0.55") if scanned_pages and page_number in scanned_pages else Decimal("0.85"),
                    )
                )
            except (ValueError, InvalidOperation):
                continue
    return transactions


def extract_statement_balances(text: str) -> tuple[Decimal | None, Decimal | None]:
    opening: Decimal | None = None
    closing: Decimal | None = None
    for line in text.splitlines():
        normalized = line.casefold()
        matches = list(AMOUNT_PATTERN.finditer(line))
        if not matches:
            continue
        label = normalized
        if any(term in label for term in OPENING_LABELS):
            opening = _parse_amount(matches[-1].group(0))
        if any(term in label for term in CLOSING_LABELS):
            closing = _parse_amount(matches[-1].group(0))
    return opening, closing


def read_pdf(path: Path) -> tuple[str, int, int, set[int]]:
    resolved = path.resolve(strict=True)
    if resolved.parent != JOB_DATA_DIR or resolved.suffix.lower() != ".pdf":
        raise ValueError("document path is outside the private job directory")
    with pdfplumber.open(resolved) as pdf:
        page_texts = [page.extract_text() or "" for page in pdf.pages]
        page_count = len(pdf.pages)
    rendered_page_count = 0
    scanned_pages: set[int] = set()
    document = pdfium.PdfDocument(str(resolved))
    for index, page_text in enumerate(page_texts):
        if page_text.strip():
            continue
        page = document[index]
        bitmap = page.render(scale=2.5)
        image = bitmap.to_pil()
        page_texts[index] = pytesseract.image_to_string(image, lang="eng+por+spa+fra+deu+ita+nld+pol")
        rendered_page_count += 1
        scanned_pages.add(index + 1)
        image.close()
        bitmap.close()
        page.close()
    document.close()
    text = "\f".join(page_texts)
    return text, page_count, rendered_page_count, scanned_pages


def write_exports(job_id: str, transactions: Sequence[Transaction]) -> str:
    if not re.fullmatch(r"[0-9a-f-]{36}", job_id):
        raise ValueError("invalid job identifier")
    JOB_DATA_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    records = [
        {
            "date": transaction.booking_date.isoformat(),
            "description": transaction.description,
            "amount": str(transaction.amount),
            "currency": transaction.currency,
            "reference": transaction.reference or "",
            "source_page": transaction.page,
            "confidence": str(transaction.confidence),
        }
        for transaction in transactions
    ]
    frame = pd.DataFrame.from_records(records, columns=["date", "description", "amount", "currency", "reference", "source_page", "confidence"])
    csv_path = JOB_DATA_DIR / f"{job_id}.csv"
    xlsx_path = JOB_DATA_DIR / f"{job_id}.xlsx"
    frame.to_csv(csv_path, index=False, encoding="utf-8-sig")
    workbook = Workbook()
    sheet = workbook.active
    if sheet is None:
        raise RuntimeError("could not create workbook sheet")
    sheet.title = "Transactions"
    sheet.append(list(frame.columns))
    for row in frame.itertuples(index=False, name=None):
        sheet.append(list(row))
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    workbook.save(xlsx_path)
    return xlsx_path.name
