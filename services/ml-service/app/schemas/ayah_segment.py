from typing import List

from pydantic import Field, model_validator

from .base import AppBaseModel
from .quran import SURAH_COUNT, AyahSegmentKind, GlyphRun

MIN_SEGMENT_DURATION_MS = 200
BASMALA_KEY = "basmala"


class AyahSegment(AppBaseModel):
    """One displayed ayah instance on the timeline (Data_contract §8)."""

    id: str = Field(..., pattern=r"^seg_")
    kind: AyahSegmentKind
    surah: int = Field(..., ge=1, le=SURAH_COUNT)
    ayah: int = Field(..., ge=0)
    ayah_key: str
    page_number: int = Field(..., ge=1)
    glyph_runs: List[GlyphRun] = Field(..., min_length=1)
    qpc_v2_glyphs: str
    english_text: str = Field(..., min_length=1)
    start_ms: int = Field(..., ge=0)
    end_ms: int = Field(..., gt=0)
    confidence: float = Field(..., ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_segment(self) -> "AyahSegment":
        if self.end_ms - self.start_ms < MIN_SEGMENT_DURATION_MS:
            raise ValueError(f"endMs must be at least {MIN_SEGMENT_DURATION_MS} ms after startMs")
        if self.page_number != self.glyph_runs[0].page_number:
            raise ValueError("pageNumber must equal glyphRuns[0].pageNumber")
        if self.qpc_v2_glyphs != "".join(run.glyphs for run in self.glyph_runs):
            raise ValueError("qpcV2Glyphs must equal the concatenation of glyphRuns")
        self._validate_identity()
        return self

    def _validate_identity(self) -> None:
        if self.kind == AyahSegmentKind.BASMALA:
            if self.ayah != 0 or self.ayah_key != BASMALA_KEY:
                raise ValueError("a basmala segment must have ayah 0 and ayahKey 'basmala'")
        elif self.ayah < 1 or self.ayah_key != f"{self.surah}:{self.ayah}":
            raise ValueError("ayahKey must equal '<surah>:<ayah>' with ayah >= 1")


def ensure_sorted_non_overlapping(segments: List[AyahSegment]) -> None:
    """Invariant §17.2: segments are ordered by startMs and never overlap."""
    for previous, current in zip(segments, segments[1:]):
        if current.start_ms < previous.end_ms:
            raise ValueError(f"segment {current.id} overlaps or precedes {previous.id}")


def ensure_unique_ids(segments: List[AyahSegment]) -> None:
    ids = [segment.id for segment in segments]
    if len(ids) != len(set(ids)):
        raise ValueError("segment ids must be unique")
