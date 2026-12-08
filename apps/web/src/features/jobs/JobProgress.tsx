import type { JobStatus } from "@kaol/shared-types";
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { ANALYSIS_STAGE_ORDER, JOB_STAGE_LABELS, getStepState, type StepState } from "./jobStageLabels";

interface JobProgressProps {
  status: JobStatus;
  failedStage?: JobStatus;
}

const STATE_BADGE_TEXT: Record<StepState, string> = {
  done: "Done",
  active: "In progress",
  pending: "Pending",
  failed: "Failed",
};

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case "done":
      return <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" aria-hidden="true" />;
    case "active":
      return <Loader2 className="h-5 w-5 text-emerald-600 animate-spin shrink-0" aria-hidden="true" />;
    case "failed":
      return <XCircle className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />;
    default:
      return <Circle className="h-5 w-5 text-slate-300 shrink-0" aria-hidden="true" />;
  }
}

export function JobProgress({ status, failedStage }: JobProgressProps) {
  const currentLabel = JOB_STAGE_LABELS[status];

  return (
    <div className="space-y-3">
      <div className="sr-only" aria-live="polite">
        Current stage: {currentLabel}
      </div>

      <ol className="space-y-2.5" aria-label="Analysis stages">
        {ANALYSIS_STAGE_ORDER.map((stage) => {
          const state = getStepState(stage, status, failedStage);
          const label = JOB_STAGE_LABELS[stage];
          const isCurrent = state === "active";

          return (
            <li
              key={stage}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm transition-colors ${
                state === "active"
                  ? "border-emerald-200 bg-emerald-50/70 text-slate-900 font-medium"
                  : state === "done"
                    ? "border-slate-200 bg-white text-slate-700"
                    : state === "failed"
                      ? "border-rose-200 bg-rose-50 text-rose-900 font-medium"
                      : "border-slate-100 bg-slate-50/60 text-slate-400"
              }`}
            >
              <div className="flex items-center gap-3">
                <StepIcon state={state} />
                <span>{label}</span>
              </div>
              <span
                className={`text-xs font-medium ${
                  state === "done"
                    ? "text-emerald-700"
                    : state === "active"
                      ? "text-emerald-700"
                      : state === "failed"
                        ? "text-rose-700"
                        : "text-slate-400"
                }`}
              >
                {STATE_BADGE_TEXT[state]}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
