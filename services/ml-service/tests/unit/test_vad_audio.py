import wave
from pathlib import Path

import numpy as np
import pytest

from app.vad.audio import load_wav_mono_16k
from app.vad.interfaces import VadInferenceError


def write_wav(path: Path, samples: np.ndarray, rate=16000, channels=1, width=2) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        w.writeframes(samples.tobytes())


def test_loads_mono_16k_as_float32(tmp_path: Path) -> None:
    path = tmp_path / "a.wav"
    write_wav(path, np.array([0, 16384, -32768], dtype="<i2"))
    audio = load_wav_mono_16k(path)
    assert audio.dtype == np.float32
    assert audio.tolist() == [0.0, 0.5, -1.0]


@pytest.mark.parametrize("kwargs", [{"channels": 2}, {"rate": 44100}])
def test_rejects_wrong_format(tmp_path: Path, kwargs) -> None:
    path = tmp_path / "a.wav"
    write_wav(path, np.zeros(100, dtype="<i2"), **kwargs)
    with pytest.raises(VadInferenceError):
        load_wav_mono_16k(path)


def test_rejects_8bit_and_missing(tmp_path: Path) -> None:
    path = tmp_path / "a.wav"
    write_wav(path, np.zeros(100, dtype="u1"), width=1)
    with pytest.raises(VadInferenceError):
        load_wav_mono_16k(path)
    with pytest.raises(VadInferenceError):
        load_wav_mono_16k(tmp_path / "missing.wav")
