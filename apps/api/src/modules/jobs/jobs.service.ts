import crypto from "node:crypto";
import type { Readable } from "node:stream";
import type { JobStatus } from "@kaol/shared-types";
import { jobRepository, type JobRepository } from "./jobs.repository";
import { isValidJobTransition, InvalidJobTransitionError } from "./jobs.transitions";
import type { JobSelectModel } from "../../database/schema/jobs";
import type { UploadFields } from "../../middleware/upload.middleware";
import { LocalStorageService, type StorageService } from "../../storage";
import { bullAnalysisProducer, type AnalysisQueueProducer } from "../../queue/producers/analysis.producer";

export class QueueUnavailableError extends Error {
  public readonly statusCode = 503;
  public readonly code = "QUEUE_UNAVAILABLE";
  public readonly retryable = true;

  constructor(message = "The job queue is unavailable. Please try again later.") {
    super(message);
    this.name = "QueueUnavailableError";
  }
}

export interface CreateJobInput {
  id?: string;
  surahHint?: number | null;
  sourceFilename?: string;
  sourceMediaReference?: string;
}

export interface CreateJobFromStreamInput {
  originalFilename: string;
  extension: string;
  stream: Readable;
  done?: Promise<UploadFields>;
  surahHint?: number | null;
}

export interface TransitionOptions {
  detectionReference?: string;
  errorCode?: string;
  errorMessage?: string;
}

export class JobsService {
  constructor(
    private readonly repo: JobRepository = jobRepository,
    private readonly storage: StorageService = new LocalStorageService(),
    private readonly producer: AnalysisQueueProducer = bullAnalysisProducer
  ) {}

  generateJobId(): string {
    return `job_${crypto.randomUUID().replace(/-/g, "")}`;
  }

  async createJob(input: CreateJobInput = {}): Promise<JobSelectModel> {
    const id = input.id || this.generateJobId();
    return this.repo.createJob({
      id,
      status: "queued",
      surahHint: input.surahHint ?? null,
      sourceFilename: input.sourceFilename,
      sourceMediaReference: input.sourceMediaReference,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async createJobFromStream(input: CreateJobFromStreamInput): Promise<JobSelectModel> {
    const id = this.generateJobId();
    const filename = `input${input.extension}`;

    await this.storage.createJobWorkspace(id);

    let resolvedSurahHint: number | null = input.surahHint ?? null;
    try {
      await this.storage.saveStream(id, filename, input.stream);
      if (input.done) {
        const fields = await input.done;
        resolvedSurahHint = fields.surahHint;
      }
    } catch (err) {
      await this.storage.cleanupJob(id).catch(() => {});
      throw err;
    }

    const sourceMediaReference = this.storage.getStorageReference(id, filename);

    let job: JobSelectModel;
    try {
      job = await this.repo.createJob({
        id,
        status: "queued",
        surahHint: resolvedSurahHint,
        sourceFilename: input.originalFilename,
        sourceMediaReference,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } catch (err) {
      await this.storage.cleanupJob(id).catch(() => {});
      throw err;
    }

    try {
      await this.producer.enqueueAnalysis(job.id);
    } catch {
      await this.transitionJobStatus(job.id, "failed", {
        errorCode: "QUEUE_UNAVAILABLE",
        errorMessage: "The job queue is unavailable. Please try again later.",
      }).catch(() => {});
      throw new QueueUnavailableError();
    }

    return job;
  }

  async getJobById(id: string): Promise<JobSelectModel | null> {
    return this.repo.getJobById(id);
  }

  async transitionJobStatus(
    id: string,
    targetStatus: JobStatus,
    options: TransitionOptions = {}
  ): Promise<JobSelectModel> {
    const currentJob = await this.repo.getJobById(id);
    if (!currentJob) {
      throw new Error(`Job not found: ${id}`);
    }

    if (!isValidJobTransition(currentJob.status, targetStatus)) {
      throw new InvalidJobTransitionError(currentJob.status, targetStatus);
    }

    const updates: Parameters<JobRepository["updateJob"]>[1] = {
      status: targetStatus,
      updatedAt: new Date(),
    };

    if (targetStatus === "ready_for_review") {
      if (options.detectionReference) {
        updates.detectionReference = options.detectionReference;
      }
    } else if (targetStatus === "failed") {
      updates.errorCode = options.errorCode || "JOB_FAILED";
      updates.errorMessage = options.errorMessage || "Processing failed";
    } else if (targetStatus === "queued") {
      // Re-detect: clear the previous failure.
      updates.errorCode = null;
      updates.errorMessage = null;
    }

    const updatedJob = await this.repo.updateJobIfStatus(id, currentJob.status, updates);
    if (!updatedJob) {
      const latestJob = await this.repo.getJobById(id);
      if (!latestJob) {
        throw new Error(`Job not found: ${id}`);
      }
      throw new InvalidJobTransitionError(latestJob.status, targetStatus);
    }

    return updatedJob;
  }
}

export const jobsService = new JobsService();
