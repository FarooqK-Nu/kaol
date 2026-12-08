import { env } from "./config/env";
import { closeDbConnection } from "./database/client/db";
import { closeQueues } from "./queue/queues";
import { startWorkers, stopWorkers } from "./queue/workers";

startWorkers();
console.log(`[Worker] analysis worker started (concurrency=${env.ANALYSIS_CONCURRENCY})`);

let shuttingDown = false;

async function handleShutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`[Worker] Received ${signal}, shutting down gracefully...`);
  await stopWorkers();
  await closeQueues();
  await closeDbConnection();
  process.exit(0);
}

process.on("SIGINT", () => {
  void handleShutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void handleShutdown("SIGTERM");
});
