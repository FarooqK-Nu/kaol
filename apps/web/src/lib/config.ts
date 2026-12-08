const rawPollInterval = Number(import.meta.env.VITE_JOB_POLL_INTERVAL_MS);

export const JOB_POLL_INTERVAL_MS =
  Number.isFinite(rawPollInterval) && rawPollInterval > 0 ? rawPollInterval : 3000;
