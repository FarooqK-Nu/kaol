from fractions import Fraction
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.api import get_task_registry
from app.config import settings
from app.main import app
from app.media.ffprobe import ProbeResult
from app.tasks import TaskRegistry


def test_analysis_api_lifecycle(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    source = data_root / "jobs" / "job_123" / "input.mp4"
    source.parent.mkdir(parents=True)
    source.write_bytes(b"video")

    monkeypatch.setattr(settings, "data_dir", str(data_root))
    monkeypatch.setattr(settings, "analysis_stub_stage_delay_ms", 0)
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.probe_media",
        lambda _p: ProbeResult(
            duration_ms=5000,
            coded_width=1920,
            coded_height=1080,
            display_width=1920,
            display_height=1080,
            rotation=0,
            sample_aspect_ratio=Fraction(1, 1),
            fps=30.0,
            video_codec="h264",
            audio_codec="aac",
            sample_rate=48000,
            channels=2,
            has_audio=True,
        ),
    )
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.extract_audio",
        lambda _src, dst: dst.write_bytes(b"wav"),
    )
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.get_voice_activity_detector", lambda: object()
    )
    monkeypatch.setattr(
        "app.pipeline.analysis_pipeline.detect_speech_regions", lambda *_a, **_k: []
    )

    registry = TaskRegistry(max_workers=1)
    app.dependency_overrides[get_task_registry] = lambda: registry

    try:
        client = TestClient(app)

        # Start analysis -> 202
        start_resp = client.post(
            "/v1/analysis",
            json={
                "jobId": "job_123",
                "sourceRef": "jobs/job_123/input.mp4",
                "surahHint": 56,
            },
        )
        assert start_resp.status_code == 202
        assert start_resp.json() == {"jobId": "job_123", "stage": "queued"}

        # Poll until ready_for_review
        deadline = time.monotonic() + 2.0
        final_body = None
        while time.monotonic() < deadline:
            poll_resp = client.get("/v1/analysis/job_123")
            assert poll_resp.status_code == 200
            body = poll_resp.json()
            if body["stage"] == "ready_for_review":
                final_body = body
                break
            time.sleep(0.01)

        assert final_body is not None
        assert "error" not in final_body
        assert final_body["result"]["jobId"] == "job_123"
        assert final_body["result"]["schemaVersion"] == "2.0"
        assert final_body["result"]["surahHint"] == 56

        # Unknown job -> 404
        not_found = client.get("/v1/analysis/job_unknown")
        assert not_found.status_code == 404
        assert not_found.json()["error"]["code"] == "TASK_NOT_FOUND"
    finally:
        app.dependency_overrides.clear()
        registry.shutdown()


def test_analysis_api_duplicate_start_returns_409(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    source = data_root / "jobs" / "job_busy" / "input.mp4"
    source.parent.mkdir(parents=True)
    source.write_bytes(b"video")

    monkeypatch.setattr(settings, "data_dir", str(data_root))

    gate = threading.Event()

    def slow_run(_ctx, _report):
        gate.wait(timeout=2.0)
        from app.pipeline import run_analysis

        return run_analysis(_ctx, _report, stage_delay_s=0.0)

    monkeypatch.setattr("app.api.analysis.run_analysis", slow_run)

    registry = TaskRegistry(max_workers=1)
    app.dependency_overrides[get_task_registry] = lambda: registry

    try:
        client = TestClient(app)
        payload = {
            "jobId": "job_busy",
            "sourceRef": "jobs/job_busy/input.mp4",
            "surahHint": None,
        }
        first = client.post("/v1/analysis", json=payload)
        assert first.status_code == 202

        second = client.post("/v1/analysis", json=payload)
        assert second.status_code == 409
        assert second.json()["error"]["code"] == "TASK_ALREADY_RUNNING"
    finally:
        gate.set()
        app.dependency_overrides.clear()
        registry.shutdown()


def test_analysis_api_rejects_invalid_ref_and_invalid_request(tmp_path: Path, monkeypatch) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    monkeypatch.setattr(settings, "data_dir", str(data_root))

    registry = TaskRegistry(max_workers=1)
    app.dependency_overrides[get_task_registry] = lambda: registry

    try:
        client = TestClient(app)

        bad_ref = client.post(
            "/v1/analysis",
            json={
                "jobId": "job_123",
                "sourceRef": "../secret.mp4",
                "surahHint": None,
            },
        )
        assert bad_ref.status_code == 422
        assert bad_ref.json()["error"]["code"] == "INVALID_REF"

        bad_req = client.post(
            "/v1/analysis",
            json={
                "jobId": "job_123",
                "sourceRef": "jobs/job_123/input.mp4",
                "surahHint": 115,
            },
        )
        assert bad_req.status_code == 422
        assert bad_req.json()["error"]["code"] == "INVALID_REQUEST"
    finally:
        app.dependency_overrides.clear()
        registry.shutdown()
