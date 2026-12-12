from pathlib import Path

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_health_ok_when_data_root_exists(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    monkeypatch.setattr(settings, "data_dir", str(data_root))

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "ok",
        "service": "ml-service",
        "components": {"workspace": True},
    }


def test_health_degraded_when_data_root_missing(tmp_path: Path, monkeypatch) -> None:
    missing = tmp_path / "nonexistent"
    monkeypatch.setattr(settings, "data_dir", str(missing))

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "degraded",
        "service": "ml-service",
        "components": {"workspace": False},
    }
