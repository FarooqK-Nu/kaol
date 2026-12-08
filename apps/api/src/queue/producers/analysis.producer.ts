import type { Queue } from "bullmq";
import { env } from "../../config/env";
import { getAnalysisQueue, type AnalysisJobPayload } from "../queues";

export interface AnalysisQueueProducer {
  enqueueAnalysis(jobId: string): Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  if (timeoutMs <= 0) {
    return promise;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
}

export class BullAnalysisProducer implements AnalysisQueueProducer {
  constructor(
    private readonly getQueue: () => Queue<AnalysisJobPayload> = getAnalysisQueue,
    private readonly timeoutMs: number = env.QUEUE_CONNECT_TIMEOUT_MS
  ) {}

  async enqueueAnalysis(jobId: string): Promise<void> {
    const queue = this.getQueue();
    await withTimeout(
      queue.add(
        "analyze",
        { jobId },
        {
          jobId: `analyze-${jobId}`,
          attempts: env.ANALYSIS_MAX_ATTEMPTS,
          backoff: {
            type: "exponential",
            delay: env.ANALYSIS_BACKOFF_MS,
          },
          removeOnComplete: true,
          removeOnFail: true,
        }
      ),
      this.timeoutMs,
      `Timed out after ${this.timeoutMs}ms waiting to enqueue analysis job ${jobId}`
    );
    console.info(`[Queue] Enqueued analysis jobId=${jobId}`);
  }
}

export const bullAnalysisProducer = new BullAnalysisProducer();
