import os
from pathlib import Path
import shutil

from fastapi import APIRouter

from app.config import settings
from app.schemas import MlHealth

router = APIRouter(tags=["health"])


def _binary_available(binary: str) -> bool:
    if not binary:
        return False
    return shutil.which(binary) is not None or Path(binary).is_file()


@router.get("/health")
def health_check() -> dict:
    data_root = settings.resolve_data_root()
    workspace_ok = data_root.is_dir() and os.access(data_root, os.W_OK)
    ffmpeg_ok = _binary_available(settings.ffmpeg_path) and _binary_available(
        settings.ffprobe_path
    )
    all_ok = workspace_ok and ffmpeg_ok
    health = MlHealth(
        status="ok" if all_ok else "degraded",
        service="ml-service",
        components={"workspace": workspace_ok, "ffmpeg": ffmpeg_ok},
    )
    return health.model_dump(by_alias=True, mode="json")
