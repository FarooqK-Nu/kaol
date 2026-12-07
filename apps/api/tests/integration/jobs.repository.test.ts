import { afterAll, describe, expect, it } from "bun:test";
import { jobRepository } from "../../src/modules/jobs/jobs.repository";
import { jobsService } from "../../src/modules/jobs/jobs.service";
import { InvalidJobTransitionError } from "../../src/modules/jobs/jobs.transitions";

describe("JobRepository and JobsService Integration", () => {
  const testJobId = `job_test_${Date.now()}`;

  afterAll(async () => {
    await jobRepository.deleteJob(testJobId).catch(() => {});
  });

  it("creates a new job with default queued status, surahHint, warnings, and mediaMetadata", async () => {
    const job = await jobsService.createJob({
      id: testJobId,
      surahHint: 18,
      sourceFilename: "sample_recitation.mp4",
      sourceMediaReference: "data/jobs/sample_recitation.mp4",
    });

    expect(job).toBeDefined();
    expect(job.id).toBe(testJobId);
    expect(job.status).toBe("queued");
    expect(job.surahHint).toBe(18);
    expect(job.warnings).toEqual([]);
    expect(job.mediaMetadata).toBeNull();
    expect(job.detectionReference).toBeNull();
    expect(job.sourceFilename).toBe("sample_recitation.mp4");
    expect(job.sourceMediaReference).toBe("data/jobs/sample_recitation.mp4");
    expect(job.createdAt).toBeInstanceOf(Date);
    expect(job.updatedAt).toBeInstanceOf(Date);
  });

  it("retrieves an existing job by ID", async () => {
    const job = await jobRepository.getJobById(testJobId);
    expect(job).not.toBeNull();
    expect(job?.id).toBe(testJobId);
    expect(job?.status).toBe("queued");
    expect(job?.surahHint).toBe(18);
  });

  it("rejects an invalid state transition from queued to ready_for_review", async () => {
    expect(async () => {
      await jobsService.transitionJobStatus(testJobId, "ready_for_review");
    }).toThrow(InvalidJobTransitionError);
  });

  it("walks valid stages and writes detectionReference on ready_for_review", async () => {
    await jobsService.transitionJobStatus(testJobId, "validating_media");
    await jobsService.transitionJobStatus(testJobId, "extracting_audio");
    await jobsService.transitionJobStatus(testJobId, "detecting_speech");
    await jobsService.transitionJobStatus(testJobId, "transcribing");
    await jobsService.transitionJobStatus(testJobId, "matching_ayahs");

    const readyJob = await jobsService.transitionJobStatus(testJobId, "ready_for_review", {
      detectionReference: `data/jobs/${testJobId}/detection.json`,
    });

    expect(readyJob.status).toBe("ready_for_review");
    expect(readyJob.detectionReference).toBe(`data/jobs/${testJobId}/detection.json`);
  });

  it("transitions back to queued on redetect and then to failed with error fields", async () => {
    const requeued = await jobsService.transitionJobStatus(testJobId, "queued");
    expect(requeued.status).toBe("queued");
    expect(requeued.errorCode).toBeNull();
    expect(requeued.errorMessage).toBeNull();

    const failedJob = await jobsService.transitionJobStatus(testJobId, "failed", {
      errorCode: "AUDIO_EXTRACTION_FAILED",
      errorMessage: "Corrupt audio stream",
    });

    expect(failedJob.status).toBe("failed");
    expect(failedJob.errorCode).toBe("AUDIO_EXTRACTION_FAILED");
    expect(failedJob.errorMessage).toBe("Corrupt audio stream");
  });

  it("deletes the job", async () => {
    const deleted = await jobRepository.deleteJob(testJobId);
    expect(deleted).toBe(true);
  });
});
