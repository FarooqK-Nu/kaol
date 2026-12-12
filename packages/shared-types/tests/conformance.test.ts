import { describe, expect, test } from "bun:test";
import {
  DEFAULT_VISUAL_STYLE,
  MAX_DARK_OVERLAY_OPACITY,
  MIN_SEGMENT_DURATION_MS,
  type AnalyzeRequest,
  type AyahSegment,
  type ExportArtifact,
  type ExportJobInput,
  type ExportJobResponse,
  type JobCreateResponse,
  type JobError,
  type JobResponse,
  type MediaMetadata,
  type MlHealth,
  type MlTaskStatus,
  type PublicError,
  type QuranDetectionResult,
  type RedetectInput,
  type RenderExportRequest,
  type SurahMeta,
  type Timeline,
  type TimelineUpdateInput,
  type VisualStyleSettings,
} from "../src";

import analyzeRequestJson from "../fixtures/analyze-request.json";
import ayahSegmentJson from "../fixtures/ayah-segment.json";
import basmalaSegmentJson from "../fixtures/ayah-segment-basmala.json";
import pageCrossingSegmentJson from "../fixtures/ayah-segment-page-crossing.json";
import exportArtifactJson from "../fixtures/export-artifact.json";
import exportJobInputJson from "../fixtures/export-job-input.json";
import exportJobResponseJson from "../fixtures/export-job-response.json";
import jobCreateResponseJson from "../fixtures/job-create-response.json";
import jobErrorJson from "../fixtures/job-error.json";
import jobResponseJson from "../fixtures/job-response.json";
import mediaMetadataJson from "../fixtures/media-metadata.json";
import mlHealthJson from "../fixtures/ml-health.json";
import mlTaskStatusFailedJson from "../fixtures/ml-task-status-failed.json";
import mlTaskStatusInProgressJson from "../fixtures/ml-task-status-in-progress.json";
import mlTaskStatusReadyJson from "../fixtures/ml-task-status-ready.json";
import publicErrorJson from "../fixtures/public-error.json";
import detectionResultJson from "../fixtures/quran-detection-result.json";
import redetectInputJson from "../fixtures/redetect-input.json";
import renderExportRequestJson from "../fixtures/render-export-request.json";
import surahMetaJson from "../fixtures/surah-meta.json";
import timelineJson from "../fixtures/timeline.json";
import timelineUpdateInputJson from "../fixtures/timeline-update-input.json";
import visualStyleJson from "../fixtures/visual-style-settings.json";

/**
 * JSON imports infer `string` where contracts use literal unions ("ayah" | "basmala").
 * Widen<T> relaxes literals to their base type but keeps every field, its optionality
 * and nullability, so a fixture with a missing, renamed or mistyped field fails to compile.
 */
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends readonly (infer U)[]
        ? Widen<U>[]
        : T extends object
          ? { [K in keyof T]: Widen<T[K]> }
          : T;

function expectSegmentInvariants(segment: Widen<AyahSegment>): void {
  expect(segment.id.startsWith("seg_")).toBe(true);
  expect(segment.qpcV2Glyphs).toBe(segment.glyphRuns.map((run) => run.glyphs).join(""));
  expect(segment.pageNumber).toBe(segment.glyphRuns[0]?.pageNumber);
  expect(segment.endMs - segment.startMs).toBeGreaterThanOrEqual(MIN_SEGMENT_DURATION_MS);
  expect(Number.isInteger(segment.startMs) && Number.isInteger(segment.endMs)).toBe(true);
}

function expectSortedNonOverlapping(segments: Widen<AyahSegment>[]): void {
  for (let i = 1; i < segments.length; i++) {
    expect(segments[i - 1]!.endMs).toBeLessThanOrEqual(segments[i]!.startMs);
  }
}

