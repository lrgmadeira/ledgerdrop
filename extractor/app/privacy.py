"""Document services log only fixed codes. Discard arbitrary strings, args and traces."""

import logging
import warnings


def redact(value: object) -> str:
    return "[redacted]"


class PrivateLog(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = redact(record.msg)
        record.args = ()
        record.exc_info = None
        record.exc_text = record.stack_info = None
        return True


def protect_logs() -> None:
    logging.captureWarnings(True)
    warnings.simplefilter("ignore", UserWarning)
    for name in (
        "",
        "uvicorn",
        "uvicorn.error",
        "uvicorn.access",
        "pypdf",
        "pdfminer",
        "httpx",
        "PIL",
    ):
        logger = logging.getLogger(name)
        for handler in logger.handlers:
            handler.addFilter(PrivateLog())
        if not logger.handlers and name:
            logger.propagate = False
            logger.addHandler(logging.NullHandler())
    if not logging.root.handlers:
        logging.root.addHandler(logging.NullHandler())
