from typing import Any, Dict, Optional

from .base import AppBaseModel


class PublicError(AppBaseModel):
    """Public, sanitised error: no stack traces or internal details."""

    code: str
    message: str


class JobError(AppBaseModel):
    """Internal error used by the pipelines and reported to the API."""

    code: str
    message: str
    stage: str
    retryable: bool
    details: Optional[Dict[str, Any]] = None
