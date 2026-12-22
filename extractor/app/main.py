import os
from decimal import Decimal
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.models import ConversionResult
from app.pdf_service import JOB_DATA_DIR, extract_statement_balances, extract_transactions, read_pdf, write_exports
from app.reconcile import reconcile

app = FastAPI(title="LedgerDrop Extractor", version="1.0.0", docs_url=None, redoc_url=None)
UPLOAD_MAX_BYTES = int(os.environ.get("UPLOAD_MAX_BYTES", "20971520"))


class ConversionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    job_id: str = Field(pattern=r"^[0-9a-f-]{36}$")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/convert", response_model=ConversionResult)
def convert(
    request: ConversionRequest,
    internal_job: Annotated[str | None, Header(alias="X-Internal-Job")] = None,
) -> ConversionResult:
    if internal_job != request.job_id:
        raise HTTPException(status_code=403, detail="invalid job authorization")
    source = (JOB_DATA_DIR / f"{request.job_id}.pdf").resolve()
    if source.parent != JOB_DATA_DIR or not source.is_file():
        raise HTTPException(status_code=404, detail="document not found")
    if source.stat().st_size > UPLOAD_MAX_BYTES:
        raise HTTPException(status_code=413, detail="document exceeds configured size limit")
    try:
        text, page_count, rendered_page_count, scanned_pages = read_pdf(source)
        transactions = extract_transactions(text, scanned_pages=scanned_pages)
        opening_balance, closing_balance = extract_statement_balances(text)
        reconciliation = reconcile(transactions, opening_balance, closing_balance)
        filename = write_exports(request.job_id, transactions) if transactions else None
    except (ValueError, OSError) as error:
        raise HTTPException(status_code=422, detail="document could not be processed") from error
    record = reconciliation.model_dump(mode="json")
    status = "completed" if transactions and reconciliation.balanced and all(item.confidence >= Decimal("0.80") for item in transactions) else "review_required"
    summary: dict[str, str | int | bool | None] = {key: value for key, value in record.items()}
    summary["page_count"] = page_count
    summary["rendered_page_count"] = rendered_page_count
    summary["export_file"] = filename
    return ConversionResult(job_id=request.job_id, status=status, reconciliation=summary, transaction_count=len(transactions), output_file=filename)
