import type {
  AnalyzeRequest,
  JobError,
  JobStatus,
  MlHealth,
  QuranDetectionResult,
} from "@kaol/shared-types";

export interface AnalysisTaskStatus {
  stage: JobStatus;
  result?: QuranDetectionResult;
  error?: JobError;
}

/**
 * Typed client interface for the Python ML service (Backend §13).
 * Export methods are added in Phase 22.
 */
export interface MlServiceClient {
  startAnalysis(req: AnalyzeRequest): Promise<void>;
  getAnalysisStatus(jobId: string): Promise<AnalysisTaskStatus>;
  health(): Promise<MlHealth>;
}
