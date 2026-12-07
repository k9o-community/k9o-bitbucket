/**
 * k9o-bitbucket — webhook normaliser. KEPT UNWIRED: the package ships without
 * `hooks` and without `webhookIngress`, so nothing calls this at launch and
 * the extension does not process incoming Bitbucket webhooks.
 *
 * Pure: no secret, no network, no I/O.
 *
 * Verification is the gateway's job, not this code's. Bitbucket Cloud signs
 * deliveries with `X-Hub-Signature: sha256=<hex>` (HMAC-SHA256 over the raw
 * body); the gateway's generic hmac-sha256 verifier (with an optional
 * `signaturePrefix`) checks it BEFORE dispatch, so the extension never holds
 * the signing secret.
 *
 * Dedupe is on a SHA-256 of the signed raw body, never on delivery-id headers.
 * `X-Request-UUID`, `X-Hook-UUID` and `X-Attempt-Number` are NOT covered by the
 * signature, so a party that can replay or forge a delivery could vary them at
 * will. The body is what the signature authenticates, so the body hash is the
 * only identity that cannot be changed without invalidating the signature.
 *
 * Hashing uses Web Crypto (`crypto.subtle`), the same primitive family as
 * @k9o-shared/webhook-verify (Bun and WASM sandbox compatible); hence async.
 */

import { ExtensionError, BitbucketErrorCode } from "./error.ts";

export type BitbucketEventKey =
  | "repo:push"
  | "pullrequest:created"
  | "pullrequest:updated"
  | "pullrequest:fulfilled"
  | "pullrequest:rejected"
  | "repo:commit_status_created"
  | "repo:commit_status_updated"
  | "unknown";

const KNOWN_EVENT_KEYS: ReadonlySet<string> = new Set<BitbucketEventKey>([
  "repo:push",
  "pullrequest:created",
  "pullrequest:updated",
  "pullrequest:fulfilled",
  "pullrequest:rejected",
  "repo:commit_status_created",
  "repo:commit_status_updated",
]);

export type NormalisedWebhook = {
  eventKey: BitbucketEventKey;
  /** Lowercase hex SHA-256 of the raw body. Independent of every header. */
  dedupeKey: string;
  payload: Record<string, unknown>;
};

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(headers ?? {})) {
    if (k.toLowerCase() === want) return v;
  }
  return undefined;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function normaliseWebhook(input: {
  headers: Record<string, string>;
  rawBody: string;
}): Promise<NormalisedWebhook> {
  const rawBody = input.rawBody;
  if (typeof rawBody !== "string" || rawBody.length === 0) {
    throw new ExtensionError(BitbucketErrorCode.VALIDATION_ERROR, "Webhook body must be a non-empty string.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ExtensionError(BitbucketErrorCode.VALIDATION_ERROR, "Webhook body is not valid JSON.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ExtensionError(BitbucketErrorCode.VALIDATION_ERROR, "Webhook body must be a JSON object.");
  }

  const header = headerValue(input.headers, "x-event-key");
  const eventKey = (header !== undefined && KNOWN_EVENT_KEYS.has(header) ? header : "unknown") as BitbucketEventKey;

  return { eventKey, dedupeKey: await sha256Hex(rawBody), payload: parsed as Record<string, unknown> };
}
