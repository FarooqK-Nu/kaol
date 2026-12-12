import { z } from "zod";
import { MIN_SEGMENT_DURATION_MS, MUSHAF_PAGE_COUNT, SURAH_COUNT } from "@kaol/shared-types";

export const jobStatusSchema = z.enum([
  "queued",
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
  "ready_for_review",
  "failed",
]);

export const exportStatusSchema = z.enum([
  "queued",
  "rendering_overlays",
  "encoding",
  "completed",
  "failed",
]);

export const jobErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  stage: z.union([jobStatusSchema, exportStatusSchema]),
  retryable: z.boolean(),
  details: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const mediaMetadataSchema = z.object({
  durationMs: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  container: z.string().min(1),
  videoCodec: z.string().min(1),
  audioCodec: z.string().min(1),
  sampleRate: z.number().int().positive(),
  channels: z.number().int().positive(),
});

export const glyphRunSchema = z.object({
  pageNumber: z.number().int().min(1).max(MUSHAF_PAGE_COUNT),
  glyphs: z.string().min(1),
});

export const ayahSegmentSchema = z
  .object({
    id: z.string().regex(/^seg_/),
    kind: z.enum(["ayah", "basmala"]),
    surah: z.number().int().min(1).max(SURAH_COUNT),
    ayah: z.number().int().min(0),
    ayahKey: z.string().min(1),
    pageNumber: z.number().int().min(1).max(MUSHAF_PAGE_COUNT),
    glyphRuns: z.array(glyphRunSchema).min(1),
    qpcV2Glyphs: z.string().min(1),
    englishText: z.string().min(1),
    startMs: z.number().int().nonnegative(),
    endMs: z.number().int().positive(),
    confidence: z.number().min(0).max(1),
  })
  .superRefine((seg, ctx) => {
    if (seg.endMs - seg.startMs < MIN_SEGMENT_DURATION_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Segment duration must be at least ${MIN_SEGMENT_DURATION_MS} ms`,
      });
    }
    const joined = seg.glyphRuns.map((run) => run.glyphs).join("");
    if (seg.qpcV2Glyphs !== joined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "qpcV2Glyphs must equal concatenation of glyphRuns",
      });
    }
    if (seg.pageNumber !== seg.glyphRuns[0]?.pageNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "pageNumber must match glyphRuns[0].pageNumber",
      });
    }
    if (seg.kind === "basmala") {
      if (seg.ayah !== 0 || seg.ayahKey !== "basmala") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "basmala segment must have ayah=0 and ayahKey='basmala'",
        });
      }
    } else if (seg.ayah < 1 || seg.ayahKey !== `${seg.surah}:${seg.ayah}`) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ayahKey must match surah:ayah",
      });
    }
  });

export const detectionDiagnosticsSchema = z.object({
  speechRegionCount: z.number().int().nonnegative(),
  unmatchedRegionCount: z.number().int().nonnegative(),
  lowConfidenceSegmentIds: z.array(z.string()),
});

export const quranDetectionResultSchema = z
  .object({
    schemaVersion: z.literal("2.0"),
    jobId: z.string().regex(/^job_/),
    asrModel: z.string().min(1),
    surahHint: z.number().int().min(1).max(SURAH_COUNT).nullable(),
    media: mediaMetadataSchema,
    segments: z.array(ayahSegmentSchema),
    diagnostics: detectionDiagnosticsSchema,
  })
  .superRefine((res, ctx) => {
    const ids = new Set<string>();
    for (let i = 0; i < res.segments.length; i++) {
      const seg = res.segments[i]!;
      if (ids.has(seg.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate segment id: ${seg.id}`,
        });
      }
      ids.add(seg.id);
      if (i > 0 && res.segments[i - 1]!.endMs > seg.startMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Segments must be sorted and non-overlapping",
        });
      }
    }
    const last = res.segments[res.segments.length - 1];
    if (last && last.endMs > res.media.durationMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Segments must end within media duration",
      });
    }
  });

export const analysisTaskStatusSchema = z.object({
  stage: jobStatusSchema,
  result: quranDetectionResultSchema.optional(),
  error: jobErrorSchema.optional(),
});

export const mlHealthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.literal("ml-service"),
  components: z.record(z.string(), z.boolean()),
});
