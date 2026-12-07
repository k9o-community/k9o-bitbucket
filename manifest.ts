/**
 * k9o-bitbucket: Bitbucket operations for operators, through the platform's brokered send.
 *
 * The extension holds no Bitbucket credential and names no host. The operator binds an exact https origin, an optional path
 * prefix and the secret to the `bitbucket-api` role at install; each route is one `credentials.send` of a path on that role.
 * No tables, no settings, no webhooks.
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

type ListingExtension = {
  listing: {
    documentation_url?: string;
    tagline: string;
    summary: string;
    description: string;
    categories_secondary: readonly string[];
    keywords: readonly string[];
  };
};

export const manifest: Manifest & ListingExtension = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "bitbucket",
  name: "Bitbucket",
  version: "1.1.0",
  publisher: { name: "Kilimanjaro", url: "https://kilimanjaro.dev" },
  description: "Comments on Bitbucket Cloud pull requests, triggers pipelines and reads pipeline status. Bitbucket Cloud only. The operator binds the credential; the platform sends each call and the extension never holds it.",
  requires: [
    {
      role: "bitbucket-api",
      shape: "http_basic",
      shapes: ["http_basic", "bearer"],
      issuer: "operator-endpoint",
      purpose: "The Bitbucket Cloud REST API: https://api.bitbucket.org",
    },
  ],
  permissions: [
    { domain: "egress", action: "authenticated_send", qualifier: ["bitbucket-api"] },
    // One content-free event per call.
    { domain: "audit", action: "write", qualifier: "_self" },
  ],
  external_endpoints: [
    { method: "POST", path: "/repositories/:workspace/:repo_slug/pullrequests/:pr_id/comments", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Adds one comment to a pull request. One Bitbucket call." },
    { method: "POST", path: "/repositories/:workspace/:repo_slug/pipelines", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Starts a pipeline on a branch or tag. One Bitbucket call." },
    { method: "GET", path: "/repositories/:workspace/:repo_slug/pipelines/:pipeline_uuid", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Reads one pipeline by its UUID, written with or without braces. One Bitbucket call." },
  ],
  surfaces: {
    console: null,
    runtime_api: { spec: "./openapi.yaml", function: "host" },
    background_logic: {
      runtime_tier: "wasm",
      functions: [{ name: "host", runtime: "bun", tier: "sandbox", entry_point: "function/main.ts", description: "Serves the Bitbucket routes; stateless." }],
    },
  },
  attribution: {
    built_by: "Kilimanjaro",
    function_category: "developer-tool",
  },
  listing: {
    documentation_url: "https://github.com/k9o-community/k9o-bitbucket/docs/",
    tagline: "Comment on Bitbucket pull requests and trigger pipelines.",
    summary: "Comment on Bitbucket pull requests and trigger pipelines.",
    description: "**Bitbucket for Kilimanjaro.** Comments on Bitbucket Cloud pull requests, triggers pipelines and reads pipeline status. Bitbucket Cloud only. The operator binds the credential; the platform sends each call and the extension never holds it. Bitbucket Cloud only (REST API 2.0); Bitbucket Data Center is not supported. Every route needs the project role PROJECT_ADMIN.",
    categories_secondary: ["developer-tools", "ci-cd", "bitbucket"],
    keywords: ["bitbucket", "bitbucket-cloud", "ci-cd", "pull-request", "pipeline", "developer"],
  },
};
