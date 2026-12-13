from typing import Any, Dict, Optional, Union

from app.config import settings
from app.errors import PipelineError
from app.media.ffprobe import ProbeResult
from app.schemas import ExportStatus, JobError, JobStatus, MediaMetadata


def media_error(
    code: str,
    message: str,
    stage: Union[JobStatus, ExportStatus],
    retryable: bool,
    details: Optional[Dict[str, Any]] = None,
) -> PipelineError:
    """Builds a PipelineError carrying a safe, contract-compliant JobError."""
    return PipelineError(
        JobError(
            code=code,
            message=message,
            stage=stage,
            retryable=retryable,
            details=details,
        )
    )


def validate_probe(
    probe: ProbeResult,
    max_duration_ms: Optional[int] = None,
) -> None:
    """Validates probed media against duration and audio stream requirements."""
    limit = max_duration_ms if max_duration_ms is not None else settings.max_media_duration_ms

    if probe.duration_ms <= 0:
        raise media_error(
            code="UNSUPPORTED_MEDIA",
            message="Media duration must be greater than zero.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        )

    if probe.duration_ms > limit:
        raise media_error(
            code="MEDIA_TOO_LONG",
            message="Media exceeds the maximum supported duration.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
            details={"durationMs": probe.duration_ms, "maxDurationMs": limit},
        )

    if not probe.has_audio:
        raise media_error(
            code="MEDIA_HAS_NO_AUDIO",
            message="Media does not contain an audio track.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        )

    if probe.sample_rate is None or probe.channels is None:
        raise media_error(
            code="UNSUPPORTED_MEDIA",
            message="Audio stream metadata is incomplete or invalid.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        )


def to_media_metadata(probe: ProbeResult, container: str) -> MediaMetadata:
    """Converts a validated ProbeResult into the shared MediaMetadata contract."""
    if not probe.has_audio or probe.sample_rate is None or probe.channels is None:
        raise ValueError("Cannot build MediaMetadata without validated audio metadata")

    clean_container = container.lstrip(".").lower() or "unknown"
    return MediaMetadata(
        duration_ms=probe.duration_ms,
        width=probe.display_width,
        height=probe.display_height,
        fps=probe.fps,
        container=clean_container,
        video_codec=probe.video_codec,
        audio_codec=probe.audio_codec or "unknown",
        sample_rate=probe.sample_rate,
        channels=probe.channels,
    )
