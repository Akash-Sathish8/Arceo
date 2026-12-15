import { describe, expect, it, vi } from "vitest"

vi.mock("driver.js", () => ({ driver: vi.fn() }))
vi.mock("driver.js/dist/driver.css", () => ({}))
vi.mock("@/lib/api", () => ({ getUser: () => null }))

import librarySrc from "../../pages/PromptLibrary.tsx?raw"
import detailSrc from "../../pages/PromptDetail.tsx?raw"
import connectSrc from "../../pages/PromptsConnect.tsx?raw"
import teamSrc from "../../pages/PromptsTeam.tsx?raw"
import topBarSrc from "../layout/TopBar.tsx?raw"
import getStartedSrc from "./GetStarted.tsx?raw"
import { WALKTHROUGHS, markWalkSeen, planWalk, walkSeen, type WalkPage } from "./Walkthrough"

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe("on-screen walkthroughs", () => {
  it("each page's walkthrough shows once per person, separately per page", () => {
    const s = memory()
    expect(walkSeen("library", "u1", s)).toBe(false)
    markWalkSeen("library", "u1", s)
    expect(walkSeen("library", "u1", s)).toBe(true)
    expect(walkSeen("prompt", "u1", s)).toBe(false)
    expect(walkSeen("library", "u2", s)).toBe(false)
  })

  it("never runs by itself with no one signed in or no storage", () => {
    expect(walkSeen("library", undefined, memory())).toBe(true)
    expect(walkSeen("library", "u1", undefined)).toBe(true)
  })

  it("uses short, plain words: no em dashes, no step over 25 words", () => {
    for (const steps of Object.values(WALKTHROUGHS)) {
      expect(steps.length).toBeGreaterThan(0)
      expect(steps.length).toBeLessThanOrEqual(6)
      for (const s of steps) {
        expect(`${s.title} ${s.body}`).not.toMatch(/—/)
        expect(s.body.split(/\s+/).length).toBeLessThanOrEqual(25)
      }
    }
  })

  it("leaves out steps whose button isn't there (empty library, viewer)", () => {
    const present = new Set(["new-prompt", "get-started", "help"])
    const plan = planWalk("library", (t) => (present.has(t) ? ({} as Element) : null))
    expect(plan.map((p) => p.step.target ?? "welcome")).toEqual(["welcome", "new-prompt", "get-started", "help"])
  })

  it("centers the Show me how step when the top bar button isn't visible", () => {
    const plan = planWalk("library", () => null)
    expect(plan.map((p) => p.step.target ?? "welcome")).toEqual(["welcome", "help"])
    expect(plan[1].el).toBeNull()
  })

  it("every step points at a hook that exists on its page", () => {
    const pages: Record<WalkPage, string> = {
      library: librarySrc + getStartedSrc + topBarSrc,
      prompt: detailSrc,
      write: detailSrc,
      connect: connectSrc,
      team: teamSrc,
    }
    for (const [page, steps] of Object.entries(WALKTHROUGHS) as [WalkPage, typeof WALKTHROUGHS[WalkPage]][]) {
      for (const s of steps) {
        if (!s.target) continue
        expect(pages[page], `${page} → ${s.target}`).toMatch(new RegExp(`(data-tour|tour)=\\{?["'\`]${s.target}["'\`]|"${s.target}"`))
      }
    }
  })

  it("every Prompts page runs its walkthrough, and the top bar can replay it", () => {
    expect(librarySrc).toMatch(/useWalkthrough\("library"/)
    expect(detailSrc).toMatch(/useWalkthrough\(editing \? "write" : "prompt"/)
    expect(connectSrc).toMatch(/useWalkthrough\("connect"/)
    expect(teamSrc).toMatch(/useWalkthrough\("team"/)
    expect(topBarSrc).toMatch(/onClick=\{showMeHow\}/)
  })
})
