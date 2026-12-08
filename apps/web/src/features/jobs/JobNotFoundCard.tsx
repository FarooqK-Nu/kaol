import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft } from "lucide-react";

export function JobNotFoundCard() {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-4">
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">Job not found</h2>
          <p className="text-sm text-slate-600 mt-1">
            We could not find a job with that ID. It may have been deleted or never existed.
          </p>
        </div>
      </div>
      <Link
        to="/"
        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Start new upload
      </Link>
    </div>
  );
}
