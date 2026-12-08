import { Worker } from "bullmq";
import { env } from "../config/env";
import { mlServiceClient } from "../clients/ml-service";
import { jobsService } from "../modules/jobs/jobs.service";
import { buildQueueConnection } from "./connection";
import { ANALYSIS_QUEUE, type AnalysisJobPayload } from "./queues";
import { createAnalysisProcessor } from "./consumers/analysis.consumer";

export interface WorkerHandle {
  analysisWorker: Worker<AnalysisJobPayload>;
}

let activeHandle: WorkerHandle | null = null;

export function startWorkers(): WorkerHandle {
  if (activeHandle) {
    return activeHandle;
  }

  const processor = createAnalysisProcessor({
    jobsService,
    mlClient: mlServiceClient,
    pollIntervalMs: env.ML_POLL_INTERVAL_MS,
  });

  const analysisWorker = new Worker<AnalysisJobPayload>(ANALYSIS_QUEUE, processor, {
    connection: buildQueueConnection(env.REDIS_URL),
    prefix: env.QUEUE_PREFIX,
    concurrency: env.ANALYSIS_CONCURRENCY,
  });

  analysisWorker.on("failed", (job, err) => {
    console.warn(
      `[AnalysisWorker] BullMQ job failed jobId=${job?.data.jobId ?? "unknown"} message=${err.message}`
    );
  });

  analysisWorker.on("error", (err) => {
    console.error("[AnalysisWorker] Worker error:", err.message);
  });

  activeHandle = { analysisWorker };
  return activeHandle;
}

export async function stopWorkers(): Promise<void> {
  if (!activeHandle) {
    return;
  }
  const handle = activeHandle;
  activeHandle = null;
  await handle.analysisWorker.close();
}
