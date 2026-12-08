import { Link } from "react-router-dom";
import type { PublicError } from "@kaol/shared-types";
import { AlertCircle, RotateCcw } from "lucide-react";

interface JobFailedCardProps {
  error: PublicError | null;
}

export function JobFailedCard({ error }: JobFailedCardProps) {
  const message = error?.message || "Processing failed.";
  const code = error?.code || "JOB_FAILED";

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 space-y-4" role="alert">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-rose-950">Analysis failed</h2>
          <p className="text-sm text-rose-900">{message}</p>
          <p className="text-xs font-mono text-rose-700">{code}</p>
        </div>
      </div>

      {/* Phase 16/20: RedetectDialog */}
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-lg bg-white border border-rose-200 px-4 py-2 text-xs font-medium text-rose-900 hover:bg-rose-50 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Start new upload
        </Link>
      </div>
    </div>
  );
}
