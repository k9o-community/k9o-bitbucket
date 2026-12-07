import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const spec = readFileSync(join(import.meta.dir, "..", "openapi.yaml"), "utf8").split("\n");

const HTTP = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
const FORBIDDEN = new Set([
  "then",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "__proto__",
  "toJSON",
]);
const PATTERN = /^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/;

interface Op {
  route: string;
  operationId: string | null;
  method: string | null;
}

// Minimal line-based reader: paths sit at two spaces, methods at four, fields at six.
function readOperations(): Op[] {
  const ops: Op[] = [];
  let inPaths = false;
  let route = "";
  let current: Op | null = null;
  for (const line of spec) {
    if (/^\S/.test(line)) {
      inPaths = line.startsWith("paths:");
      current = null;
      continue;
    }
    if (!inPaths) continue;
    const p = /^ {2}(\/\S*):\s*$/.exec(line);
    if (p) {
      route = p[1] as string;
      current = null;
      continue;
    }
    const m = /^ {4}([a-z]+):\s*$/.exec(line);
    if (m && HTTP.has(m[1] as string)) {
      current = { route: `${(m[1] as string).toUpperCase()} ${route}`, operationId: null, method: null };
      ops.push(current);
      continue;
    }
    if (!current) continue;
    const id = /^ {6}operationId:\s*(\S+)\s*$/.exec(line);
    if (id) current.operationId = id[1] as string;
    const x = /^ {6}x-k9o-method:\s*"?([^"\s]+)"?\s*$/.exec(line);
    if (x) current.method = x[1] as string;
  }
  return ops;
}

describe("x-k9o-method", () => {
  const ops = readOperations();

  test("the spec has operations", () => {
    expect(ops.length).toBe(3);
  });

  test("every operation declares x-k9o-method", () => {
    for (const op of ops) expect(op.method, `${op.route} (${op.operationId})`).not.toBeNull();
  });

  test("every name matches group.verb and avoids forbidden words", () => {
    for (const op of ops) {
      const name = op.method ?? "";
      expect(PATTERN.test(name), `${op.route}: ${name}`).toBe(true);
      for (const part of name.split(".")) expect(FORBIDDEN.has(part), `${op.route}: ${part}`).toBe(false);
    }
  });

  test("names are unique", () => {
    const names = ops.map((o) => o.method);
    expect(new Set(names).size).toBe(names.length);
  });
});
