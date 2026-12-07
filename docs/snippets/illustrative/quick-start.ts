// Illustrative: shows the shape of the call. Replace the placeholders for your project.
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const bitbucket = k9o.extensions.get("bitbucket");

try {
  console.log(await bitbucket.pullRequests.comment({ pathParam: { workspace: "<workspace>", repoSlug: "<repo-slug>", prId: "7" }, body: { body: "Build passed." } }));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
}
