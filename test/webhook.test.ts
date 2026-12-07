import { describe, expect, test } from "bun:test";
import { normaliseWebhook } from "../src/webhook.ts";
import { ExtensionError } from "../src/error.ts";

const BODY = JSON.stringify({ push: { changes: [] }, repository: { full_name: "ws/repo" } });

describe("normaliseWebhook", () => {
  test("maps known event keys (case-insensitive header name)", async () => {
    for (const key of [
      "repo:push",
      "pullrequest:created",
      "pullrequest:updated",
      "pullrequest:fulfilled",
      "pullrequest:rejected",
      "repo:commit_status_created",
      "repo:commit_status_updated",
    ]) {
      const out = await normaliseWebhook({ headers: { "X-Event-Key": key }, rawBody: BODY });
      expect(out.eventKey).toBe(key as never);
      const lower = await normaliseWebhook({ headers: { "x-event-key": key }, rawBody: BODY });
      expect(lower.eventKey).toBe(key as never);
    }
  });

  test("unknown or missing event key -> unknown", async () => {
    expect((await normaliseWebhook({ headers: { "X-Event-Key": "repo:fork" }, rawBody: BODY })).eventKey).toBe(
      "unknown",
    );
    expect((await normaliseWebhook({ headers: {}, rawBody: BODY })).eventKey).toBe("unknown");
    expect(
      (await normaliseWebhook({ headers: { "X-Event-Key": "constructor" }, rawBody: BODY })).eventKey,
    ).toBe("unknown");
  });

  test("payload parsed", async () => {
    const out = await normaliseWebhook({ headers: {}, rawBody: BODY });
    expect(out.payload).toEqual(JSON.parse(BODY));
  });

  test("bad JSON, non-object and empty body throw BITBUCKET_VALIDATION_ERROR", async () => {
    for (const rawBody of ["{not json", "[1,2]", "null", "42", ""]) {
      try {
        await normaliseWebhook({ headers: {}, rawBody });
        throw new Error("expected rejection");
      } catch (e) {
        expect(e).toBeInstanceOf(ExtensionError);
        expect((e as ExtensionError).code).toBe("BITBUCKET_VALIDATION_ERROR");
      }
    }
  });

  test("dedupe key is the sha256 hex of the body (known vector)", async () => {
    const out = await normaliseWebhook({ headers: {}, rawBody: "{}" });
    expect(out.dedupeKey).toBe("44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
  });

  test("dedupe key is stable and independent of delivery-id headers", async () => {
    const a = await normaliseWebhook({
      headers: { "X-Request-UUID": "r-1", "X-Hook-UUID": "h-1", "X-Attempt-Number": "1" },
      rawBody: BODY,
    });
    const b = await normaliseWebhook({
      headers: { "X-Request-UUID": "r-2", "X-Hook-UUID": "h-2", "X-Attempt-Number": "3" },
      rawBody: BODY,
    });
    const c = await normaliseWebhook({ headers: {}, rawBody: BODY });
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(a.dedupeKey).toBe(c.dedupeKey);
    expect(a.dedupeKey).toMatch(/^[0-9a-f]{64}$/);
  });

  test("dedupe key differs for different bodies", async () => {
    const a = await normaliseWebhook({ headers: {}, rawBody: BODY });
    const b = await normaliseWebhook({ headers: {}, rawBody: BODY.replace("ws/repo", "ws/other") });
    expect(a.dedupeKey).not.toBe(b.dedupeKey);
  });
});
