from enum import Enum


class JobStatus(str, Enum):
    """Analysis job states (Data_contract §3)."""

    QUEUED = "queued"
    VALIDATING_MEDIA = "validating_media"
    EXTRACTING_AUDIO = "extracting_audio"
    DETECTING_SPEECH = "detecting_speech"
    TRANSCRIBING = "transcribing"
    MATCHING_AYAHS = "matching_ayahs"
    READY_FOR_REVIEW = "ready_for_review"
    FAILED = "failed"
