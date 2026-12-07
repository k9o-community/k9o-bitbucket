# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/bitbucket/api/repositories/<workspace>/<repoSlug>/pullrequests/<prId>/comments" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '<json-body>'
