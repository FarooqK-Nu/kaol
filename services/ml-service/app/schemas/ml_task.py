from typing import Dict, Literal, Optional, Union

from pydantic import Field

from .base import AppBaseModel
from .detection import QuranDetectionResult
from .errors import JobError
from .export import ExportArtifact, ExportStatus
from .job import JobStatus
from .quran import SURAH_COUNT


class AnalyzeRequest(AppBaseModel):
    """POST /v1/analysis. Refs are relative to the shared data/ root."""

    job_id: str = Field(..., pattern=r"^job_")
    source_ref: str = Field(..., min_length=1)
    surah_hint: Optional[int] = Field(..., ge=1, le=SURAH_COUNT)


class MlTaskStatus(AppBaseModel):
    """GET /v1/analysis/{jobId} and GET /v1/exports/{exportId}."""

    stage: Union[JobStatus, ExportStatus]
    result: Optional[Union[QuranDetectionResult, ExportArtifact]] = None
    error: Optional[JobError] = None


class MlHealth(AppBaseModel):
    """GET /health on the Python ML service."""

    status: Literal["ok", "degraded"]
    service: Literal["ml-service"] = "ml-service"
    components: Dict[str, bool]
