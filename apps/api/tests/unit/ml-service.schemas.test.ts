import { describe, expect, test } from "bun:test";
import {
  analysisTaskStatusSchema,
  ayahSegmentSchema,
  mlHealthSchema,
  quranDetectionResultSchema,
} from "../../src/clients/ml-service";

import mlHealthJson from "../../../../packages/shared-types/fixtures/ml-health.json";
import mlTaskStatusFailedJson from "../../../../packages/shared-types/fixtures/ml-task-status-failed.json";
import mlTaskStatusInProgressJson from "../../../../packages/shared-types/fixtures/ml-task-status-in-progress.json";
import mlTaskStatusReadyJson from "../../../../packages/shared-types/fixtures/ml-task-status-ready.json";
import detectionResultJson from "../../../../packages/shared-types/fixtures/quran-detection-result.json";

import invalidEndBeforeStart from "../../../../packages/shared-types/fixtures/invalid/ayah-segment-end-before-start.json";
import invalidSurah115 from "../../../../packages/shared-types/fixtures/invalid/ayah-segment-surah-115.json";
import invalidGlyphMismatch from "../../../../packages/shared-types/fixtures/invalid/ayah-segment-glyph-mismatch.json";
import invalidOverlap from "../../../../packages/shared-types/fixtures/invalid/detection-result-overlap.json";

describe("ML Service Zod Schemas", () => {
  test("parses all valid shared ML fixtures", () => {
    expect(mlHealthSchema.parse(mlHealthJson)).toEqual(mlHealthJson);
    expect(analysisTaskStatusSchema.parse(mlTaskStatusInProgressJson)).toEqual(
      mlTaskStatusInProgressJson
    );
    expect(analysisTaskStatusSchema.parse(mlTaskStatusReadyJson)).toEqual(mlTaskStatusReadyJson);
    expect(analysisTaskStatusSchema.parse(mlTaskStatusFailedJson)).toEqual(mlTaskStatusFailedJson);
    expect(quranDetectionResultSchema.parse(detectionResultJson)).toEqual(detectionResultJson);
  });

  test("rejects invalid segment and detection fixtures", () => {
    expect(ayahSegmentSchema.safeParse(invalidEndBeforeStart).success).toBe(false);
    expect(ayahSegmentSchema.safeParse(invalidSurah115).success).toBe(false);
    expect(ayahSegmentSchema.safeParse(invalidGlyphMismatch).success).toBe(false);
    expect(quranDetectionResultSchema.safeParse(invalidOverlap).success).toBe(false);
  });

  test("rejects export-only stages in analysisTaskStatusSchema", () => {
    expect(analysisTaskStatusSchema.safeParse({ stage: "encoding" }).success).toBe(false);
  });
});
