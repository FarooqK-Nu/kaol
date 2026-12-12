from pathlib import Path

import pytest

from app.media.workspace import InvalidRefError, resolve_data_ref, resolve_job_source_ref


def test_resolve_job_source_ref_valid(tmp_path: Path) -> None:
    data_root = tmp_path / "data"
    target = data_root / "jobs" / "job_123" / "input.mp4"
    target.parent.mkdir(parents=True)
    target.write_bytes(b"video")

    resolved = resolve_job_source_ref("job_123", "jobs/job_123/input.mp4", data_root=data_root)
    assert resolved == target.resolve()


@pytest.mark.parametrize(
    "bad_ref",
    [
        "",
        "/etc/passwd",
        "C:\\data\\jobs\\job_123\\input.mp4",
        "C:/data/jobs/job_123/input.mp4",
        "jobs\\job_123\\input.mp4",
        "jobs/job_123/../job_other/input.mp4",
        "jobs/job_123/input.mp4\x00.txt",
        "jobs/job_other/input.mp4",
        "assets/logos/logo.png",
        "jobs/job_123/./input.mp4",
        "jobs/job_123//input.mp4",
    ],
)
def test_resolve_job_source_ref_rejects_invalid_and_cross_job(tmp_path: Path, bad_ref: str) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    with pytest.raises(InvalidRefError):
        resolve_job_source_ref("job_123", bad_ref, data_root=data_root)


def test_resolve_data_ref_rejects_root_itself(tmp_path: Path) -> None:
    data_root = tmp_path / "data"
    data_root.mkdir()
    with pytest.raises(InvalidRefError):
        resolve_data_ref(".", data_root=data_root)
