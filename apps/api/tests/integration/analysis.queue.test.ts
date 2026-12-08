import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { Server } from "node:http";
import { Readable } from "node:stream";
import { Queue, Worker } from "bullmq";
import { app } from "../../src/main";
import { env } from "../../src/config/env";
import { MockMlServiceClient } from "../../src/clients/ml-service";
import { jobRepository } from "../../src/modules/jobs/jobs.repository";
import { JobsService, QueueUnavailableError } from "../../src/modules/jobs/jobs.service";
import { buildQueueConnection } from "../../src/queue/connection";
import { createAnalysisProcessor } from "../../src/queue/consumers/analysis.consumer";
import { BullAnalysisProducer } from "../../src/queue/producers/analysis.producer";
import { ANALYSIS_QUEUE, closeQueues, getAnalysisQueue, type AnalysisJobPayload } from "../../src/queue/queues";
import { LocalStorageService } from "../../src/storage";

async function waitForStatus(
  jobId: string,
  expectedStatus: string,
  timeoutMs = 5000
): Promise<Awaited<ReturnType<typeof jobRepository.getJobById>>> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = await jobRepository.getJobById(jobId);
    if (job && job.status === expectedStatus) {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return jobRepository.getJobById(jobId);
}

describe("Analysis Queue & Worker Integration", () => {
  let server: Server;
  let baseUrl: string;
  const storage = new LocalStorageService();
  const createdJobIds: string[] = [];

  beforeAll(async () => {
    await getAnalysisQueue().obliterate({ force: true }).catch(() => {});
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
      await storage.cleanupJob(jobId).catch(() => {});
      await jobRepository.deleteJob(jobId).catch(() => {});
    }
    await getAnalysisQueue().obliterate({ force: true }).catch(() => {});
    await closeQueues();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("POST /api/jobs returns 201 queued immediately and worker drives job to ready_for_review", async () => {
    const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const formData = new FormData();
    formData.append("file", new Blob([mp4Bytes], { type: "video/mp4" }), "recitation.mp4");

    const res = await fetch(`${baseUrl}/api/jobs`, {
      method: "POST",
      body: formData,
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { jobId: string; status: string };
    expect(body.status).toBe("queued");
    createdJobIds.push(body.jobId);

    const jobsService = new JobsService();
    const worker = new Worker<AnalysisJobPayload>(
      ANALYSIS_QUEUE,
      createAnalysisProcessor({
        jobsService,
        mlClient: new MockMlServiceClient(),
        pollIntervalMs: 10,
      }),
      {
        connection: buildQueueConnection(env.REDIS_URL),
        prefix: env.QUEUE_PREFIX,
        concurrency: 1,
      }
    );

    try {
      const settled = await waitForStatus(body.jobId, "ready_for_review");
      expect(settled).not.toBeNull();
      expect(settled?.status).toBe("ready_for_review");
      expect(settled?.errorCode).toBeNull();
    } finally {
      await worker.close();
    }
  });

  it("duplicate delivery after ready_for_review leaves status and updatedAt unchanged", async () => {
    const jobId = createdJobIds[0];
    expect(jobId).toBeDefined();

    const before = await jobRepository.getJobById(jobId);
    expect(before?.status).toBe("ready_for_review");

    let completedDuplicate = false;
    const worker = new Worker<AnalysisJobPayload>(
      ANALYSIS_QUEUE,
      async (bullJob) => {
        const processor = createAnalysisProcessor({
          jobsService: new JobsService(),
          mlClient: new MockMlServiceClient(),
          pollIntervalMs: 10,
        });
        await processor(bullJob);
        completedDuplicate = true;
      },
      {
        connection: buildQueueConnection(env.REDIS_URL),
        prefix: env.QUEUE_PREFIX,
        concurrency: 1,
      }
    );

    try {
      await getAnalysisQueue().add(
        "analyze",
        { jobId },
        {
          jobId: `analyze-${jobId}-dup-${Date.now()}`,
          removeOnComplete: true,
          removeOnFail: true,
        }
      );

      const deadline = Date.now() + 3000;
      while (!completedDuplicate && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(completedDuplicate).toBe(true);

      const after = await jobRepository.getJobById(jobId);
      expect(after?.status).toBe("ready_for_review");
      expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
    } finally {
      await worker.close();
    }
  });

  it("dedupes double enqueueAnalysis calls for the same jobId before worker runs", async () => {
    await getAnalysisQueue().obliterate({ force: true });
    const jobId = `job_dedupe_${Date.now()}`;
    const { bullAnalysisProducer } = await import("../../src/queue/producers/analysis.producer");

    await bullAnalysisProducer.enqueueAnalysis(jobId);
    await bullAnalysisProducer.enqueueAnalysis(jobId);

    const waitingCount = await getAnalysisQueue().getWaitingCount();
    expect(waitingCount).toBe(1);

    await getAnalysisQueue().obliterate({ force: true });
  });

  it("fails fast with QueueUnavailableError and marks job failed when Redis is unreachable", async () => {
    const deadQueue = new Queue<AnalysisJobPayload>(ANALYSIS_QUEUE, {
      connection: buildQueueConnection("redis://127.0.0.1:63999", {
        enableOfflineQueue: false,
        connectTimeout: 500,
      }),
      prefix: env.QUEUE_PREFIX,
    });
    deadQueue.on("error", () => {});

    const deadProducer = new BullAnalysisProducer(() => deadQueue, 500);
    const service = new JobsService(jobRepository, storage, deadProducer);
    const start = Date.now();

    let caught: unknown;
    try {
      await service.createJobFromStream({
        originalFilename: "dead-redis.mp4",
        extension: ".mp4",
        stream: Readable.from([Buffer.from("video")]),
      });
    } catch (err) {
      caught = err;
    } finally {
      await deadQueue.close().catch(() => {});
    }

    const elapsedMs = Date.now() - start;
    expect(caught).toBeInstanceOf(QueueUnavailableError);
    expect(elapsedMs).toBeLessThan(3000);

    // Find and clean up the failed job created by createJobFromStream
    const recent = await jobRepository.listJobs(5, 0);
    const failedJob = recent.find((j) => j.sourceFilename === "dead-redis.mp4");
    expect(failedJob).toBeDefined();
    expect(failedJob?.status).toBe("failed");
    expect(failedJob?.errorCode).toBe("QUEUE_UNAVAILABLE");
    if (failedJob) {
      createdJobIds.push(failedJob.id);
    }
  });
});
