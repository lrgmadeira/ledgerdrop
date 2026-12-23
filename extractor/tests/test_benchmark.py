import json
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from test_pipeline import page, statement

from app.metering import BudgetExceeded, Receipt, Reservation
from app.models import Issue
from app.reconcile import reconcile
from scripts.benchmark_statements import Scores, Truth, evaluate, score


def receipt(p: int) -> Receipt:
    return Receipt(id="r", page=p, model="gpt-4o-mini", input=100, cached=0, output=5, vision=False)


def test_scoring() -> None:
    actual = reconcile([page(0)])
    expected = [
        Truth.model_validate(
            {
                "date": r.booking_date,
                "amount": r.amount,
                "balance": r.balance,
                "page": 1,
                "row": r.row,
            }
        )
        for r in actual.rows
    ]
    expected[0] = expected[0].model_copy(update={"sign": "-"})
    scores = score(expected, actual, [False], [receipt(1), receipt(1)])
    assert scores["native"].unflagged == 1
    actual.issues.append(Issue(page=1, row=1, reason="ambiguous_date"))
    assert score(expected, actual, [False], [receipt(1)])["native"].unflagged == 1
    actual.issues.append(Issue(page=1, row=1, reason="missing_direction"))
    assert score(expected, actual, [False], [receipt(1)])["native"].unflagged == 0
    assert scores["native"].hits == [3, 3, 2, 3]
    assert scores["native"].output()["usd_per_page_p95"] == "0.000036000"
    assert Scores(100, [96, 100, 100, 100], 0, [1]).passes(99)
    assert not Scores(100, [95, 100, 100, 100], 0, [1]).passes(99)
    assert not Scores(100, [99, 100, 100, 100], 1, [1]).passes(97)


def test_benchmark_gate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "offline")
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    for scan in (False, True):
        statement(tmp_path / f"{int(scan)}.pdf", scan)
    data = [
        {
            "page": n + 1,
            "row": r.row,
            "date": r.booking_date.isoformat(),
            "amount": "1.00",
            "balance": str(r.balance),
        }
        for n in range(2)
        for r in reconcile([page(n)]).rows
    ]
    (tmp_path / "0.json").write_text(json.dumps(data))
    (tmp_path / "1.csv").write_text(
        "page,row,date,amount,balance\n"
        + "\n".join(",".join(map(str, row.values())) for row in data)
    )

    def responses() -> list[httpx.Response]:
        return [
            httpx.Response(
                200,
                request=httpx.Request("POST", "https://example.test"),
                json={
                    "model": "gpt-4o-mini",
                    "id": str(n),
                    "usage": {"prompt_tokens": 100, "completion_tokens": 5},
                    "choices": [
                        {
                            "finish_reason": "stop",
                            "message": {"content": page(n % 2).model_dump_json()},
                        }
                    ],
                },
            )
            for n in range(4)
        ]

    with patch("app.pdf_service.httpx.post", side_effect=responses()):
        assert evaluate(tmp_path)
    assert '"decision": "GO"' in capsys.readouterr().out
    data[0]["amount"] = "-1.00"
    (tmp_path / "0.json").write_text(json.dumps(data))
    with patch("app.pdf_service.httpx.post", side_effect=responses()):
        assert not evaluate(tmp_path)
    output = capsys.readouterr().out
    assert "NO-GO" in output and "SUM(A1)" not in output
    with patch("app.pdf_service.httpx.post", side_effect=RuntimeError):
        assert not evaluate(tmp_path)


def test_cap(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BUDGET_DB", str(tmp_path / "meter.db"))
    monkeypatch.setenv("USD_TO_EUR", "1")
    monkeypatch.setenv("DAILY_API_SPEND_CAP_EUR", "0.03")
    reserved = Reservation("gpt-4o-mini")
    with pytest.raises(BudgetExceeded):
        Reservation("gpt-4o-mini")
    reserved.settle(receipt(1))
    Reservation("gpt-4o-mini")
