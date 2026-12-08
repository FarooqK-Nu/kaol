import { Link } from "react-router-dom";
import type { JobWarning } from "@kaol/shared-types";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";

interface EditorPlaceholderProps {
  warnings: JobWarning[];
}

export function EditorPlaceholder({ warnings }: EditorPlaceholderProps) {
  return (
    <div className="space-y-4">
      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2" role="status">
          {warnings.map((warning, index) => (
            <div key={`${warning.code}-${index}`} className="flex items-start gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p>{warning.message}</p>
                <p className="text-xs font-mono text-amber-700 mt-0.5">{warning.code}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-emerald-950">
              Ready for review
            </h2>
            <p className="text-sm text-emerald-800 mt-1">
              Ready for review. The editor arrives in a later phase.
            </p>
          </div>
        </div>

        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-white border border-emerald-200 px-4 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-50 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Start new upload
          </Link>
        </div>
      </div>
    </div>
  );
}
