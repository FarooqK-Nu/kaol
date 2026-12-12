from pathlib import Path

import pytest

from app.errors import PipelineError
from app.pipeline import AnalysisContext, run_analysis
from app.schemas import JobStatus, QuranDetectionResult


def test_run_analysis_reports_canonical_stages_and_valid_result(tmp_path: Path) -> None:
    source = tmp_path / "input.mp4"
    source.write_bytes(b"video")

    reported: list[JobStatus] = []
    ctx = AnalysisContext(job_id="job_123", source_path=source, surah_hint=56)
    result = run_analysis(ctx, reported.append, stage_delay_s=0.0)

    assert reported == [
        JobStatus.VALIDATING_MEDIA,
        JobStatus.EXTRACTING_AUDIO,
        JobStatus.DETECTING_SPEECH,
        JobStatus.TRANSCRIBING,
        JobStatus.MATCHING_AYAHS,
    ]
    assert isinstance(result, QuranDetectionResult)
    assert result.schema_version == "2.0"
    assert result.job_id == "job_123"
    assert result.surah_hint == 56
    assert result.segments == []


def test_run_analysis_missing_source_raises_pipeline_error(tmp_path: Path) -> None:
    missing = tmp_path / "missing.mp4"
    ctx = AnalysisContext(job_id="job_123", source_path=missing, surah_hint=None)

    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)

    assert exc_info.value.job_error.code == "SOURCE_MEDIA_MISSING"
    assert exc_info.value.job_error.stage == JobStatus.VALIDATING_MEDIA
    assert exc_info.value.job_error.retryable is False
