import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { Server } from "node:http";
import type { JobResponse } from "@kaol/shared-types";
import { app } from "../../src/main";
import { jobsService } from "../../src/modules/jobs/jobs.service";
import { jobRepository } from "../../src/modules/jobs/jobs.repository";

describe("GET /api/jobs/:jobId Integration", () => {
  let server: Server;
  let baseUrl: string;
  const createdJobIds: string[] = [];

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === "object" && addr ? addr.port : 3003;
        baseUrl = `http://localhost:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const jobId of createdJobIds) {
      await jobRepository.deleteJob(jobId).catch(() => {});
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("returns 200 JobResponse with Cache-Control: no-store for an existing job", async () => {
    const job = await jobsService.createJob({
      surahHint: 18,
      sourceFilename: "kahf.mp4",
      sourceMediaReference: "data/jobs/test/input.mp4",
    });
    createdJobIds.push(job.id);

    const res = await fetch(`${baseUrl}/api/jobs/${job.id}`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const body = (await res.json()) as JobResponse;
    expect(body).toEqual({
      jobId: job.id,
      status: "queued",
      progress: { stage: "queued" },
      surahHint: 18,
      media: null,
      warnings: [],
      error: null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    });
  });

  it("returns 404 JOB_NOT_FOUND for an unknown valid-format jobId", async () => {
    const unknownId = "job_ffffffffffffffffffffffffffffffff";
    const res = await fetch(`${baseUrl}/api/jobs/${unknownId}`);

    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body).toEqual({
      error: {
        code: "JOB_NOT_FOUND",
        message: "Job was not found.",
      },
    });
  });

  it("returns 404 JOB_NOT_FOUND for a malformed jobId", async () => {
    const res = await fetch(`${baseUrl}/api/jobs/not-a-valid-job-id`);

    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body).toEqual({
      error: {
        code: "JOB_NOT_FOUND",
        message: "Job was not found.",
      },
    });
  });
});
