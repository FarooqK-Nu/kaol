/**
 * Transient error raised when the Python ML service cannot be reached or
 * responds with a retryable availability error (502/503/504/network).
 */
export class MlServiceUnavailableError extends Error {
  public readonly code = "ML_SERVICE_UNAVAILABLE";
  public readonly retryable = true;

  constructor(message = "ML service is temporarily unavailable.", public readonly cause?: unknown) {
    super(message);
    this.name = "MlServiceUnavailableError";
  }
}
