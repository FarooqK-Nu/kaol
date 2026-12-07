import { afterAll, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { DEFAULT_VISUAL_STYLE } from "@kaol/shared-types";
import { db } from "../../src/database/client/db";
import { jobs, timelines, exportJobs } from "../../src/database/schema";

describe("Database Schema Cascade Integration", () => {
  const testJobId = `job_schema_${Date.now()}`;
  const testExportId = `exp_schema_${Date.now()}`;

  afterAll(async () => {
    await db.delete(jobs).where(eq(jobs.id, testJobId)).catch(() => {});
  });

  it("cascades job deletion to timelines and exports", async () => {
    await db.insert(jobs).values({
      id: testJobId,
      status: "ready_for_review",
    });

    await db.insert(timelines).values({
      jobId: testJobId,
      revision: 1,
      segments: [],
      style: DEFAULT_VISUAL_STYLE,
      schemaVersion: "2.0",
    });

    await db.insert(exportJobs).values({
      id: testExportId,
      jobId: testJobId,
      status: "queued",
      timelineRevision: 1,
      segmentsSnapshot: [],
      styleSnapshot: DEFAULT_VISUAL_STYLE,
    });

    await db.delete(jobs).where(eq(jobs.id, testJobId));

    const remainingTimelines = await db
      .select()
      .from(timelines)
      .where(eq(timelines.jobId, testJobId));
    const remainingExports = await db
      .select()
      .from(exportJobs)
      .where(eq(exportJobs.id, testExportId));

    expect(remainingTimelines).toHaveLength(0);
    expect(remainingExports).toHaveLength(0);
  });
});
