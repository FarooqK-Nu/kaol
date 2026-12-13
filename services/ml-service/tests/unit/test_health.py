from pathlib import Path

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_health_ok_when_data_root_and_ffmpeg_exist(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    fake_ffmpeg = tmp_path / "ffmpeg.exe"
    fake_ffprobe = tmp_path / "ffprobe.exe"
    fake_ffmpeg.write_text("", encoding="utf-8")
    fake_ffprobe.write_text("", encoding="utf-8")

    monkeypatch.setattr(settings, "data_dir", str(data_root))
    monkeypatch.setattr(settings, "ffmpeg_path", str(fake_ffmpeg))
    monkeypatch.setattr(settings, "ffprobe_path", str(fake_ffprobe))

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "ok",
        "service": "ml-service",
        "components": {"workspace": True, "ffmpeg": True},
    }


def test_health_degraded_when_data_root_missing(tmp_path: Path, monkeypatch) -> None:
    missing = tmp_path / "nonexistent"
    fake_ffmpeg = tmp_path / "ffmpeg.exe"
    fake_ffprobe = tmp_path / "ffprobe.exe"
    fake_ffmpeg.write_text("", encoding="utf-8")
    fake_ffprobe.write_text("", encoding="utf-8")

    monkeypatch.setattr(settings, "data_dir", str(missing))
    monkeypatch.setattr(settings, "ffmpeg_path", str(fake_ffmpeg))
    monkeypatch.setattr(settings, "ffprobe_path", str(fake_ffprobe))

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "degraded",
        "service": "ml-service",
        "components": {"workspace": False, "ffmpeg": True},
    }


def test_health_degraded_when_ffprobe_missing(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    fake_ffmpeg = tmp_path / "ffmpeg.exe"
    fake_ffmpeg.write_text("", encoding="utf-8")

    monkeypatch.setattr(settings, "data_dir", str(data_root))
    monkeypatch.setattr(settings, "ffmpeg_path", str(fake_ffmpeg))
    monkeypatch.setattr(settings, "ffprobe_path", str(tmp_path / "missing-ffprobe"))

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "degraded",
        "service": "ml-service",
        "components": {"workspace": True, "ffmpeg": False},
    }
