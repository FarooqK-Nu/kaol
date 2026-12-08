import { afterEach, describe, expect, it } from "bun:test";
import { ApiError, getJson } from "./http";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("http getJson", () => {
  it("parses a 2xx JSON response", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

    const result = await getJson<{ ok: boolean }>("/api/test");
    expect(result).toEqual({ ok: true });
  });

  it("converts a non-2xx error envelope into ApiError with status", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { code: "JOB_NOT_FOUND", message: "Job was not found." },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      )) as unknown as typeof fetch;

    try {
      await getJson("/api/jobs/job_123");
      expect.unreachable("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe("JOB_NOT_FOUND");
      expect(apiErr.message).toBe("Job was not found.");
      expect(apiErr.status).toBe(404);
    }
  });

  it("converts a network failure into NETWORK_ERROR", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;

    try {
      await getJson("/api/jobs/job_123");
      expect.unreachable("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe("NETWORK_ERROR");
    }
  });

  it("converts a non-JSON body into INVALID_RESPONSE", async () => {
    globalThis.fetch = (async () =>
      new Response("<html>502 Bad Gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      })) as unknown as typeof fetch;

    try {
      await getJson("/api/jobs/job_123");
      expect.unreachable("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe("INVALID_RESPONSE");
      expect(apiErr.status).toBe(502);
    }
  });
});
