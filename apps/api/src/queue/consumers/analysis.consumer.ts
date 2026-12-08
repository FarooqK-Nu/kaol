import { UnrecoverableError, type Job as BullJob } from "bullmq";
import type { JobStatus } from "@kaol/shared-types";
import type { JobSelectModel } from "../../database/schema/jobs";
import type { TransitionOptions } from "../../modules/jobs/jobs.service";
import { MlServiceUnavailableError, type MlServiceClient } from "../../clients/ml-service";
import type { AnalysisJobPayload } from "../queues";

const STAGE_ORDER: readonly JobStatus[] = [
  "queued",
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
  "ready_for_review",
];

const PROCESSING_STAGES = new Set<JobStatus>([
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
]);

const TRANSIENT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "57P01",
  "57P03",
  "08001",
  "08006",
]);

export interface AnalysisJobsService {
  getJobById(id: string): Promise<JobSelectModel | null>;
  transitionJobStatus(
    id: string,
    targetStatus: JobStatus,
    options?: TransitionOptions
  ): Promise<JobSelectModel>;
}

export interface AnalysisProcessorDeps {
  jobsService: AnalysisJobsService;
  mlClient: MlServiceClient;
  pollIntervalMs: number;
}

type LoadAction =
  | { kind: "ignore"; reason: string }
  | { kind: "start"; job: JobSelectModel }
  | { kind: "resume"; job: JobSelectModel };

function toMlSourceRef(sourceMediaReference: string | null, jobId: string): string {
  if (!sourceMediaReference) {
    throw new Error(`Job ${jobId} is missing sourceMediaReference.`);
  }
  return sourceMediaReference.replace(/^data\//, "");
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  if (err instanceof MlServiceUnavailableError) {
    return true;
  }
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && TRANSIENT_ERROR_CODES.has(code)) {
      return true;
    }
  }
  return false;
}

async function loadJobForAnalysis(
  jobsService: AnalysisJobsService,
  jobId: string,
  attemptsMade: number
): Promise<LoadAction> {
  const job = await jobsService.getJobById(jobId);
  if (!job) {
    return { kind: "ignore", reason: "job_not_found" };
  }

  if (job.status === "queued") {
    return { kind: "start", job };
  }

  if (PROCESSING_STAGES.has(job.status) && attemptsMade > 0) {
    return { kind: "resume", job };
  }

  return { kind: "ignore", reason: `duplicate_delivery_${job.status}` };
}

async function advanceStagesTo(
  jobsService: AnalysisJobsService,
  jobId: string,
  currentStatus: JobStatus,
  targetStage: JobStatus,
  stageStartedAt: { value: number }
): Promise<JobStatus> {
  const currentIdx = STAGE_ORDER.indexOf(currentStatus);
  const targetIdx = STAGE_ORDER.indexOf(targetStage);

  if (currentIdx === -1 || targetIdx === -1 || targetIdx <= currentIdx) {
    return currentStatus;
  }

  let status = currentStatus;
  for (let idx = currentIdx + 1; idx <= targetIdx; idx++) {
    const nextStage = STAGE_ORDER[idx];
    const now = Date.now();
    const durationMs = now - stageStartedAt.value;
    await jobsService.transitionJobStatus(jobId, nextStage);
    console.info(
      `[AnalysisWorker] jobId=${jobId} stage=${nextStage} prevStage=${status} durationMs=${durationMs}`
    );
    status = nextStage;
    stageStartedAt.value = now;
  }

  return status;
}

async function pollUntilSettled(
  deps: AnalysisProcessorDeps,
  jobId: string,
  initialStatus: JobStatus
): Promise<void> {
  let currentStatus = initialStatus;
  const stageStartedAt = { value: Date.now() };

  while (true) {
    const mlStatus = await deps.mlClient.getAnalysisStatus(jobId);

    if (mlStatus.stage === "failed" || mlStatus.error) {
      const errorCode = mlStatus.error?.code ?? "ANALYSIS_FAILED";
      const errorMessage = mlStatus.error?.message ?? "Analysis failed.";
      const durationMs = Date.now() - stageStartedAt.value;
      await deps.jobsService.transitionJobStatus(jobId, "failed", {
        errorCode,
        errorMessage,
      });
      console.warn(
        `[AnalysisWorker] jobId=${jobId} stage=failed errorCode=${errorCode} durationMs=${durationMs}`
      );
      return;
    }

    const nextStage = mlStatus.stage as JobStatus;
    if (nextStage !== currentStatus) {
      currentStatus = await advanceStagesTo(
        deps.jobsService,
        jobId,
        currentStatus,
        nextStage,
        stageStartedAt
      );
    }

    if (currentStatus === "ready_for_review") {
      return;
    }

    await sleep(deps.pollIntervalMs);
  }
}

async function markFailedSafely(
  jobsService: AnalysisJobsService,
  jobId: string,
  errorCode: string,
  errorMessage: string
): Promise<void> {
  try {
    const current = await jobsService.getJobById(jobId);
    if (!current || current.status === "ready_for_review" || current.status === "failed") {
      return;
    }
    await jobsService.transitionJobStatus(jobId, "failed", {
      errorCode,
      errorMessage,
    });
  } catch {
    // Best-effort failure marking; avoid masking the original error
  }
}

export function createAnalysisProcessor(deps: AnalysisProcessorDeps) {
  return async (bullJob: BullJob<AnalysisJobPayload>): Promise<void> => {
    const { jobId } = bullJob.data;
    const action = await loadJobForAnalysis(deps.jobsService, jobId, bullJob.attemptsMade);

    if (action.kind === "ignore") {
      console.info(`[AnalysisWorker] duplicate delivery ignored jobId=${jobId} reason=${action.reason}`);
      return;
    }

    try {
      if (action.kind === "start") {
        const sourceRef = toMlSourceRef(action.job.sourceMediaReference, jobId);
        await deps.mlClient.startAnalysis({
          jobId,
          sourceRef,
          surahHint: action.job.surahHint,
        });
        console.info(`[AnalysisWorker] started analysis jobId=${jobId}`);
      } else {
        console.info(
          `[AnalysisWorker] resuming analysis jobId=${jobId} stage=${action.job.status} attempt=${bullJob.attemptsMade + 1}`
        );
      }

      await pollUntilSettled(deps, jobId, action.job.status);
    } catch (err: unknown) {
      if (err instanceof UnrecoverableError) {
        throw err;
      }

      if (isTransientError(err)) {
        const maxAttempts = bullJob.opts.attempts ?? 1;
        const isFinalAttempt = bullJob.attemptsMade + 1 >= maxAttempts;
        console.warn(
          `[AnalysisWorker] transient error jobId=${jobId} attempt=${bullJob.attemptsMade + 1}/${maxAttempts} final=${isFinalAttempt}`
        );
        if (isFinalAttempt) {
          await markFailedSafely(
            deps.jobsService,
            jobId,
            "INTERNAL_ERROR",
            "Analysis failed after maximum retry attempts."
          );
        }
        throw err;
      }

      console.error(`[AnalysisWorker] unrecoverable error jobId=${jobId} errorCode=INTERNAL_ERROR`);
      await markFailedSafely(
        deps.jobsService,
        jobId,
        "INTERNAL_ERROR",
        "An unexpected error occurred during analysis."
      );
      throw new UnrecoverableError(err instanceof Error ? err.message : "Unexpected analysis error");
    }
  };
}
