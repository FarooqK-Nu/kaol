from pathlib import Path
import shutil
import time
import wave

from fastapi.testclient import TestClient
import pytest

from app.api import get_task_registry
from app.config import settings
from app.errors import PipelineError
from app.main import app
from app.media.ffmpeg import extract_audio
from app.media.ffprobe import MediaProbeError, MediaToolUnavailableError, probe_media
from app.media.validator import to_media_metadata, validate_probe
from app.tasks import TaskRegistry


def test_probe_and_validate_landscape_and_portrait(
    generated_media: dict[str, Path],
) -> None:
    landscape = probe_media(generated_media["landscape_mp4"])
    validate_probe(landscape)
    assert landscape.display_width == 1280
    assert landscape.display_height == 720
    assert landscape.fps == 30.0
    assert 2900 <= landscape.duration_ms <= 3100
    assert landscape.has_audio is True

    portrait = probe_media(generated_media["portrait_mp4"])
    validate_probe(portrait)
    assert portrait.display_width == 720
    assert portrait.display_height == 1280
    assert portrait.rotation in (90, 270)


def test_probe_no_audio_corrupt_mkv_and_webm(
    generated_media: dict[str, Path],
) -> None:
    no_audio = probe_media(generated_media["no_audio_mp4"])
    with pytest.raises(PipelineError) as exc_info:
        validate_probe(no_audio)
    assert exc_info.value.job_error.code == "MEDIA_HAS_NO_AUDIO"

    with pytest.raises(MediaProbeError):
        probe_media(generated_media["corrupt_mp4"])

    mkv = probe_media(generated_media["sample_mkv"])
    validate_probe(mkv)
    mkv_meta = to_media_metadata(mkv, "mkv")
    assert mkv_meta.container == "mkv"
    assert 2900 <= mkv_meta.duration_ms <= 3100

    webm = probe_media(generated_media["sample_webm"])
    validate_probe(webm)
    webm_meta = to_media_metadata(webm, "webm")
    assert webm_meta.container == "webm"
    assert 1900 <= webm_meta.duration_ms <= 2100


def test_extract_audio_creates_16khz_mono_wav_without_temp_files(
    generated_media: dict[str, Path], tmp_path: Path
) -> None:
    target = tmp_path / "audio.wav"
    extract_audio(generated_media["landscape_mp4"], target)

    assert target.is_file()
    leftover = [p for p in tmp_path.iterdir() if p.name.endswith(".tmp.wav")]
    assert leftover == []

    with wave.open(str(target), "rb") as wf:
        assert wf.getnchannels() == 1
        assert wf.getframerate() == 16000
        assert wf.getsampwidth() == 2
        duration_ms = (wf.getnframes() / wf.getframerate()) * 1000
        assert abs(duration_ms - 3000) <= 50


def test_extract_audio_missing_binary_raises_unavailable_and_leaves_no_temp(
    generated_media: dict[str, Path], tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setattr(settings, "ffmpeg_path", str(tmp_path / "missing-ffmpeg"))
    target = tmp_path / "audio.wav"

    with pytest.raises(MediaToolUnavailableError):
        extract_audio(generated_media["landscape_mp4"], target)

    assert not target.exists()
    assert list(tmp_path.iterdir()) == []


def test_analysis_api_real_media_success_and_no_audio_failure(
    generated_media: dict[str, Path], tmp_path: Path, monkeypatch
) -> None:
    data_root = tmp_path / "data"
    ok_dir = data_root / "jobs" / "job_real_ok"
    bad_dir = data_root / "jobs" / "job_real_no_audio"
    ok_dir.mkdir(parents=True)
    bad_dir.mkdir(parents=True)

    shutil.copyfile(generated_media["landscape_mp4"], ok_dir / "input.mp4")
    shutil.copyfile(generated_media["no_audio_mp4"], bad_dir / "input.mp4")

    monkeypatch.setattr(settings, "data_dir", str(data_root))
    monkeypatch.setattr(settings, "analysis_stub_stage_delay_ms", 0)

    registry = TaskRegistry(max_workers=1)
    app.dependency_overrides[get_task_registry] = lambda: registry

    try:
        client = TestClient(app)

        assert (
            client.post(
                "/v1/analysis",
                json={
                    "jobId": "job_real_ok",
                    "sourceRef": "jobs/job_real_ok/input.mp4",
                    "surahHint": 1,
                },
            ).status_code
            == 202
        )

        ok_body = None
        deadline = time.monotonic() + 10.0
        while time.monotonic() < deadline:
            body = client.get("/v1/analysis/job_real_ok").json()
            if body["stage"] in ("ready_for_review", "failed"):
                ok_body = body
                break
            time.sleep(0.02)

        assert ok_body is not None
        assert ok_body["stage"] == "ready_for_review"
        assert ok_body["result"]["media"]["width"] == 1280
        assert ok_body["result"]["media"]["height"] == 720
        assert ok_body["result"]["media"]["fps"] == 30.0
        assert (ok_dir / "audio.wav").is_file()

        assert (
            client.post(
                "/v1/analysis",
                json={
                    "jobId": "job_real_no_audio",
                    "sourceRef": "jobs/job_real_no_audio/input.mp4",
                    "surahHint": None,
                },
            ).status_code
            == 202
        )

        bad_body = None
        deadline = time.monotonic() + 10.0
        while time.monotonic() < deadline:
            body = client.get("/v1/analysis/job_real_no_audio").json()
            if body["stage"] in ("ready_for_review", "failed"):
                bad_body = body
                break
            time.sleep(0.02)

        assert bad_body is not None
        assert bad_body["stage"] == "failed"
        assert bad_body["error"]["code"] == "MEDIA_HAS_NO_AUDIO"
        assert bad_body["error"]["stage"] == "validating_media"
        assert "ffmpeg" not in bad_body["error"]["message"].lower()
        assert str(data_root) not in bad_body["error"]["message"]
    finally:
        app.dependency_overrides.clear()
        registry.shutdown()
