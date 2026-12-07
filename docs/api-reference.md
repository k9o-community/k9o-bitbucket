# Bitbucket API reference

Base: `<gateway-url>/@<project-slug>/extensions/bitbucket/api`. Auth: an operator token with the project role PROJECT_ADMIN.

## pullRequests.comment

`POST /repositories/:workspace/:repo_slug/pullrequests/:pr_id/comments`

Adds one comment to a pull request.

| Body field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `body` | string | yes | Comment text, 1 to 32768 characters |

Answer: `comment_id`, `body`, `created_on`, `url`.

## pipelines.trigger

`POST /repositories/:workspace/:repo_slug/pipelines`

Starts a pipeline on a branch or tag.

| Body field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `ref` | string | yes | Branch or tag name |
| `ref_type` | string | no | `branch` (default) or `tag` |
| `pattern` | string | no | Custom pipeline name |
| `variables` | array | no | `{ key, value, secured? }` entries |

Answer: `pipeline_uuid`, `build_number`, `state`, `result`, `ref_name`, `created_on`, `completed_on`, `url`.

## pipelines.status

`GET /repositories/:workspace/:repo_slug/pipelines/:pipeline_uuid`

Reads one pipeline by its UUID, written with or without braces.

Answer: `pipeline_uuid`, `build_number`, `state`, `result`, `ref_name`, `created_on`, `completed_on`, `url`.

## Errors

Errors have the form `{ "error": { "code", "message", "context" } }`. No vendor response body is passed on.

| Code | Status | Meaning |
| --- | --- | --- |
| `BITBUCKET_VALIDATION_ERROR` | 400 | A field is missing or outside its rule. Nothing was sent. |
| `K9O_ACCESS_DENIED` | 403 | The platform refused the request for the bound credential. |
| `BITBUCKET_NOT_FOUND` | 404 | Bitbucket has no such resource. |
| `K9O_STATE_CONFLICT` | 409 | Reason `credential_not_bound`: no credential is bound. |
| `BITBUCKET_TOO_LARGE` | 413 | The request or the answer is over what one call carries. |
| `K9O_RATE_LIMITED` | 429 | The platform's limit on sends is reached. |
| `BITBUCKET_AUTH_FAILED` | 502 | Bitbucket refused the bound credential. |
| `BITBUCKET_API_ERROR` | 502 | Bitbucket answered with an error; `context.status` holds the status. |
| `K9O_UPSTREAM_UNAVAILABLE` | 502 | Bitbucket could not be reached. |
| `BITBUCKET_RATE_LIMITED` | 503 | Bitbucket's rate limit was reached. |
