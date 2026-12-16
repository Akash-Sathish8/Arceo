import { describe, expect, it } from "vitest"
// Source text, the way Walkthrough.test.ts reads pages: no Node types needed.
import site from "../../../website/lib/githubAction.ts?raw"
import app from "./githubAction.ts?raw"
import {
  ACTION_REF, ACTION_REPO, WORKFLOW_PATH, WORKFLOW_YAML, compareUrl, newWorkflowUrl, parseRepo,
} from "./githubAction"

describe("parseRepo", () => {
  it("takes owner/repo and every kind of GitHub link to it", () => {
    for (const input of [
      "acme/agents",
      "  acme/agents  ",
      "https://github.com/acme/agents",
      "https://github.com/acme/agents/",
      "github.com/acme/agents",
      "https://www.github.com/acme/agents/tree/main/src",
      "https://github.com/acme/agents/pull/12",
      "https://github.com/acme/agents.git",
      "git@github.com:acme/agents.git",
      "https://github.com/acme/agents?tab=readme",
    ]) {
      expect(parseRepo(input), input).toEqual({ owner: "acme", name: "agents" })
    }
    expect(parseRepo("my-org/my.repo_name-2")).toEqual({ owner: "my-org", name: "my.repo_name-2" })
  })

  it("refuses what isn't a repo", () => {
    for (const input of [
      "", "acme", "https://github.com/acme", "acme/", "/agents",
      "-acme/agents", "acme-/agents", "ac--me/agents", "acme/..", "acme/.",
      "acme/a b", "ac me/agents", "a".repeat(40) + "/agents",
    ]) {
      expect(parseRepo(input), input).toBeNull()
    }
  })
})

describe("GitHub links", () => {
  const repo = { owner: "acme", name: "agents" }

  it("opens GitHub's new-file page with the workflow already in it", () => {
    const url = new URL(newWorkflowUrl(repo, "main"))
    expect(url.origin + url.pathname).toBe("https://github.com/acme/agents/new/main")
    expect(url.searchParams.get("filename")).toBe(WORKFLOW_PATH)
    expect(url.searchParams.get("value")).toBe(WORKFLOW_YAML)
  })

  it("keeps a branch with a slash as a path, and escapes the rest", () => {
    expect(new URL(newWorkflowUrl(repo, "release/2.0")).pathname).toBe("/acme/agents/new/release/2.0")
    expect(new URL(newWorkflowUrl(repo, "a b#c")).pathname).toBe("/acme/agents/new/a%20b%23c")
  })

  it("links the compare page", () => {
    expect(compareUrl(repo)).toBe("https://github.com/acme/agents/compare")
  })

  it("asks for id-token: write, which is what makes the scan free", () => {
    expect(WORKFLOW_YAML).toContain("id-token: write")
    expect(WORKFLOW_YAML).toContain(`uses: ${ACTION_REPO}@${ACTION_REF}`)
  })
})

describe("the website and the app show the same workflow", () => {
  // Compared as source text: the repo, the ref and the template literal itself.
  const grab = (src: string, re: RegExp) => src.match(re)?.[1]

  it("same action repo and ref", () => {
    const repoRe = /ACTION_REPO = "([^"]+)"/
    const refRe = /ACTION_REF = "([^"]+)"/
    expect(grab(app, repoRe)).toBeTruthy()
    expect(grab(app, repoRe)).toBe(grab(site, repoRe))
    expect(grab(app, refRe)).toBe(grab(site, refRe))
  })

  it("same workflow file, character for character", () => {
    const yamlRe = /WORKFLOW_YAML = `([\s\S]*?)`/
    expect(grab(app, yamlRe)).toBeTruthy()
    expect(grab(app, yamlRe)).toBe(grab(site, yamlRe))
  })
})
