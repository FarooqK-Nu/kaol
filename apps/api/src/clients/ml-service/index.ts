import { env } from "../../config/env";
import { HttpMlServiceClient } from "./http-ml-service.client";
import { MockMlServiceClient } from "./mock-ml-service.client";
import type { MlServiceClient } from "./ml-service.client";

export type { AnalysisTaskStatus, MlServiceClient } from "./ml-service.client";
export {
  MlServiceProtocolError,
  MlServiceRequestError,
  MlServiceUnavailableError,
} from "./ml-service.errors";
export {
  HttpMlServiceClient,
  type HttpMlServiceClientOptions,
} from "./http-ml-service.client";
export {
  MockMlServiceClient,
  MOCK_ANALYSIS_STAGES,
  type MockMlServiceClientOptions,
} from "./mock-ml-service.client";
export {
  analysisTaskStatusSchema,
  ayahSegmentSchema,
  detectionDiagnosticsSchema,
  exportStatusSchema,
  glyphRunSchema,
  jobErrorSchema,
  jobStatusSchema,
  mediaMetadataSchema,
  mlHealthSchema,
  quranDetectionResultSchema,
} from "./ml-service.schemas";

export const mockMlServiceClient: MlServiceClient = new MockMlServiceClient();
export const mlServiceClient: MlServiceClient =
  env.ML_CLIENT === "http"
    ? new HttpMlServiceClient({
        baseUrl: env.ML_SERVICE_URL,
        timeoutMs: env.ML_REQUEST_TIMEOUT_MS,
      })
    : mockMlServiceClient;
