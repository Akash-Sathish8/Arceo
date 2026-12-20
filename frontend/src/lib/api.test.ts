import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

// vitest runs in node: api.ts reads localStorage when it loads, so stand in for
// it (and for window.location and fetch) before importing the module.
const store = new Map<string, string>()
const location = { href: "/connect/allow?request=Abc_def-1234567890xyz" }
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
})
vi.stubGlobal("window", { location })
const fetchMock = vi.fn()
vi.stubGlobal("fetch", fetchMock)

let api: typeof import("./api")
beforeAll(async () => { api = await import("./api") })

const signedIn = () => {
  api.setToken("old-token")
  store.set("arceo_user", JSON.stringify({ email: "a@b.co" }))
  store.set("arceo.workspace", "prompts")
  location.href = "/connect/allow?request=Abc_def-1234567890xyz"
}

afterEach(() => { store.clear(); fetchMock.mockReset() })

describe("a 401 (dead session)", () => {
  it("throws SessionExpiredError with the same message as before", async () => {
    signedIn()
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }))
    const err: Error = await api.apiFetch<never>("/api/x", { skipLogoutOn401: true }).catch((e: Error) => e)
    expect(err).toBeInstanceOf(api.SessionExpiredError)
    expect(err).toBeInstanceOf(Error)
    expect(err.message).toBe("Your session expired. Please log in again.")
  })

  it("with skipLogoutOn401, stays on the page and leaves the session to the caller", async () => {
    signedIn()
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }))
    await api.apiFetch("/api/x", { skipLogoutOn401: true }).catch(() => {})
    expect(location.href).toBe("/connect/allow?request=Abc_def-1234567890xyz")
    expect(api.isLoggedIn()).toBe(true)
  })

  it("without it, signs out and goes to sign-in as before", async () => {
    signedIn()
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }))
    await expect(api.apiFetch("/api/x")).rejects.toBeInstanceOf(api.SessionExpiredError)
    expect(location.href).toBe("/login?for=prompts")
    expect(api.isLoggedIn()).toBe(false)
    expect(store.has("arceo_user")).toBe(false)
  })
})

describe("clearSession", () => {
  it("forgets the session without leaving the page", () => {
    signedIn()
    store.set("arceo_demo_session", "1")
    api.clearSession()
    expect(api.isLoggedIn()).toBe(false)
    expect(store.has("arceo_token")).toBe(false)
    expect(store.has("arceo_user")).toBe(false)
    expect(store.has("arceo_demo_session")).toBe(false)
    expect(location.href).toBe("/connect/allow?request=Abc_def-1234567890xyz")
  })
})
