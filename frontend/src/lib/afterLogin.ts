/**
 * Where to go after signing in, when sign-in interrupted something: the "Allow
 * this AI app" page (/connect/allow?request=...), a Prompts page someone was
 * sent a link to, or the GitHub Action walkthrough (the website's "Install it"). Kept in sessionStorage for this tab, and only ever an in-app
 * path of those exact shapes, so it can't bounce someone to another site.
 */

const KEY = "arceo.afterLogin"
const ALLOWED = new RegExp(
  "^(?:/connect/allow\\?request=[A-Za-z0-9_-]{8,64}" +
  "|/join/[A-Za-z0-9_-]{16,64}" +
  "|/github-action" +
  "|/(?:prompts|prompt-workflows|prompt-compare)(?:/[A-Za-z0-9_-]{1,64})?(?:\\?[A-Za-z0-9=&_-]{0,80})?)$")

export function rememberAfterLogin(path: string): void {
  if (!ALLOWED.test(path)) return
  try { sessionStorage.setItem(KEY, path) } catch { /* ignore */ }
}

/** The remembered path (once), or null. */
export function takeAfterLogin(): string | null {
  try {
    const v = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return v && ALLOWED.test(v) ? v : null
  } catch {
    return null
  }
}
