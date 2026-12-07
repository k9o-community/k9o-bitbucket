# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Trigger a pipeline.
curl -X POST "<gateway-url>/@<project-slug>/extensions/bitbucket/api/repositories/<workspace>/<repo-slug>/pipelines" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
  "ref": "<ref>"
}'
