import csv
import os
from decimal import Decimal
from pathlib import Path

from openpyxl import Workbook
from openpyxl.utils import get_column_letter

from app.models import Result


def safe(text: str) -> str:
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


def amount(value: Decimal | None, comma: bool = True) -> str:
    if value is None:
        return ""
    s = format(value, ".2f")
    return s.replace(".", ",") if comma else s


HEAD = [
    "Date",
    "Value date",
    "Description",
    "Debit",
    "Credit",
    "Amount",
    "Balance",
    "Currency",
    "Page",
]


def write_exports(base: Path, result: Result, status: str, count: int) -> None:
    book = Workbook()
    sheet = book.create_sheet("Transactions", 0)
    if book.active is None:
        raise RuntimeError("Workbook unavailable")
    summary = book.worksheets[1]
    summary.title = "Summary"
    sheet.append(HEAD)
    for tx in result.rows:
        sheet.append(
            [
                tx.booking_date,
                tx.value_date,
                safe(tx.description),
                tx.debit,
                tx.credit,
                tx.amount,
                tx.balance,
                tx.currency,
                tx.page,
            ]
        )
    for row in sheet.iter_rows(min_row=2):
        for cell in row[:2]:
            cell.number_format = "dd/mm/yyyy"
        for cell in row[3:7]:
            cell.number_format = "#,##0.00;[Red]-#,##0.00"
    book.active = sheet
    sheet.auto_filter.ref = sheet.dimensions
    summary.append(["Verification", status])
    for label, value in [
        ("Pages", count),
        ("Transactions", len(result.rows)),
        ("Opening", result.opening),
        ("Calculated", result.calculated),
        ("Closing", result.closing),
    ]:
        summary.append([label, value])
    summary.append(["Page", "Row", "Issue", "Expected", "Observed", "Difference"])
    for issue in result.issues:
        summary.append(list(issue.model_dump().values()))
    for ws in (sheet, summary):
        ws.freeze_panes = "A2"
        for col, cells in enumerate(ws.columns, 1):
            ws.column_dimensions[get_column_letter(col)].width = min(
                80, max(15, max(len(str(c.value)) for c in cells) + 3)
            )
    tmp = base.with_suffix(".xlsx.tmp")
    book.save(tmp)
    os.replace(tmp, base.with_suffix(".xlsx"))
    for preset, headers in {
        "csv": HEAD,
        "eu": HEAD,
        "dot": HEAD,
        "datev": ["Belegdatum", "Buchungstext", "Umsatz", "Soll/Haben-Kennzeichen", "WKZ Umsatz"],
        "xero": ["Date", "Amount", "Description"],
        "quickbooks": ["Date", "Description", "Amount"],
    }.items():
        intl = preset in ("quickbooks", "xero")
        tmp = base.with_suffix(".csv.tmp")
        with tmp.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f, delimiter="," if intl else ";")
            writer.writerow(headers)
            for tx in result.rows:
                date = tx.booking_date.strftime("%d/%m/%Y")
                text = safe(tx.description)
                signed = amount(tx.amount, False)
                if preset == "datev":
                    writer.writerow(
                        [
                            tx.booking_date.strftime("%d.%m.%Y"),
                            text[:60],
                            amount(abs(tx.amount)),
                            "S" if tx.amount >= 0 else "H",
                            tx.currency,
                        ]
                    )
                elif preset == "xero":
                    writer.writerow([date, signed, text])
                elif preset == "quickbooks":
                    writer.writerow([date, text, signed])
                else:
                    writer.writerow(
                        [
                            date,
                            tx.value_date.strftime("%d/%m/%Y") if tx.value_date else "",
                            text,
                            *[
                                amount(v, preset != "dot")
                                for v in (tx.debit, tx.credit, tx.amount, tx.balance)
                            ],
                            tx.currency,
                            tx.page,
                        ]
                    )
        os.replace(tmp, base.with_suffix(".csv" if preset == "csv" else "." + preset + ".csv"))
