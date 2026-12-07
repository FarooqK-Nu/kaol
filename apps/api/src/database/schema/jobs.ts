import { pgTable, varchar, text, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import type { JobStatus, JobWarning, MediaMetadata } from "@kaol/shared-types";

export const jobs = pgTable("jobs", {
  id: varchar("id", { length: 64 }).primaryKey(),
  status: varchar("status", { length: 32 }).$type<JobStatus>().notNull().default("queued"),
  surahHint: integer("surah_hint"),
  sourceFilename: varchar("source_filename", { length: 255 }),
  sourceMediaReference: text("source_media_reference"),
  mediaMetadata: jsonb("media_metadata").$type<MediaMetadata | null>(),
  detectionReference: text("detection_reference"),
  warnings: jsonb("warnings").$type<JobWarning[]>().notNull().default([]),
  errorCode: varchar("error_code", { length: 100 }),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type JobSelectModel = typeof jobs.$inferSelect;
export type JobInsertModel = typeof jobs.$inferInsert;
