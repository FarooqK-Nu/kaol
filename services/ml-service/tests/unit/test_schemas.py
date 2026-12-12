import json
from pathlib import Path

import pytest
from pydantic import BaseModel, ValidationError

from app.schemas import (
    AnalyzeRequest,
    AyahSegment,
    AyahSegmentKind,
    ExportArtifact,
    JobError,
    JobStatus,
    MediaMetadata,
    MlHealth,
    MlTaskStatus,
    PublicError,
    QuranDetectionResult,
    RenderExportRequest,
    SurahMeta,
    VisualStyleSettings,
)

FIXTURES_DIR = Path(__file__).resolve().parents[4] / "packages" / "shared-types" / "fixtures"


def load_fixture(name: str) -> dict:
    path = FIXTURES_DIR / name
    assert path.exists(), f"Fixture file not found: {path}"
    return json.loads(path.read_text(encoding="utf-8"))


# Every shared fixture that the ML service mirrors, with its model.
VALID_FIXTURES: list[tuple[str, type[BaseModel]]] = [
    ("media-metadata.json", MediaMetadata),
    ("ayah-segment.json", AyahSegment),
    ("ayah-segment-basmala.json", AyahSegment),
    ("ayah-segment-page-crossing.json", AyahSegment),
    ("quran-detection-result.json", QuranDetectionResult),
    ("visual-style-settings.json", VisualStyleSettings),
    ("export-artifact.json", ExportArtifact),
    ("analyze-request.json", AnalyzeRequest),
    ("render-export-request.json", RenderExportRequest),
    ("ml-task-status-failed.json", MlTaskStatus),
    ("ml-task-status-in-progress.json", MlTaskStatus),
    ("ml-task-status-ready.json", MlTaskStatus),
    ("ml-health.json", MlHealth),
    ("surah-meta.json", SurahMeta),
    ("public-error.json", PublicError),
    ("job-error.json", JobError),
]

INVALID_FIXTURES: list[tuple[str, type[BaseModel], str]] = [
    ("invalid/ayah-segment-end-before-start.json", AyahSegment, "at least 200 ms"),
    ("invalid/ayah-segment-surah-115.json", AyahSegment, "less than or equal to 114"),
    ("invalid/ayah-segment-glyph-mismatch.json", AyahSegment, "concatenation of glyphRuns"),
    ("invalid/detection-result-overlap.json", QuranDetectionResult, "overlaps"),
    ("invalid/visual-style-opacity-too-high.json", VisualStyleSettings, "less than or equal to 0.9"),
]


@pytest.mark.parametrize(("name", "model"), VALID_FIXTURES)
def test_fixture_round_trips_in_camel_case(name: str, model: type[BaseModel]) -> None:
    data = load_fixture(name)
    parsed = model.model_validate(data)
    assert parsed.model_dump(by_alias=True, mode="json", exclude_unset=True) == data


@pytest.mark.parametrize(("name", "model", "message"), INVALID_FIXTURES)
def test_invalid_fixture_is_rejected(name: str, model: type[BaseModel], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        model.model_validate(load_fixture(name))


def segment_data(**overrides) -> dict:
    return {**load_fixture("ayah-segment.json"), **overrides}


class TestAyahSegment:
    def test_parses_domain_fields(self) -> None:
        segment = AyahSegment.model_validate(load_fixture("ayah-segment.json"))
        assert segment.kind == AyahSegmentKind.AYAH
        assert segment.ayah_key == "56:47"
        assert segment.start_ms == 61240

    def test_rejects_fractional_milliseconds(self) -> None:
        with pytest.raises(ValidationError):
            AyahSegment.model_validate(segment_data(startMs=61240.5))

    def test_rejects_ayah_key_mismatch(self) -> None:
        with pytest.raises(ValidationError, match="ayahKey"):
            AyahSegment.model_validate(segment_data(ayahKey="56:48"))

    def test_basmala_requires_ayah_zero(self) -> None:
        with pytest.raises(ValidationError, match="basmala"):
            AyahSegment.model_validate({**load_fixture("ayah-segment-basmala.json"), "ayah": 1})

    def test_rejects_page_number_mismatch(self) -> None:
        with pytest.raises(ValidationError, match="pageNumber"):
            AyahSegment.model_validate(segment_data(pageNumber=536))

    def test_rejects_unknown_fields(self) -> None:
        with pytest.raises(ValidationError):
            AyahSegment.model_validate(segment_data(arabic="نص"))


class TestDetectionResult:
    def test_rejects_old_schema_version(self) -> None:
        data = {**load_fixture("quran-detection-result.json"), "schemaVersion": "1.0"}
        with pytest.raises(ValidationError):
            QuranDetectionResult.model_validate(data)

    def test_rejects_duplicate_segment_ids(self) -> None:
        data = load_fixture("quran-detection-result.json")
        data["segments"][1]["id"] = data["segments"][0]["id"]
        with pytest.raises(ValidationError, match="unique"):
            QuranDetectionResult.model_validate(data)

    def test_rejects_segment_past_media_end(self) -> None:
        data = load_fixture("quran-detection-result.json")
        data["media"]["durationMs"] = 60000
        with pytest.raises(ValidationError, match="media duration"):
            QuranDetectionResult.model_validate(data)


def test_ml_task_status_accepts_analysis_and_export_stages() -> None:
    assert MlTaskStatus(stage="matching_ayahs").stage == JobStatus.MATCHING_AYAHS
    assert MlTaskStatus(stage="rendering_overlays").stage.value == "rendering_overlays"
    with pytest.raises(ValidationError):
        MlTaskStatus(stage="translating")


def test_visual_style_defaults_match_contract() -> None:
    assert VisualStyleSettings().model_dump(by_alias=True) == load_fixture("visual-style-settings.json")


def test_analyze_request_rejects_surah_out_of_range() -> None:
    with pytest.raises(ValidationError):
        AnalyzeRequest(job_id="job_1", source_ref="jobs/job_1/input.mp4", surah_hint=0)
