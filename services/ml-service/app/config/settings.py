import re
from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from .repo_root import find_monorepo_root

REPO_ROOT = find_monorepo_root()


class Settings(BaseSettings):
    ml_host: str = "127.0.0.1"
    ml_port: int = 8000
    data_dir: str = "data"
    workspace_dir: str = "data/jobs"
    quran_data_dir: str = "data/quran"
    quran_asr_model: str = "tarteel-ai/whisper-base-ar-quran"
    ml_device: str = "cpu"
    analysis_max_workers: int = 1
    analysis_stub_stage_delay_ms: int = 300
    ml_task_retention_s: int = 3600
    ffmpeg_path: str = "ffmpeg"
    ffprobe_path: str = "ffprobe"
    max_media_duration_ms: int = 1_800_000
    ffprobe_timeout_s: int = 30
    audio_extraction_timeout_s: int = 600
    vad_threshold: float = 0.5
    vad_neg_threshold: float = 0.35
    vad_min_silence_ms: int = 350
    vad_min_speech_ms: int = 250
    vad_speech_pad_ms: int = 120
    region_max_ms: int = 28_000
    region_min_split_ms: int = 2_000
    vad_energy_smooth_ms: int = 160
    vad_preload: bool = True

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def _validate_vad_settings(self) -> "Settings":
        if not (0 < self.vad_neg_threshold < self.vad_threshold < 1):
            raise ValueError("VAD thresholds must satisfy 0 < NEG < THRESHOLD < 1")
        positive_ms = {
            "VAD_MIN_SILENCE_MS": self.vad_min_silence_ms,
            "VAD_MIN_SPEECH_MS": self.vad_min_speech_ms,
            "REGION_MAX_MS": self.region_max_ms,
            "REGION_MIN_SPLIT_MS": self.region_min_split_ms,
            "VAD_ENERGY_SMOOTH_MS": self.vad_energy_smooth_ms,
        }
        for name, value in positive_ms.items():
            if value <= 0:
                raise ValueError(f"{name} must be greater than zero")
        if self.vad_speech_pad_ms < 0:
            raise ValueError("VAD_SPEECH_PAD_MS must not be negative")
        if not (2 * self.region_min_split_ms < self.region_max_ms < 30_000):
            raise ValueError(
                "REGION_MAX_MS must be above 2 x REGION_MIN_SPLIT_MS and below 30000"
            )
        return self

    @staticmethod
    def _resolve_repo_path(target: str | Path) -> Path:
        path_obj = Path(target)
        if path_obj.is_absolute():
            return path_obj.resolve()

        # Strip any leading directory climbs if set relative to services/ml-service in legacy .env
        cleaned_rel = re.sub(r"^(\.\.[/\\])+", "", str(target))
        return (REPO_ROOT / cleaned_rel).resolve()

    def resolve_data_root(self, custom_data_dir: str | Path | None = None) -> Path:
        return self._resolve_repo_path(custom_data_dir or self.data_dir)

    def resolve_workspace_root(self, custom_workspace: str | Path | None = None) -> Path:
        return self._resolve_repo_path(custom_workspace or self.workspace_dir)

    def resolve_quran_data_dir(self, custom_dir: str | Path | None = None) -> Path:
        return self._resolve_repo_path(custom_dir or self.quran_data_dir)


settings = Settings()
