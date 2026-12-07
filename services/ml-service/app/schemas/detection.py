from typing import List, Literal, Optional

from pydantic import Field, model_validator

from .ayah_segment import AyahSegment, ensure_sorted_non_overlapping, ensure_unique_ids
from .base import AppBaseModel
from .media import MediaMetadata
from .quran import SURAH_COUNT


class DetectionDiagnostics(AppBaseModel):
    speech_region_count: int = Field(..., ge=0)
    unmatched_region_count: int = Field(..., ge=0)
    low_confidence_segment_ids: List[str]


class QuranDetectionResult(AppBaseModel):
    """ML → API analysis result, saved verbatim as detection.json."""

    schema_version: Literal["2.0"] = "2.0"
    job_id: str = Field(..., pattern=r"^job_")
    asr_model: str
    surah_hint: Optional[int] = Field(..., ge=1, le=SURAH_COUNT)
    media: MediaMetadata
    segments: List[AyahSegment]
    diagnostics: DetectionDiagnostics

    @model_validator(mode="after")
    def validate_segments(self) -> "QuranDetectionResult":
        ensure_unique_ids(self.segments)
        ensure_sorted_non_overlapping(self.segments)
        if self.segments and self.segments[-1].end_ms > self.media.duration_ms:
            raise ValueError("segments must end within the media duration")
        return self
