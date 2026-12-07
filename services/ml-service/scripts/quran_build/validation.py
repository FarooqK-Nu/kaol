"""Docs/Quran_data.md section 7 validation."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.schemas.quran import MUSHAF_PAGE_COUNT, SURAH_COUNT, AyahRecord

from .fonts import font_filename


@dataclass(frozen=True)
class Expectation:
    surah_count: int
    ayah_count: int
    spot_checks: dict[str, int] = field(default_factory=dict)  # ayah key -> page


FULL_QURAN = Expectation(
    surah_count=SURAH_COUNT,
    ayah_count=6236,
    spot_checks={"1:1": 1, "2:1": 2, "114:6": MUSHAF_PAGE_COUNT},
)


@dataclass
class BuildReport:
    errors: list[str] = field(default_factory=list)
    page_crossing_ayahs: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


def _check_counts(records: list[AyahRecord], surahs: list[dict[str, Any]], exp: Expectation, errors: list[str]) -> None:
    if len(surahs) != exp.surah_count:
        errors.append(f"expected {exp.surah_count} surahs, found {len(surahs)}")
    if len(records) != exp.ayah_count:
        errors.append(f"expected {exp.ayah_count} ayahs, found {len(records)}")
    per_surah: dict[int, int] = {}
    for record in records:
        per_surah[record.surah] = per_surah.get(record.surah, 0) + 1
    for surah in surahs:
        found = per_surah.get(surah["number"], 0)
        if found != surah["ayahCount"]:
            errors.append(f"surah {surah['number']}: expected {surah['ayahCount']} ayahs, found {found}")


def _check_record(record: AyahRecord, fonts_dir: Path, errors: list[str]) -> None:
    key = record.ayah_key
    if not (record.glyph_runs and record.normalized_arabic.strip() and record.english_text.strip()):
        errors.append(f"{key}: empty glyph runs or text")
    for run in record.glyph_runs:
        if not 1 <= run.page_number <= MUSHAF_PAGE_COUNT:
            errors.append(f"{key}: page {run.page_number} out of range")
        elif not (fonts_dir / font_filename(run.page_number, "woff2")).is_file():
            errors.append(f"{key}: missing font for page {run.page_number}")


def _check_page_order(records: list[AyahRecord], errors: list[str]) -> None:
    last_page = 0
    for record in records:
        pages = [run.page_number for run in record.glyph_runs]
        if pages != sorted(pages) or pages[0] < last_page:
            errors.append(f"{record.ayah_key}: pages not in non-decreasing order")
        last_page = pages[-1]


def validate_build(
    records: list[AyahRecord],
    surahs: list[dict[str, Any]],
    fonts_dir: Path,
    expected: Expectation = FULL_QURAN,
) -> BuildReport:
    """`records` must be sorted by (surah, ayah)."""
    report = BuildReport()
    _check_counts(records, surahs, expected, report.errors)
    for record in records:
        _check_record(record, fonts_dir, report.errors)
        if len(record.glyph_runs) > 1:
            report.page_crossing_ayahs.append(record.ayah_key)
    _check_page_order(records, report.errors)
    by_key = {r.ayah_key: r for r in records}
    for key, page in expected.spot_checks.items():
        record = by_key.get(key)
        if record is None or record.page_number != page:
            report.errors.append(f"spot check failed: {key} should be on page {page}")
    return report
