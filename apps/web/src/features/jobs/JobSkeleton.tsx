import { ANALYSIS_STAGE_ORDER } from "./jobStageLabels";

export function JobSkeleton() {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-slate-800">Loading job…</h2>
      <div className="space-y-2.5" aria-label="Loading job status" role="status">
        {ANALYSIS_STAGE_ORDER.map((stage) => (
          <div
            key={stage}
            className="h-11 rounded-lg border border-slate-100 bg-slate-100/80 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}
