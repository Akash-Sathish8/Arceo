/**
 * Read-only checks against GitHub's public API, straight from the browser, so
 * the GitHub Action walkthrough can tick its own steps for a public repo.
 * Nothing goes through Arceo and no GitHub sign-in is involved, so GitHub only
 * answers for public repos (a private one reads as not found) and allows about
 * 60 requests an hour per network. Every check returns null when GitHub can't
 * say (rate limit, network); the page then lets the person confirm by hand.
 */

import { WORKFLOW_FILE, WORKFLOW_PATH, type Repo } from "@/lib/githubAction"

const API = "https://api.github.com"

async function get(path: string): Promise<Response | null> {
  try {
    return await fetch(`${API}${path}`, { headers: { Accept: "application/vnd.github+json" } })
  } catch {
    return null
  }
}

const repoPath = (r: Repo) => `/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`

export type RepoLookup =
  | { kind: "public"; defaultBranch: string }
  | { kind: "hidden" } // private, or doesn't exist: GitHub gives the same 404 for both
  | null

export async function lookUpRepo(r: Repo): Promise<RepoLookup> {
  const res = await get(repoPath(r))
  if (!res) return null
  if (res.status === 404) return { kind: "hidden" }
  if (!res.ok) return null
  const body = (await res.json()) as { default_branch?: string; private?: boolean }
  return body.private ? { kind: "hidden" } : { kind: "public", defaultBranch: body.default_branch || "main" }
}

/** Whether .github/workflows/arceo.yml is on the branch. */
export async function hasWorkflow(r: Repo, branch: string): Promise<boolean | null> {
  const path = WORKFLOW_PATH.split("/").map(encodeURIComponent).join("/")
  const res = await get(`${repoPath(r)}/contents/${path}?ref=${encodeURIComponent(branch)}`)
  if (!res) return null
  if (res.status === 404) return false
  return res.ok ? true : null
}

export interface Run {
  status: "queued" | "in_progress" | "completed" | string
  conclusion: "success" | "failure" | "cancelled" | "skipped" | "neutral" | string | null
  url: string
}

/** The workflow's newest run, "none" if it hasn't run yet, null if GitHub can't say. */
export async function latestRun(r: Repo): Promise<Run | "none" | null> {
  const res = await get(`${repoPath(r)}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=1`)
  if (!res) return null
  if (res.status === 404) return "none" // the file isn't there yet
  if (!res.ok) return null
  const body = (await res.json()) as { workflow_runs?: { status: string; conclusion: string | null; html_url: string }[] }
  const run = body.workflow_runs?.[0]
  return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url } : "none"
}
