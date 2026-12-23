"""Run from extractor with python -m scripts.benchmark_statements DIRECTORY."""

import argparse
import csv
import json
import os
import sys
from dataclasses import dataclass, field
from datetime import date as CalendarDate
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

import httpx
from pydantic import Field, TypeAdapter, field_validator

from app import pdf_service as pdf
from app.metering import Receipt
from app.models import Result, Strict, day, money
from app.privacy import protect_logs


class Truth(Strict):
    page: int = Field(ge=1)
    row: int = Field(ge=1)
    date: CalendarDate
    amount: Decimal
    balance: Decimal | None
    sign: Literal["+", "-", "0"] | None = None

    @field_validator("date", mode="before")
    @classmethod
    def parse_date(cls, v: object) -> CalendarDate:
        return day(str(v))

    @field_validator("amount", "balance", mode="before")
    @classmethod
    def parse_amount(cls, v: object) -> Decimal | None:
        return money(None if v is None or v == "" else str(v))

    def signed(self) -> Decimal:
        if self.sign == "0" and self.amount != 0:
            raise ValueError("Invalid sign")
        if self.sign == "-" and self.amount >= 0:
            return -self.amount
        if self.sign == "+" and self.amount < 0:
            raise ValueError("Invalid sign")
        return self.amount


def truth(path: Path) -> list[Truth]:
    pair = [path.with_suffix(ext) for ext in (".json", ".csv") if path.with_suffix(ext).is_file()]
    if len(pair) != 1 or pair[0].is_symlink():
        raise ValueError("Expected one truth file")
    with pair[0].open(encoding="utf-8-sig", newline="") as src:
        if pair[0].suffix == ".csv":
            sample = src.readline()
            src.seek(0)
            data = list(csv.DictReader(src, delimiter=";" if ";" in sample else ","))
        else:
            data = json.load(src, parse_float=Decimal)
    items = TypeAdapter(list[Truth]).validate_python(data)
    if not items or len({(t.page, t.row) for t in items}) != len(items):
        raise ValueError("Empty or duplicate truth")
    for item in items:
        item.signed()
    return items


FIELDS = ("date", "amount", "sign", "balance")


def ratio(n: int, d: int) -> str | None:
    return f"{Decimal(n) * 100 / d:.4f}" if d else None


@dataclass
class Scores:
    rows: int = 0
    hits: list[int] = field(default_factory=lambda: [0] * 4)
    unflagged: int = 0
    costs: list[int] = field(default_factory=list)

    def merge(self, other: "Scores") -> None:
        self.rows += other.rows
        for index, h in enumerate(other.hits):
            self.hits[index] += h
        self.unflagged += other.unflagged
        self.costs.extend(other.costs)

    def output(self) -> dict[str, object]:
        costs = sorted(self.costs)

        def percentile(p: int) -> str | None:
            if not costs:
                return None
            return f"{Decimal(costs[(len(costs) * p + 99) // 100 - 1]) / 10**9:.9f}"

        return {
            "rows": self.rows,
            "accuracy_pct": ratio(sum(self.hits), 4 * self.rows),
            "fields_pct": {
                name: ratio(v, self.rows) for name, v in zip(FIELDS, self.hits, strict=True)
            },
            "unflagged_critical_errors": self.unflagged,
            "metered_pages": len(costs),
            "usd_per_page_p50": percentile(50),
            "usd_per_page_p95": percentile(95),
        }

    def passes(self, threshold: int) -> bool:
        return bool(
            self.rows
            and self.costs
            and not self.unflagged
            and sum(self.hits) * 100 >= threshold * self.rows * 4
        )


