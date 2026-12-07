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
