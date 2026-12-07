/**
 * Bitbucket Cloud REST operations (REST API 2.0, base path `/2.0`): pull request comment, pipeline trigger, pipeline
 * status.
 *
 * Each operation builds a path-relative request and hands it to an `AuthenticatedSender` (credentials.ts), which is
 * one `k9o.credentials.send` on the role. The operator binds the origin and the credential; the platform attaches the
 * credential and sends. Nothing here reads, builds or sets a credential or a host. No vendor body is passed on.
 */

import { ExtensionError, BitbucketErrorCode } from "./error.ts";

// ---------------------------------------------------------------------------
// Seam
// ---------------------------------------------------------------------------

/** Credential role name the install descriptor binds for Bitbucket API calls. */
export const BITBUCKET_API_ROLE = "bitbucket-api";

export type SenderRequest = {
  method: string;
  /**
   * Path-relative request target (e.g. `/2.0/repositories/ws/repo/pipelines/`).
   * The destination host is bound by the install; a sender must ignore any host.
   */
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type SenderResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** Mirrors the oracle verb `authenticated_send(role, request)`. */
export interface AuthenticatedSender {
  send(role: string, request: SenderRequest): Promise<SenderResponse>;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * ASSUMPTION, not a vendor fact: a conservative cap on comment body length.
 * Bitbucket's actual limit is not asserted here; the vendor remains the
 * authority and will reject what it does not accept.
 */
export const MAX_COMMENT_LENGTH = 32_768;

/** Workspace id / repository slug shape (Bitbucket slug rules; no normalisation here). */
const SLUG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const VARIABLE_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UUID_BODY = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function invalid(message: string): ExtensionError {
  return new ExtensionError(BitbucketErrorCode.VALIDATION_ERROR, message);
}

function slug(value: unknown, name: string): string {
  if (typeof value !== "string" || !SLUG.test(value)) {
    throw invalid(`${name} must match ${SLUG.source}.`);
  }
  return value;
}

function positiveInt(value: unknown, name: string): number {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^[0-9]+$/.test(value)) n = Number(value);
  else throw invalid(`${name} must be a positive integer.`);
  if (!Number.isSafeInteger(n) || n <= 0) throw invalid(`${name} must be a positive integer.`);
  return n;
}

/** Accepts `{uuid}` or `uuid`; returns the braced form. */
function bracedUuid(value: unknown, name: string): string {
  if (typeof value !== "string") throw invalid(`${name} must be a UUID.`);
  const hasOpen = value.startsWith("{");
  const hasClose = value.endsWith("}");
  if (hasOpen !== hasClose) throw invalid(`${name} has unbalanced braces.`);
  const inner = hasOpen ? value.slice(1, -1) : value;
  if (!UUID_BODY.test(inner)) throw invalid(`${name} must be a UUID.`);
  return `{${inner}}`;
}

function repoBase(workspace: unknown, repoSlug: unknown): string {
  const w = slug(workspace, "workspace");
  const r = slug(repoSlug, "repoSlug");
  return `/2.0/repositories/${encodeURIComponent(w)}/${encodeURIComponent(r)}`;
}

// ---------------------------------------------------------------------------
// Request helper with centralised error mapping
// ---------------------------------------------------------------------------

function header(headers: Record<string, string>, name: string): string | undefined {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(headers ?? {})) {
    if (k.toLowerCase() === want) return v;
  }
  return undefined;
}

