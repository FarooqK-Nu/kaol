import type { JobResponse, JobStatus } from "@kaol/shared-types";
import { ApiError } from "../../lib/api/http";
import { JOB_POLL_INTERVAL_MS } from "../../lib/config";

export function isPollingStopped(status?: JobStatus): boolean {
  return status === "ready_for_review" || status === "failed";
}

export function isNotFoundError(err: unknown): boolean {
  return err instanceof ApiError && (err.code === "JOB_NOT_FOUND" || err.status === 404);
}

/**
 * Returns the polling interval in ms, or false to stop polling.
 * Stops on ready_for_review, failed, or 404 JOB_NOT_FOUND; continues on transient/network errors.
 */
export function getJobPollInterval(
  data: JobResponse | undefined,
  error: unknown,
  intervalMs: number = JOB_POLL_INTERVAL_MS
): number | false {
  if (isNotFoundError(error)) {
    return false;
  }
  if (data && isPollingStopped(data.status)) {
    return false;
  }
  return intervalMs;
}
