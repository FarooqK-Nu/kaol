import logging
import os
from pathlib import Path
import subprocess
from typing import Optional
import uuid
import wave

from app.config import settings
from app.media.ffprobe import MediaToolUnavailableError

logger = logging.getLogger(__name__)

_STDERR_LOG_LIMIT = 2048


class AudioExtractionError(RuntimeError):
    """Raised when FFmpeg audio extraction or WAV verification fails."""


def _truncate_stderr(stderr: Optional[str]) -> str:
    if not stderr:
        return ""
    if len(stderr) <= _STDERR_LOG_LIMIT:
        return stderr
    return stderr[:_STDERR_LOG_LIMIT] + "...(truncated)"


def verify_wav(path: Path) -> None:
    """Verifies that path is a non-empty 16 kHz, 16-bit mono PCM WAV file."""
    try:
        with wave.open(str(path), "rb") as wf:
            channels = wf.getnchannels()
            sample_rate = wf.getframerate()
            sample_width = wf.getsampwidth()
            frame_count = wf.getnframes()
    except (wave.Error, EOFError, OSError) as exc:
        raise AudioExtractionError("Extracted file is not a valid WAV") from exc

    if channels != 1:
        raise AudioExtractionError(f"Expected mono WAV (1 channel), got {channels}")
    if sample_rate != 16000:
        raise AudioExtractionError(f"Expected 16000 Hz WAV, got {sample_rate}")
    if sample_width != 2:
        raise AudioExtractionError(f"Expected 16-bit PCM WAV (2 bytes), got {sample_width}")
    if frame_count <= 0:
        raise AudioExtractionError("Extracted WAV contains zero audio frames")


def extract_audio(
    source_path: Path,
    target_path: Path,
    ffmpeg_path: Optional[str] = None,
    timeout_s: Optional[int] = None,
) -> None:
    """
    Extracts a 16 kHz mono 16-bit PCM WAV from source_path and atomically
    moves it to target_path. Cleans up any temporary file on failure.
    """
    binary = ffmpeg_path or settings.ffmpeg_path
    timeout = timeout_s if timeout_s is not None else settings.audio_extraction_timeout_s

    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.parent / f".audio.{uuid.uuid4().hex}.tmp.wav"

    cmd = [
        binary,
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(source_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        str(tmp_path),
    ]

    try:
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
            raise MediaToolUnavailableError(f"ffmpeg binary not found: {binary}") from exc

        if proc.returncode != 0:
            logger.warning(
                "ffmpeg audio extraction failed (exit=%s): %s",
                proc.returncode,
                _truncate_stderr(proc.stderr),
            )
            raise AudioExtractionError(f"ffmpeg exited with status {proc.returncode}")

        verify_wav(tmp_path)
        os.replace(tmp_path, target_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
