/**
 * Where to go after signing in, when sign-in interrupted something: today only
 * the "Allow this AI app" page (/connect/allow?request=...). Kept in
 * sessionStorage for this tab, and only ever an in-app path of that one shape,
 * so it can't be used to bounce someone to another site.
 */

const KEY = "arceo.afterLogin"
const ALLOWED = /^\/connect\/allow\?request=[A-Za-z0-9_-]{8,64}$/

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
