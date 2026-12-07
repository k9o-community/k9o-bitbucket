import { describe, expect, test } from "bun:test";
import {
  pullRequestComment,
  pipelineTrigger,
  pipelineGetStatus,
  BITBUCKET_API_ROLE,
  MAX_COMMENT_LENGTH,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/outbound.ts";
import * as main from "../src/main.ts";
import { ExtensionError } from "../src/error.ts";

type Call = { role: string; request: SenderRequest };

function fakeSender(
  res: Partial<SenderResponse> | ((r: SenderRequest) => Partial<SenderResponse>),
): { sender: AuthenticatedSender; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    sender: {
      async send(role, request) {
        calls.push({ role, request });
        const r = typeof res === "function" ? res(request) : res;
        return { status: 200, headers: {}, body: "", ...r };
      },
    },
  };
}

const json = (v: unknown) => JSON.stringify(v);

async function fail(p: Promise<unknown>): Promise<ExtensionError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ExtensionError);
    return e as ExtensionError;
  }
  throw new Error("expected rejection");
}

const UUID = "{3f1c2a4e-9b7d-4c1a-8e5f-0a1b2c3d4e5f}";
const BARE = "3f1c2a4e-9b7d-4c1a-8e5f-0a1b2c3d4e5f";

const PIPE = {
  uuid: UUID,
  build_number: 42,
  state: { name: "COMPLETED", result: { name: "SUCCESSFUL" } },
  target: { ref_name: "main", ref_type: "branch" },
  created_on: "2026-01-01T00:00:00Z",
  completed_on: "2026-01-01T00:05:00Z",
  links: { html: { href: "https://bitbucket.org/ws/repo/pipelines/results/42" } },
};

const W = { workspace: "ws", repoSlug: "my-repo" };

describe("pullRequestComment", () => {
  test("request shape and mapping", async () => {
    const { sender, calls } = fakeSender({
      status: 201,
      body: json({
        id: 9,
        content: { raw: "hi" },
        created_on: "t",
        links: { html: { href: "https://bitbucket.org/c/9" } },
      }),
    });
    const out = await pullRequestComment({ ...W, pullRequestId: 5, body: "hi" }, sender);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.role).toBe(BITBUCKET_API_ROLE);
    expect(BITBUCKET_API_ROLE).toBe("bitbucket-api");
    const r = calls[0]!.request;
    expect(r.method).toBe("POST");
    expect(r.url).toBe("/2.0/repositories/ws/my-repo/pullrequests/5/comments");
    expect(r.headers).toEqual({ Accept: "application/json", "Content-Type": "application/json" });
    expect(JSON.parse(r.body!)).toEqual({ content: { raw: "hi" } });
    expect(Object.keys(r.headers!).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect(out).toEqual({ comment_id: 9, body: "hi", created_on: "t", url: "https://bitbucket.org/c/9" });
  });

  test("comment body is sent verbatim, leading and trailing whitespace included", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json({ id: 2, content: { raw: "x" } }) });
    const body = "\n    indented code\n\ttabbed  \n";
    await pullRequestComment({ ...W, pullRequestId: 5, body }, sender);
    expect(JSON.parse(calls[0]!.request.body!)).toEqual({ content: { raw: body } });
  });

  test("string pull request id accepted; missing optional fields map to null", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json({ id: 1, content: { raw: "x" } }) });
    const out = await pullRequestComment({ ...W, pullRequestId: "12", body: "x" }, sender);
    expect(calls[0]!.request.url).toBe("/2.0/repositories/ws/my-repo/pullrequests/12/comments");
    expect(out.created_on).toBeNull();
    expect(out.url).toBeNull();
  });

  test("validation rejections make no call", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: "{}" });
    const ok = { ...W, pullRequestId: 1, body: "x" };
    const bad: Array<Parameters<typeof pullRequestComment>[0]> = [
      { ...ok, workspace: "" },
      { ...ok, workspace: "a/b" },
      { ...ok, workspace: ".." },
      { ...ok, workspace: "." },
      { ...ok, workspace: "../etc" },
      { ...ok, workspace: "a%2fb" },
      { ...ok, workspace: "a\u0000b" },
      { ...ok, workspace: "a\nb" },
      { ...ok, workspace: "a b" },
      { ...ok, workspace: "-lead" },
      { ...ok, workspace: "a".repeat(129) },
      { ...ok, repoSlug: "" },
      { ...ok, repoSlug: "r/../x" },
      { ...ok, repoSlug: "a%" },
      { ...ok, repoSlug: "a\\b" },
      { ...ok, repoSlug: 5 as unknown as string },
      { ...ok, pullRequestId: 0 },
      { ...ok, pullRequestId: -2 },
      { ...ok, pullRequestId: 1.5 },
      { ...ok, pullRequestId: "abc" },
      { ...ok, pullRequestId: "1/2" },
      { ...ok, pullRequestId: "" },
      { ...ok, body: "" },
      { ...ok, body: "   " },
      { ...ok, body: 5 as unknown as string },
    ];
    for (const p of bad) {
      expect((await fail(pullRequestComment(p, sender))).code).toBe("BITBUCKET_VALIDATION_ERROR");
    }
    expect(calls).toHaveLength(0);
  });

  test("slug boundary: 128 chars accepted, underscore start accepted", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json({ id: 1, content: { raw: "x" } }) });
    await pullRequestComment(
      { workspace: "_" + "a".repeat(127), repoSlug: "Repo.name_1-x", pullRequestId: 1, body: "x" },
      sender,
    );
    expect(calls).toHaveLength(1);
  });

  test("body length cap is inclusive at 32,768", async () => {
    expect(MAX_COMMENT_LENGTH).toBe(32768);
    const { sender, calls } = fakeSender({ status: 201, body: json({ id: 1, content: { raw: "" } }) });
    await pullRequestComment({ ...W, pullRequestId: 1, body: "a".repeat(MAX_COMMENT_LENGTH) }, sender);
    expect(calls).toHaveLength(1);
    const e = await fail(
      pullRequestComment({ ...W, pullRequestId: 1, body: "a".repeat(MAX_COMMENT_LENGTH + 1) }, sender),
    );
    expect(e.code).toBe("BITBUCKET_VALIDATION_ERROR");
    expect(calls).toHaveLength(1);
  });

  test("204 / empty success body is a typed error, not a crash", async () => {
    const { sender } = fakeSender({ status: 204 });
    expect((await fail(pullRequestComment({ ...W, pullRequestId: 1, body: "x" }, sender))).code).toBe(
      "BITBUCKET_API_ERROR",
    );
  });
});

