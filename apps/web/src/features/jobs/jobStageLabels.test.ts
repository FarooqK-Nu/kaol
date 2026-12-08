import { describe, expect, it } from "bun:test";
import type { JobStatus } from "@kaol/shared-types";
import { ANALYSIS_STAGE_ORDER, JOB_STAGE_LABELS, getStepState } from "./jobStageLabels";

describe("jobStageLabels", () => {
  it("defines exact Frontend §5 labels for every JobStatus", () => {
    const expected: Record<JobStatus, string> = {
      queued: "Queued",
      validating_media: "Checking video",
      extracting_audio: "Extracting audio",
      detecting_speech: "Finding recitation pauses",
      transcribing: "Listening to recitation",
      matching_ayahs: "Identifying ayahs",
      ready_for_review: "Ready",
      failed: "Failed",
    };

    expect(JOB_STAGE_LABELS).toEqual(expected);
  });

  it("computes step states for first, middle, and last stages", () => {
    expect(getStepState("queued", "queued")).toBe("active");
    expect(getStepState("validating_media", "queued")).toBe("pending");

    expect(getStepState("queued", "transcribing")).toBe("done");
    expect(getStepState("transcribing", "transcribing")).toBe("active");
    expect(getStepState("matching_ayahs", "transcribing")).toBe("pending");

    for (const stage of ANALYSIS_STAGE_ORDER) {
      expect(getStepState(stage, "ready_for_review")).toBe("done");
    }
  });

  it("marks no steps done or failed when status is failed without failedStage", () => {
    for (const stage of ANALYSIS_STAGE_ORDER) {
      expect(getStepState(stage, "failed")).toBe("pending");
    }
  });
});
