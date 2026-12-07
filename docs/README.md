# Bitbucket connector

Comments on Bitbucket Cloud pull requests, triggers pipelines and reads pipeline status. Bitbucket Cloud only. The operator binds the credential; the platform sends each call and the extension never holds it.

## How it works

Each route is one Bitbucket Cloud request that Kilimanjaro sends for the extension. The operator binds the `bitbucket-api` role at install: the origin (`https://api.bitbucket.org`, optionally with the path prefix `/2.0/` or `/2.0/repositories/<workspace>/`) and the credential, HTTP basic (an Atlassian account email and an API token) or a bearer token (a repository, project or workspace access token). The extension names only a path; it never sees, stores or sets the credential. Every route needs a signed-in operator with the project role PROJECT_ADMIN, and each call writes one audit event (`extensions.bitbucket.outbound_call`) holding the operation, the outcome and a byte count.

## Routes

| Method and path | SDK | Does |
| --- | --- | --- |
| `POST /repositories/:workspace/:repo_slug/pullrequests/:pr_id/comments` | `pullRequests.comment` | Comment on a pull request |
| `POST /repositories/:workspace/:repo_slug/pipelines` | `pipelines.trigger` | Trigger a pipeline |
| `GET /repositories/:workspace/:repo_slug/pipelines/:pipeline_uuid` | `pipelines.status` | Read a pipeline status |

Bitbucket Cloud only (REST API 2.0); Bitbucket Data Center is not supported.

## More

- [Usage guide](./usage-guide.md)
- [API reference](./api-reference.md)
