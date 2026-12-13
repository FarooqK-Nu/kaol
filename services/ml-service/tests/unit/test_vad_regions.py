import numpy as np
import pytest

from app.config import Settings
from app.vad.interfaces import FRAME_MS, FrameProbabilities, VadConfig
from app.vad.regions import (
    apply_padding,
    build_speech_regions,
    compute_frame_energy,
    detect_speech_frames,
)

CONFIG = VadConfig(
    threshold=0.5,
    neg_threshold=0.35,
    min_silence_ms=352,  # 11 frames
    min_speech_ms=256,  # 8 frames
    speech_pad_ms=128,  # 4 frames
    region_max_ms=28_000,
    region_min_split_ms=2_000,
    energy_smooth_ms=160,
)


def frames(pattern: list[tuple[float, int]]) -> np.ndarray:
    return np.concatenate([np.full(n, p, dtype=np.float32) for p, n in pattern])


def build(probs: np.ndarray, energy: np.ndarray | None = None, config: VadConfig = CONFIG):
    duration_ms = len(probs) * FRAME_MS
    if energy is None:
        energy = np.ones(len(probs), dtype=np.float32)
    return build_speech_regions(FrameProbabilities(FRAME_MS, probs), energy, duration_ms, config)


def test_hysteresis_keeps_mid_probability_dip_inside_speech() -> None:
    probs = frames([(0.9, 20), (0.4, 5), (0.9, 20)])
    assert len(detect_speech_frames(probs, CONFIG)) == 1


def test_hysteresis_low_dip_ends_speech() -> None:
    probs = frames([(0.9, 20), (0.2, 5), (0.9, 20)])
    assert len(detect_speech_frames(probs, CONFIG)) == 2


def test_short_pause_is_bridged_and_long_pause_splits() -> None:
    bridged = frames([(0, 10), (0.9, 30), (0, 5), (0.9, 30), (0, 10)])
    assert len(build(bridged)) == 1
    split = frames([(0, 10), (0.9, 30), (0, 20), (0.9, 30), (0, 10)])
    assert len(build(split)) == 2


def test_short_blip_is_dropped() -> None:
    probs = frames([(0, 30), (0.9, 4), (0, 30)])
    assert build(probs) == []


def test_stuttered_start_is_one_region() -> None:
    probs = frames([(0, 30), (0.9, 4), (0, 6), (0.9, 40), (0, 30)])
    regions = build(probs)
    assert len(regions) == 1
    assert regions[0].start_ms == 30 * FRAME_MS - 4 * FRAME_MS


def test_padding_applied_and_clamped() -> None:
    probs = frames([(0.9, 20), (0, 50), (0.9, 20)])
    regions = build(probs)
    assert regions[0].start_ms == 0
    assert regions[0].end_ms == 20 * FRAME_MS + CONFIG.speech_pad_ms
    assert regions[1].end_ms == len(probs) * FRAME_MS


def test_padding_cuts_overlap_at_gap_midpoint() -> None:
    spans = apply_padding([(0, 1000), (1100, 2000)], 200, 5000)
    assert spans == [(0, 1050), (1050, 2200)]


def test_silence_gives_no_regions_and_short_speech_one_region() -> None:
    assert build(frames([(0.0, 100)])) == []
    regions = build(frames([(0.9, 40)]))
    assert len(regions) == 1
    assert (regions[0].start_ms, regions[0].end_ms) == (0, 40 * FRAME_MS)


def test_long_region_splits_at_planted_energy_minimum() -> None:
    n = 60_000 // FRAME_MS
    probs = frames([(0.9, n)])
    energy = np.ones(n, dtype=np.float32)
    dip = 600
    energy[dip] = 0.0
    regions = build(probs, energy)
    assert all(r.duration_ms <= CONFIG.region_max_ms for r in regions)
    # smoothing spreads the dip over the window, so allow its half-width
    assert abs(regions[0].end_ms - dip * FRAME_MS) <= 3 * FRAME_MS
    assert regions[1].start_ms == regions[0].end_ms


def test_split_ignores_dip_too_close_to_edge() -> None:
    n = 40_000 // FRAME_MS
    energy = np.ones(n, dtype=np.float32)
    energy[10] = 0.0  # 320 ms from the start: under REGION_MIN_SPLIT_MS
    energy[800] = 0.2
    regions = build(frames([(0.9, n)]), energy)
    assert regions[0].end_ms == 800 * FRAME_MS


def test_flat_energy_splits_near_middle() -> None:
    n = 40_000 // FRAME_MS
    regions = build(frames([(0.9, n)]))
    assert len(regions) == 2
    assert abs(regions[0].end_ms - 20_000) <= FRAME_MS


def test_very_long_region_splits_recursively_and_contiguously() -> None:
    n = 90_000 // FRAME_MS
    regions = build(frames([(0.9, n)]))
    assert len(regions) >= 4
    for a, b in zip(regions, regions[1:]):
        assert a.end_ms == b.start_ms
    assert [r.index for r in regions] == list(range(len(regions)))
    assert all(r.duration_ms <= CONFIG.region_max_ms for r in regions)


def test_compute_frame_energy() -> None:
    assert compute_frame_energy(np.zeros(1024, np.float32), 512).max() == 0
    sine = np.sin(np.linspace(0, 2 * np.pi * 64, 1024)).astype(np.float32)
    energy = compute_frame_energy(sine, 512)
    assert energy == pytest.approx([0.7071, 0.7071], abs=0.01)
    assert len(compute_frame_energy(np.ones(700, np.float32), 512)) == 2
    assert len(compute_frame_energy(np.zeros(0, np.float32), 512)) == 0


def test_settings_validation_rejects_bad_vad_config() -> None:
    with pytest.raises(ValueError):
        Settings(vad_threshold=0.4, vad_neg_threshold=0.5)
    with pytest.raises(ValueError):
        Settings(region_max_ms=30_000)
    with pytest.raises(ValueError):
        Settings(region_max_ms=3_000, region_min_split_ms=2_000)
    assert VadConfig.from_settings(Settings()).region_max_ms == 28_000
