import { Loader2 } from "lucide-react";

export function JobOfflineCard() {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-6" role="alert">
      <div className="flex items-start gap-3">
        <Loader2 className="h-5 w-5 text-amber-700 animate-spin shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-amber-950">Could not reach the server.</h2>
          <p className="text-sm text-amber-800">
            Waiting for connection to check job progress…
          </p>
        </div>
      </div>
    </div>
  );
}

export function JobRetryingBanner() {
  return (
    <div
      className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
      role="status"
    >
      <Loader2 className="h-3.5 w-3.5 text-amber-700 animate-spin shrink-0" aria-hidden="true" />
      <span>Could not reach the server. Retrying…</span>
    </div>
  );
}
