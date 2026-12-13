import logging
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, List, Optional, Tuple

from app.config import settings
from app.media.ffmpeg import AudioExtractionError, extract_audio
from app.media.ffprobe import MediaProbeError, MediaToolUnavailableError, probe_media
from app.media.validator import media_error, to_media_metadata, validate_probe
from app.media.workspace import AUDIO_FILENAME
from app.schemas import (
    DetectionDiagnostics,
    JobStatus,
    MediaMetadata,
    QuranDetectionResult,
)
from app.tasks import StageReporter
from app.vad import (
    SpeechRegion,
    VadConfig,
    VadInferenceError,
    VadModelUnavailableError,
    detect_speech_regions,
)
from app.vad.silero import get_voice_activity_detector

logger = logging.getLogger(__name__)


@dataclass
class AnalysisContext:
    job_id: str
    source_path: Path
    surah_hint: Optional[int]
    media: Optional[MediaMetadata] = None
    audio_path: Optional[Path] = None
    speech_regions: Optional[List[SpeechRegion]] = None


AnalysisStep = Tuple[JobStatus, Callable[[AnalysisContext], None]]


def _sleep_delay(delay_s: float) -> None:
    if delay_s > 0:
        time.sleep(delay_s)


def validate_media_step(ctx: AnalysisContext) -> None:
    """Probes source media with ffprobe, validates constraints, and populates ctx.media."""
    if not ctx.source_path.is_file():
        raise media_error(
            code="SOURCE_MEDIA_MISSING",
            message="Source media file was not found.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        )

    try:
        probe = probe_media(ctx.source_path)
    except MediaToolUnavailableError as exc:
        raise media_error(
            code="FFMPEG_UNAVAILABLE",
            message="Media inspection tool is unavailable.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise media_error(
            code="UNSUPPORTED_MEDIA",
            message="Media inspection timed out.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=True,
        ) from exc
    except MediaProbeError as exc:
        raise media_error(
            code="UNSUPPORTED_MEDIA",
            message="Media file could not be read or is unsupported.",
            stage=JobStatus.VALIDATING_MEDIA,
            retryable=False,
        ) from exc

    validate_probe(probe)
    container = ctx.source_path.suffix.lstrip(".").lower() or "unknown"
    ctx.media = to_media_metadata(probe, container)


def extract_audio_step(ctx: AnalysisContext) -> None:
    """Extracts a 16 kHz mono PCM WAV into the job directory and sets ctx.audio_path."""
    target = ctx.source_path.parent / AUDIO_FILENAME
    try:
        extract_audio(ctx.source_path, target)
    except MediaToolUnavailableError as exc:
        raise media_error(
            code="FFMPEG_UNAVAILABLE",
            message="Audio extraction tool is unavailable.",
            stage=JobStatus.EXTRACTING_AUDIO,
            retryable=False,
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise media_error(
            code="AUDIO_EXTRACTION_FAILED",
            message="Audio extraction timed out.",
            stage=JobStatus.EXTRACTING_AUDIO,
            retryable=True,
        ) from exc
    except AudioExtractionError as exc:
        raise media_error(
            code="AUDIO_EXTRACTION_FAILED",
            message="Audio extraction failed.",
            stage=JobStatus.EXTRACTING_AUDIO,
            retryable=False,
        ) from exc

    ctx.audio_path = target


def detect_speech_step(ctx: AnalysisContext) -> None:
    """Runs VAD on audio.wav and sets ctx.speech_regions."""
    if ctx.audio_path is None:
        raise media_error(
            code="VAD_FAILED",
            message="Speech detection failed.",
            stage=JobStatus.DETECTING_SPEECH,
            retryable=False,
        )
    try:
        detector = get_voice_activity_detector()
        ctx.speech_regions = detect_speech_regions(
            ctx.audio_path, detector, VadConfig.from_settings(settings)
        )
    except VadModelUnavailableError as exc:
        raise media_error(
            code="VAD_UNAVAILABLE",
            message="Speech detection model is unavailable.",
            stage=JobStatus.DETECTING_SPEECH,
            retryable=False,
        ) from exc
    except VadInferenceError as exc:
        logger.error("VAD failed for %s: %s", ctx.job_id, exc)
        raise media_error(
            code="VAD_FAILED",
            message="Speech detection failed.",
            stage=JobStatus.DETECTING_SPEECH,
            retryable=False,
        ) from exc

    regions = ctx.speech_regions
    logger.info(
        "VAD %s: %d regions, %d ms speech, longest %d ms",
        ctx.job_id,
        len(regions),
        sum(r.duration_ms for r in regions),
        max((r.duration_ms for r in regions), default=0),
    )


def build_analysis_steps(stage_delay_s: float = 0.0) -> List[AnalysisStep]:
    """Returns the ordered analysis pipeline stages."""
    return [
        (JobStatus.VALIDATING_MEDIA, validate_media_step),
        (JobStatus.EXTRACTING_AUDIO, extract_audio_step),
        (JobStatus.DETECTING_SPEECH, detect_speech_step),
        (JobStatus.TRANSCRIBING, lambda _ctx: _sleep_delay(stage_delay_s)),
        (JobStatus.MATCHING_AYAHS, lambda _ctx: _sleep_delay(stage_delay_s)),
    ]


def run_analysis(
    ctx: AnalysisContext,
    report_stage: StageReporter,
    stage_delay_s: Optional[float] = None,
) -> QuranDetectionResult:
    """Executes all analysis stages in order and returns a valid QuranDetectionResult."""
    delay = (
        settings.analysis_stub_stage_delay_ms / 1000.0
        if stage_delay_s is None
        else stage_delay_s
    )

    for stage, step_fn in build_analysis_steps(delay):
        report_stage(stage)
        step_fn(ctx)

    assert ctx.media is not None
    return QuranDetectionResult(
        schema_version="2.0",
        job_id=ctx.job_id,
        asr_model="stub",
        surah_hint=ctx.surah_hint,
        media=ctx.media,
        segments=[],
        diagnostics=DetectionDiagnostics(
            speech_region_count=len(ctx.speech_regions or []),
            unmatched_region_count=0,
            low_confidence_segment_ids=[],
        ),
    )
