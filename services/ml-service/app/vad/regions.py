"""Pure region-building logic: no model, no I/O. Frame grid is FRAME_MS wide."""

import math
from typing import List, Tuple

import numpy as np

from .interfaces import (
    FRAME_MS,
    FrameProbabilities,
    SpeechRegion,
    VadConfig,
    VadInferenceError,
)

Span = Tuple[int, int]


def _ms_to_frames(ms: int) -> int:
    return max(1, math.ceil(ms / FRAME_MS))


def compute_frame_energy(audio: np.ndarray, frame_samples: int) -> np.ndarray:
    """RMS energy per frame; a partial last frame is zero-padded."""
    if len(audio) == 0:
        return np.zeros(0, dtype=np.float32)
    remainder = len(audio) % frame_samples
    if remainder:
        audio = np.concatenate([audio, np.zeros(frame_samples - remainder, np.float32)])
    frames = audio.astype(np.float32).reshape(-1, frame_samples)
    return np.sqrt(np.mean(frames * frames, axis=1))


def detect_speech_frames(probs: np.ndarray, config: VadConfig) -> List[Span]:
    """Hysteresis threshold -> [start_frame, end_frame) runs."""
    runs: List[Span] = []
    start = None
    for i, p in enumerate(probs):
        if start is None:
            if p >= config.threshold:
                start = i
        elif p < config.neg_threshold:
            runs.append((start, i))
            start = None
    if start is not None:
        runs.append((start, len(probs)))
    return runs


def merge_short_pauses(runs: List[Span], min_silence_frames: int) -> List[Span]:
    merged: List[Span] = []
    for start, end in runs:
        if merged and start - merged[-1][1] < min_silence_frames:
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def drop_short_runs(runs: List[Span], min_speech_frames: int) -> List[Span]:
    return [(s, e) for s, e in runs if e - s >= min_speech_frames]


def apply_padding(spans_ms: List[Span], pad_ms: int, duration_ms: int) -> List[Span]:
    """Pads each span, clamps to the file, and cuts overlaps at the gap midpoint."""
    padded = [
        [max(0, s - pad_ms), min(duration_ms, e + pad_ms)] for s, e in spans_ms
    ]
    for i in range(len(padded) - 1):
        if padded[i][1] > padded[i + 1][0]:
            mid = (spans_ms[i][1] + spans_ms[i + 1][0]) // 2
            padded[i][1] = mid
            padded[i + 1][0] = mid
    return [(s, e) for s, e in padded]


def _smooth(energy: np.ndarray, window_frames: int) -> np.ndarray:
    if len(energy) == 0 or window_frames <= 1:
        return energy
    kernel = np.ones(window_frames, dtype=np.float32) / window_frames
    return np.convolve(energy, kernel, mode="same")


def split_long_span(span: Span, smoothed_energy: np.ndarray, config: VadConfig) -> List[Span]:
    """Splits a span longer than region_max_ms at its deepest interior energy dip."""
    start, end = span
    if end - start <= config.region_max_ms or len(smoothed_energy) == 0:
        return [span]

    lo = math.ceil((start + config.region_min_split_ms) / FRAME_MS)
    hi = (end - config.region_min_split_ms) // FRAME_MS
    last = len(smoothed_energy) - 1
    lo, hi = min(lo, last), min(hi, last)
    if lo > hi:
        lo = hi = min(last, ((start + end) // 2) // FRAME_MS)

    window = smoothed_energy[lo : hi + 1]
    candidates = np.flatnonzero(window <= window.min() + 1e-9) + lo
    middle = ((start + end) / 2) / FRAME_MS
    best = int(candidates[np.argmin(np.abs(candidates - middle))])
    point = best * FRAME_MS
    point = min(max(point, start + config.region_min_split_ms), end - config.region_min_split_ms)

    return split_long_span((start, point), smoothed_energy, config) + split_long_span(
        (point, end), smoothed_energy, config
    )


def _check_invariants(regions: List[SpeechRegion], duration_ms: int, config: VadConfig) -> None:
    previous_end = 0
    for i, r in enumerate(regions):
        if (
            r.index != i
            or r.start_ms < previous_end
            or r.end_ms <= r.start_ms
            or r.end_ms > duration_ms
            or r.duration_ms > config.region_max_ms
        ):
            raise VadInferenceError("invalid speech regions produced")
        previous_end = r.end_ms


def build_speech_regions(
    probs: FrameProbabilities,
    energy: np.ndarray,
    duration_ms: int,
    config: VadConfig,
) -> List[SpeechRegion]:
    """Probabilities + energy -> ordered, non-overlapping regions of at most region_max_ms."""
    runs = detect_speech_frames(probs.values, config)
    runs = merge_short_pauses(runs, _ms_to_frames(config.min_silence_ms))
    runs = drop_short_runs(runs, _ms_to_frames(config.min_speech_ms))
    spans = [(s * probs.frame_ms, min(e * probs.frame_ms, duration_ms)) for s, e in runs]
    spans = [(s, e) for s, e in spans if e > s]
    spans = apply_padding(spans, config.speech_pad_ms, duration_ms)

    smoothed = _smooth(energy, _ms_to_frames(config.energy_smooth_ms))
    pieces: List[Span] = []
    for span in spans:
        pieces.extend(split_long_span(span, smoothed, config))

    regions = [SpeechRegion(index=i, start_ms=s, end_ms=e) for i, (s, e) in enumerate(pieces)]
    _check_invariants(regions, duration_ms, config)
    return regions
