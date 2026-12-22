import re
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class RawRow(Strict):
    date: str
    value_date: str | None
    description: str
    debit: str | None
    credit: str | None
    amount: str | None
    balance: str | None
    currency: str | None


class Page(Strict):
    opening_balance: str | None
    closing_balance: str | None
    currency: str | None
    transactions: list[RawRow]
    uncertain: bool


def money(raw: str | None) -> Decimal | None:
    if raw is None:
        return None
    s = re.sub(r"€|EUR|GBP|CHF|PLN|USD|£|\$", "", raw).strip().replace("−", "-")
    if s.startswith("(") and s.endswith(")"):
        s = "-" + s[1:-1]
    if s.endswith("-"):
        s = "-" + s[:-1]
    if not re.fullmatch(
        r"[+-]?(?:\d+|\d{1,3}(?:[ '\u00a0\u202f]\d{3})+)(?:[,.]\d{1,2})?"
        r"|[+-]?\d{1,3}(?:(?:\.\d{3})+,\d{2}|(?:,\d{3})+\.\d{2})",
        s,
    ):
        raise ValueError("ambiguous monetary value")
    s = re.sub(r"[\s']", "", s)
    s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    value = Decimal(s)
    if abs(value) >= 10**13:
        raise ValueError("amount exceeds spreadsheet precision")
    return value.quantize(Decimal("0.01"))


def day(s: str) -> date:
    s = s.strip().replace(".", "/").replace("-", "/")
    return datetime.strptime(s, "%Y/%m/%d" if len(s.split("/")[0]) == 4 else "%d/%m/%Y").date()


class Transaction(Strict):
    booking_date: date
    value_date: date | None
    description: str = Field(min_length=1, max_length=500)
    debit: Decimal
    credit: Decimal
    amount: Decimal
    balance: Decimal | None
    currency: str = Field(pattern="^[A-Z]{3}$")
    page: int
    row: int


def normalize(raw: RawRow, page: int, row: int, currency: str | None) -> Transaction:
    debit, credit, amount = money(raw.debit), money(raw.credit), money(raw.amount)
    if debit is not None or credit is not None:
        d, c = abs(debit or Decimal(0)), credit or Decimal(0)
        if c < 0 or (d and c) or (amount is not None and amount != c - d):
            raise ValueError("inconsistent signed amount")
        amount = c - d
    if amount is None:
        raise ValueError("missing amount")
    return Transaction(
        booking_date=day(raw.date),
        value_date=day(raw.value_date) if raw.value_date else None,
        description=" ".join(raw.description.split()),
        debit=max(-amount, Decimal("0.00")),
        credit=max(amount, Decimal("0.00")),
        amount=amount,
        balance=money(raw.balance),
        currency=raw.currency or currency or "",
        page=page,
        row=row,
    )


class Issue(Strict):
    page: int
    row: int | None
    reason: str
    expected: Decimal | None = None
    observed: Decimal | None = None
    difference: Decimal | None = None


class Result(Strict):
    rows: list[Transaction]
    issues: list[Issue]
    opening: Decimal | None
    closing: Decimal | None
    calculated: Decimal | None
