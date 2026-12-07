import type { PublicError } from "./errors";

export type ExportStatus = "queued" | "rendering_overlays" | "encoding" | "completed" | "failed";

/** Body of POST /api/jobs/:jobId/export. */
export interface ExportJobInput {
  timelineRevision: number; // must equal the current revision
}

export interface ExportArtifact {
  filename: string; // e.g. "kaol-job_123-exp_456.mp4"
  mimeType: "video/mp4";
  sizeBytes: number;
  durationMs: number;
  width: number;
  height: number;
}

export interface ExportJobResponse {
  exportId: string; // prefix: exp_
  jobId: string;
  status: ExportStatus;
  timelineRevision: number;
  artifact: ExportArtifact | null;
  error: PublicError | null;
  createdAt: string;
  updatedAt: string;
}
