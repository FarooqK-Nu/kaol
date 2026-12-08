import { describe, expect, it } from "bun:test";
import { Readable } from "node:stream";
import type { JobStatus } from "@kaol/shared-types";
import type { JobInsertModel, JobSelectModel } from "../../src/database/schema/jobs";
import type { JobRepository } from "../../src/modules/jobs/jobs.repository";
import { JobsService, QueueUnavailableError } from "../../src/modules/jobs/jobs.service";
import type { AnalysisQueueProducer } from "../../src/queue/producers/analysis.producer";
import type { StorageService } from "../../src/storage";

class InMemoryJobRepo {
  public job: JobSelectModel | null = null;

  async createJob(data: JobInsertModel): Promise<JobSelectModel> {
    this.job = {
      id: data.id,
      status: data.status ?? "queued",
      surahHint: data.surahHint ?? null,
      sourceFilename: data.sourceFilename ?? null,
      sourceMediaReference: data.sourceMediaReference ?? null,
      mediaMetadata: data.mediaMetadata ?? null,
      detectionReference: data.detectionReference ?? null,
      warnings: data.warnings ?? [],
      errorCode: data.errorCode ?? null,
      errorMessage: data.errorMessage ?? null,
      createdAt: data.createdAt ?? new Date(),
      updatedAt: data.updatedAt ?? new Date(),
    };
    return this.job;
  }

  async getJobById(id: string): Promise<JobSelectModel | null> {
    return this.job && this.job.id === id ? this.job : null;
  }

  async updateJob(id: string, updates: Partial<JobInsertModel>): Promise<JobSelectModel | null> {
    if (!this.job || this.job.id !== id) return null;
    this.job = { ...this.job, ...updates };
    return this.job;
  }

  async updateJobIfStatus(
    id: string,
    expectedStatus: JobStatus,
    updates: Partial<JobInsertModel>
  ): Promise<JobSelectModel | null> {
    if (!this.job || this.job.id !== id || this.job.status !== expectedStatus) return null;
    this.job = { ...this.job, ...updates };
    return this.job;
  }
}

function createFakeStorage(): StorageService {
  return {
    createJobWorkspace: async () => "",
    save: async () => {},
    saveStream: async (_jobId, _filename, stream) => {
      for await (const chunk of stream) {
        void chunk;
      }
    },
    getBuffer: async () => Buffer.alloc(0),
    getReadStream: async () => Readable.from([]),
    getFileStats: async () => ({ size: 0 }),
    exists: async () => true,
    delete: async () => {},
    cleanupJob: async () => {},
    getStorageReference: (jobId, filename) => `data/jobs/${jobId}/${filename}`,
  };
}

describe("JobsService enqueue unit tests", () => {
  it("calls producer.enqueueAnalysis once with the newly created jobId", async () => {
    const repo = new InMemoryJobRepo();
    const enqueued: string[] = [];
    const producer: AnalysisQueueProducer = {
      async enqueueAnalysis(jobId) {
        enqueued.push(jobId);
      },
    };

    const service = new JobsService(
      repo as unknown as JobRepository,
      createFakeStorage(),
      producer
    );

    const job = await service.createJobFromStream({
      originalFilename: "sample.mp4",
      extension: ".mp4",
      stream: Readable.from([Buffer.from("video")]),
      surahHint: 1,
    });

    expect(enqueued).toEqual([job.id]);
    expect(job.status).toBe("queued");
  });

  it("marks job failed with QUEUE_UNAVAILABLE and throws QueueUnavailableError when producer fails", async () => {
    const repo = new InMemoryJobRepo();
    const producer: AnalysisQueueProducer = {
      async enqueueAnalysis() {
        throw new Error("Redis connection refused");
      },
    };

    const service = new JobsService(
      repo as unknown as JobRepository,
      createFakeStorage(),
      producer
    );

    await expect(
      service.createJobFromStream({
        originalFilename: "sample.mp4",
        extension: ".mp4",
        stream: Readable.from([Buffer.from("video")]),
      })
    ).rejects.toThrow(QueueUnavailableError);

    expect(repo.job?.status).toBe("failed");
    expect(repo.job?.errorCode).toBe("QUEUE_UNAVAILABLE");
  });
});
