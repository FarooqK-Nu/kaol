import { pgTable, varchar, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import type { AyahSegment, VisualStyleSettings } from "@kaol/shared-types";
import { jobs } from "./jobs";

export const timelines = pgTable("timelines", {
  jobId: varchar("job_id", { length: 64 })
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(1),
  segments: jsonb("segments").$type<AyahSegment[]>().notNull(),
  style: jsonb("style").$type<VisualStyleSettings>().notNull(),
  schemaVersion: varchar("schema_version", { length: 16 }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type TimelineSelectModel = typeof timelines.$inferSelect;
export type TimelineInsertModel = typeof timelines.$inferInsert;
