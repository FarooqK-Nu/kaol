import type { JobResponse } from "@kaol/shared-types";
import { EditorPlaceholder } from "./EditorPlaceholder";
import { JobFailedCard } from "./JobFailedCard";
import { JobProgress } from "./JobProgress";
import { JobRetryingBanner } from "./JobConnectionNotice";

interface JobStatusViewProps {
  job: JobResponse;
  hasConnectionIssue: boolean;
}

function getStatusHeading(status: JobResponse["status"]): string {
  if (status === "ready_for_review") return "Analysis complete";
  if (status === "failed") return "Analysis stopped";
  return "Analyzing your video…";
}

export function JobStatusView({ job, hasConnectionIssue }: JobStatusViewProps) {
  const isProcessing = job.status !== "ready_for_review" && job.status !== "failed";

  return (
    <div className="space-y-6">
      {hasConnectionIssue && <JobRetryingBanner />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">{getStatusHeading(job.status)}</h2>
        {job.surahHint !== null && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${
              isProcessing
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            Surah {job.surahHint} hint
          </span>
        )}
      </div>

      <JobProgress status={job.status} />

      {job.status === "ready_for_review" && <EditorPlaceholder warnings={job.warnings} />}
      {job.status === "failed" && <JobFailedCard error={job.error} />}
    </div>
  );
}
