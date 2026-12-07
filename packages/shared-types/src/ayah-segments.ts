import type { MediaMetadata } from "./media";
import type { AyahSegmentKind, GlyphRun } from "./quran";

/** One displayed ayah instance on the timeline (Data_contract §8). */
export interface AyahSegment {
  id: string; // prefix: seg_, unique within the job
  kind: AyahSegmentKind;
  surah: number; // 1..114
  ayah: number; // 1..N; basmala: 0
  ayahKey: string; // "56:47"; basmala: "basmala"
  pageNumber: number; // === glyphRuns[0].pageNumber
  glyphRuns: GlyphRun[]; // authoritative for rendering
  qpcV2Glyphs: string; // === glyphRuns.map(r => r.glyphs).join("")
  englishText: string; // Saheeh International, user-editable
  startMs: number;
  endMs: number;
  confidence: number; // 0..1
}

export interface DetectionDiagnostics {
  speechRegionCount: number;
  unmatchedRegionCount: number;
  lowConfidenceSegmentIds: string[];
}

/** ML → API analysis result, saved verbatim as detection.json. */
export interface QuranDetectionResult {
  schemaVersion: "2.0";
  jobId: string;
  asrModel: string;
  surahHint: number | null;
  media: MediaMetadata;
  segments: AyahSegment[]; // ordered by startMs, non-overlapping
  diagnostics: DetectionDiagnostics;
}