describe("pipelineTrigger", () => {
  test("request shape: default branch, trailing slash, no variables", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json(PIPE) });
    const out = await pipelineTrigger({ ...W, ref: "main" }, sender);
    const r = calls[0]!.request;
    expect(r.method).toBe("POST");
    expect(r.url).toBe("/2.0/repositories/ws/my-repo/pipelines/");
    expect(r.headers).toEqual({ Accept: "application/json", "Content-Type": "application/json" });
    expect(JSON.parse(r.body!)).toEqual({
      target: { type: "pipeline_ref_target", ref_type: "branch", ref_name: "main" },
    });
    expect(out).toEqual({
      pipeline_uuid: UUID,
      build_number: 42,
      state: "COMPLETED",
      result: "SUCCESSFUL",
      ref_name: "main",
      created_on: PIPE.created_on,
      completed_on: PIPE.completed_on,
      url: PIPE.links.html.href,
    });
  });

  test("tag, custom pattern selector and variables", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json(PIPE) });
    await pipelineTrigger(
      {
        ...W,
        ref: "v1.0",
        refType: "tag",
        pattern: "deploy-prod",
        variables: [{ key: "A", value: "1" }, { key: "TOKEN_X", value: "s", secured: true }],
      },
      sender,
    );
    expect(JSON.parse(calls[0]!.request.body!)).toEqual({
      target: {
        type: "pipeline_ref_target",
        ref_type: "tag",
        ref_name: "v1.0",
        selector: { type: "custom", pattern: "deploy-prod" },
      },
      variables: [
        { key: "A", value: "1" },
        { key: "TOKEN_X", value: "s", secured: true },
      ],
    });
  });

  test("no selector without pattern; empty variables array omitted", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json(PIPE) });
    await pipelineTrigger({ ...W, ref: "dev", variables: [] }, sender);
    const body = JSON.parse(calls[0]!.request.body!);
    expect(body.target.selector).toBeUndefined();
    expect("variables" in body).toBe(false);
  });

  test("pending pipeline: result and completed_on omitted", async () => {
    const { sender } = fakeSender({
      status: 201,
      body: json({ uuid: UUID, state: { name: "PENDING" }, target: { ref_name: "m" } }),
    });
    const out = await pipelineTrigger({ ...W, ref: "m" }, sender);
    expect("result" in out).toBe(false);
    expect("completed_on" in out).toBe(false);
    expect(out.state).toBe("PENDING");
    expect(out.build_number).toBeNull();
  });

  test("validation rejections make no call", async () => {
    const { sender, calls } = fakeSender({ status: 201, body: json(PIPE) });
    const ok = { ...W, ref: "main" };
    const bad: Array<Parameters<typeof pipelineTrigger>[0]> = [
      { ...ok, workspace: "a/b" },
      { ...ok, repoSlug: ".." },
      { ...ok, repoSlug: "a%2e" },
      { ...ok, ref: "" },
      { ...ok, ref: "a\u0007b" },
      { ...ok, refType: "commit" as unknown as "branch" },
      { ...ok, pattern: "" },
      { ...ok, pattern: "   " },
      { ...ok, pattern: 5 as unknown as string },
      { ...ok, pattern: "a\nb" },
      { ...ok, variables: [{ key: "", value: "x" }] },
      { ...ok, variables: [{ key: "1BAD", value: "x" }] },
      { ...ok, variables: [{ key: "a-b", value: "x" }] },
      { ...ok, variables: [{ key: "K", value: 5 as unknown as string }] },
      { ...ok, variables: [{ key: "K", value: "x", secured: "yes" as unknown as boolean }] },
      { ...ok, variables: [{ key: "K", value: "a" }, { key: "K", value: "b" }] },
      { ...ok, variables: {} as unknown as [] },
    ];
    for (const p of bad) {
      expect((await fail(pipelineTrigger(p, sender))).code).toBe("BITBUCKET_VALIDATION_ERROR");
    }
    expect(calls).toHaveLength(0);
  });
});

