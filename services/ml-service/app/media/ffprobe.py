from dataclasses import dataclass
from fractions import Fraction
import json
import logging
import math
from pathlib import Path
import subprocess
from typing import Any, Optional

from app.config import settings
from app.rendering.frame_size import (
    UnsupportedRotation,
    compute_display_size,
    normalize_rotation,
    parse_ratio,
)

logger = logging.getLogger(__name__)

_STDERR_LOG_LIMIT = 2048


class MediaToolUnavailableError(RuntimeError):
    """Raised when the required FFmpeg/ffprobe binary cannot be executed."""


class MediaProbeError(RuntimeError):
    """Raised when media probing fails or produces unusable stream metadata."""


@dataclass(frozen=True)
class ProbeResult:
    duration_ms: int
    coded_width: int
    coded_height: int
    display_width: int
    display_height: int
    rotation: int
    sample_aspect_ratio: Optional[Fraction]
    fps: float
    video_codec: str
    audio_codec: Optional[str]
    sample_rate: Optional[int]
    channels: Optional[int]
    has_audio: bool


def _truncate_stderr(stderr: Optional[str]) -> str:
    if not stderr:
        return ""
    if len(stderr) <= _STDERR_LOG_LIMIT:
        return stderr
    return stderr[:_STDERR_LOG_LIMIT] + "...(truncated)"


