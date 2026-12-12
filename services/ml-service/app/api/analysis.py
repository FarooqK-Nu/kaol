import re
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.media.workspace import InvalidRefError, resolve_job_source_ref
from app.pipeline import AnalysisContext, run_analysis
from app.schemas import AnalyzeRequest
from app.tasks import TaskAlreadyRunningError, TaskRegistry

JOB_ID_PATTERN = re.compile(r"^job_[A-Za-z0-9_-]+$")

router = APIRouter(prefix="/v1/analysis", tags=["analysis"])


def get_task_registry(request: Request) -> TaskRegistry:
    return request.app.state.task_registry


@router.post("", status_code=202)
def start_analysis(
    body: AnalyzeRequest,
    registry: TaskRegistry = Depends(get_task_registry),
) -> JSONResponse:
    try:
        source_path = resolve_job_source_ref(body.job_id, body.source_ref)
    except InvalidRefError:
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "INVALID_REF",
                    "message": "Invalid source media reference.",
                }
            },
        )

    ctx = AnalysisContext(
        job_id=body.job_id,
        source_path=source_path,
        surah_hint=body.surah_hint,
    )

    try:
        registry.start(body.job_id, lambda report: run_analysis(ctx, report))
    except TaskAlreadyRunningError:
        return JSONResponse(
            status_code=409,
            content={
                "error": {
                    "code": "TASK_ALREADY_RUNNING",
                    "message": "Analysis task is already running for this job.",
                }
            },
        )

    return JSONResponse(
        status_code=202,
        content={"jobId": body.job_id, "stage": "queued"},
    )


@router.get("/{job_id}")
def get_analysis_status(
    job_id: str,
    registry: TaskRegistry = Depends(get_task_registry),
) -> JSONResponse:
    if not JOB_ID_PATTERN.match(job_id):
        return JSONResponse(
            status_code=404,
            content={
                "error": {
                    "code": "TASK_NOT_FOUND",
                    "message": "Analysis task was not found.",
                }
            },
        )

    status = registry.get_status(job_id)
    if status is None:
        return JSONResponse(
            status_code=404,
            content={
                "error": {
                    "code": "TASK_NOT_FOUND",
                    "message": "Analysis task was not found.",
                }
            },
        )

    return JSONResponse(
        status_code=200,
        content=status.model_dump(by_alias=True, exclude_none=True, mode="json"),
    )
