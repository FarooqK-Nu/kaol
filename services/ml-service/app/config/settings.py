import re
from pathlib import Path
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

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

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
