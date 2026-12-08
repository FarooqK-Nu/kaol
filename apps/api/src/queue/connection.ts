export interface QueueConnectionOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  maxRetriesPerRequest: null;
  enableOfflineQueue?: boolean;
  connectTimeout?: number;
  tls?: Record<string, never>;
}

export interface BuildQueueConnectionOverrides {
  enableOfflineQueue?: boolean;
  connectTimeout?: number;
}

/**
 * Parses a Redis URL into a plain ioredis-compatible options object.
 * Returning plain options avoids sharing the API health-check redisClient
 * and avoids type clashes between workspace ioredis and BullMQ's bundled ioredis.
 */
export function buildQueueConnection(
  redisUrl: string,
  overrides: BuildQueueConnectionOverrides = {}
): QueueConnectionOptions {
  const parsed = new URL(redisUrl);
  const options: QueueConnectionOptions = {
    host: parsed.hostname || "localhost",
    port: parsed.port ? Number(parsed.port) : 6379,
    maxRetriesPerRequest: null,
  };

  if (parsed.username) {
    options.username = decodeURIComponent(parsed.username);
  }
  if (parsed.password) {
    options.password = decodeURIComponent(parsed.password);
  }

  const dbPath = parsed.pathname.replace(/^\//, "");
  if (dbPath.length > 0) {
    const dbIndex = Number(dbPath);
    if (Number.isInteger(dbIndex) && dbIndex >= 0) {
      options.db = dbIndex;
    }
  }

  if (parsed.protocol === "rediss:") {
    options.tls = {};
  }

  if (overrides.enableOfflineQueue !== undefined) {
    options.enableOfflineQueue = overrides.enableOfflineQueue;
  }
  if (overrides.connectTimeout !== undefined) {
    options.connectTimeout = overrides.connectTimeout;
  }

  return options;
}
