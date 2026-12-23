"""Token accounting shared by live extraction and offline evaluation."""

import json
import os
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from pydantic import Field, TypeAdapter

from app.models import Strict

Rates = dict[str, tuple[int, int, int]]
DEFAULT: Rates = {"gpt-4o-mini": (150, 75, 600), "gpt-4o-mini-2024-07-18": (150, 75, 600)}


def pricing() -> Rates:
    custom = TypeAdapter(Rates).validate_python(
        json.loads(os.environ.get("LLM_PRICING_NANO_USD") or "{}"), strict=False
    )
    if any(min(r) <= 0 for r in custom.values()):
        raise ValueError("Invalid model rates")
    return DEFAULT | custom


class Receipt(Strict):
    id: str
    page: int = Field(ge=1)
    model: str
    vision: bool
    input: int | None = Field(ge=0)
    cached: int = Field(ge=0)
    output: int | None = Field(ge=0)

    def cost(self) -> int | None:
        rate = pricing().get(self.model)
        if not rate or self.input is None or self.output is None or self.cached > self.input:
            return None
        return (self.input - self.cached) * rate[0] + self.cached * rate[1] + self.output * rate[2]


class BudgetExceeded(Exception):
    pass


class Reservation:
    """Serialize reservations across Uvicorn processes. Store only day and aggregate spend."""

    def __init__(self, model: str) -> None:
        self.db = os.getenv("BUDGET_DB")
        self.day = datetime.now(UTC).date().isoformat()
        if not self.db:
            return
        rate = pricing().get(model)
        if not rate:
            raise BudgetExceeded
        # The configured context bound must cover the selected model. Completion is capped.
        self.reserved = (
            int(os.getenv("MODEL_CONTEXT_LIMIT", "128000")) * max(rate[:2]) + 16384 * rate[2]
        )
        self.change(self.reserved)

    def change(self, delta: int) -> None:
        if not self.db:
            return
        cap = Decimal(os.environ["DAILY_API_SPEND_CAP_EUR"]) * 10**9
        fx = Decimal(os.environ["USD_TO_EUR"])
        with closing(sqlite3.connect(Path(self.db), timeout=10)) as conn, conn:
            conn.execute("CREATE TABLE IF NOT EXISTS budget(day TEXT PRIMARY KEY, nano INTEGER)")
            conn.execute("INSERT OR IGNORE INTO budget VALUES (?,0)", (self.day,))
            total = int(
                conn.execute("SELECT nano FROM budget WHERE day=?", (self.day,)).fetchone()[0]
            )
            if delta > 0 and (fx <= 0 or (total + delta) * fx > cap):
                raise BudgetExceeded
            conn.execute("UPDATE budget SET nano=nano+? WHERE day=?", (delta, self.day))

    def settle(self, receipt: Receipt) -> None:
        if self.db:
            actual = receipt.cost()
            if actual is not None:
                self.change(actual - self.reserved)
