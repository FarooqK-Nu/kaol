import { MockMlServiceClient } from "./mock-ml-service.client";
import type { MlServiceClient } from "./ml-service.client";

export type { MlServiceClient } from "./ml-service.client";
export { MlServiceUnavailableError } from "./ml-service.errors";
export {
  MockMlServiceClient,
  MOCK_ANALYSIS_STAGES,
  type MockMlServiceClientOptions,
} from "./mock-ml-service.client";

export const mockMlServiceClient: MlServiceClient = new MockMlServiceClient();
export const mlServiceClient: MlServiceClient = mockMlServiceClient;
