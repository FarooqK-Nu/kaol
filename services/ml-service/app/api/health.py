import os

from fastapi import APIRouter

from app.config import settings
from app.schemas import MlHealth

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    data_root = settings.resolve_data_root()
    workspace_ok = data_root.is_dir() and os.access(data_root, os.W_OK)
    health = MlHealth(
        status="ok" if workspace_ok else "degraded",
        service="ml-service",
        components={"workspace": workspace_ok},
    )
    return health.model_dump(by_alias=True, mode="json")
