import { useQuery } from "@tanstack/react-query";
import { getHealth } from "../../lib/api/health";

function StatusBadge({ status }: { status: "connected" | "disconnected" | "checking" }) {
  switch (status) {
    case "connected":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Connected
        </span>
      );
    case "disconnected":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          Disconnected
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
          Checking...
        </span>
      );
  }
}

export function SystemHealthCard() {
  const { data: health, isFetching, isError, refetch } = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => getHealth(signal),
    retry: false,
  });

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">System Health</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            PostgreSQL persistence &amp; Redis queue infrastructure monitoring
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors disabled:opacity-50"
        >
          {isFetching ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg bg-slate-50 p-4 border border-slate-100">
          <span className="text-xs font-medium uppercase text-slate-500">API Status</span>
          <div className="mt-2">
            {isError ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
                Offline
              </span>
            ) : isFetching && !health ? (
              <span className="text-xs text-slate-500">Checking...</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                Online ({health?.status ?? "ok"})
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 p-4 border border-slate-100">
          <span className="text-xs font-medium uppercase text-slate-500">PostgreSQL (Drizzle)</span>
          <div className="mt-2">
            {isFetching && !health ? (
              <StatusBadge status="checking" />
            ) : (
              <StatusBadge status={health?.services.database ?? "disconnected"} />
            )}
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 p-4 border border-slate-100">
          <span className="text-xs font-medium uppercase text-slate-500">Redis Infrastructure</span>
          <div className="mt-2">
            {isFetching && !health ? (
              <StatusBadge status="checking" />
            ) : (
              <StatusBadge status={health?.services.redis ?? "disconnected"} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
