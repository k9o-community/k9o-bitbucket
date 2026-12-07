/** Each route makes exactly the one vendor request it names. */
import { describe, expect, test } from "bun:test";
import { ROUTES } from "../src/routes.ts";
import { mount, ok } from "./harness.ts";

const CASES: Array<[string, string, Parameters<ReturnType<typeof mount>["call"]>[2], string, string]> = [
  ["POST", "/repositories/:workspace/:repo_slug/pullrequests/:pr_id/comments", { params: { workspace: "ws", repo_slug: "r", pr_id: "7" }, body: { body: "hi" } }, "POST", "/2.0/repositories/ws/r/pullrequests/7/comments"],
  ["POST", "/repositories/:workspace/:repo_slug/pipelines", { params: { workspace: "ws", repo_slug: "r" }, body: { ref: "main" } }, "POST", "/2.0/repositories/ws/r/pipelines/"],
  ["GET", "/repositories/:workspace/:repo_slug/pipelines/:pipeline_uuid", { params: { workspace: "ws", repo_slug: "r", pipeline_uuid: "0f8fad5b-d9cb-469f-a165-70867728950e" } }, "GET", "/2.0/repositories/ws/r/pipelines/%7B0f8fad5b-d9cb-469f-a165-70867728950e%7D"],
];

describe("routes", () => {
  test("every route has a case", () => {
    expect(CASES.map((c) => `${c[0]} ${c[1]}`).sort()).toEqual(ROUTES.map((r) => `${r.method} ${r.path}`).sort());
  });

  test.each(CASES)("%s %s", async (method, path, opts, vendorMethod, vendorPath) => {
    const m = mount([ok({ id: "1", user: {}, images: {}, nodes: {} })]);
    expect((await m.call(method, path, opts)).status).toBe(200);
    expect(m.sent.map((s) => [s.method, s.path])).toEqual([[vendorMethod, vendorPath]]);
    expect(m.audits.map((a) => a.outcome)).toEqual(["200"]);
  });
});
