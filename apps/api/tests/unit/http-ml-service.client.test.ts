import { afterEach, describe, expect, test } from "bun:test";
import {
  HttpMlServiceClient,
  MlServiceProtocolError,
  MlServiceRequestError,
  MlServiceUnavailableError,
} from "../../src/clients/ml-service";

import mlHealthJson from "../../../../packages/shared-types/fixtures/ml-health.json";
import mlTaskStatusInProgressJson from "../../../../packages/shared-types/fixtures/ml-task-status-in-progress.json";
import mlTaskStatusReadyJson from "../../../../packages/shared-types/fixtures/ml-task-status-ready.json";

describe("HttpMlServiceClient", () => {
  let server: ReturnType<typeof Bun.serve> | null = null;

  afterEach(() => {
    if (server) {
      server.stop(true);
      server = null;
    }
  });

  function startStub(handler: (req: Request) => Response | Promise<Response>): string {
    server = Bun.serve({
      port: 0,
      fetch: handler,
    });
    return `http://127.0.0.1:${server.port}`;
  }

  test("startAnalysis resolves on 202 and 409", async () => {
    let callCount = 0;
    const baseUrl = startStub(() => {
      callCount++;
      return new Response(
        JSON.stringify(
          callCount === 1
            ? { jobId: "job_123", stage: "queued" }
            : { error: { code: "TASK_ALREADY_RUNNING", message: "Already running" } }
        ),
        { status: callCount === 1 ? 202 : 409, headers: { "content-type": "application/json" } }
      );
    });

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    await client.startAnalysis({ jobId: "job_123", sourceRef: "jobs/job_123/input.mp4", surahHint: null });
    await client.startAnalysis({ jobId: "job_123", sourceRef: "jobs/job_123/input.mp4", surahHint: null });
    expect(callCount).toBe(2);
  });

  test("startAnalysis throws MlServiceRequestError on 422", async () => {
    const baseUrl = startStub(
      () =>
        new Response(
          JSON.stringify({ error: { code: "INVALID_REF", message: "Bad ref" } }),
          { status: 422, headers: { "content-type": "application/json" } }
        )
    );

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    await expect(
      client.startAnalysis({ jobId: "job_123", sourceRef: "../bad.mp4", surahHint: null })
    ).rejects.toThrow(MlServiceRequestError);
  });

  test("throws MlServiceUnavailableError on 503, connection refused, and timeout", async () => {
    const baseUrl503 = startStub(() => new Response("unavailable", { status: 503 }));
    const client503 = new HttpMlServiceClient({ baseUrl: baseUrl503, timeoutMs: 2000 });
    await expect(
      client503.startAnalysis({ jobId: "job_123", sourceRef: "jobs/job_123/input.mp4", surahHint: null })
    ).rejects.toThrow(MlServiceUnavailableError);

    server?.stop(true);
    server = null;

    // Connection refused
    await expect(client503.health()).rejects.toThrow(MlServiceUnavailableError);

    // Timeout
    const slowUrl = startStub(async () => {
      await new Promise((r) => setTimeout(r, 150));
      return new Response(JSON.stringify(mlHealthJson), { status: 200 });
    });
    const fastTimeoutClient = new HttpMlServiceClient({ baseUrl: slowUrl, timeoutMs: 30 });
    await expect(fastTimeoutClient.health()).rejects.toThrow(MlServiceUnavailableError);
  });

  test("getAnalysisStatus parses in-progress and ready responses", async () => {
    let step = 0;
    const baseUrl = startStub(() => {
      step++;
      const payload = step === 1 ? mlTaskStatusInProgressJson : mlTaskStatusReadyJson;
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    const first = await client.getAnalysisStatus("job_123");
    expect(first.stage).toBe("transcribing");

    const second = await client.getAnalysisStatus("job_123");
    expect(second.stage).toBe("ready_for_review");
    expect(second.result?.jobId).toBe("job_123");
  });

  test("getAnalysisStatus maps 404 to ML_TASK_NOT_FOUND failed status", async () => {
    const baseUrl = startStub(
      () =>
        new Response(
          JSON.stringify({ error: { code: "TASK_NOT_FOUND", message: "Not found" } }),
          { status: 404, headers: { "content-type": "application/json" } }
        )
    );

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    const status = await client.getAnalysisStatus("job_missing");
    expect(status.stage).toBe("failed");
    expect(status.error?.code).toBe("ML_TASK_NOT_FOUND");
    expect(status.error?.retryable).toBe(true);
  });

  test("getAnalysisStatus and health throw MlServiceProtocolError on invalid body", async () => {
    const baseUrl = startStub(
      () =>
        new Response(JSON.stringify({ unexpected: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    await expect(client.getAnalysisStatus("job_123")).rejects.toThrow(MlServiceProtocolError);
    await expect(client.health()).rejects.toThrow(MlServiceProtocolError);
  });

  test("health returns parsed MlHealth on 200", async () => {
    const baseUrl = startStub(
      () =>
        new Response(JSON.stringify(mlHealthJson), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );

    const client = new HttpMlServiceClient({ baseUrl, timeoutMs: 2000 });
    const health = await client.health();
    expect(health).toEqual(mlHealthJson);
  });
});
