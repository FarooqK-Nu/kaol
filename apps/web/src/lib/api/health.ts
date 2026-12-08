export interface HealthServices {
  database: "connected" | "disconnected";
  redis: "connected" | "disconnected";
}

export interface HealthResponse {
  status: "ok" | "degraded";
  services: HealthServices;
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch("/api/health", { signal });
  if (!res.ok && res.status !== 503) {
    throw new Error(`HTTP error ${res.status}`);
  }
  return (await res.json()) as HealthResponse;
}
