import { describe, expect, it } from "vitest"
import {
  createAccount, signupProblem, type PostJson,
  MSG_BAD_EMAIL, MSG_CREATED_NOT_SIGNED_IN, MSG_EMPTY, MSG_SHORT_PASSWORD, MSG_TAKEN,
} from "./signup"

// A stand-in server: each path answers from a queue (a value, or an Error to throw),
// and every call is recorded so the tests can see exactly what was sent.
function fakeServer(answers: Record<string, Array<unknown>>) {
  const calls: Array<{ path: string; body: Record<string, unknown> }> = []
  const post: PostJson = async <T,>(path: string, body: object) => {
    calls.push({ path, body: body as Record<string, unknown> })
    const next = answers[path]?.shift()
    if (next instanceof Error) throw next
    return next as T
  }
  return { post, calls }
}

const SIGNED_IN = { token: "t", user: { id: "u", email: "sam@acme.com" } }
const REJECTED = new Error("Your session expired. Please log in again.") // what apiFetch throws on a 401

describe("signupProblem", () => {
  it("uses the server's rules", () => {
    expect(signupProblem("", "")).toBe(MSG_EMPTY)
    expect(signupProblem("   ", "longenough")).toBe(MSG_EMPTY)
    expect(signupProblem("sam@acme.com", "")).toBe(MSG_EMPTY)
    expect(signupProblem("sam", "longenough")).toBe(MSG_BAD_EMAIL)
    expect(signupProblem("sam@acme", "longenough")).toBe(MSG_BAD_EMAIL)
    expect(signupProblem("sam@acme.com", "short")).toBe(MSG_SHORT_PASSWORD)
    expect(signupProblem(" sam@acme.com ", "12345678")).toBeNull()
  })
})

describe("createAccount", () => {
  it("never falls back to the demo account: empty boxes send nothing", async () => {
    const { post, calls } = fakeServer({})
    await expect(createAccount("", "", post)).rejects.toThrow(MSG_EMPTY)
    expect(calls).toEqual([])
  })

  it("stops a short password before sending it", async () => {
    const { post, calls } = fakeServer({})
    await expect(createAccount("sam@acme.com", "short", post)).rejects.toThrow(MSG_SHORT_PASSWORD)
    expect(calls).toEqual([])
  })

  it("signs up, then signs in with the same values", async () => {
    const { post, calls } = fakeServer({ "/api/auth/signup": [{}], "/api/auth/login": [SIGNED_IN] })
    await expect(createAccount(" sam@acme.com ", " pass word ", post)).resolves.toEqual(SIGNED_IN)
    expect(calls).toEqual([
      { path: "/api/auth/signup", body: { email: "sam@acme.com", password: " pass word ", name: "sam" } },
      { path: "/api/auth/login", body: { email: "sam@acme.com", password: " pass word ", strict: true } },
    ])
  })

  it("shows a sign-up error as the server wrote it, without trying to sign in", async () => {
    const { post, calls } = fakeServer({ "/api/auth/signup": [new Error("Use a different email address")] })
    await expect(createAccount("sam@acme.com", "longenough", post)).rejects.toThrow("Use a different email address")
    expect(calls.map((c) => c.path)).toEqual(["/api/auth/signup"])
  })

  it("signs the owner in when the email is already registered", async () => {
    const { post } = fakeServer({
      "/api/auth/signup": [new Error("Email already registered")],
      "/api/auth/login": [SIGNED_IN],
    })
    await expect(createAccount("sam@acme.com", "longenough", post)).resolves.toEqual(SIGNED_IN)
  })

  it("says the email is taken when it's registered and the password doesn't match", async () => {
    const { post } = fakeServer({
      "/api/auth/signup": [new Error("Email already registered")],
      "/api/auth/login": [REJECTED],
    })
    await expect(createAccount("sam@acme.com", "longenough", post)).rejects.toThrow(MSG_TAKEN)
  })

  it("says the account exists if sign-in fails right after creating it", async () => {
    const { post } = fakeServer({ "/api/auth/signup": [{}], "/api/auth/login": [REJECTED] })
    await expect(createAccount("sam@acme.com", "longenough", post)).rejects.toThrow(MSG_CREATED_NOT_SIGNED_IN)
  })

  it("passes any other sign-in error through, like a rate limit", async () => {
    const { post } = fakeServer({ "/api/auth/signup": [{}], "/api/auth/login": [new Error("Too many attempts. Try again in a minute.")] })
    await expect(createAccount("sam@acme.com", "longenough", post)).rejects.toThrow("Too many attempts")
  })
})
