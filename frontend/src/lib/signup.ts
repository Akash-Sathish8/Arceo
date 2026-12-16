/* Creating an account from the agents onboarding (Login.tsx: "Get started" and
   "Skip for now").

   Sign up, then sign in with exactly the same email and password. Only "Email
   already registered" moves on to signing in; every other sign-up error is
   shown as the server wrote it. This used to swallow every sign-up error and
   fall back to the shared demo account when the boxes were empty, so a short
   password, a taken email or an empty form all ended in "Invalid email or
   password". Someone creating an account here never lands in the demo account.

   The email is trimmed (autofill adds spaces). The password is sent as typed,
   because the sign-in card sends it as typed: trimming it here would create an
   account its owner can't sign back in to. */

// The server's own rules and wording (backend/main.py, signup).
const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const PASSWORD_MIN = 8

export const MSG_EMPTY = "Enter your email and a password."
export const MSG_BAD_EMAIL = "Enter a valid email address"
export const MSG_SHORT_PASSWORD = `Password must be at least ${PASSWORD_MIN} characters`
export const MSG_TAKEN = "That email already has an account. Go back and sign in."
export const MSG_CREATED_NOT_SIGNED_IN = "Your account was created, but signing in failed. Go back and sign in."

/** POST a JSON body and return the parsed reply; throws an Error carrying the server's message. */
export type PostJson = <T>(path: string, body: object) => Promise<T>

/** What's wrong with these values before anything is sent, or null if nothing. */
export function signupProblem(email: string, password: string): string | null {
  if (!email.trim() || !password) return MSG_EMPTY
  if (!EMAIL_SHAPE.test(email.trim())) return MSG_BAD_EMAIL
  if (password.length < PASSWORD_MIN) return MSG_SHORT_PASSWORD
  return null
}

// apiFetch turns every 401 into "Your session expired. Please log in again."
const isRejectedLogin = (err: unknown) => err instanceof Error && /log in again|expired/i.test(err.message)
const isAlreadyRegistered = (err: unknown) => err instanceof Error && /already registered/i.test(err.message)

/** Create the account (or find it already there) and sign in. Resolves to the sign-in reply. */
export async function createAccount<T>(email: string, password: string, post: PostJson): Promise<T> {
  const problem = signupProblem(email, password)
  if (problem) throw new Error(problem)

  const cleanEmail = email.trim()
  // strict: a failed sign-in is an error, never a fresh demo company (open demo login).
  const signIn = () => post<T>("/api/auth/login", { email: cleanEmail, password, strict: true })

  try {
    await post("/api/auth/signup", { email: cleanEmail, password, name: cleanEmail.split("@")[0] })
  } catch (err) {
    if (!isAlreadyRegistered(err)) throw err
    // The account exists: if this is its owner, the password gets them in.
    try {
      return await signIn()
    } catch (loginErr) {
      throw isRejectedLogin(loginErr) ? new Error(MSG_TAKEN) : loginErr
    }
  }

  try {
    return await signIn()
  } catch (loginErr) {
    throw isRejectedLogin(loginErr) ? new Error(MSG_CREATED_NOT_SIGNED_IN) : loginErr
  }
}
