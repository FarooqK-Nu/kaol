from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol

import numpy as np

if TYPE_CHECKING:
    from app.config import Settings

SAMPLE_RATE = 16_000
FRAME_SAMPLES = 512
FRAME_MS = FRAME_SAMPLES * 1000 // SAMPLE_RATE  # 32 ms per silero frame at 16 kHz


class VadModelUnavailableError(Exception):
    """The VAD model or its runtime dependencies could not be loaded."""


class VadInferenceError(Exception):
    """Reading the audio or running VAD failed."""


@dataclass(frozen=True)
class SpeechRegion:
    """A span of speech (internal to the ML service)."""

    index: int
    start_ms: int
    end_ms: int

    @property
    def duration_ms(self) -> int:
        return self.end_ms - self.start_ms


@dataclass(frozen=True)
class FrameProbabilities:
    """Speech probability per fixed-size frame."""

    frame_ms: int
    values: np.ndarray


@dataclass(frozen=True)
class VadConfig:
    threshold: float
    neg_threshold: float
    min_silence_ms: int
    min_speech_ms: int
    speech_pad_ms: int
    region_max_ms: int
    region_min_split_ms: int
    energy_smooth_ms: int

    @classmethod
    def from_settings(cls, s: "Settings") -> "VadConfig":
        return cls(
            threshold=s.vad_threshold,
            neg_threshold=s.vad_neg_threshold,
            min_silence_ms=s.vad_min_silence_ms,
            min_speech_ms=s.vad_min_speech_ms,
            speech_pad_ms=s.vad_speech_pad_ms,
            region_max_ms=s.region_max_ms,
            region_min_split_ms=s.region_min_split_ms,
            energy_smooth_ms=s.vad_energy_smooth_ms,
        )


class VoiceActivityDetector(Protocol):
    model_name: str

    def speech_probabilities(self, audio: np.ndarray, sample_rate: int) -> FrameProbabilities:
        """Returns one speech probability per FRAME_MS frame of mono float32 audio."""
        ...
