import json
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest

from app.pdf_service import extract, usage_file


def test_usage_includes_failed_calls_without_statement_content(tmp_path: Path) -> None:
    target = tmp_path / "test.usage"
    token = usage_file.set(target)
    response = httpx.Response(
        200,
        request=httpx.Request("POST", "https://example.test"),
        json={
            "id": "test-call",
            "model": "gpt-4o-mini",
            "usage": {
                "prompt_tokens": 400,
                "prompt_tokens_details": {"cached_tokens": 100},
                "completion_tokens": 20,
            },
            "choices": [{"finish_reason": "length"}],
        },
    )
    try:
        with (
            patch.dict("os.environ", {"OPENAI_API_KEY": "offline"}),
            patch("app.pdf_service.httpx.post", return_value=response),
            pytest.raises(ValueError),
        ):
            extract("private statement", None)
    finally:
        usage_file.reset(token)
    assert json.loads(target.read_text()) == {
        "id": "test-call",
        "model": "gpt-4o-mini",
        "input": 400,
        "page": 1,
        "vision": False,
        "cached": 100,
        "output": 20,
    }
