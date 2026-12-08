import { useQuery } from "@tanstack/react-query";
import { getJob } from "../../lib/api/jobs";
import { JOB_POLL_INTERVAL_MS } from "../../lib/config";
import { getJobPollInterval, isNotFoundError } from "./jobPolling";

export function useJobQuery(jobId: string, pollIntervalMs: number = JOB_POLL_INTERVAL_MS) {
  return useQuery({
    queryKey: ["job", jobId],
    queryFn: ({ signal }) => getJob(jobId, signal),
    enabled: jobId.length > 0,
    refetchInterval: (query) =>
      getJobPollInterval(query.state.data, query.state.error, pollIntervalMs),
    retry: (count, err) => !isNotFoundError(err) && count < 2,
  });
}
