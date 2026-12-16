/* The free GitHub Action, as the website shows it. One place for the ref and
   the workflow file, so the page, its copy button and the source link agree.

   The action lives in this repo at .github/actions/scan (action.yml + run.py).
   ACTION_REF must be a tag that exists on GitHub: `v1` is cut from the
   production branch once the free scan is deployed. Move the tag (or add v2)
   when the action changes in a way users should get. */

export const ACTION_REPO = "Akash-Sathish8/Arceo";
export const ACTION_REF = "v1";
export const ACTION_USES = `${ACTION_REPO}/.github/actions/scan@${ACTION_REF}`;
// The source link reads the production branch, not the tag: a link to a tag
// that hasn't been cut yet is a GitHub 404 (it was, on 2026-12-16).
export const ACTION_SOURCE_URL = `https://github.com/${ACTION_REPO}/tree/carolinaDemo/.github/actions/scan`;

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
