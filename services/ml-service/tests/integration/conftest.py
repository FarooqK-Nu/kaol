from pathlib import Path
import shutil
import subprocess

import pytest


def _ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


def _run_ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", *args],
        shell=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg fixture generation failed: {proc.stderr}")


@pytest.fixture(scope="session")
def generated_media(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    if not _ffmpeg_available():
        pytest.skip("ffmpeg/ffprobe not available on PATH")

    media_dir = tmp_path_factory.mktemp("generated_media")
    landscape_mp4 = media_dir / "landscape.mp4"
    portrait_mp4 = media_dir / "portrait.mp4"
    no_audio_mp4 = media_dir / "no_audio.mp4"
    corrupt_mp4 = media_dir / "corrupt.mp4"
    sample_mkv = media_dir / "sample.mkv"
    sample_webm = media_dir / "sample.webm"

    _run_ffmpeg(
        [
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=1280x720:rate=30:duration=3",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=3",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(landscape_mp4),
        ]
    )

    _run_ffmpeg(
        [
            "-display_rotation",
            "90",
            "-i",
            str(landscape_mp4),
            "-c",
            "copy",
            str(portrait_mp4),
        ]
    )

    _run_ffmpeg(
        [
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=1280x720:rate=30:duration=2",
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(no_audio_mp4),
        ]
    )

    corrupt_mp4.write_bytes(b"not-a-valid-mp4-stream-0123456789" * 32)

    _run_ffmpeg(
        [
            "-i",
            str(landscape_mp4),
            "-c",
            "copy",
            str(sample_mkv),
        ]
    )

    _run_ffmpeg(
        [
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=640x360:rate=24:duration=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=2",
            "-c:v",
            "libvpx",
            "-c:a",
            "libopus",
            "-shortest",
            str(sample_webm),
        ]
    )

    return {
        "landscape_mp4": landscape_mp4,
        "portrait_mp4": portrait_mp4,
        "no_audio_mp4": no_audio_mp4,
        "corrupt_mp4": corrupt_mp4,
        "sample_mkv": sample_mkv,
        "sample_webm": sample_webm,
    }


def pytest_configure(config) -> None:
    config.addinivalue_line("markers", "slow: opt-in tests that load real models (RUN_SLOW_TESTS=1)")
