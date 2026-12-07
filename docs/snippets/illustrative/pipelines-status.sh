# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Read a pipeline status.
curl -X GET "<gateway-url>/@<project-slug>/extensions/bitbucket/api/repositories/<workspace>/<repo-slug>/pipelines/<pipeline-uuid>" \
  -H "Authorization: Bearer <operator-token>"
