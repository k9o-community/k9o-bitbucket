/** Public surface: the outbound operations, the sender, the error types and the (unwired) webhook normaliser. */

export {
  pullRequestComment,
  pipelineTrigger,
  pipelineGetStatus,
  BITBUCKET_API_ROLE,
  MAX_COMMENT_LENGTH,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
  type PullRequestCommentParams,
  type PullRequestCommentResult,
  type PipelineTriggerParams,
  type PipelineVariable,
  type PipelineGetStatusParams,
  type PipelineSummary,
} from "./outbound.ts";

export { ExtensionError, BitbucketErrorCode } from "./error.ts";

export { normaliseWebhook, type NormalisedWebhook, type BitbucketEventKey } from "./webhook.ts";
