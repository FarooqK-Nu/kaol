import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Callable, Dict, Optional, Union

from app.errors import PipelineError, to_safe_job_error
from app.schemas import (
    ExportArtifact,
    ExportStatus,
    JobError,
    JobStatus,
    MlTaskStatus,
    QuranDetectionResult,
)

logger = logging.getLogger(__name__)

StageReporter = Callable[[Union[JobStatus, ExportStatus]], None]
TaskResult = Union[QuranDetectionResult, ExportArtifact]

TERMINAL_STAGES = frozenset(
    {
        JobStatus.READY_FOR_REVIEW,
        JobStatus.FAILED,
        ExportStatus.COMPLETED,
        ExportStatus.FAILED,
    }
)


class TaskAlreadyRunningError(Exception):
    """Raised when starting a task for a jobId that already has a non-terminal task."""


@dataclass
class TaskRecord:
    task_id: str
    stage: Union[JobStatus, ExportStatus]
    started_at: float
    result: Optional[TaskResult] = None
    error: Optional[JobError] = None
    finished_at: Optional[float] = None


class TaskRegistry:
    """Thread-safe in-process registry and executor for ML analysis/export tasks."""

    def __init__(
        self,
        max_workers: int = 1,
        retention_s: float = 3600.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="ml-task")
        self._lock = threading.Lock()
        self._tasks: Dict[str, TaskRecord] = {}
        self._retention_s = retention_s
        self._clock = clock

    def _evict_expired_locked(self, now: float) -> None:
        expired = [
            task_id
            for task_id, record in self._tasks.items()
            if record.stage in TERMINAL_STAGES
            and record.finished_at is not None
            and (now - record.finished_at) > self._retention_s
        ]
        for task_id in expired:
            del self._tasks[task_id]

    def start(
        self,
        task_id: str,
        run: Callable[[StageReporter], TaskResult],
        completion_stage: Union[JobStatus, ExportStatus] = JobStatus.READY_FOR_REVIEW,
        failure_stage: Union[JobStatus, ExportStatus] = JobStatus.FAILED,
        initial_stage: Union[JobStatus, ExportStatus] = JobStatus.QUEUED,
    ) -> None:
        now = self._clock()
        with self._lock:
            self._evict_expired_locked(now)
            existing = self._tasks.get(task_id)
            if existing is not None and existing.stage not in TERMINAL_STAGES:
                raise TaskAlreadyRunningError(f"Task '{task_id}' is already running.")

            record = TaskRecord(
                task_id=task_id,
                stage=initial_stage,
                started_at=now,
            )
            self._tasks[task_id] = record

        self._executor.submit(
            self._execute_task,
            record,
            run,
            completion_stage,
            failure_stage,
        )

    def _execute_task(
        self,
        record: TaskRecord,
        run: Callable[[StageReporter], TaskResult],
        completion_stage: Union[JobStatus, ExportStatus],
        failure_stage: Union[JobStatus, ExportStatus],
    ) -> None:
        current_stage: Union[JobStatus, ExportStatus] = record.stage

        def report_stage(stage: Union[JobStatus, ExportStatus]) -> None:
            nonlocal current_stage
            current_stage = stage
            with self._lock:
                record.stage = stage

        try:
            result = run(report_stage)
        except PipelineError as exc:
            logger.warning(
                "ML task %s failed with %s at stage %s",
                record.task_id,
                exc.job_error.code,
                exc.job_error.stage,
            )
            with self._lock:
                record.error = exc.job_error
                record.stage = failure_stage
                record.finished_at = self._clock()
        except Exception as exc:
            logger.exception(
                "Unhandled error in ML task %s at stage %s",
                record.task_id,
                current_stage,
            )
            safe_error = to_safe_job_error(exc, current_stage)
            with self._lock:
                record.error = safe_error
                record.stage = failure_stage
                record.finished_at = self._clock()
        else:
            with self._lock:
                record.result = result
                record.stage = completion_stage
                record.finished_at = self._clock()

    def get_status(self, task_id: str) -> Optional[MlTaskStatus]:
        now = self._clock()
        with self._lock:
            self._evict_expired_locked(now)
            record = self._tasks.get(task_id)
            if record is None:
                return None
            return MlTaskStatus(
                stage=record.stage,
                result=record.result,
                error=record.error,
            )

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)