describe("pipelineGetStatus", () => {
  test("request shape: braces URL-encoded, GET, no body", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: json(PIPE) });
    const out = await pipelineGetStatus({ ...W, pipelineUuid: UUID }, sender);
    const r = calls[0]!.request;
    expect(r.method).toBe("GET");
    expect(r.url).toBe(`/2.0/repositories/ws/my-repo/pipelines/%7B${BARE}%7D`);
    expect(r.body).toBeUndefined();
    expect(r.headers).toEqual({ Accept: "application/json" });
    expect(out.state).toBe("COMPLETED");
    expect(out.result).toBe("SUCCESSFUL");
    expect(out.build_number).toBe(42);
  });

  test("uuid without braces gets braces; result identical", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: json(PIPE) });
    await pipelineGetStatus({ ...W, pipelineUuid: BARE }, sender);
    expect(calls[0]!.request.url).toBe(`/2.0/repositories/ws/my-repo/pipelines/%7B${BARE}%7D`);
  });

  test("rejects malformed uuids", async () => {
    const { sender, calls } = fakeSender({ body: json(PIPE) });
    for (const id of [
      "",
      "123",
      "{" + BARE,
      BARE + "}",
      "{{" + BARE + "}}",
      "%7B" + BARE + "%7D",
      BARE + "/../x",
      "{../..}",
      "not-a-uuid",
      7 as unknown as string,
    ]) {
      expect((await fail(pipelineGetStatus({ ...W, pipelineUuid: id }, sender))).code).toBe(
        "BITBUCKET_VALIDATION_ERROR",
      );
    }
    expect(calls).toHaveLength(0);
  });
});

describe("error mapping", () => {
  const run = (res: Partial<SenderResponse>) =>
    pipelineGetStatus({ ...W, pipelineUuid: UUID }, fakeSender(res).sender);

  test("401 and 403 -> auth failed", async () => {
    for (const status of [401, 403]) {
      const e = await fail(run({ status, body: "{}" }));
      expect(e.code).toBe("BITBUCKET_AUTH_FAILED");
      expect(e.details?.["status"]).toBe(status);
    }
  });

  test("404 -> not found", async () => {
    expect((await fail(run({ status: 404 }))).code).toBe("BITBUCKET_NOT_FOUND");
  });

  test("429 -> rate limited with retry-after (case-insensitive header)", async () => {
    const e = await fail(run({ status: 429, headers: { "retry-after": "30" } }));
    expect(e.code).toBe("BITBUCKET_RATE_LIMITED");
    expect(e.details?.["retryAfter"]).toBe("30");
    const e2 = await fail(run({ status: 429, headers: { "Retry-After": "12" } }));
    expect(e2.details?.["retryAfter"]).toBe("12");
    const e3 = await fail(run({ status: 429 }));
    expect(e3.details?.["retryAfter"]).toBeNull();
  });

  test("403 with Retry-After or X-RateLimit-Remaining 0 -> rate limited", async () => {
    expect((await fail(run({ status: 403, headers: { "Retry-After": "5" } }))).code).toBe(
      "BITBUCKET_RATE_LIMITED",
    );
    expect((await fail(run({ status: 403, headers: { "X-RateLimit-Remaining": "0" } }))).code).toBe(
      "BITBUCKET_RATE_LIMITED",
    );
    expect((await fail(run({ status: 403, headers: { "X-RateLimit-Remaining": "7" } }))).code).toBe(
      "BITBUCKET_AUTH_FAILED",
    );
  });

  test("500 -> api error with status and no vendor body", async () => {
    const e = await fail(run({ status: 500, body: "x".repeat(5000) }));
    expect(e.code).toBe("BITBUCKET_API_ERROR");
    expect(e.details?.["status"]).toBe(500);
    expect(String(e.details?.["body"]).length).toBeLessThan(600);
    expect(e.details?.["body"]).toBeUndefined();
  });

  test("non-JSON 2xx -> api error", async () => {
    expect((await fail(run({ status: 200, body: "<html>" }))).code).toBe("BITBUCKET_API_ERROR");
  });

  test("JSON array 2xx -> api error", async () => {
    expect((await fail(run({ status: 200, body: "[]" }))).code).toBe("BITBUCKET_API_ERROR");
  });
});