describe("Fixtures conform to the TypeScript contracts", () => {
  test("job contracts", () => {
    const job: Widen<JobResponse> = jobResponseJson;
    const created: Widen<JobCreateResponse> = jobCreateResponseJson;
    const redetect: Widen<RedetectInput> = redetectInputJson;
    const media: Widen<MediaMetadata> = mediaMetadataJson;

    expect(job.status).toBe("ready_for_review");
    expect(created.status).toBe("queued");
    expect(redetect.surahHint).toBe(56);
    expect(Number.isInteger(media.durationMs)).toBe(true);
  });

  test("ayah segments satisfy the contract invariants", () => {
    const segments: Widen<AyahSegment>[] = [ayahSegmentJson, basmalaSegmentJson, pageCrossingSegmentJson];
    segments.forEach(expectSegmentInvariants);

    const basmala: Widen<AyahSegment> = basmalaSegmentJson;
    expect(basmala.kind).toBe("basmala");
    expect(basmala.ayah).toBe(0);
    expect(basmala.ayahKey).toBe("basmala");

    const pageCrossing: Widen<AyahSegment> = pageCrossingSegmentJson;
    expect(pageCrossing.glyphRuns.length).toBe(2);
  });

  test("detection result", () => {
    const result: Widen<QuranDetectionResult> = detectionResultJson;
    expect(result.schemaVersion).toBe("2.0");
    result.segments.forEach(expectSegmentInvariants);
    expectSortedNonOverlapping(result.segments);
  });

  test("timeline and style", () => {
    const timeline: Widen<Timeline> = timelineJson;
    const update: Widen<TimelineUpdateInput> = timelineUpdateInputJson;
    const style: Widen<VisualStyleSettings> = visualStyleJson;

    expectSortedNonOverlapping(timeline.segments);
    expect(update.baseRevision).toBe(timeline.revision);
    expect(style).toEqual({ ...DEFAULT_VISUAL_STYLE });
    expect(timeline.style.darkOverlayOpacity).toBeLessThanOrEqual(MAX_DARK_OVERLAY_OPACITY);
  });

  test("export and ML bridge contracts", () => {
    const exportInput: Widen<ExportJobInput> = exportJobInputJson;
    const exportResponse: Widen<ExportJobResponse> = exportJobResponseJson;
    const artifact: Widen<ExportArtifact> = exportArtifactJson;
    const analyze: Widen<AnalyzeRequest> = analyzeRequestJson;
    const render: Widen<RenderExportRequest> = renderExportRequestJson;
    const taskStatus: Widen<MlTaskStatus> = mlTaskStatusFailedJson;
    const taskStatusInProgress: Widen<MlTaskStatus> = mlTaskStatusInProgressJson;
    const taskStatusReady: Widen<MlTaskStatus> = mlTaskStatusReadyJson;
    const mlHealth: Widen<MlHealth> = mlHealthJson;

    expect(exportResponse.timelineRevision).toBe(exportInput.timelineRevision);
    expect(artifact.mimeType).toBe("video/mp4");
    expect(analyze.sourceRef.startsWith("jobs/")).toBe(true);
    expect(render.outputRef.startsWith("jobs/")).toBe(true);
    expect(taskStatus.error?.retryable).toBe(true);
    expect(taskStatusInProgress.stage).toBe("transcribing");
    expect(taskStatusReady.stage).toBe("ready_for_review");
    expect(mlHealth.service).toBe("ml-service");
    expect(mlHealth.components.workspace).toBe(true);
  });

  test("errors and Quran metadata", () => {
    const publicError: Widen<PublicError> = publicErrorJson;
    const jobError: Widen<JobError> = jobErrorJson;
    const surah: Widen<SurahMeta> = surahMetaJson;

    expect(publicError.code).toBe("JOB_NOT_FOUND");
    expect(jobError.stage).toBe("transcribing");
    expect(surah.ayahCount).toBe(7);
  });

  test("compile-time rejections", () => {
    // @ts-expect-error - unknown job status
    const _badStatus: JobResponse["status"] = "completed";
    // @ts-expect-error - the client cannot edit ayah identity through the timeline
    const _badEdit: TimelineUpdateInput["segments"][number] = { id: "seg_1", startMs: 0, endMs: 300, englishText: "x", ayahKey: "1:1" };
    // @ts-expect-error - times are integer ms, the old `start` field is gone
    const _badSegment: Pick<AyahSegment, "startMs"> = { start: 1.5 };

    void [_badStatus, _badEdit, _badSegment];
  });
});