def run_ffprobe(
    path: Path,
    ffprobe_path: Optional[str] = None,
    timeout_s: Optional[int] = None,
) -> dict[str, Any]:
    """Runs ffprobe with JSON output and returns the parsed dictionary."""
    binary = ffprobe_path or settings.ffprobe_path
    timeout = timeout_s if timeout_s is not None else settings.ffprobe_timeout_s
    cmd = [
        binary,
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]

    try:
        proc = subprocess.run(
            cmd,
            shell=False,
            timeout=timeout,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except FileNotFoundError as exc:
        raise MediaToolUnavailableError(f"ffprobe binary not found: {binary}") from exc

    if proc.returncode != 0:
        logger.warning(
            "ffprobe failed (exit=%s): %s",
            proc.returncode,
            _truncate_stderr(proc.stderr),
        )
        raise MediaProbeError(f"ffprobe exited with status {proc.returncode}")

    try:
        parsed = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        logger.warning("ffprobe returned invalid JSON: %s", exc)
        raise MediaProbeError("ffprobe returned invalid JSON") from exc

    if not isinstance(parsed, dict):
        raise MediaProbeError("ffprobe output must be a JSON object")

    return parsed


def _parse_positive_int(value: Any, field_name: str) -> int:
    if isinstance(value, bool) or value is None:
        raise MediaProbeError(f"Missing or invalid {field_name}")
    try:
        num = int(value)
    except (TypeError, ValueError) as exc:
        raise MediaProbeError(f"Invalid {field_name}: {value!r}") from exc
    if num <= 0:
        raise MediaProbeError(f"{field_name} must be positive, got {num}")
    return num


def _parse_optional_positive_int(value: Any) -> Optional[int]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        num = int(value)
    except (TypeError, ValueError):
        return None
    return num if num > 0 else None


def _extract_rotation(video_stream: dict[str, Any]) -> int:
    side_data = video_stream.get("side_data_list")
    if isinstance(side_data, list):
        for entry in side_data:
            if isinstance(entry, dict) and entry.get("rotation") is not None:
                try:
                    return normalize_rotation(float(entry["rotation"]))
                except (TypeError, ValueError, UnsupportedRotation) as exc:
                    raise MediaProbeError("Unsupported video rotation metadata") from exc

    tags = video_stream.get("tags")
    if isinstance(tags, dict) and tags.get("rotate") is not None:
        try:
            return normalize_rotation(float(tags["rotate"]))
        except (TypeError, ValueError, UnsupportedRotation) as exc:
            raise MediaProbeError("Unsupported video rotation tag") from exc

    return 0


def _extract_duration_ms(data: dict[str, Any], video_stream: dict[str, Any]) -> int:
    fmt = data.get("format")
    raw_duration = None
    if isinstance(fmt, dict) and fmt.get("duration") is not None:
        raw_duration = fmt.get("duration")
    elif video_stream.get("duration") is not None:
        raw_duration = video_stream.get("duration")

    if raw_duration is None or isinstance(raw_duration, bool):
        raise MediaProbeError("Media duration is missing")

    try:
        seconds = float(raw_duration)
    except (TypeError, ValueError) as exc:
        raise MediaProbeError("Media duration is unparsable") from exc

    if not math.isfinite(seconds) or seconds < 0:
        raise MediaProbeError("Media duration is invalid")

    return int(round(seconds * 1000))


def parse_probe_output(data: dict[str, Any]) -> ProbeResult:
    """Pure parser converting ffprobe JSON output into a normalized ProbeResult."""
    if not isinstance(data, dict):
        raise MediaProbeError("Probe output must be a dictionary")

    streams = data.get("streams")
    if not isinstance(streams, list):
        raise MediaProbeError("Probe output missing streams list")

    video_stream: Optional[dict[str, Any]] = None
    audio_stream: Optional[dict[str, Any]] = None

    for stream in streams:
        if not isinstance(stream, dict):
            continue
        codec_type = stream.get("codec_type")
        if codec_type == "video" and video_stream is None:
            disposition = stream.get("disposition")
            attached_pic = (
                disposition.get("attached_pic", 0)
                if isinstance(disposition, dict)
                else 0
            )
            if not attached_pic:
                video_stream = stream
        elif codec_type == "audio" and audio_stream is None:
            audio_stream = stream

    if video_stream is None:
        raise MediaProbeError("No primary video stream found")

    coded_width = _parse_positive_int(video_stream.get("width"), "width")
    coded_height = _parse_positive_int(video_stream.get("height"), "height")

    fps_frac = parse_ratio(video_stream.get("avg_frame_rate")) or parse_ratio(
        video_stream.get("r_frame_rate")
    )
    if fps_frac is None:
        raise MediaProbeError("Unparsable video frame rate")
    fps = round(float(fps_frac), 3)
    if not math.isfinite(fps) or fps <= 0:
        raise MediaProbeError("Invalid video frame rate")

    sar = parse_ratio(video_stream.get("sample_aspect_ratio"))
    rotation = _extract_rotation(video_stream)
    display_width, display_height = compute_display_size(
        coded_width, coded_height, sar, rotation
    )
    duration_ms = _extract_duration_ms(data, video_stream)

    video_codec = str(video_stream.get("codec_name") or "unknown")
    has_audio = audio_stream is not None
    audio_codec = (
        str(audio_stream.get("codec_name") or "unknown") if audio_stream else None
    )
    sample_rate = (
        _parse_optional_positive_int(audio_stream.get("sample_rate"))
        if audio_stream
        else None
    )
    channels = (
        _parse_optional_positive_int(audio_stream.get("channels"))
        if audio_stream
        else None
    )

    return ProbeResult(
        duration_ms=duration_ms,
        coded_width=coded_width,
        coded_height=coded_height,
        display_width=display_width,
        display_height=display_height,
        rotation=rotation,
        sample_aspect_ratio=sar,
        fps=fps,
        video_codec=video_codec,
        audio_codec=audio_codec,
        sample_rate=sample_rate,
        channels=channels,
        has_audio=has_audio,
    )


def probe_media(
    path: Path,
    ffprobe_path: Optional[str] = None,
    timeout_s: Optional[int] = None,
) -> ProbeResult:
    """Runs ffprobe on a media file and returns its parsed ProbeResult."""
    data = run_ffprobe(path, ffprobe_path=ffprobe_path, timeout_s=timeout_s)
    return parse_probe_output(data)
