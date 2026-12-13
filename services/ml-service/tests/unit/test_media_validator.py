from fractions import Fraction

import pytest

from app.errors import PipelineError
from app.media.ffprobe import ProbeResult
from app.media.validator import to_media_metadata, validate_probe
from app.schemas import JobStatus, MediaMetadata


def _make_probe(**overrides) -> ProbeResult:
    defaults = dict(
        duration_ms=12_000,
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
    defaults.update(overrides)
    return ProbeResult(**defaults)


def test_validate_probe_no_audio_raises_media_has_no_audio() -> None:
    probe = _make_probe(has_audio=False, audio_codec=None, sample_rate=None, channels=None)
    with pytest.raises(PipelineError) as exc_info:
        validate_probe(probe, max_duration_ms=60_000)

    err = exc_info.value.job_error
    assert err.code == "MEDIA_HAS_NO_AUDIO"
    assert err.stage == JobStatus.VALIDATING_MEDIA
    assert err.retryable is False


def test_validate_probe_zero_duration_raises_unsupported_media() -> None:
    probe = _make_probe(duration_ms=0)
    with pytest.raises(PipelineError) as exc_info:
        validate_probe(probe, max_duration_ms=60_000)

    err = exc_info.value.job_error
    assert err.code == "UNSUPPORTED_MEDIA"
    assert err.stage == JobStatus.VALIDATING_MEDIA
    assert err.retryable is False


def test_validate_probe_over_limit_raises_media_too_long_with_details() -> None:
    probe = _make_probe(duration_ms=90_000)
    with pytest.raises(PipelineError) as exc_info:
        validate_probe(probe, max_duration_ms=60_000)

    err = exc_info.value.job_error
    assert err.code == "MEDIA_TOO_LONG"
    assert err.stage == JobStatus.VALIDATING_MEDIA
    assert err.retryable is False
    assert err.details == {"durationMs": 90_000, "maxDurationMs": 60_000}


def test_to_media_metadata_uses_displayed_dimensions_and_container() -> None:
    probe = _make_probe(display_width=1080, display_height=1920)
    validate_probe(probe, max_duration_ms=60_000)
    meta = to_media_metadata(probe, ".MP4")

    assert isinstance(meta, MediaMetadata)
    assert meta.width == 1080
    assert meta.height == 1920
    assert meta.container == "mp4"
    assert meta.duration_ms == 12_000
    assert meta.fps == 30.0
    assert meta.video_codec == "h264"
    assert meta.audio_codec == "aac"
    assert meta.sample_rate == 48000
    assert meta.channels == 2
