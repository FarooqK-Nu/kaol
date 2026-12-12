import fs from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, test } from "bun:test";
import type { Job as BullJob } from "bullmq";
import { HttpMlServiceClient } from "../../src/clients/ml-service";
import { env, getResolvedStorageRoot } from "../../src/config/env";
import { jobsService } from "../../src/modules/jobs/jobs.service";
import { createAnalysisProcessor } from "../../src/queue/consumers/analysis.consumer";
import type { AnalysisJobPayload } from "../../src/queue/queues";

const runIntegration = process.env.RUN_ML_INTEGRATION === "1";

describe("ML Bridge Integration (Python service)", () => {
  const createdJobIds: string[] = [];

  afterAll(async () => {
    const storageRoot = await getResolvedStorageRoot();
    for (const jobId of createdJobIds) {
      await fs.rm(path.join(storageRoot, jobId), { recursive: true, force: true });
      await jobsService.deleteJob(jobId).catch(() => {});
    }
  });

  test.skipIf(!runIntegration)(
    "drives a DB job from queued to ready_for_review via Python ML service",
    async () => {
      const jobId = `job_ml_bridge_${Date.now()}`;
      createdJobIds.push(jobId);

      const storageRoot = await getResolvedStorageRoot();
      const jobDir = path.join(storageRoot, jobId);
      await fs.mkdir(jobDir, { recursive: true });
      await fs.writeFile(path.join(jobDir, "input.mp4"), Buffer.from("dummy mp4"));

      await jobsService.createJob({
        id: jobId,
        surahHint: 1,
        sourceFilename: "input.mp4",
        sourceMediaReference: `data/jobs/${jobId}/input.mp4`,
      });

      const mlClient = new HttpMlServiceClient({
        baseUrl: env.ML_SERVICE_URL,
        timeoutMs: env.ML_REQUEST_TIMEOUT_MS,
      });

      const processor = createAnalysisProcessor({
        jobsService,
        mlClient,
        pollIntervalMs: 100,
      });

      const bullJob = {
        data: { jobId },
        attemptsMade: 0,
        opts: { attempts: 1 },
      } as unknown as BullJob<AnalysisJobPayload>;

      await processor(bullJob);

      const updated = await jobsService.getJobById(jobId);
      expect(updated?.status).toBe("ready_for_review");
    }
  );
});
