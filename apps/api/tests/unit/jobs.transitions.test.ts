import { describe, expect, it } from "bun:test";
import type { JobStatus } from "@kaol/shared-types";
import {
  ALLOWED_TRANSITIONS,
  canRedetect,
  isValidJobTransition,
  InvalidJobTransitionError,
} from "../../src/modules/jobs/jobs.transitions";

const PIPELINE: readonly JobStatus[] = [
  "queued",
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
  "ready_for_review",
];
const PROCESSING_STAGES = PIPELINE.slice(0, -1);

describe("Job State Machine Transitions", () => {
  it("allows every sequential pipeline step up to ready_for_review", () => {
    for (let i = 1; i < PIPELINE.length; i++) {
      expect(isValidJobTransition(PIPELINE[i - 1]!, PIPELINE[i]!)).toBe(true);
    }
  });

  it("allows failed from every processing stage", () => {
    for (const stage of PROCESSING_STAGES) {
      expect(isValidJobTransition(stage, "failed")).toBe(true);
    }
  });

  it("allows re-detect (back to queued) only from ready_for_review and failed", () => {
    expect(isValidJobTransition("ready_for_review", "queued")).toBe(true);
    expect(isValidJobTransition("failed", "queued")).toBe(true);
    for (const stage of PROCESSING_STAGES.slice(1)) {
      expect(isValidJobTransition(stage, "queued")).toBe(false);
    }
    expect(canRedetect("ready_for_review")).toBe(true);
    expect(canRedetect("failed")).toBe(true);
    expect(canRedetect("transcribing")).toBe(false);
  });

  it("rejects skips, other backward moves and failing a ready job", () => {
    expect(isValidJobTransition("queued", "ready_for_review")).toBe(false);
    expect(isValidJobTransition("extracting_audio", "transcribing")).toBe(false);
    expect(isValidJobTransition("transcribing", "ready_for_review")).toBe(false);
    expect(isValidJobTransition("matching_ayahs", "transcribing")).toBe(false);
    expect(isValidJobTransition("ready_for_review", "failed")).toBe(false);
    expect(isValidJobTransition("ready_for_review", "matching_ayahs")).toBe(false);
    expect(isValidJobTransition("failed", "ready_for_review")).toBe(false);
  });

  it("defines transitions for every job status", () => {
    expect(Object.keys(ALLOWED_TRANSITIONS).sort()).toEqual([...PIPELINE, "failed"].sort());
  });

  it("constructs InvalidJobTransitionError with proper message and code", () => {
    const error = new InvalidJobTransitionError("queued", "ready_for_review");
    expect(error.code).toBe("INVALID_STATE_TRANSITION");
    expect(error.message).toContain("Cannot transition job status from 'queued' to 'ready_for_review'");
  });
});
