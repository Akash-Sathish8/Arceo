import { describe, expect, it } from "vitest"
import { stepsLeft } from "./teamProgress"

describe("Get your team started", () => {
  it("counts what's left", () => {
    expect(stepsLeft({ prompts: false, team: false, connected: false })).toBe(3)
    expect(stepsLeft({ prompts: true, team: true, connected: false })).toBe(1)
    expect(stepsLeft({ prompts: true, team: true, connected: true })).toBe(0)
  })
})
