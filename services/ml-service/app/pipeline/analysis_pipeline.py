import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, List, Optional, Tuple

from app.config import settings
from app.errors import PipelineError
from app.schemas import (
    DetectionDiagnostics,
    JobError,
    JobStatus,
    MediaMetadata,
    QuranDetectionResult,
)
from app.tasks import StageReporter


@dataclass
class AnalysisContext:
    job_id: str
    source_path: Path
    surah_hint: Optional[int]
    media: Optional[MediaMetadata] = None


AnalysisStep = Tuple[JobStatus, Callable[[AnalysisContext], None]]


def _sleep_delay(delay_s: float) -> None:
    if delay_s > 0:
        time.sleep(delay_s)


def _stub_validate_media(ctx: AnalysisContext, delay_s: float) -> None:
    if not ctx.source_path.is_file():
        raise PipelineError(
            JobError(
                code="SOURCE_MEDIA_MISSING",
                message="Source media file was not found.",
                stage=JobStatus.VALIDATING_MEDIA,
                retryable=False,
            )
        )
    _sleep_delay(delay_s)
    ctx.media = MediaMetadata(
        duration_ms=0,
        width=1920,
        height=1080,
        fps=30.0,
        container="mp4",
        video_codec="h264",
        audio_codec="aac",
        sample_rate=44100,
        channels=2,
    )


def build_analysis_steps(stage_delay_s: float = 0.0) -> List[AnalysisStep]:
    """Returns the ordered analysis pipeline stages."""
    return [
        (JobStatus.VALIDATING_MEDIA, lambda ctx: _stub_validate_media(ctx, stage_delay_s)),
        (JobStatus.EXTRACTING_AUDIO, lambda _ctx: _sleep_delay(stage_delay_s)),
        (JobStatus.DETECTING_SPEECH, lambda _ctx: _sleep_delay(stage_delay_s)),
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
            speech_region_count=0,
            unmatched_region_count=0,
            low_confidence_segment_ids=[],
        ),
    )
