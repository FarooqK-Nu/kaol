import wave
from pathlib import Path

import numpy as np

from .interfaces import SAMPLE_RATE, VadInferenceError


def load_wav_mono_16k(path: Path) -> np.ndarray:
    """Reads a 16 kHz mono 16-bit PCM WAV into float32 samples in [-1, 1]."""
    try:
        with wave.open(str(path), "rb") as wav:
            channels = wav.getnchannels()
            rate = wav.getframerate()
            width = wav.getsampwidth()
            raw = wav.readframes(wav.getnframes())
    except (OSError, EOFError, wave.Error) as exc:
        raise VadInferenceError("audio file is missing or unreadable") from exc

    if channels != 1 or rate != SAMPLE_RATE or width != 2:
        raise VadInferenceError("audio must be 16 kHz mono 16-bit PCM")

    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
