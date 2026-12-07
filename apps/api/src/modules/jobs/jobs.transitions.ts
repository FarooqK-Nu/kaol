import type { JobStatus } from "@kaol/shared-types";

/**
 * Analysis job state machine (Data_contract §3, roadmap §2).
 * Stages run linearly to `ready_for_review`; any processing stage may fail.
 * `ready_for_review` is non-terminal (editable, exportable). Re-detect is the only
 * way out of `ready_for_review` or `failed`, and it returns the job to `queued`.
 */
export const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  queued: ["validating_media", "failed"],
  validating_media: ["extracting_audio", "failed"],
  extracting_audio: ["detecting_speech", "failed"],
  detecting_speech: ["transcribing", "failed"],
  transcribing: ["matching_ayahs", "failed"],
  matching_ayahs: ["ready_for_review", "failed"],
  ready_for_review: ["queued"],
  failed: ["queued"],
};

/** States from which a re-detect may be requested. */
export const REDETECTABLE_STATUSES: readonly JobStatus[] = ["ready_for_review", "failed"];

export function isValidJobTransition(current: JobStatus, target: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[current]?.includes(target) ?? false;
}

export function canRedetect(status: JobStatus): boolean {
  return REDETECTABLE_STATUSES.includes(status);
}

export class InvalidJobTransitionError extends Error {
  public readonly code = "INVALID_STATE_TRANSITION";
  constructor(public readonly current: JobStatus, public readonly target: JobStatus) {
    super(`Cannot transition job status from '${current}' to '${target}'.`);
    this.name = "InvalidJobTransitionError";
  }
}
