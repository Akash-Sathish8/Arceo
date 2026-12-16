import { beforeEach, describe, expect, it } from "vitest"
import { rememberAfterLogin, takeAfterLogin } from "./afterLogin"

// vitest runs in node: a tiny stand-in for the browser's sessionStorage.
const store = new Map<string, string>()
globalThis.sessionStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size },
} as Storage

describe("afterLogin", () => {
  beforeEach(() => sessionStorage.clear())

  it("brings you back to a team invite link after signing in, and only that shape", () => {
    rememberAfterLogin("/join/abcDEF123_-xyz7890abcDEF123_-xy")
    expect(takeAfterLogin()).toBe("/join/abcDEF123_-xyz7890abcDEF123_-xy")
    rememberAfterLogin("/join/short")
    expect(takeAfterLogin()).toBeNull()
    rememberAfterLogin("//evil.example/join/abcDEF123_-xyz7890")
    expect(takeAfterLogin()).toBeNull()
  })

  it("brings you back to the Allow page once", () => {
    rememberAfterLogin("/connect/allow?request=Abc_def-1234567890xyz")
    expect(takeAfterLogin()).toBe("/connect/allow?request=Abc_def-1234567890xyz")
    expect(takeAfterLogin()).toBeNull()
  })

  it("never remembers anywhere else", () => {
    for (const p of ["https://evil.example.com", "//evil.example.com", "/connect/allow?request=x&next=//evil",
                     "/settings", "/connect/allow?request=short"]) {
      rememberAfterLogin(p)
      expect(takeAfterLogin()).toBeNull()
    }
    sessionStorage.setItem("arceo.afterLogin", "//evil.example.com")
    expect(takeAfterLogin()).toBeNull()
  })
})

describe("afterLogin for the GitHub Action walkthrough", () => {
  beforeEach(() => sessionStorage.clear())
  it("comes back to the walkthrough after signing up or in", () => {
    rememberAfterLogin("/github-action")
    expect(takeAfterLogin()).toBe("/github-action")
  })
  it("refuses look-alikes", () => {
    for (const p of ["/github-actionx", "/github-action/../settings", "/github-action?next=//evil.example", "//github-action"]) {
      rememberAfterLogin(p)
      expect(takeAfterLogin()).toBeNull()
    }
  })
})

describe("afterLogin for Prompts links", () => {
  beforeEach(() => sessionStorage.clear())
  it("comes back to a prompt, a workflow or the library", () => {
    for (const p of ["/prompts", "/prompts/pr_abc123", "/prompts/pr_abc123?edit=1", "/prompt-workflows/wf_1", "/prompts/connect"]) {
      rememberAfterLogin(p)
      expect(takeAfterLogin()).toBe(p)
    }
  })
  it("refuses look-alikes", () => {
    for (const p of ["/prompts//evil.example.com", "/prompts/a/b", "/promptsx", "/prompts?next=https://evil", "/prompts/../settings"]) {
      rememberAfterLogin(p)
      expect(takeAfterLogin()).toBeNull()
    }
  })
})
