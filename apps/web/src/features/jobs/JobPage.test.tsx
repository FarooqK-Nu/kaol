import { afterEach, describe, expect, it } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { JobResponse, JobStatus } from "@kaol/shared-types";
import { JobPage } from "./JobPage";

const originalFetch = globalThis.fetch;
const JOB_ID = "job_0123456789abcdef0123456789abcdef";

function makeJobResponse(
  status: JobStatus,
  overrides: Partial<JobResponse> = {}
): JobResponse {
  return {
    jobId: JOB_ID,
    status,
    progress:
      status === "ready_for_review" || status === "failed" ? undefined : { stage: status },
    surahHint: null,
    media: null,
    warnings: [],
    error: null,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

function renderJobPage(pollIntervalMs = 20) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/jobs/${JOB_ID}`]}>
        <Routes>
          <Route path="/jobs/:jobId" element={<JobPage pollIntervalMs={pollIntervalMs} />} />
          <Route path="/" element={<div>Upload Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

  return { ...view, queryClient };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("JobPage", () => {
  it("polls from queued -> transcribing -> ready_for_review and stops at ready", async () => {
    const responses: JobResponse[] = [
      makeJobResponse("queued", { surahHint: 18 }),
      makeJobResponse("transcribing", { surahHint: 18 }),
      makeJobResponse("ready_for_review", {
        surahHint: 18,
        warnings: [{ code: "NO_AYAHS_DETECTED", message: "No ayahs were detected." }],
      }),
    ];
    let callCount = 0;

    globalThis.fetch = (async () => {
      const payload = responses[Math.min(callCount, responses.length - 1)];
      callCount += 1;
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const { queryClient } = renderJobPage(20);

    await waitFor(() => {
      expect(screen.getByText("Ready for review. The editor arrives in a later phase.")).toBeTruthy();
    });

    expect(screen.getByText("Surah 18 hint")).toBeTruthy();
    expect(screen.getByText("No ayahs were detected.")).toBeTruthy();
    expect(screen.getByText(JOB_ID)).toBeTruthy();

    const callsAtReady = callCount;
    await new Promise((r) => setTimeout(r, 80));
    expect(callCount).toBe(callsAtReady);
    queryClient.clear();
  });

  it("shows safe error message and code on failed and stops polling", async () => {
    let callCount = 0;
    const failedJob = makeJobResponse("failed", {
      error: {
        code: "ASR_FAILED",
        message: "Speech recognition failed.",
      },
    });

    globalThis.fetch = (async () => {
      callCount += 1;
      return new Response(JSON.stringify(failedJob), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const { queryClient } = renderJobPage(20);

    await waitFor(() => {
      expect(screen.getByText("Speech recognition failed.")).toBeTruthy();
    });

    expect(screen.getByText("ASR_FAILED")).toBeTruthy();
    const uploadLink = screen.getByRole("link", { name: /start new upload/i });
    expect(uploadLink.getAttribute("href")).toBe("/");

    const callsAtFailed = callCount;
    await new Promise((r) => setTimeout(r, 80));
    expect(callCount).toBe(callsAtFailed);
    queryClient.clear();
  });

  it("shows Job not found card on 404 JOB_NOT_FOUND", async () => {
    let callCount = 0;

    globalThis.fetch = (async () => {
      callCount += 1;
      return new Response(
        JSON.stringify({
          error: { code: "JOB_NOT_FOUND", message: "Job was not found." },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const { queryClient } = renderJobPage(20);

    await waitFor(() => {
      expect(screen.getByText("Job not found")).toBeTruthy();
    });

    const uploadLink = screen.getByRole("link", { name: /start new upload/i });
    expect(uploadLink.getAttribute("href")).toBe("/");

    const callsAt404 = callCount;
    await new Promise((r) => setTimeout(r, 80));
    expect(callCount).toBe(callsAt404);
    queryClient.clear();
  });

  it("stops polling after unmount", async () => {
    let callCount = 0;

    globalThis.fetch = (async () => {
      callCount += 1;
      return new Response(JSON.stringify(makeJobResponse("queued")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const { unmount, queryClient } = renderJobPage(20);

    await waitFor(() => {
      expect(screen.getByText("Analyzing your video…")).toBeTruthy();
    });

    unmount();
    const callsAtUnmount = callCount;
    await new Promise((r) => setTimeout(r, 80));
    expect(callCount).toBe(callsAtUnmount);
    queryClient.clear();
  });
});
