/**
 * ExtensionError — typed error envelope.
 *
 * Extension-emitted errors carry a typed `<SLUG_SCREAMING>_*` code via the
 * envelope shape declared in openapi.yaml K9oErrorEnvelope component.
 * ExtensionError extends Error and preserves the original message.
 *
 *  - Extension errors use the `BITBUCKET_*` prefix in the code field
 *  - Gateway-substrate errors use the `K9O_*` prefix (not emitted here)
 */

export class ExtensionError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "ExtensionError";
  }
}

/** BITBUCKET_* codes emitted by the outbound operations and the webhook normaliser. */
export const BitbucketErrorCode = {
  VALIDATION_ERROR: "BITBUCKET_VALIDATION_ERROR",
  AUTH_FAILED: "BITBUCKET_AUTH_FAILED",
  NOT_FOUND: "BITBUCKET_NOT_FOUND",
  RATE_LIMITED: "BITBUCKET_RATE_LIMITED",
  API_ERROR: "BITBUCKET_API_ERROR",
} as const;
