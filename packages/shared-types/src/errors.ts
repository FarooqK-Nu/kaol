import type { ExportStatus } from "./exports";
import type { JobStatus } from "./jobs";

/** Known public error codes (Data_contract §14). */
export type ErrorCode =
  | "JOB_NOT_FOUND"
  | "EXPORT_NOT_FOUND"
  | "VALIDATION_ERROR"
  | "UNSUPPORTED_MEDIA"
  | "MEDIA_HAS_NO_AUDIO"
  | "MEDIA_TOO_LONG"
  | "FFMPEG_UNAVAILABLE"
  | "SOURCE_MEDIA_MISSING"
  | "AUDIO_EXTRACTION_FAILED"
  | "VAD_UNAVAILABLE"
  | "VAD_FAILED"
  | "ASR_FAILED"
  | "QURAN_INDEX_UNAVAILABLE"
  | "JOB_NOT_EDITABLE"
  | "TIMELINE_REVISION_CONFLICT"
  | "TIMELINE_INVALID"
  | "FONT_MISSING"
  | "OVERLAY_RENDER_FAILED"
  | "ENCODE_FAILED"
  | "EXPORT_NOT_READY"
  | "EXPORT_IN_PROGRESS"
  | "QUEUE_UNAVAILABLE"
  | "INTERNAL_ERROR";

/** Public, sanitised error returned over client APIs: no stack traces or internals. */
export interface PublicError {
  code: string; // usually an ErrorCode
  message: string;
}

/** Envelope of every API error response. */
export interface PublicErrorResponse {
  error: PublicError;
}

/** Internal error used by pipelines, workers and the ML bridge. */
export interface JobError {
  code: string; // usually an ErrorCode
  message: string;
  stage: JobStatus | ExportStatus;
  retryable: boolean;
  details?: Record<string, unknown> | null;
}
