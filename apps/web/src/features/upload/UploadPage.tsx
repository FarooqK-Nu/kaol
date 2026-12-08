import { useNavigate } from "react-router-dom";
import type { JobCreateResponse } from "@kaol/shared-types";
import { UploadForm } from "./UploadForm";
import { SystemHealthCard } from "../health/SystemHealthCard";

export function UploadPage() {
  const navigate = useNavigate();

  const handleJobCreated = (job: JobCreateResponse) => {
    navigate(`/jobs/${job.jobId}`);
  };

  return (
    <div className="max-w-4xl mx-auto py-12 px-4 space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          KAOL: Quranic Recitation Video Editor
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Detects the recited ayahs, overlays Mushaf text with its English translation, and exports an MP4.
        </p>
      </header>

      <main className="space-y-8">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="pb-4 border-b border-slate-100 mb-6">
            <h2 className="text-lg font-semibold text-slate-800">Media Upload</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select or drop a recitation video to start ayah detection
            </p>
          </div>

          <UploadForm onJobCreated={handleJobCreated} />
        </section>

        <SystemHealthCard />
      </main>
    </div>
  );
}