def score(
    expected: list[Truth], result: Result, scans: list[bool], receipts: list[Receipt]
) -> dict[str, Scores]:
    groups = {"native": Scores(), "scanned": Scores()}

    def group(page: int) -> Scores:
        return groups["scanned" if scans[page - 1] else "native"]

    costs: dict[int, int] = {}
    for call in receipts:
        nano = call.cost()
        if nano is None:
            raise ValueError("Unpriced usage")
        costs[call.page] = costs.get(call.page, 0) + nano
    if set(costs) != set(range(1, len(scans) + 1)):
        raise ValueError("Incomplete metering")
    for p, c in costs.items():
        group(p).costs.append(c)
    wanted = {(r.page, r.row): r for r in expected}
    found = {(r.page, r.row): r for r in result.rows}
    if len(found) != len(result.rows):
        raise ValueError("Duplicate extraction key")
    fields = {
        "ambiguous_date": {"date"},
        "missing_direction": {"sign"},
        "missing_running": {"balance"},
        "rounding_delta": {"amount", "balance"},
        "running_balance": {"amount", "sign", "balance"},
        "invalid_transaction": set(FIELDS),
        "low_confidence": set(FIELDS),
        "low_confidence_ocr": set(FIELDS),
    }
    flags: dict[tuple[int, int], set[str]] = {}
    for issue in result.issues:
        if issue.row is not None:
            flags.setdefault((issue.page, issue.row), set()).update(fields.get(issue.reason, set()))
    for key in wanted.keys() | found.keys():
        bucket = group(key[0])
        bucket.rows += 1
        e = wanted.get(key)
        actual = found.get(key)
        checks = (False, False, False, False)
        if e and actual:
            amount = e.signed()
            checks = (
                e.date == actual.booking_date,
                abs(amount) == abs(actual.amount),
                amount.compare(Decimal(0)) == actual.amount.compare(Decimal(0)),
                e.balance == actual.balance,
            )
        for i, correct in enumerate(checks):
            bucket.hits[i] += int(correct)
            if not correct and FIELDS[i] not in flags.get(key, set()):
                bucket.unflagged += 1
    return groups


BENCHMARK_ALERT = {
    "en": "Unflagged critical errors in benchmark",
    "pt": "Erros críticos não assinalados na avaliação",
    "es": "Errores críticos sin detectar en la evaluación",
    "fr": "Erreurs critiques non signalées lors du test",
    "de": "Nicht gemeldete kritische Fehler im Test",
    "it": "Errori critici non segnalati nel test",
    "nl": "Niet-gemelde kritieke fouten in de test",
    "pl": "Niewykryte błędy krytyczne w teście",
}


def critical(count: int) -> None:
    token, chat = os.getenv("TELEGRAM_BOT_TOKEN"), os.getenv("TELEGRAM_CHAT_ID")
    if token and chat:
        label = BENCHMARK_ALERT.get(os.getenv("TELEGRAM_LOCALE", "en"), BENCHMARK_ALERT["en"])
        try:
            response = httpx.post(
                "https://api.telegram.org/bot" + token + "/sendMessage",
                json={
                    "chat_id": chat,
                    "text": f"SaldoDrop · {label} · {count}",
                },
                timeout=8,
            )
            response.raise_for_status()
        except httpx.HTTPError:
            print("Critical alert delivery failed", file=sys.stderr)


def evaluate(folder: Path) -> bool:
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() == ".pdf")
    if not files or any(p.is_symlink() or not p.is_file() for p in files):
        raise ValueError("Invalid dataset")
    pairs = [(p, truth(p)) for p in files]
    totals = {"native": Scores(), "scanned": Scores()}
    completed = 0
    invalid_scores = False
    for index, (path, expected) in enumerate(pairs, 1):
        scans: list[bool] = []
        source = pdf.source_kinds.set(scans)
        with TemporaryDirectory() as work:
            usage = Path(work) / "meter"
            context = pdf.usage_file.set(usage)
            extracted = False
            try:
                result, count, _ = pdf.read_pdf(path)
                extracted = True
                if count != len(scans):
                    raise ValueError("Invalid page count")
                entries = [
                    Receipt.model_validate_json(line)
                    for line in usage.read_text(encoding="utf8").splitlines()
                ]
                scores = score(expected, result, scans, entries)
            except Exception:
                invalid_scores |= extracted
                print(json.dumps({"document": index, "completed": False}), flush=True)
                continue
            finally:
                pdf.usage_file.reset(context)
                pdf.source_kinds.reset(source)
        completed += int(bool(result.rows))
        errors = sum(s.unflagged for s in scores.values())
        if errors:
            critical(errors)
        for kind, bucket in scores.items():
            totals[kind].merge(bucket)
        print(
            json.dumps(
                {
                    "document": index,
                    "completed": bool(result.rows),
                    **{k: s.output() for k, s in scores.items() if s.costs},
                }
            ),
            flush=True,
        )
    total = Scores()
    for scoreset in totals.values():
        total.merge(scoreset)
    passed = (
        not invalid_scores
        and completed * 100 >= 98 * len(files)
        and totals["native"].passes(99)
        and totals["scanned"].passes(97)
    )
    print(
        json.dumps(
            {
                "documents": len(files),
                "completion_pct": ratio(completed, len(files)),
                "aggregate": total.output(),
                **{k: s.output() for k, s in totals.items()},
                "decision": "GO" if passed else "NO-GO",
            }
        )
    )
    return passed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    folder = parser.parse_args().folder
    protect_logs()
    try:
        return 0 if evaluate(folder) else 1
    except Exception:
        print("NO-GO: invalid folder or reference data. Check DEPLOY.md.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
