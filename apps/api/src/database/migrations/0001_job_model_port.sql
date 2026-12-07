CREATE TABLE "timelines" (
	"job_id" varchar(64) PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"segments" jsonb NOT NULL,
	"style" jsonb NOT NULL,
	"schema_version" varchar(16) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exports" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"job_id" varchar(64) NOT NULL,
	"status" varchar(32) DEFAULT 'queued' NOT NULL,
	"timeline_revision" integer NOT NULL,
	"segments_snapshot" jsonb NOT NULL,
	"style_snapshot" jsonb NOT NULL,
	"output_reference" text,
	"artifact" jsonb,
	"error_code" varchar(100),
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP TABLE "artifacts" CASCADE;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "surah_hint" integer;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "media_metadata" jsonb;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "detection_reference" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "warnings" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "timelines" ADD CONSTRAINT "timelines_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exports" ADD CONSTRAINT "exports_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exports_job_id_idx" ON "exports" USING btree ("job_id");--> statement-breakpoint
ALTER TABLE "jobs" DROP COLUMN "result_reference";--> statement-breakpoint
ALTER TABLE "jobs" DROP COLUMN "completed_at";