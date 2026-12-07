export const SUPPORTED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".mkv", ".webm"] as const;
export type SupportedVideoExtension = (typeof SUPPORTED_VIDEO_EXTENSIONS)[number];

/** Metadata extracted from the source video via ffprobe. All times are integer ms. */
export interface MediaMetadata {
  durationMs: number;
  width: number; // displayed width after rotation / SAR
  height: number;
  fps: number;
  container: string;
  videoCodec: string;
  audioCodec: string;
  sampleRate: number;
  channels: number;
}
