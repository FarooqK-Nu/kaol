import { Queue } from "bullmq";
import { env } from "../config/env";
import { buildQueueConnection } from "./connection";

export const ANALYSIS_QUEUE = "analysis";
export const EXPORT_QUEUE = "export";

export interface AnalysisJobPayload {
  jobId: string;
}

export interface ExportJobPayload {
  exportId: string;
}

let analysisQueue: Queue<AnalysisJobPayload> | null = null;
let exportQueue: Queue<ExportJobPayload> | null = null;

function createProducerConnection() {
  return buildQueueConnection(env.REDIS_URL, {
    enableOfflineQueue: false,
    connectTimeout: env.QUEUE_CONNECT_TIMEOUT_MS,
  });
}

export function getAnalysisQueue(): Queue<AnalysisJobPayload> {
  if (!analysisQueue) {
    analysisQueue = new Queue<AnalysisJobPayload>(ANALYSIS_QUEUE, {
      connection: createProducerConnection(),
      prefix: env.QUEUE_PREFIX,
    });
  }
  return analysisQueue;
}

export function getExportQueue(): Queue<ExportJobPayload> {
  if (!exportQueue) {
    exportQueue = new Queue<ExportJobPayload>(EXPORT_QUEUE, {
      connection: createProducerConnection(),
      prefix: env.QUEUE_PREFIX,
    });
  }
  return exportQueue;
}

export async function closeQueues(): Promise<void> {
  const closers: Promise<void>[] = [];
  if (analysisQueue) {
    const q = analysisQueue;
    analysisQueue = null;
    closers.push(q.close().catch(() => {}));
  }
  if (exportQueue) {
    const q = exportQueue;
    exportQueue = null;
    closers.push(q.close().catch(() => {}));
  }
  await Promise.all(closers);
}
