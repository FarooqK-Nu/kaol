import type { JobStatus } from "@kaol/shared-types";

export const JOB_STAGE_LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  validating_media: "Checking video",
  extracting_audio: "Extracting audio",
  detecting_speech: "Finding recitation pauses",
  transcribing: "Listening to recitation",
  matching_ayahs: "Identifying ayahs",
  ready_for_review: "Ready",
  failed: "Failed",
};

export const ANALYSIS_STAGE_ORDER: JobStatus[] = [
  "queued",
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
  "ready_for_review",
];

export type StepState = "done" | "active" | "pending" | "failed";

/**
 * Computes the display state of a stepper stage given the job's current status.
 * When failed without a known failedStage, no step is marked done or failed.
 */
export function getStepState(
  stage: JobStatus,
  currentStatus: JobStatus,
  failedStage?: JobStatus
): StepState {
  if (currentStatus === "ready_for_review") {
    return "done";
  }

  const stageIndex = ANALYSIS_STAGE_ORDER.indexOf(stage);

  if (currentStatus === "failed") {
    if (!failedStage) {
      return "pending";
    }
    const failedIndex = ANALYSIS_STAGE_ORDER.indexOf(failedStage);
    if (stageIndex === failedIndex) return "failed";
    if (stageIndex >= 0 && failedIndex >= 0 && stageIndex < failedIndex) return "done";
    return "pending";
  }

  const currentIndex = ANALYSIS_STAGE_ORDER.indexOf(currentStatus);
  if (stageIndex === -1 || currentIndex === -1) {
    return "pending";
  }
  if (stageIndex < currentIndex) return "done";
  if (stageIndex === currentIndex) return "active";
  return "pending";
}
