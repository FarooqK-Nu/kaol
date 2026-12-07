import { pgTable, varchar, text, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import type {
  AyahSegment,
  ExportArtifact,
  ExportStatus,
  VisualStyleSettings,
} from "@kaol/shared-types";
import { jobs } from "./jobs";

export const exportJobs = pgTable(
  "exports",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    jobId: varchar("job_id", { length: 64 })
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 32 }).$type<ExportStatus>().notNull().default("queued"),
    timelineRevision: integer("timeline_revision").notNull(),
    segmentsSnapshot: jsonb("segments_snapshot").$type<AyahSegment[]>().notNull(),
    styleSnapshot: jsonb("style_snapshot").$type<VisualStyleSettings>().notNull(),
    outputReference: text("output_reference"),
    artifact: jsonb("artifact").$type<ExportArtifact | null>(),
    errorCode: varchar("error_code", { length: 100 }),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("exports_job_id_idx").on(table.jobId)]
);

export type ExportJobSelectModel = typeof exportJobs.$inferSelect;
export type ExportJobInsertModel = typeof exportJobs.$inferInsert;
