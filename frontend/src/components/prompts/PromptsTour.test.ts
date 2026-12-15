import { describe, expect, it, vi } from "vitest"

vi.mock("driver.js", () => ({ driver: vi.fn() }))
vi.mock("driver.js/dist/driver.css", () => ({}))

import librarySrc from "../../pages/PromptLibrary.tsx?raw"
import sidebarSrc from "../layout/Sidebar.tsx?raw"
import getStartedSrc from "./GetStarted.tsx?raw"
import { TOUR_STEPS, markTourSeen, planTour, tourSeen, type TourTarget } from "./PromptsTour"

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe("first-time Prompts tour", () => {
  it("shows once per person, and separately for each person in the same browser", () => {
    const s = memory()
    expect(tourSeen("u1", s)).toBe(false)
    markTourSeen("u1", s)
    expect(tourSeen("u1", s)).toBe(true)
    expect(tourSeen("u2", s)).toBe(false)
  })

  it("never shows when there is no one signed in or no storage", () => {
    expect(tourSeen(undefined, memory())).toBe(true)
    expect(tourSeen("u1", undefined)).toBe(true)
  })

  it("is six short steps, with no em dashes or app names that may not be there", () => {
    expect(TOUR_STEPS).toHaveLength(6)
    for (const s of TOUR_STEPS) {
      expect(s.body).not.toMatch(/—/)
      expect(s.body.split(/\s+/).length).toBeLessThanOrEqual(24)
      expect(s.body).not.toMatch(/Cursor|Lovable|Claude Code/)
    }
  })

  it("keeps every step when everything is on screen", () => {
    const plan = planTour(() => ({}) as Element)
    expect(plan.map((p) => p.spec.target ?? "welcome")).toEqual(["welcome", "search", "send", "new-prompt", "get-started", "connect"])
  })

  it("an empty library skips search and Send, keeps New prompt", () => {
    const present = new Set<TourTarget>(["search", "new-prompt", "connect"])
    const plan = planTour((t) => (present.has(t) ? ({} as Element) : null))
    expect(plan.map((p) => p.spec.target ?? "welcome")).toEqual(["welcome", "new-prompt", "connect"])
  })

  it("a new company's admin is shown the Get started list before connecting", () => {
    const present = new Set<TourTarget>(["new-prompt", "get-started", "connect"])
    const plan = planTour((t) => (present.has(t) ? ({} as Element) : null))
    expect(plan.map((p) => p.spec.target ?? "welcome")).toEqual(["welcome", "new-prompt", "get-started", "connect"])
  })

  it("leaves out New prompt for a viewer, and centers the sidebar step on phones", () => {
    const present = new Set<TourTarget>(["search", "send"])
    const plan = planTour((t) => (present.has(t) ? ({} as Element) : null))
    expect(plan.map((p) => p.spec.target ?? "welcome")).toEqual(["welcome", "search", "send", "connect"])
    expect(plan[plan.length - 1].el).toBeNull()   // shown centered
  })

  it("every step's hook is really in the page code", () => {
    const pages = librarySrc + sidebarSrc + getStartedSrc
    for (const s of TOUR_STEPS) if (s.target) expect(pages).toMatch(new RegExp(`(data-tour=\\{?"${s.target}"|\\? "${s.target}" :)`))
  })
})
