import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { JOB_POLL_INTERVAL_MS } from "../../lib/config";
import { CopyJobId } from "./CopyJobId";
import { JobOfflineCard } from "./JobConnectionNotice";
import { JobNotFoundCard } from "./JobNotFoundCard";
import { JobSkeleton } from "./JobSkeleton";
import { JobStatusView } from "./JobStatusView";
import { isNotFoundError } from "./jobPolling";
import { useJobQuery } from "./useJobQuery";

interface JobPageProps {
  pollIntervalMs?: number;
}

export function JobPage({ pollIntervalMs = JOB_POLL_INTERVAL_MS }: JobPageProps) {
  const { jobId = "" } = useParams<{ jobId: string }>();
  const { data, error, isLoading, failureCount } = useJobQuery(jobId, pollIntervalMs);
  const hasConnectionIssue = Boolean(error) || failureCount > 0;

  const renderContent = () => {
    if (isLoading && !data) {
      return <JobSkeleton />;
    }
    if (isNotFoundError(error) || !jobId) {
      return <JobNotFoundCard />;
    }
    if (error && !data) {
      return <JobOfflineCard />;
    }
    if (!data) {
      return null;
    }
    return <JobStatusView job={data} hasConnectionIssue={hasConnectionIssue} />;
  };

  return (
    <div className="max-w-3xl mx-auto py-12 px-4 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to upload
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            KAOL: Quranic Recitation Video Editor
          </h1>
        </div>
        {jobId && <CopyJobId jobId={jobId} />}
      </header>

      <main className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        {renderContent()}
      </main>
    </div>
  );
}
