from pathlib import Path
from typing import List

from .audio import load_wav_mono_16k
from .interfaces import (
    FRAME_SAMPLES,
    SAMPLE_RATE,
    SpeechRegion,
    VadConfig,
    VoiceActivityDetector,
)
from .regions import build_speech_regions, compute_frame_energy


def detect_speech_regions(
    audio_path: Path,
    detector: VoiceActivityDetector,
    config: VadConfig,
) -> List[SpeechRegion]:
    """Loads audio.wav, runs the detector and builds speech regions."""
    audio = load_wav_mono_16k(audio_path)
    duration_ms = len(audio) * 1000 // SAMPLE_RATE
    probs = detector.speech_probabilities(audio, SAMPLE_RATE)
    energy = compute_frame_energy(audio, FRAME_SAMPLES)
    return build_speech_regions(probs, energy, duration_ms, config)
