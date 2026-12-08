import type { JobResponse, JobStatus } from "@kaol/shared-types";
import type { JobSelectModel } from "../../database/schema/jobs";

const TERMINAL_OR_REVIEW_STATUSES = new Set<JobStatus>(["ready_for_review", "failed"]);

/**
 * Maps a database job row to the public JobResponse contract.
 * Strips internal storage/detection references and exposes only safe error fields.
 */
export function toJobResponse(row: JobSelectModel): JobResponse {
  const response: JobResponse = {
    jobId: row.id,
    status: row.status,
    surahHint: row.surahHint ?? null,
    media: row.mediaMetadata ?? null,
    warnings: row.warnings ?? [],
    error:
      row.status === "failed"
        ? {
            code: row.errorCode ?? "JOB_FAILED",
            message: row.errorMessage ?? "Processing failed.",
          }
        : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  if (!TERMINAL_OR_REVIEW_STATUSES.has(row.status)) {
    response.progress = { stage: row.status };
  }

  return response;
}
