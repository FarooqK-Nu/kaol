from fractions import Fraction
import json
from pathlib import Path

import pytest

from app.media.ffprobe import MediaProbeError, parse_probe_output

FIXTURES_DIR = Path(__file__).resolve().parents[1] / "fixtures" / "ffprobe"


def _load_fixture(name: str) -> dict:
    return json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))


def test_parse_landscape_h264_aac() -> None:
    res = parse_probe_output(_load_fixture("landscape_h264_aac.json"))
    assert res.coded_width == 1920
    assert res.coded_height == 1080
    assert res.display_width == 1920
    assert res.display_height == 1080
    assert res.rotation == 0
    assert res.sample_aspect_ratio == Fraction(1, 1)
    assert res.fps == 30.0
    assert res.duration_ms == 15250
    assert res.video_codec == "h264"
    assert res.has_audio is True
    assert res.audio_codec == "aac"
    assert res.sample_rate == 48000
    assert res.channels == 2


def test_parse_portrait_phone_rotated() -> None:
    res = parse_probe_output(_load_fixture("portrait_phone_rotated.json"))
    assert res.coded_width == 1920
    assert res.coded_height == 1080
    assert res.display_width == 1080
    assert res.display_height == 1920
    assert res.rotation == 270


def test_parse_legacy_rotate_tag() -> None:
    res = parse_probe_output(_load_fixture("legacy_rotate_tag.json"))
    assert res.coded_width == 1280
    assert res.coded_height == 720
    assert res.display_width == 720
    assert res.display_height == 1280
    assert res.rotation == 90


def test_parse_no_audio() -> None:
    res = parse_probe_output(_load_fixture("no_audio.json"))
    assert res.has_audio is False
    assert res.audio_codec is None
    assert res.sample_rate is None
    assert res.channels is None


def test_parse_ignores_cover_art_attached_pic() -> None:
    res = parse_probe_output(_load_fixture("cover_art_attached_pic.json"))
    assert res.video_codec == "h264"
    assert res.display_width == 1920
    assert res.display_height == 1080


def test_parse_vfr_fps() -> None:
    res = parse_probe_output(_load_fixture("vfr_fps.json"))
    assert res.fps == 29.97


def test_parse_duration_in_stream_only_and_r_frame_rate_fallback() -> None:
    res = parse_probe_output(_load_fixture("duration_in_stream_only.json"))
    assert res.duration_ms == 4250
    assert res.fps == 25.0
    assert res.video_codec == "vp9"
    assert res.audio_codec == "opus"


@pytest.mark.parametrize(
    "payload",
    [
        {"streams": [{"codec_type": "audio", "sample_rate": "48000", "channels": 2}], "format": {"duration": "5.0"}},
        {
            "streams": [{"codec_type": "video", "width": 1280, "height": 720, "avg_frame_rate": "0/0", "r_frame_rate": "0/0"}],
            "format": {"duration": "5.0"},
        },
        {
            "streams": [{"codec_type": "video", "height": 720, "avg_frame_rate": "30/1"}],
            "format": {"duration": "5.0"},
        },
    ],
)
def test_parse_invalid_probe_raises_media_probe_error(payload: dict) -> None:
    with pytest.raises(MediaProbeError):
        parse_probe_output(payload)
