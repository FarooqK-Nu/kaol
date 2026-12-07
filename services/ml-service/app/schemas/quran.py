from enum import Enum

from pydantic import Field

from .base import AppBaseModel

SURAH_COUNT = 114
MUSHAF_PAGE_COUNT = 604


class GlyphRun(AppBaseModel):
    """QPC v2 glyphs for consecutive words on one Mushaf page. Glyphs are opaque."""

    page_number: int = Field(..., ge=1, le=MUSHAF_PAGE_COUNT)
    glyphs: str = Field(..., min_length=1)


class AyahSegmentKind(str, Enum):
    AYAH = "ayah"
    BASMALA = "basmala"


class SurahMeta(AppBaseModel):
    number: int = Field(..., ge=1, le=SURAH_COUNT)
    name_arabic: str
    name_english: str
    ayah_count: int = Field(..., ge=1)
