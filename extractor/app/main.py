import os
import secrets
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException
from pydantic import Field

from app.exports import write_exports
from app.models import Issue, Strict, Transaction
from app.pdf_service import JOB_DATA_DIR, InvalidPDF, read_pdf, usage_file

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class ConversionRequest(Strict):
    job_id: UUID


class Preview(Strict):
    verification_status: Literal["VERIFIED", "PARTIAL_WARNING"]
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
    base = JOB_DATA_DIR / str(request.job_id)
    context = usage_file.set(base.with_suffix(".usage"))
    try:
        result, count, vision = read_pdf(base.with_suffix(".pdf"))
        output = Preview(
            verification_status="PARTIAL_WARNING" if result.issues else "VERIFIED",
            page_count=count,
            transaction_count=len(result.rows),
            preview=result.rows[:5],
            discrepancies=result.issues,
            vision_pages=vision,
        )
        if result.rows:
            write_exports(base, result, output.verification_status, count)
        return output
    except InvalidPDF as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception:
        raise HTTPException(503, "Conversion unavailable.") from None
    finally:
        usage_file.reset(context)
