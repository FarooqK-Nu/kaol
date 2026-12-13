from fractions import Fraction
from pathlib import Path
import subprocess

import pytest

from app.errors import PipelineError
from app.media.ffmpeg import AudioExtractionError
from app.media.ffprobe import MediaProbeError, MediaToolUnavailableError, ProbeResult
from app.pipeline import AnalysisContext, run_analysis
from app.schemas import JobStatus, QuranDetectionResult
from app.vad import SpeechRegion, VadInferenceError, VadModelUnavailableError


def _patch_vad(monkeypatch, regions=None) -> None:
    fake = regions if regions is not None else [SpeechRegion(0, 100, 900), SpeechRegion(1, 1500, 2500)]
    monkeypatch.setattr("app.pipeline.analysis_pipeline.get_voice_activity_detector", lambda: object())
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.detect_speech_regions", lambda *_a, **_k: fake
    )


def _sample_probe() -> ProbeResult:
    return ProbeResult(
        duration_ms=4500,
        coded_width=1920,
        coded_height=1080,
        display_width=1080,
        display_height=1920,
        rotation=90,
        sample_aspect_ratio=Fraction(1, 1),
        fps=30.0,
        video_codec="h264",
        audio_codec="aac",
        sample_rate=48000,
        channels=2,
        has_audio=True,
    )


def test_run_analysis_reports_canonical_stages_and_valid_result(
    tmp_path: Path, monkeypatch
) -> None:
    source = tmp_path / "input.mp4"
    source.write_bytes(b"video")

    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.probe_media", lambda _p: _sample_probe()
    )

    def fake_extract(_src: Path, dst: Path) -> None:
        dst.write_bytes(b"wav")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.extract_audio", fake_extract)
    _patch_vad(monkeypatch)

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
    assert result.media.width == 1080
    assert result.media.height == 1920
    assert result.media.duration_ms == 4500
    assert result.segments == []
    assert result.diagnostics.speech_region_count == 2
    assert len(ctx.speech_regions) == 2
    assert ctx.audio_path == tmp_path / "audio.wav"
    assert ctx.audio_path.is_file()


def test_run_analysis_missing_source_raises_pipeline_error(tmp_path: Path) -> None:
    missing = tmp_path / "missing.mp4"
    ctx = AnalysisContext(job_id="job_123", source_path=missing, surah_hint=None)

    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)

    assert exc_info.value.job_error.code == "SOURCE_MEDIA_MISSING"
    assert exc_info.value.job_error.stage == JobStatus.VALIDATING_MEDIA
    assert exc_info.value.job_error.retryable is False


def test_run_analysis_maps_ffprobe_unavailable_and_probe_error(
    tmp_path: Path, monkeypatch
) -> None:
    source = tmp_path / "input.mp4"
    source.write_bytes(b"video")

    def raise_unavailable(_p: Path) -> ProbeResult:
        raise MediaToolUnavailableError("missing ffprobe")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.probe_media", raise_unavailable)
    ctx = AnalysisContext(job_id="job_123", source_path=source, surah_hint=None)
    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)
    assert exc_info.value.job_error.code == "FFMPEG_UNAVAILABLE"
    assert exc_info.value.job_error.stage == JobStatus.VALIDATING_MEDIA
    assert exc_info.value.job_error.retryable is False

    def raise_probe_error(_p: Path) -> ProbeResult:
        raise MediaProbeError("corrupt")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.probe_media", raise_probe_error)
    with pytest.raises(PipelineError) as exc_info2:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)
    assert exc_info2.value.job_error.code == "UNSUPPORTED_MEDIA"
    assert exc_info2.value.job_error.stage == JobStatus.VALIDATING_MEDIA
    assert exc_info2.value.job_error.retryable is False


def test_run_analysis_maps_extraction_timeout_to_retryable_failure(
    tmp_path: Path, monkeypatch
) -> None:
    source = tmp_path / "input.mp4"
    source.write_bytes(b"video")

    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.probe_media", lambda _p: _sample_probe()
    )

    def raise_timeout(_src: Path, _dst: Path) -> None:
        raise subprocess.TimeoutExpired(cmd=["ffmpeg"], timeout=1)

    monkeypatch.setattr("app.pipeline.analysis_pipeline.extract_audio", raise_timeout)
    ctx = AnalysisContext(job_id="job_123", source_path=source, surah_hint=None)
    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)

    assert exc_info.value.job_error.code == "AUDIO_EXTRACTION_FAILED"
    assert exc_info.value.job_error.stage == JobStatus.EXTRACTING_AUDIO
    assert exc_info.value.job_error.retryable is True

    def raise_extract_err(_src: Path, _dst: Path) -> None:
        raise AudioExtractionError("bad wav")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.extract_audio", raise_extract_err)
    with pytest.raises(PipelineError) as exc_info2:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)

    assert exc_info2.value.job_error.code == "AUDIO_EXTRACTION_FAILED"
    assert exc_info2.value.job_error.stage == JobStatus.EXTRACTING_AUDIO
    assert exc_info2.value.job_error.retryable is False


def _run_to_vad(tmp_path: Path, monkeypatch):
    source = tmp_path / "input.mp4"
    source.write_bytes(b"video")
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.probe_media", lambda _p: _sample_probe()
    )
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.extract_audio", lambda _s, d: d.write_bytes(b"wav")
    )
    return AnalysisContext(job_id="job_123", source_path=source, surah_hint=None)


def test_vad_model_unavailable_maps_to_safe_error(tmp_path: Path, monkeypatch) -> None:
    ctx = _run_to_vad(tmp_path, monkeypatch)

    def boom():
        raise VadModelUnavailableError("C:/secret/path missing")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.get_voice_activity_detector", boom)
    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)
    err = exc_info.value.job_error
    assert (err.code, err.stage, err.retryable) == (
        "VAD_UNAVAILABLE",
        JobStatus.DETECTING_SPEECH,
        False,
    )
    assert "secret" not in err.message


def test_vad_inference_error_maps_to_vad_failed(tmp_path: Path, monkeypatch) -> None:
    ctx = _run_to_vad(tmp_path, monkeypatch)
    monkeypatch.setattr("app.pipeline.analysis_pipeline.get_voice_activity_detector", lambda: object())

    def fail(*_a, **_k):
        raise VadInferenceError("C:/secret/audio.wav unreadable")

    monkeypatch.setattr("app.pipeline.analysis_pipeline.detect_speech_regions", fail)
    with pytest.raises(PipelineError) as exc_info:
        run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)
    err = exc_info.value.job_error
    assert (err.code, err.stage) == ("VAD_FAILED", JobStatus.DETECTING_SPEECH)
    assert "secret" not in err.message


def test_zero_speech_regions_still_yields_valid_result(tmp_path: Path, monkeypatch) -> None:
    ctx = _run_to_vad(tmp_path, monkeypatch)
    _patch_vad(monkeypatch, regions=[])
    result = run_analysis(ctx, lambda _s: None, stage_delay_s=0.0)
    assert isinstance(result, QuranDetectionResult)
    assert result.diagnostics.speech_region_count == 0
