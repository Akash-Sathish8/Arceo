/**
 * The free GitHub Action, as the app's setup walkthrough (/github-action) uses
 * it: the workflow file, and links that open the right page on GitHub.
 *
 * The workflow text is the website's (website/lib/githubAction.ts), copied
 * because the two are separate builds. githubAction.test.ts fails if they drift.
 */

export const ACTION_REPO = "zeidanreza/arceo-scan-action"
export const ACTION_REF = "v1"
export const ACTION_USES = `${ACTION_REPO}@${ACTION_REF}`
export const ACTION_SOURCE_URL = `https://github.com/${ACTION_REPO}`

export const WORKFLOW_PATH = ".github/workflows/arceo.yml"
export const WORKFLOW_FILE = "arceo.yml"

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
`

export interface Repo { owner: string; name: string }

// GitHub's own limits: owner 1-39 of letters, digits and single hyphens (not at
// either end); repo name 1-100 of letters, digits, ".", "_" and "-".
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
const NAME = /^[A-Za-z0-9._-]{1,100}$/

/**
 * "owner/repo", or any github.com link to the repo (a page inside it, a .git
 * clone URL), into { owner, name }. Anything else is null.
 */
export function parseRepo(input: string): Repo | null {
  let s = input.trim()
  if (!s) return null
  s = s.replace(/^git@github\.com:/i, "")
  s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "")
  const [owner, rawName] = s.split(/[/?#]/).filter(Boolean)
  if (!owner || !rawName) return null
  const name = rawName.replace(/\.git$/i, "")
  if (!OWNER.test(owner) || !NAME.test(name) || name === "." || name === "..") return null
  return { owner, name }
}

export const repoSlug = (r: Repo) => `${r.owner}/${r.name}`

const base = (r: Repo) => `https://github.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`
// Branch names can hold "/" (feature/x); each part is encoded on its own.
const branchPath = (branch: string) => branch.split("/").map(encodeURIComponent).join("/")

/** GitHub's "new file" page with the workflow already typed in. */
export function newWorkflowUrl(r: Repo, branch: string): string {
  const q = new URLSearchParams({ filename: WORKFLOW_PATH, value: WORKFLOW_YAML })
  return `${base(r)}/new/${branchPath(branch)}?${q.toString()}`
}

export const compareUrl = (r: Repo) => `${base(r)}/compare`
export const pullsUrl = (r: Repo) => `${base(r)}/pulls`
export const actionsUrl = (r: Repo) => `${base(r)}/actions/workflows/${WORKFLOW_FILE}`
