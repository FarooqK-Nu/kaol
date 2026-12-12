import type { AnalyzeRequest, MlHealth } from "@kaol/shared-types";
import type { AnalysisTaskStatus, MlServiceClient } from "./ml-service.client";
import {
  MlServiceProtocolError,
  MlServiceRequestError,
  MlServiceUnavailableError,
} from "./ml-service.errors";
import { analysisTaskStatusSchema, mlHealthSchema } from "./ml-service.schemas";

export interface HttpMlServiceClientOptions {
  baseUrl: string;
  timeoutMs: number;
}

const TRANSIENT_STATUS_CODES = new Set([502, 503, 504]);

function extractRemoteError(body: unknown): { code?: string; message?: string } {
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return {};
  }
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) {
    return {};
  }
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  const message = "message" in error && typeof error.message === "string" ? error.message : undefined;
  return { code, message };
}

export class HttpMlServiceClient implements MlServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: HttpMlServiceClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs;
  }

  private async requestJson(
    path: string,
    init?: RequestInit
  ): Promise<{ status: number; body: unknown }> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new MlServiceUnavailableError("ML service request failed.", err);
    }

    if (TRANSIENT_STATUS_CODES.has(response.status)) {
      throw new MlServiceUnavailableError(`ML service returned ${response.status}.`);
    }

    const text = await response.text();
    let body: unknown = undefined;
    if (text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch (err) {
        if (response.ok) {
          throw new MlServiceProtocolError("ML service returned non-JSON response.", err);
        }
      }
    }

    return { status: response.status, body };
  }

  async startAnalysis(req: AnalyzeRequest): Promise<void> {
    const { status, body } = await this.requestJson("/v1/analysis", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
    });

    if (status === 202 || status === 409) {
      return;
    }

    const remote = extractRemoteError(body);
    throw new MlServiceRequestError(
      remote.message ?? `ML service rejected analysis start (${status}).`,
      status,
      remote.code
    );
  }

  async getAnalysisStatus(jobId: string): Promise<AnalysisTaskStatus> {
    const { status, body } = await this.requestJson(
      `/v1/analysis/${encodeURIComponent(jobId)}`,
      { method: "GET" }
    );

    if (status === 404) {
      return {
        stage: "failed",
        error: {
          code: "ML_TASK_NOT_FOUND",
          message: "Analysis task was not found on the ML service.",
          stage: "queued",
          retryable: true,
        },
      };
    }

    if (status !== 200) {
      const remote = extractRemoteError(body);
      throw new MlServiceRequestError(
        remote.message ?? `ML service returned ${status} for analysis status.`,
        status,
        remote.code
      );
    }

    const parsed = analysisTaskStatusSchema.safeParse(body);
    if (!parsed.success) {
      throw new MlServiceProtocolError("Invalid analysis task status from ML service.", parsed.error);
    }

    return parsed.data;
  }

  async health(): Promise<MlHealth> {
    const { status, body } = await this.requestJson("/health", { method: "GET" });

    if (status !== 200) {
      const remote = extractRemoteError(body);
      throw new MlServiceRequestError(
        remote.message ?? `ML service health check returned ${status}.`,
        status,
        remote.code
      );
    }

    const parsed = mlHealthSchema.safeParse(body);
    if (!parsed.success) {
      throw new MlServiceProtocolError("Invalid health payload from ML service.", parsed.error);
    }

    return parsed.data;
  }
}
