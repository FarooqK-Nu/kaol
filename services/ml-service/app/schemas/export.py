from enum import Enum
from typing import List, Literal

from pydantic import Field, model_validator

from .ayah_segment import AyahSegment, ensure_sorted_non_overlapping, ensure_unique_ids
from .base import AppBaseModel
from .media import MediaMetadata
from .timeline import VisualStyleSettings


class ExportStatus(str, Enum):
    QUEUED = "queued"
    RENDERING_OVERLAYS = "rendering_overlays"
    ENCODING = "encoding"
    COMPLETED = "completed"
    FAILED = "failed"


class ExportArtifact(AppBaseModel):
    filename: str = Field(..., min_length=1)
    mime_type: Literal["video/mp4"] = "video/mp4"
    size_bytes: int = Field(..., ge=0)
    duration_ms: int = Field(..., ge=0)
    width: int = Field(..., gt=0)
    height: int = Field(..., gt=0)


class RenderExportRequest(AppBaseModel):
    """POST /v1/exports: an immutable timeline snapshot to render."""

    job_id: str = Field(..., pattern=r"^job_")
    export_id: str = Field(..., pattern=r"^exp_")
    source_ref: str = Field(..., min_length=1)
    output_ref: str = Field(..., min_length=1)
    media: MediaMetadata
    segments: List[AyahSegment]
    style: VisualStyleSettings

    @model_validator(mode="after")
    def validate_segments(self) -> "RenderExportRequest":
        ensure_unique_ids(self.segments)
        ensure_sorted_non_overlapping(self.segments)
        return self
