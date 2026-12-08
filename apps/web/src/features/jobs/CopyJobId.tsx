import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyJobIdProps {
  jobId: string;
}

export function CopyJobId({ jobId }: CopyJobIdProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(jobId);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-slate-600 font-medium">Job ID:</span>
      <span className="font-mono font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
        {jobId}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 transition-colors"
        title="Copy Job ID"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        <span className="text-[11px]">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
