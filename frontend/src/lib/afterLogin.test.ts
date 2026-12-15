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
