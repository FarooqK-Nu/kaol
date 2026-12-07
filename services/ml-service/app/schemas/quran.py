from enum import Enum

from pydantic import Field, model_validator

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


QPC_GLYPH_SEPARATOR = " "


def join_glyph_runs(glyph_runs: list[GlyphRun]) -> str:
    """The single definition of how page runs combine into one ayah glyph string."""
    return QPC_GLYPH_SEPARATOR.join(run.glyphs for run in glyph_runs)


class AyahRecord(AppBaseModel):
    """One entry of data/quran/build/ayahs.json."""

    surah: int = Field(..., ge=1, le=SURAH_COUNT)
    ayah: int = Field(..., ge=1)
    ayah_key: str
    page_number: int = Field(..., ge=1, le=MUSHAF_PAGE_COUNT)
    glyph_runs: list[GlyphRun] = Field(..., min_length=1)
    qpc_v2_glyphs: str = Field(..., min_length=1)
    normalized_arabic: str = Field(..., min_length=1)
    english_text: str = Field(..., min_length=1)

    @model_validator(mode="after")
    def _check_consistency(self) -> "AyahRecord":
        if self.ayah_key != f"{self.surah}:{self.ayah}":
            raise ValueError("ayahKey must equal '<surah>:<ayah>'")
        pages = [run.page_number for run in self.glyph_runs]
        if self.page_number != pages[0]:
            raise ValueError("pageNumber must equal the first glyph run's page")
        if pages != sorted(pages):
            raise ValueError("glyph run pages must be non-decreasing")
        if self.qpc_v2_glyphs != join_glyph_runs(self.glyph_runs):
            raise ValueError("qpcV2Glyphs must equal the glyph runs joined")
        return self


class BuildInfo(AppBaseModel):
    """data/quran/build/build-info.json."""

    built_at: str
    script_version: str
    source_sha256: dict[str, str]
    surah_count: int
    ayah_count: int
    page_crossing_ayah_count: int
    font_page_count: int
