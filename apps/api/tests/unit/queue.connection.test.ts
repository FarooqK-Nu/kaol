import { describe, expect, it } from "bun:test";
import { buildQueueConnection } from "../../src/queue/connection";

describe("buildQueueConnection", () => {
  it("parses host, port, username, password, and db with maxRetriesPerRequest: null", () => {
    const options = buildQueueConnection("redis://alice:s%40cret@redis.internal:6380/2");

    expect(options).toEqual({
      host: "redis.internal",
      port: 6380,
      username: "alice",
      password: "s@cret",
      db: 2,
      maxRetriesPerRequest: null,
    });
  });

  it("defaults port to 6379 and supports fast-fail producer overrides", () => {
    const options = buildQueueConnection("redis://localhost", {
      enableOfflineQueue: false,
      connectTimeout: 3000,
    });

    expect(options).toEqual({
      host: "localhost",
      port: 6379,
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      connectTimeout: 3000,
    });
  });
});
