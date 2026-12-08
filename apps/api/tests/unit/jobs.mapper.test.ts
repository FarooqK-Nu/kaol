import { describe, expect, it } from "bun:test";
import { toJobResponse } from "../../src/modules/jobs/jobs.mapper";
import type { JobSelectModel } from "../../src/database/schema/jobs";

function makeRow(overrides: Partial<JobSelectModel> = {}): JobSelectModel {
  return {
    id: "job_0123456789abcdef0123456789abcdef",
    status: "queued",
    surahHint: null,
    sourceFilename: "recitation.mp4",
    sourceMediaReference: "data/jobs/job_0123456789abcdef0123456789abcdef/input.mp4",
    mediaMetadata: null,
    detectionReference: null,
    warnings: [],
    errorCode: null,
    errorMessage: null,
    createdAt: new Date("2026-12-08T10:00:00.000Z"),
    updatedAt: new Date("2026-12-08T10:01:00.000Z"),
    ...overrides,
  };
}

describe("toJobResponse", () => {
  it("maps a processing row with progress and null media/error", () => {
    const row = makeRow({ status: "transcribing", surahHint: 18 });
    const res = toJobResponse(row);

    expect(res).toEqual({
      jobId: row.id,
      status: "transcribing",
      progress: { stage: "transcribing" },
      surahHint: 18,
      media: null,
      warnings: [],
      error: null,
      createdAt: "2026-12-08T10:00:00.000Z",
      updatedAt: "2026-12-08T10:01:00.000Z",
    });
    expect("sourceMediaReference" in res).toBe(false);
    expect("detectionReference" in res).toBe(false);
  });

  it("maps ready_for_review without progress or error and includes media and warnings", () => {
    const media = {
      durationMs: 42000,
      width: 1080,
      height: 1920,
      fps: 30,
      container: "mp4",
      videoCodec: "h264",
      audioCodec: "aac",
      sampleRate: 48000,
      channels: 2,
    };
    const warnings = [{ code: "NO_AYAHS_DETECTED" as const, message: "No ayahs matched." }];
    const row = makeRow({
      status: "ready_for_review",
      mediaMetadata: media,
      warnings,
      detectionReference: "data/jobs/job_123/detection.json",
    });

    const res = toJobResponse(row);

    expect(res.progress).toBeUndefined();
    expect(res.error).toBeNull();
    expect(res.media).toEqual(media);
    expect(res.warnings).toEqual(warnings);
  });

  it("maps failed row with only { code, message } and omits progress", () => {
    const row = makeRow({
      status: "failed",
      errorCode: "ASR_FAILED",
      errorMessage: "Speech recognition failed.",
    });

    const res = toJobResponse(row);

    expect(res.progress).toBeUndefined();
    expect(res.error).toEqual({
      code: "ASR_FAILED",
      message: "Speech recognition failed.",
    });
  });

  it("uses fallback error code and message if failed row has null error fields", () => {
    const row = makeRow({
      status: "failed",
      errorCode: null,
      errorMessage: null,
    });

    const res = toJobResponse(row);

    expect(res.error).toEqual({
      code: "JOB_FAILED",
      message: "Processing failed.",
    });
  });
});
