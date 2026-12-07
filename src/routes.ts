/** The routes. Each is one Bitbucket call and answers a closed set of fields. */
import { pipelineGetStatus, pipelineTrigger, pullRequestComment, type PipelineTriggerParams, type PipelineVariable } from "./outbound.ts";
import { bodyOf, type Route } from "./serve.ts";

const repo = (params: Record<string, string>) => ({ workspace: params["workspace"]!, repoSlug: params["repo_slug"]! });

export const ROUTES: readonly Route[] = [
  {
    method: "POST",
    path: "/repositories/:workspace/:repo_slug/pullrequests/:pr_id/comments",
    operation: "pullRequests.comment",
    run: (req, send) => pullRequestComment({ ...repo(req.params), pullRequestId: req.params["pr_id"]!, body: bodyOf(req)["body"] as string }, send),
  },
  {
    method: "POST",
    path: "/repositories/:workspace/:repo_slug/pipelines",
    operation: "pipelines.trigger",
    run: (req, send) => {
      const b = bodyOf(req);
      const params: PipelineTriggerParams = { ...repo(req.params), ref: b["ref"] as string };
      if (b["ref_type"] !== undefined) params.refType = b["ref_type"] as "branch" | "tag";
      if (b["pattern"] !== undefined) params.pattern = b["pattern"] as string;
      if (b["variables"] !== undefined) params.variables = b["variables"] as PipelineVariable[];
      return pipelineTrigger(params, send);
    },
  },
  {
    method: "GET",
    path: "/repositories/:workspace/:repo_slug/pipelines/:pipeline_uuid",
    operation: "pipelines.status",
    run: (req, send) => pipelineGetStatus({ ...repo(req.params), pipelineUuid: req.params["pipeline_uuid"]! }, send),
  },
];
