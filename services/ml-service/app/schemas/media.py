from pydantic import Field

from .base import AppBaseModel


class MediaMetadata(AppBaseModel):
    """ffprobe metadata of the source video. Times are integer milliseconds."""

    duration_ms: int = Field(..., ge=0)
    width: int = Field(..., gt=0)
    height: int = Field(..., gt=0)
    fps: float = Field(..., gt=0)
    container: str
    video_codec: str
    audio_codec: str
    sample_rate: int = Field(..., gt=0)
    channels: int = Field(..., gt=0)
