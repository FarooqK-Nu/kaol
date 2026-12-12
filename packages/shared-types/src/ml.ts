import type { AyahSegment, QuranDetectionResult } from "./ayah-segments";
import type { JobError } from "./errors";
import type { ExportArtifact, ExportStatus } from "./exports";
import type { JobStatus } from "./jobs";
import type { MediaMetadata } from "./media";
import type { VisualStyleSettings } from "./timeline";

/** POST /v1/analysis. Refs are relative to the shared data/ root. */
export interface AnalyzeRequest {
  jobId: string;
  sourceRef: string; // e.g. "jobs/job_123/input.mp4"
  surahHint: number | null;
}

/** POST /v1/exports. */
export interface RenderExportRequest {
  jobId: string;
  exportId: string;
  sourceRef: string;
  outputRef: string; // e.g. "jobs/job_123/exports/exp_456/output.mp4"
  media: MediaMetadata;
  segments: AyahSegment[];
  style: VisualStyleSettings;
}

/** GET /v1/analysis/{jobId}, GET /v1/exports/{exportId}. */
export interface MlTaskStatus {
  stage: JobStatus | ExportStatus;
  result?: QuranDetectionResult | ExportArtifact;
  error?: JobError;
}

/** GET /health on the Python ML service. */
export interface MlHealth {
  status: "ok" | "degraded";
  service: "ml-service";
  components: Record<string, boolean>;
}
