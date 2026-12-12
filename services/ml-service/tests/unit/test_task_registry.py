import threading
import time

import pytest

from app.errors import PipelineError
from app.schemas import (
    DetectionDiagnostics,
    JobError,
    JobStatus,
    MediaMetadata,
    QuranDetectionResult,
)
from app.tasks import StageReporter, TaskAlreadyRunningError, TaskRegistry


def _dummy_result(job_id: str) -> QuranDetectionResult:
    return QuranDetectionResult(
        schema_version="2.0",
        job_id=job_id,
        asr_model="stub",
        surah_hint=None,
        media=MediaMetadata(
            duration_ms=0,
            width=1920,
            height=1080,
            fps=30.0,
            container="mp4",
            video_codec="h264",
            audio_codec="aac",
            sample_rate=44100,
            channels=2,
        ),
        segments=[],
        diagnostics=DetectionDiagnostics(
            speech_region_count=0,
            unmatched_region_count=0,
            low_confidence_segment_ids=[],
        ),
    )


def _wait_until_terminal(registry: TaskRegistry, task_id: str, timeout: float = 2.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        status = registry.get_status(task_id)
        if status and status.stage in (JobStatus.READY_FOR_REVIEW, JobStatus.FAILED):
            return status
        time.sleep(0.01)
    raise AssertionError(f"Task {task_id} did not settle within {timeout}s")


def test_registry_runs_stages_and_completes() -> None:
    registry = TaskRegistry(max_workers=1)
    seen_stages: list[JobStatus] = []

    def work(report: StageReporter) -> QuranDetectionResult:
        for stage in (
            JobStatus.VALIDATING_MEDIA,
            JobStatus.EXTRACTING_AUDIO,
            JobStatus.DETECTING_SPEECH,
            JobStatus.TRANSCRIBING,
            JobStatus.MATCHING_AYAHS,
        ):
            report(stage)
            seen_stages.append(stage)
        return _dummy_result("job_1")

    try:
        registry.start("job_1", work)
        status = _wait_until_terminal(registry, "job_1")
        assert status.stage == JobStatus.READY_FOR_REVIEW
        assert status.result is not None
        assert status.result.job_id == "job_1"
        assert seen_stages == [
            JobStatus.VALIDATING_MEDIA,
            JobStatus.EXTRACTING_AUDIO,
            JobStatus.DETECTING_SPEECH,
            JobStatus.TRANSCRIBING,
            JobStatus.MATCHING_AYAHS,
        ]
    finally:
        registry.shutdown()


def test_registry_rejects_duplicate_active_start_and_allows_after_terminal() -> None:
    registry = TaskRegistry(max_workers=1)
    gate = threading.Event()

    def slow_work(_report: StageReporter) -> QuranDetectionResult:
        gate.wait(timeout=2.0)
        return _dummy_result("job_2")

    try:
        registry.start("job_2", slow_work)
        with pytest.raises(TaskAlreadyRunningError):
            registry.start("job_2", slow_work)

        gate.set()
        settled = _wait_until_terminal(registry, "job_2")
        assert settled.stage == JobStatus.READY_FOR_REVIEW

        # Restarting after terminal state is allowed (used by redetect)
        registry.start("job_2", lambda _r: _dummy_result("job_2"))
        settled_again = _wait_until_terminal(registry, "job_2")
        assert settled_again.stage == JobStatus.READY_FOR_REVIEW
    finally:
        gate.set()
        registry.shutdown()


def test_registry_maps_pipeline_error() -> None:
    registry = TaskRegistry(max_workers=1)

    def failing_work(report: StageReporter) -> QuranDetectionResult:
        report(JobStatus.VALIDATING_MEDIA)
        raise PipelineError(
            JobError(
                code="SOURCE_MEDIA_MISSING",
                message="Source media file was not found.",
                stage=JobStatus.VALIDATING_MEDIA,
                retryable=False,
            )
        )

    try:
        registry.start("job_err", failing_work)
        status = _wait_until_terminal(registry, "job_err")
        assert status.stage == JobStatus.FAILED
        assert status.error is not None
        assert status.error.code == "SOURCE_MEDIA_MISSING"
        assert status.error.stage == JobStatus.VALIDATING_MEDIA
        assert status.error.retryable is False
    finally:
        registry.shutdown()


def test_registry_sanitizes_unexpected_exception() -> None:
    registry = TaskRegistry(max_workers=1)

    def crash_work(report: StageReporter) -> QuranDetectionResult:
        report(JobStatus.TRANSCRIBING)
        raise RuntimeError("secret internal path /var/secrets/model.pt")

    try:
        registry.start("job_crash", crash_work)
        status = _wait_until_terminal(registry, "job_crash")
        assert status.stage == JobStatus.FAILED
        assert status.error is not None
        assert status.error.code == "INTERNAL_ERROR"
        assert status.error.stage == JobStatus.TRANSCRIBING
        assert status.error.retryable is False
        assert "secret" not in status.error.message
        assert "Traceback" not in status.error.message
    finally:
        registry.shutdown()


def test_registry_evicts_expired_terminal_records() -> None:
    now = [100.0]
    registry = TaskRegistry(max_workers=1, retention_s=10.0, clock=lambda: now[0])

    try:
        registry.start("job_old", lambda _r: _dummy_result("job_old"))
        status = _wait_until_terminal(registry, "job_old")
        assert status.stage == JobStatus.READY_FOR_REVIEW

        now[0] = 115.0
        assert registry.get_status("job_old") is None
    finally:
        registry.shutdown()