async function callBitbucket(
  sender: AuthenticatedSender,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const request: SenderRequest = { method, url: path, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(body);
  }

  const res = await sender.send(BITBUCKET_API_ROLE, request);
  const status = res.status;

  const retryAfter = header(res.headers, "retry-after");
  const remaining = header(res.headers, "x-ratelimit-remaining");
  const exhausted =
    status === 429 ||
    ((status === 403 || status === 503) && (retryAfter !== undefined || remaining === "0"));
  if (exhausted) {
    throw new ExtensionError(
      BitbucketErrorCode.RATE_LIMITED,
      `Bitbucket rate limit reached; retry after ${retryAfter ?? "unknown"}`,
      { status, retryAfter: retryAfter ?? null, path },
    );
  }
  if (status === 401 || status === 403) {
    throw new ExtensionError(BitbucketErrorCode.AUTH_FAILED, `Bitbucket rejected the request (${status}).`, {
      status,
      path,
    });
  }
  if (status === 404) {
    throw new ExtensionError(BitbucketErrorCode.NOT_FOUND, `Bitbucket resource not found at ${path}.`, {
      status,
      path,
    });
  }
  if (status < 200 || status >= 300) {
    throw new ExtensionError(
      BitbucketErrorCode.API_ERROR,
      `Bitbucket API error ${status} at ${method} ${path}`,
      { status },
    );
  }

  if (status === 204 || !res.body) return undefined;
  try {
    return JSON.parse(res.body);
  } catch {
    throw new ExtensionError(
      BitbucketErrorCode.API_ERROR,
      `Bitbucket returned a non-JSON response at ${method} ${path}`,
      { status },
    );
  }
}

function requireObject(raw: unknown, what: string): Record<string, unknown> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ExtensionError(BitbucketErrorCode.API_ERROR, `Bitbucket returned no ${what}.`);
  }
  return raw as Record<string, unknown>;
}

