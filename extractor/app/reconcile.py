from decimal import Decimal
from typing import Sequence

from app.models import Reconciliation, Transaction


def reconcile(
    transactions: Sequence[Transaction],
    opening_balance: Decimal | None = None,
    closing_balance: Decimal | None = None,
) -> Reconciliation:
    currencies = {transaction.currency for transaction in transactions}
    if len(currencies) > 1:
        raise ValueError("a statement must use one currency")
    calculated = opening_balance + sum(
        (transaction.amount for transaction in transactions), start=Decimal("0.00")
    ) if opening_balance is not None else None
    difference = closing_balance - calculated if closing_balance is not None and calculated is not None else None
    balanced = difference is not None and difference == Decimal("0.00")
    confidence = min((transaction.confidence for transaction in transactions), default=None)
    return Reconciliation(
        opening_balance=opening_balance,
        closing_balance=closing_balance,
        calculated_balance=calculated,
        difference=difference,
        transaction_count=len(transactions),
        balanced=balanced,
        minimum_confidence=confidence,
    )
