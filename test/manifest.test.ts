import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";

const srcDir = join(import.meta.dir, "..", "src");

describe("manifest", () => {
  test("identity", () => {
    expect(manifest.slug).toBe("bitbucket");
    expect(manifest.name).toBe("Bitbucket");
    expect(manifest.version).toBe("1.1.0");
    expect(manifest.surfaces.runtime_api?.spec).toBe("./openapi.yaml");
    expect("verified" in (manifest.publisher as Record<string, unknown>)).toBe(false);
  });

  test("runtime_api carries no prefix (the mount is fixed by the platform)", () => {
    expect(Object.keys(manifest.surfaces.runtime_api ?? {})).not.toContain("prefix");
    expect(JSON.stringify(manifest.surfaces.runtime_api)).not.toContain('"prefix"');
    expect(JSON.stringify(manifest)).not.toContain('"prefix"');
  });

  test("the listing links the documentation folder", () => {
    expect(manifest.listing.documentation_url).toBe("https://github.com/k9o-community/k9o-bitbucket/docs/");
  });

  test("no tables, no schema, no personal_data and no tables grant: nothing is stored", () => {
    const m = manifest as unknown as Record<string, unknown>;
    expect(m["schema"]).toBeUndefined();
    expect(m["personal_data"]).toBeUndefined();
    expect(manifest.permissions.some((p) => p.domain === "tables")).toBe(false);
  });

  test("no hooks and no webhookIngress at launch", () => {
    const m = manifest as unknown as Record<string, unknown>;
    expect(m["hooks"]).toBeUndefined();
    expect(m["webhookIngress"]).toBeUndefined();
    const s = manifest.surfaces as unknown as Record<string, unknown>;
    expect(s["hooks"]).toBeUndefined();
    expect(s["webhookIngress"]).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toMatch(/"(hooks|webhooks|webhookIngress)":/);
  });

  test("description is at most 280 characters and says Cloud", () => {
    expect(manifest.description.length).toBeLessThanOrEqual(280);
    expect(manifest.description).toMatch(/Cloud/);
  });

  test("listing text makes no ingress or sync claims and mentions Cloud", () => {
    const text = [
      manifest.listing.tagline,
      manifest.listing.summary,
      manifest.listing.description,
      manifest.description,
    ].join("\n");
    expect(text).not.toMatch(/listen for events|on every event|events sync|webhook secret verification|real-time|auto-sync/i);
    expect(text).toMatch(/Cloud/);
    expect(manifest.listing.description).toMatch(/Data Center is not supported/);
  });

  test("listing references only the icon that exists", () => {
    const l = manifest.listing as unknown as Record<string, unknown>;
    expect(l["appIconUrl"]).toBeUndefined(); // not declared: the catalogue signer needs an https:// URL (manifest.ts)
    expect(l["bannerUrl"]).toBeUndefined();
    expect(l["previewUrls"]).toBeUndefined();
  });
});

describe("no credential custody in src", () => {
  test("no src file mentions kibo, Authorization, client_secret or refresh_token", () => {
    const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      if (/kibo|authorization|client_secret|refresh_token/i.test(text)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  test("outbound.ts does no direct network I/O", () => {
    const text = readFileSync(join(srcDir, "outbound.ts"), "utf8");
    expect(/\bfetch\s*\(/.test(text)).toBe(false);
    expect(text).not.toContain("@k9o/extension-runtime");
  });
});
