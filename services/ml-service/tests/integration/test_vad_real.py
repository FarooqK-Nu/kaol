import importlib.util
import os
import shutil
import wave
from pathlib import Path

import numpy as np
import pytest

from app.config import settings
from app.vad import VadConfig, detect_speech_regions
from app.vad.silero import get_voice_activity_detector

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(os.environ.get("RUN_SLOW_TESTS") != "1", reason="set RUN_SLOW_TESTS=1"),
    pytest.mark.skipif(importlib.util.find_spec("silero_vad") is None, reason="silero_vad missing"),
]

RECITATION_CLIP = Path(__file__).parents[1] / "fixtures" / "audio" / "recitation_10s.wav"


def _write_silence(path: Path, seconds: int) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(np.zeros(16000 * seconds, dtype="<i2").tobytes())


def test_silence_yields_no_regions_and_model_loads_once(tmp_path: Path) -> None:
    wav = tmp_path / "silence.wav"
    _write_silence(wav, 3)
    detector = get_voice_activity_detector()
    config = VadConfig.from_settings(settings)
    assert detect_speech_regions(wav, detector, config) == []
    assert get_voice_activity_detector() is detector


@pytest.mark.skipif(not RECITATION_CLIP.is_file(), reason="no local recitation clip")
def test_real_recitation_regions_respect_invariants() -> None:
    config = VadConfig.from_settings(settings)
    regions = detect_speech_regions(RECITATION_CLIP, get_voice_activity_detector(), config)
    assert regions
    assert all(r.duration_ms <= config.region_max_ms for r in regions)
    assert all(a.end_ms <= b.start_ms for a, b in zip(regions, regions[1:]))
