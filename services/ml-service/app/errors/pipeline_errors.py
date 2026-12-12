from typing import Union

from app.schemas import ExportStatus, JobError, JobStatus


class PipelineError(Exception):
    """Typed pipeline failure carrying a safe, contract-compliant JobError."""

    def __init__(self, job_error: JobError) -> None:
        super().__init__(job_error.message)
        self.job_error = job_error


def to_safe_job_error(exc: Exception, stage: Union[JobStatus, ExportStatus]) -> JobError:
    """
    Converts any exception into a safe JobError without leaking stack traces,
    file paths, or internal exception messages.
    """
    if isinstance(exc, PipelineError):
        return exc.job_error

    return JobError(
        code="INTERNAL_ERROR",
        message="An unexpected error occurred during processing.",
        stage=stage,
        retryable=False,
    )
