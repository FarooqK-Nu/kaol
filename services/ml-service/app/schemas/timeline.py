from pydantic import Field

from .base import AppBaseModel

MAX_DARK_OVERLAY_OPACITY = 0.9


class VisualStyleSettings(AppBaseModel):
    dark_overlay_enabled: bool = True
    dark_overlay_opacity: float = Field(0.55, ge=0.0, le=MAX_DARK_OVERLAY_OPACITY)
    vignette_enabled: bool = False
    blur_enabled: bool = False
