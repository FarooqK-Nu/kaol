import type { PublicError } from "./errors";
import type { MediaMetadata } from "./media";

/**
 * Analysis job states (Data_contract §3).
 * `ready_for_review` is non-terminal: the timeline is editable and exports may be requested.
 */
export type JobStatus =
  | "queued"
  | "validating_media"
  | "extracting_audio"
  | "detecting_speech"
  | "transcribing"
  | "matching_ayahs"
  | "ready_for_review"
  | "failed";

export type JobWarningCode = "NO_AYAHS_DETECTED" | "LOW_CONFIDENCE_SEGMENTS";

export interface JobWarning {
  code: JobWarningCode;
  message: string;
}

export interface JobProgress {
  stage: JobStatus;
}

/** Public response returned by GET /api/jobs/:jobId. */
export interface JobResponse {
  jobId: string; // prefix: job_
  status: JobStatus;
  progress?: JobProgress;
  surahHint: number | null; // 1..114
  media: MediaMetadata | null; // available after validating_media
  warnings: JobWarning[];
  error: PublicError | null;
  createdAt: string; // ISO-8601
  updatedAt: string; // ISO-8601
}

/** Non-file fields of POST /api/jobs (multipart/form-data). */
export interface JobCreateInput {
  surahHint?: number | null; // 1..114
}

/** Response of POST /api/jobs (201). */
export interface JobCreateResponse {
  jobId: string;
  status: "queued";
}

/** Body of POST /api/jobs/:jobId/redetect. `null` = all surahs. */
export interface RedetectInput {
  surahHint?: number | null;
}
