import type { AyahSegment } from "./ayah-segments";

export interface VisualStyleSettings {
  darkOverlayEnabled: boolean;
  darkOverlayOpacity: number; // 0..0.9
  vignetteEnabled: boolean;
  blurEnabled: boolean;
}

export const DEFAULT_VISUAL_STYLE: Readonly<VisualStyleSettings> = Object.freeze({
  darkOverlayEnabled: true,
  darkOverlayOpacity: 0.55,
  vignetteEnabled: false,
  blurEnabled: false,
});

export const MAX_DARK_OVERLAY_OPACITY = 0.9;
export const MIN_SEGMENT_DURATION_MS = 200;
export const MAX_ENGLISH_TEXT_LENGTH = 1000;

/** Editable state of one job (GET /api/jobs/:jobId/timeline). */
export interface Timeline {
  jobId: string;
  revision: number; // optimistic concurrency, starts at 1
  segments: AyahSegment[];
  style: VisualStyleSettings;
  updatedAt: string;
}

export type TimelineSegmentEdit = Pick<AyahSegment, "id" | "startMs" | "endMs" | "englishText">;

/** Body of PUT /api/jobs/:jobId/timeline. Omitting an existing id deletes it. */
export interface TimelineUpdateInput {
  baseRevision: number;
  segments: TimelineSegmentEdit[];
  style: VisualStyleSettings;
}
