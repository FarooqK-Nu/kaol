import logging
import threading
from typing import Any, Optional

import numpy as np

from .interfaces import (
    FRAME_MS,
    FRAME_SAMPLES,
    SAMPLE_RATE,
    FrameProbabilities,
    VadInferenceError,
    VadModelUnavailableError,
    VoiceActivityDetector,
)

logger = logging.getLogger(__name__)

_detector: Optional["SileroVoiceActivityDetector"] = None
_load_failed = False
_load_lock = threading.Lock()


class SileroVoiceActivityDetector:
    model_name = "silero-vad"

    def __init__(self, model: Any, torch_module: Any) -> None:
        self._model = model
        self._torch = torch_module
        self._lock = threading.Lock()  # silero keeps internal state between calls

    def speech_probabilities(self, audio: np.ndarray, sample_rate: int) -> FrameProbabilities:
        if sample_rate != SAMPLE_RATE:
            raise VadInferenceError("unsupported sample rate")
        remainder = len(audio) % FRAME_SAMPLES
        if remainder:
            audio = np.concatenate([audio, np.zeros(FRAME_SAMPLES - remainder, np.float32)])
        torch = self._torch
        values = np.zeros(len(audio) // FRAME_SAMPLES, dtype=np.float32)
        try:
            with self._lock, torch.inference_mode():
                self._model.reset_states()
                tensor = torch.from_numpy(np.ascontiguousarray(audio, dtype=np.float32))
                for i in range(len(values)):
                    chunk = tensor[i * FRAME_SAMPLES : (i + 1) * FRAME_SAMPLES]
                    values[i] = float(self._model(chunk, SAMPLE_RATE).item())
                self._model.reset_states()
        except Exception as exc:  # torch raises many types
            raise VadInferenceError("VAD inference failed") from exc
        return FrameProbabilities(frame_ms=FRAME_MS, values=values)


def _load_model() -> SileroVoiceActivityDetector:
    try:
        import torch
        from silero_vad import load_silero_vad

        model = load_silero_vad(onnx=False)
    except Exception as exc:
        raise VadModelUnavailableError("silero-vad could not be loaded") from exc
    return SileroVoiceActivityDetector(model, torch)


def get_voice_activity_detector() -> VoiceActivityDetector:
    """Process-wide detector, created lazily on first use."""
    global _detector, _load_failed
    if _detector is not None:
        return _detector
    with _load_lock:
        if _detector is None:
            try:
                _detector = _load_model()
            except VadModelUnavailableError:
                _load_failed = True
                logger.exception("Failed to load silero-vad")
                raise
            _load_failed = False
            logger.info("silero-vad loaded")
    return _detector


def is_vad_loaded() -> bool:
    return _detector is not None


def has_vad_load_failed() -> bool:
    return _load_failed