function obj(v: unknown): Record<string, unknown> | undefined {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function strOrNull(v: unknown): string | null {
  return v != null ? String(v) : null;
}

// ---------------------------------------------------------------------------
// pull_request_comment
// ---------------------------------------------------------------------------

export type PullRequestCommentParams = {
  workspace: string;
  repoSlug: string;
  pullRequestId: number | string;
  body: string;
};

export type PullRequestCommentResult = {
  /** Bitbucket comment id (`id`). */
  comment_id: number;
  /** Raw comment text (`content.raw`). */
  body: string;
  /** `created_on`, or null when absent. */
  created_on: string | null;
  /** `links.html.href`, or null when absent. */
  url: string | null;
};

export async function pullRequestComment(
  params: PullRequestCommentParams,
  sender: AuthenticatedSender,
): Promise<PullRequestCommentResult> {
  const base = repoBase(params.workspace, params.repoSlug);
  const id = positiveInt(params.pullRequestId, "pullRequestId");
  if (typeof params.body !== "string" || params.body.trim().length === 0) {
    throw invalid("Comment body must be a non-empty string.");
  }
  if (params.body.length > MAX_COMMENT_LENGTH) {
    throw invalid(`Comment body exceeds ${MAX_COMMENT_LENGTH} characters.`);
  }

  const raw = requireObject(
    await callBitbucket(sender, "POST", `${base}/pullrequests/${id}/comments`, {
      content: { raw: params.body },
    }),
    "comment",
  );
  return {
    comment_id: Number(raw["id"]),
    body: String(obj(raw["content"])?.["raw"] ?? ""),
    created_on: strOrNull(raw["created_on"]),
    url: strOrNull(obj(obj(raw["links"])?.["html"])?.["href"]),
  };
}

// ---------------------------------------------------------------------------
// pipeline_trigger / pipeline_get_status
// ---------------------------------------------------------------------------

export type PipelineSummary = {
  /** Bitbucket pipeline UUID, as returned (braced). */
  pipeline_uuid: string;
  /** `build_number`, or null when absent. */
  build_number: number | null;
  /** `state.name`, e.g. PENDING, IN_PROGRESS, COMPLETED. */
  state: string;
  /** `state.result.name` (e.g. SUCCESSFUL, FAILED); omitted until the pipeline has a result. */
  result?: string;
  /** `target.ref_name`. */
  ref_name: string;
  /** `created_on`, or null when absent. */
  created_on: string | null;
  /** `completed_on`; omitted until completion. */
  completed_on?: string;
  /** `links.html.href`, or empty string when absent. */
  url: string;
};

function mapPipeline(raw: Record<string, unknown>): PipelineSummary {
  const state = obj(raw["state"]);
  const out: PipelineSummary = {
    pipeline_uuid: String(raw["uuid"] ?? ""),
    build_number: raw["build_number"] != null ? Number(raw["build_number"]) : null,
    state: String(state?.["name"] ?? ""),
    ref_name: String(obj(raw["target"])?.["ref_name"] ?? ""),
    created_on: strOrNull(raw["created_on"]),
    url: String(obj(obj(raw["links"])?.["html"])?.["href"] ?? ""),
  };
  const resultName = obj(state?.["result"])?.["name"];
  if (resultName != null) out.result = String(resultName);
  if (raw["completed_on"] != null) out.completed_on = String(raw["completed_on"]);
  return out;
}

export type PipelineVariable = {
  key: string;
  value: string;
  /** Mark the variable secured (masked) for this run. */
  secured?: boolean;
};

export type PipelineTriggerParams = {
  workspace: string;
  repoSlug: string;
  /** Branch or tag name. */
  ref: string;
  /** Defaults to "branch". */
  refType?: "branch" | "tag";
  /** Custom pipeline pattern; when given, the selector is sent as type "custom". */
  pattern?: string;
  variables?: PipelineVariable[];
};

export async function pipelineTrigger(
  params: PipelineTriggerParams,
  sender: AuthenticatedSender,
): Promise<PipelineSummary> {
  const base = repoBase(params.workspace, params.repoSlug);

  if (typeof params.ref !== "string" || params.ref.trim().length === 0) {
    throw invalid("ref must be a non-empty string.");
  }
  if (CONTROL_CHARS.test(params.ref)) throw invalid("ref contains control characters.");

  const refType = params.refType ?? "branch";
  if (refType !== "branch" && refType !== "tag") throw invalid("refType must be 'branch' or 'tag'.");

  const target: Record<string, unknown> = {
    type: "pipeline_ref_target",
    ref_type: refType,
    ref_name: params.ref,
  };
  if (params.pattern !== undefined) {
    if (typeof params.pattern !== "string" || params.pattern.trim().length === 0) {
      throw invalid("pattern must be a non-empty string.");
    }
    if (CONTROL_CHARS.test(params.pattern)) throw invalid("pattern contains control characters.");
    target["selector"] = { type: "custom", pattern: params.pattern };
  }

  const wire: Record<string, unknown> = { target };
  if (params.variables !== undefined) {
    if (!Array.isArray(params.variables)) throw invalid("variables must be an array.");
    const seen = new Set<string>();
    const variables: Array<{ key: string; value: string; secured?: boolean }> = [];
    for (const v of params.variables) {
      const o = obj(v);
      if (!o) throw invalid("Each variable must be an object.");
      const key = o["key"];
      if (typeof key !== "string" || !VARIABLE_KEY.test(key)) {
        throw invalid(`Variable key must match ${VARIABLE_KEY.source}.`);
      }
      if (seen.has(key)) throw invalid(`Duplicate variable key '${key}'.`);
      seen.add(key);
      if (typeof o["value"] !== "string") throw invalid(`Variable '${key}' must have a string value.`);
      const entry: { key: string; value: string; secured?: boolean } = { key, value: o["value"] };
      if (o["secured"] !== undefined) {
        if (typeof o["secured"] !== "boolean") throw invalid(`Variable '${key}' secured must be a boolean.`);
        entry.secured = o["secured"];
      }
      variables.push(entry);
    }
    if (variables.length > 0) wire["variables"] = variables;
  }

  // Trailing slash on the pipelines collection POST path (unverified vendor convention; kept per the design brief).
  const raw = requireObject(await callBitbucket(sender, "POST", `${base}/pipelines/`, wire), "pipeline");
  return mapPipeline(raw);
}

export type PipelineGetStatusParams = {
  workspace: string;
  repoSlug: string;
  /** Pipeline UUID, with or without braces. */
  pipelineUuid: string;
};

export async function pipelineGetStatus(
  params: PipelineGetStatusParams,
  sender: AuthenticatedSender,
): Promise<PipelineSummary> {
  const base = repoBase(params.workspace, params.repoSlug);
  const uuid = bracedUuid(params.pipelineUuid, "pipelineUuid");
  const raw = requireObject(
    await callBitbucket(sender, "GET", `${base}/pipelines/${encodeURIComponent(uuid)}`),
    "pipeline",
  );
  return mapPipeline(raw);
}
