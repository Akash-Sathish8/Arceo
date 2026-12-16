/* The free GitHub Action, as the website shows it. One place for the repo, the
   ref and the workflow file, so the page, its copy button and the source link
   agree. The app's setup walkthrough has its own copy in
   frontend/src/lib/githubAction.ts; a frontend test keeps the two identical.

   The action lives in its own repo (moved there 2026-12-16 from
   Akash-Sathish8/Arceo/.github/actions/scan, which now forwards). Move the v1
   tag there, or add v2, when the action changes in a way users should get. */

export const ACTION_REPO = "zeidanreza/arceo-scan-action";
export const ACTION_REF = "v1";
export const ACTION_USES = `${ACTION_REPO}@${ACTION_REF}`;
export const ACTION_SOURCE_URL = `https://github.com/${ACTION_REPO}`;

export const WORKFLOW_PATH = ".github/workflows/arceo.yml";

// id-token: write is what makes it free: GitHub vouches for the repo, so no
// Arceo API key is needed. fetch-depth: 0 lets run.py diff against the base
// branch; on a shallow clone it falls back to reading the whole repo.
export const WORKFLOW_YAML = `name: Arceo

on: pull_request

permissions:
  contents: read
  pull-requests: write
  id-token: write

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: ${ACTION_USES}
`;

export const OPTIONS_YAML = `- uses: ${ACTION_USES}
  with:
    threshold: 70
    comment-mode: none
`;
