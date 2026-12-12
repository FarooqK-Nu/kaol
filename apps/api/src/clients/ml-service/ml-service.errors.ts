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

/**
 * Non-retryable error raised when the ML service rejects a request with a
 * client error (4xx other than 404/409) or unexpected non-2xx status.
 */
export class MlServiceRequestError extends Error {
  public readonly code = "ML_SERVICE_REQUEST_ERROR";
  public readonly retryable = false;

  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly remoteCode?: string
  ) {
    super(message);
    this.name = "MlServiceRequestError";
  }
}

/**
 * Non-retryable error raised when the ML service returns a payload that
 * fails contract validation.
 */
export class MlServiceProtocolError extends Error {
  public readonly code = "ML_SERVICE_PROTOCOL_ERROR";
  public readonly retryable = false;

  constructor(message = "ML service returned an invalid response.", public readonly cause?: unknown) {
    super(message);
    this.name = "MlServiceProtocolError";
  }
}
