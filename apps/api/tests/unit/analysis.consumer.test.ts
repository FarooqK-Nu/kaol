import { describe, expect, it } from "bun:test";
import type { JobStatus } from "@kaol/shared-types";
import type { Job as BullJob } from "bullmq";
import type { JobSelectModel } from "../../src/database/schema/jobs";
import type { TransitionOptions } from "../../src/modules/jobs/jobs.service";
import { isValidJobTransition, InvalidJobTransitionError } from "../../src/modules/jobs/jobs.transitions";
import {
  MockMlServiceClient,
  MlServiceUnavailableError,
  type MlServiceClient,
} from "../../src/clients/ml-service";
import {
  createAnalysisProcessor,
  type AnalysisJobsService,
} from "../../src/queue/consumers/analysis.consumer";
import type { AnalysisJobPayload } from "../../src/queue/queues";

function makeJob(overrides: Partial<JobSelectModel> = {}): JobSelectModel {
  const now = new Date();
  return {
    id: "job_test_123456",
    status: "queued",
    surahHint: null,
    sourceFilename: "recitation.mp4",
    sourceMediaReference: "data/jobs/job_test_123456/input.mp4",
    mediaMetadata: null,
    detectionReference: null,
    warnings: [],
    errorCode: null,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class FakeJobsService implements AnalysisJobsService {
  public readonly transitions: JobStatus[] = [];
  public job: JobSelectModel | null;

  constructor(initialJob: JobSelectModel | null) {
    this.job = initialJob;
  }

  async getJobById(id: string): Promise<JobSelectModel | null> {
    if (!this.job || this.job.id !== id) {
      return null;
    }
    return { ...this.job };
  }

  async transitionJobStatus(
    id: string,
    targetStatus: JobStatus,
    options: TransitionOptions = {}
  ): Promise<JobSelectModel> {
    if (!this.job || this.job.id !== id) {
      throw new Error(`Job not found: ${id}`);
    }
    if (!isValidJobTransition(this.job.status, targetStatus)) {
      throw new InvalidJobTransitionError(this.job.status, targetStatus);
    }

    this.transitions.push(targetStatus);
    this.job = {
      ...this.job,
      status: targetStatus,
      errorCode: targetStatus === "failed" ? (options.errorCode ?? "JOB_FAILED") : this.job.errorCode,
      errorMessage:
        targetStatus === "failed" ? (options.errorMessage ?? "Processing failed") : this.job.errorMessage,
      updatedAt: new Date(),
    };
    return { ...this.job };
  }
}

function makeBullJob(
  jobId: string,
  overrides: { attemptsMade?: number; attempts?: number } = {}
): BullJob<AnalysisJobPayload> {
  return {
    data: { jobId },
    attemptsMade: overrides.attemptsMade ?? 0,
    opts: { attempts: overrides.attempts ?? 3 },
  } as unknown as BullJob<AnalysisJobPayload>;
}

describe("Analysis Consumer Unit Tests", () => {
  it("walks a queued job through every stage in order to ready_for_review", async () => {
    const fakeJobs = new FakeJobsService(makeJob({ status: "queued" }));
    const mlClient = new MockMlServiceClient();
    const processor = createAnalysisProcessor({
      jobsService: fakeJobs,
      mlClient,
      pollIntervalMs: 0,
    });

    await processor(makeBullJob("job_test_123456"));

    expect(fakeJobs.transitions).toEqual([
      "validating_media",
      "extracting_audio",
      "detecting_speech",
      "transcribing",
      "matching_ayahs",
      "ready_for_review",
    ]);
    expect(fakeJobs.job?.status).toBe("ready_for_review");
  });

  it("ignores duplicate delivery for ready_for_review, failed, and processing on first attempt", async () => {
    for (const status of ["ready_for_review", "failed", "transcribing"] as const) {
      const fakeJobs = new FakeJobsService(makeJob({ status }));
      let startCalled = false;
      const mlClient: MlServiceClient = {
        async startAnalysis() {
          startCalled = true;
        },
        async getAnalysisStatus() {
          return { stage: "ready_for_review" };
        },
      };

      const processor = createAnalysisProcessor({
        jobsService: fakeJobs,
        mlClient,
        pollIntervalMs: 0,
      });

      await processor(makeBullJob("job_test_123456", { attemptsMade: 0 }));
      expect(startCalled).toBe(false);
      expect(fakeJobs.transitions).toEqual([]);
      expect(fakeJobs.job?.status).toBe(status);
    }
  });

  it("marks job failed with ML error code and resolves (no retry) on deterministic failure", async () => {
    const fakeJobs = new FakeJobsService(makeJob({ status: "queued" }));
    const mlClient = new MockMlServiceClient({
      failAtStage: "validating_media",
      error: {
        code: "MEDIA_HAS_NO_AUDIO",
        message: "The uploaded video has no audio track.",
        stage: "validating_media",
        retryable: false,
      },
    });
    const processor = createAnalysisProcessor({
      jobsService: fakeJobs,
      mlClient,
      pollIntervalMs: 0,
    });

    await expect(processor(makeBullJob("job_test_123456"))).resolves.toBeUndefined();
    expect(fakeJobs.job?.status).toBe("failed");
    expect(fakeJobs.job?.errorCode).toBe("MEDIA_HAS_NO_AUDIO");
    expect(fakeJobs.job?.errorMessage).toBe("The uploaded video has no audio track.");
  });

  it("rethrows MlServiceUnavailableError for retry and marks failed on the final attempt", async () => {
    const mlClient = new MockMlServiceClient({
      startAnalysisError: new MlServiceUnavailableError("Connection refused"),
    });

    const firstAttemptJobs = new FakeJobsService(makeJob({ status: "queued" }));
    const processor1 = createAnalysisProcessor({
      jobsService: firstAttemptJobs,
      mlClient,
      pollIntervalMs: 0,
    });

    await expect(
      processor1(makeBullJob("job_test_123456", { attemptsMade: 0, attempts: 3 }))
    ).rejects.toThrow(MlServiceUnavailableError);
    expect(firstAttemptJobs.job?.status).toBe("queued");

    const finalAttemptJobs = new FakeJobsService(makeJob({ status: "queued" }));
    const processor2 = createAnalysisProcessor({
      jobsService: finalAttemptJobs,
      mlClient,
      pollIntervalMs: 0,
    });

    await expect(
      processor2(makeBullJob("job_test_123456", { attemptsMade: 2, attempts: 3 }))
    ).rejects.toThrow(MlServiceUnavailableError);
    expect(finalAttemptJobs.job?.status).toBe("failed");
    expect(finalAttemptJobs.job?.errorCode).toBe("INTERNAL_ERROR");
  });

  it("resumes polling without restarting when attemptsMade > 0 on a processing job", async () => {
    const fakeJobs = new FakeJobsService(makeJob({ status: "detecting_speech" }));
    const mlClient = new MockMlServiceClient();
    // Pre-populate ML state as if a prior attempt already started it
    await mlClient.startAnalysis({
      jobId: "job_test_123456",
      sourceRef: "jobs/job_test_123456/input.mp4",
      surahHint: null,
    });

    let startCalls = 0;
    const wrappedClient: MlServiceClient = {
      async startAnalysis(req) {
        startCalls++;
        return mlClient.startAnalysis(req);
      },
      getAnalysisStatus: (id) => mlClient.getAnalysisStatus(id),
    };

    const processor = createAnalysisProcessor({
      jobsService: fakeJobs,
      mlClient: wrappedClient,
      pollIntervalMs: 0,
    });

    await processor(makeBullJob("job_test_123456", { attemptsMade: 1, attempts: 3 }));

    expect(startCalls).toBe(0);
    expect(fakeJobs.transitions).toEqual(["transcribing", "matching_ayahs", "ready_for_review"]);
    expect(fakeJobs.job?.status).toBe("ready_for_review");
  });

  it("persists intermediate stages in order when ML skips stages", async () => {
    const fakeJobs = new FakeJobsService(makeJob({ status: "queued" }));
    const mlClient = new MockMlServiceClient({
      skipStages: ["extracting_audio", "detecting_speech", "matching_ayahs"],
    });
    const processor = createAnalysisProcessor({
      jobsService: fakeJobs,
      mlClient,
      pollIntervalMs: 0,
    });

    await processor(makeBullJob("job_test_123456"));

    expect(fakeJobs.transitions).toEqual([
      "validating_media",
      "extracting_audio",
      "detecting_speech",
      "transcribing",
      "matching_ayahs",
      "ready_for_review",
    ]);
    expect(fakeJobs.job?.status).toBe("ready_for_review");
  });
});
