import type { PublicError } from "@kaol/shared-types";

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface GetJsonOptions {
  signal?: AbortSignal;
}

/**
 * Fetches JSON from the API and normalizes network, parse, and error-envelope failures into ApiError.
 */
export async function getJson<T>(path: string, options: GetJsonOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "GET",
      signal: options.signal,
      headers: {
        Accept: "application/json",
      },
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError("NETWORK_ERROR", "Could not reach the server.");
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiError(
      "INVALID_RESPONSE",
      `Received non-JSON response from server (HTTP ${res.status}).`,
      res.status
    );
  }

  if (!res.ok) {
    const publicError =
      typeof body === "object" && body !== null && "error" in body
        ? (body as { error?: Partial<PublicError> }).error
        : undefined;
    const code = typeof publicError?.code === "string" ? publicError.code : "REQUEST_FAILED";
    const message =
      typeof publicError?.message === "string"
        ? publicError.message
        : `Request failed with status ${res.status}.`;
    throw new ApiError(code, message, res.status);
  }

  return body as T;
}
