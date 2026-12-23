import os
import secrets
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException
from pydantic import Field

from app.exports import write_exports
from app.metering import BudgetExceeded
from app.models import Issue, Strict, Transaction
from app.pdf_service import JOB_DATA_DIR, InvalidPDF, expires_at, read_pdf, usage_file
from app.privacy import protect_logs

protect_logs()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class ConversionRequest(Strict):
    job_id: UUID
    preview_only: bool
    expires: float


class Preview(Strict):
    verification_status: Literal["VERIFIED", "PARTIAL_WARNING", "BALANCES_MISSING", "PREVIEW"]
    preview_only: bool
    page_count: int
    transaction_count: int
    preview: list[Transaction] = Field(max_length=5)
    discrepancies: list[Issue]
    vision_pages: list[int]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/convert")
def convert(request: ConversionRequest, authorization: str = Header(default="")) -> Preview:
    if not secrets.compare_digest("Bearer " + os.environ["EXTRACTOR_SECRET"], authorization):
        raise HTTPException(403, "Unauthorized")
    base = JOB_DATA_DIR / str(request.job_id) / str(request.job_id)
    expiry = expires_at.set(request.expires)
    context = usage_file.set(base.with_suffix(".usage"))
    try:
        result, count, vision = read_pdf(base.with_suffix(".pdf"), request.preview_only)
        output = Preview(
            preview_only=request.preview_only,
            verification_status=(
                "PREVIEW"
                if request.preview_only and count > 1
                else "BALANCES_MISSING"
                if result.opening is None
                or result.closing is None
                or any(row.balance is None for row in result.rows)
                else "PARTIAL_WARNING"
                if result.issues
                else "VERIFIED"
            ),
            page_count=count,
            transaction_count=len(result.rows),
            preview=result.rows[:5],
            discrepancies=result.issues,
            vision_pages=vision,
        )
        if result.rows and not request.preview_only:
            write_exports(base, result, output.verification_status, count)
        return output
    except BudgetExceeded:
        raise HTTPException(429, "API budget unavailable.") from None
    except InvalidPDF as exc:
        raise HTTPException(422, str(exc)) from None
    except Exception:
        raise HTTPException(503, "Conversion unavailable.") from None
    finally:
        usage_file.reset(context)
        expires_at.reset(expiry)
