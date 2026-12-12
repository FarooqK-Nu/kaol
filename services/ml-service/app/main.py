import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import analysis_router, health_router
from app.config import settings
from app.tasks import TaskRegistry

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    registry = TaskRegistry(
        max_workers=settings.analysis_max_workers,
        retention_s=float(settings.ml_task_retention_s),
    )
    app.state.task_registry = registry
    try:
        yield
    finally:
        registry.shutdown()


app = FastAPI(
    title="Kaol ML Service",
    description="Internal ML service invoked by Node.js API (No direct browser access)",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(health_router)
app.include_router(analysis_router)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request,
    _exc: RequestValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "INVALID_REQUEST",
                "message": "Request validation failed.",
            }
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error in ML service: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An internal error occurred.",
            }
        },
    )
