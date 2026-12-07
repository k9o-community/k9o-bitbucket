# Bitbucket usage guide

## Bind the credential

1. Install the extension.
2. In the install's credential settings, bind `bitbucket-api`: `https://api.bitbucket.org`, optionally with the path prefix `/2.0/` or `/2.0/repositories/<workspace>/`.
3. Enter the credential: HTTP basic (an Atlassian account email and an API token) or a bearer token (a repository, project or workspace access token).

A path prefix narrows the calls the binding admits; a call outside it is refused with `K9O_ACCESS_DENIED`.

## Call it

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const bitbucket = k9o.extensions.get("bitbucket");
```

### Comment on a pull request

```ts
await bitbucket.pullRequests.comment({ pathParam: { workspace: "<workspace>", repoSlug: "<repo-slug>", prId: "7" }, body: { body: "Build passed." } });
```

### Trigger a pipeline

```ts
await bitbucket.pipelines.trigger({ pathParam: { workspace: "<workspace>", repoSlug: "<repo-slug>" }, body: { ref: "main", pattern: "deploy" } });
```

### Read a pipeline status

```ts
await bitbucket.pipelines.status({ pathParam: { workspace: "<workspace>", repoSlug: "<repo-slug>", pipelineUuid: "<pipeline-uuid>" } });
```

## Limits

Bitbucket Cloud only (REST API 2.0); Bitbucket Data Center is not supported. A request or an answer is at most 512 KiB, a call lasts at most 30 seconds and redirects are not followed.

## More operations

| Operation | Route | Platform SDK | curl |
|---|---|---|---|
| `pipelines.trigger` | `POST /repositories/{workspace}/{repo_slug}/pipelines` | see above | [curl](snippets/illustrative/pipelines-trigger.sh) |
| `pipelines.status` | `GET /repositories/{workspace}/{repo_slug}/pipelines/{pipeline_uuid}` | see above | [curl](snippets/illustrative/pipelines-status.sh) |
