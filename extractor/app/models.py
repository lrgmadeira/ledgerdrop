from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Transaction(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    booking_date: date
    description: str = Field(min_length=1, max_length=500)
    amount: Decimal
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    page: int = Field(ge=1)
    confidence: Decimal = Field(ge=Decimal("0"), le=Decimal("1"))
    reference: str | None = Field(default=None, max_length=160)

    @field_validator("amount")
    @classmethod
    def amount_has_two_decimal_places(cls, value: Decimal) -> Decimal:
        if value.as_tuple().exponent < -2:
            raise ValueError("transaction amount cannot have more than two decimal places")
        return value


class Reconciliation(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    opening_balance: Decimal | None
    closing_balance: Decimal | None
    calculated_balance: Decimal | None
    difference: Decimal | None
    transaction_count: int = Field(ge=0)
    balanced: bool
    minimum_confidence: Decimal | None


class ConversionResult(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    job_id: str
    status: Literal["completed", "review_required"]
    reconciliation: dict[str, str | int | bool | None]
    transaction_count: int = Field(ge=0)
    output_file: str | None
