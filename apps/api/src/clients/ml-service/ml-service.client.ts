import type { AnalyzeRequest, MlTaskStatus } from "@kaol/shared-types";

/**
 * Typed client interface for the Python ML service (Backend §13).
 * Export and health methods are added in Phases 11 and 22.
 */
export interface MlServiceClient {
  startAnalysis(req: AnalyzeRequest): Promise<void>;
  getAnalysisStatus(jobId: string): Promise<MlTaskStatus>;
}
