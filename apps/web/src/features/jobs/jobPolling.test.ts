import { describe, expect, it } from "bun:test";
import type { JobResponse, JobStatus } from "@kaol/shared-types";
import { ApiError } from "../../lib/api/http";
import { getJobPollInterval, isPollingStopped } from "./jobPolling";

function makeJob(status: JobStatus): JobResponse {
  return {
    jobId: "job_0123456789abcdef0123456789abcdef",
    status,
    surahHint: null,
    media: null,
    warnings: [],
    error: status === "failed" ? { code: "ASR_FAILED", message: "ASR failed." } : null,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
  };
}

describe("jobPolling", () => {
  it("polls during every processing stage", () => {
    const processingStages: JobStatus[] = [
      "queued",
      "validating_media",
      "extracting_audio",
      "detecting_speech",
      "transcribing",
      "matching_ayahs",
    ];

    for (const stage of processingStages) {
      expect(isPollingStopped(stage)).toBe(false);
      expect(getJobPollInterval(makeJob(stage), null, 3000)).toBe(3000);
    }
  });

  it("stops polling on ready_for_review and failed", () => {
    expect(isPollingStopped("ready_for_review")).toBe(true);
    expect(isPollingStopped("failed")).toBe(true);

    expect(getJobPollInterval(makeJob("ready_for_review"), null, 3000)).toBe(false);
    expect(getJobPollInterval(makeJob("failed"), null, 3000)).toBe(false);
  });

  it("stops polling on 404 JOB_NOT_FOUND", () => {
    const notFoundErr = new ApiError("JOB_NOT_FOUND", "Job was not found.", 404);
    expect(getJobPollInterval(undefined, notFoundErr, 3000)).toBe(false);
  });

  it("keeps polling on NETWORK_ERROR", () => {
    const networkErr = new ApiError("NETWORK_ERROR", "Could not reach the server.");
    expect(getJobPollInterval(undefined, networkErr, 3000)).toBe(3000);
  });
});
