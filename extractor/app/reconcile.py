import re
from decimal import Decimal

from app.models import Issue, Page, Result, Transaction, money, normalize


def reconcile(pages: list[Page], vision: set[int] | None = None) -> Result:
    rows: list[Transaction] = []
    issues: list[Issue] = []
    currencies = {p.currency for p in pages if p.currency}
    default = next(iter(currencies)) if len(currencies) == 1 else None
    opening = running = closing = None
    last_anchor = 1

    def compare(
        n: int, index: int | None, label: str, expected: Decimal | None, actual: Decimal | None
    ) -> None:
        if expected is None or actual is None:
            return
        diff = actual - expected
        if diff != 0:
            issues.append(
                Issue(
                    page=n,
                    row=index,
                    reason="rounding_delta" if abs(diff) <= Decimal("0.01") else label,
                    expected=expected,
                    observed=actual,
                    difference=diff,
                )
            )
            for k in range(last_anchor, n):
                if not any(i.page == k for i in issues):
                    issues.append(Issue(page=k, row=None, reason="unresolved_interval"))

    for n, page in enumerate(pages, 1):
        if page.uncertain:
            issues.append(Issue(page=n, row=None, reason="uncertain_page"))
        try:
            start, end = money(page.opening_balance), money(page.closing_balance)
        except ValueError:
            issues.append(Issue(page=n, row=None, reason="invalid_balance"))
            start = end = None
        if n == 1:
            opening = running = start
            if start is None:
                issues.append(Issue(page=n, row=None, reason="missing_opening"))
        elif start is not None:
            compare(n, None, "page_opening", running, start)
            running = start
            last_anchor = n
        for index, raw in enumerate(page.transactions, 1):
            try:
                tx = normalize(raw, n, index, page.currency or default)
            except ValueError:
                issues.append(Issue(page=n, row=index, reason="invalid_transaction"))
                continue

            def flag(code: str, n: int = n, index: int = index) -> None:
                issues.append(Issue(page=n, row=index, reason=code))

            for text in (raw.date, raw.value_date):
                match = re.fullmatch(r"(\d{1,2})[./-](\d{1,2})[./-]\d{4}", (text or "").strip())
                if (
                    match
                    and max(int(match[1]), int(match[2])) <= 12
                    and int(match[1]) != int(match[2])
                ):
                    flag("ambiguous_date")
                    break
            if (
                raw.debit is None
                and raw.credit is None
                and not re.search(r"[+\-−(]", raw.amount or "")
            ):
                flag("missing_direction")
            if page.uncertain:
                flag("low_confidence_ocr" if vision and n in vision else "low_confidence")
            if tx.balance is None:
                flag("missing_running")
            rows.append(tx)
            currencies.add(tx.currency)
            if running is not None:
                running += tx.amount
            if tx.balance is not None:
                compare(n, index, "running_balance", running, tx.balance)
                running = tx.balance
                last_anchor = n
        if end is not None:
            compare(n, None, "page_closing", running, end)
            running = end
            last_anchor = n + 1
        closing = end
    if closing is None:
        issues.append(Issue(page=len(pages), row=None, reason="missing_closing"))
    if not rows:
        issues.append(Issue(page=1, row=None, reason="no_transactions"))
    if len(currencies) > 1:
        issues.extend(
            Issue(page=k, row=None, reason="mixed_currency") for k in range(1, len(pages) + 1)
        )
    total = opening + sum((r.amount for r in rows), Decimal(0)) if opening is not None else None
    if closing is not None and total is not None and closing != total:
        issues.append(
            Issue(
                page=len(pages),
                row=None,
                reason="statement_total",
                expected=total,
                observed=closing,
                difference=closing - total,
            )
        )
    if (
        issues
        and not any(
            i.page == len(pages) and i.row is not None and i.reason == "rounding_delta"
            for i in issues
        )
        and rows
        and closing is not None
        and total is not None
        and Decimal(0) < abs(total - closing) <= Decimal("0.01")
    ):
        issues.append(
            Issue(
                page=rows[-1].page,
                row=rows[-1].row,
                reason="rounding_delta",
                expected=total,
                observed=closing,
                difference=closing - total,
            )
        )
    return Result(rows=rows, issues=issues, opening=opening, closing=closing, calculated=total)
