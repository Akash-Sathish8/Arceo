/**
 * The one sign-in / create-account page (/login). With ?for=prompts (the
 * website's /prompts page, Prompts links) it is worded for the prompt library,
 * opens on sign-up and new accounts land in /prompts. Without it (the website's
 * "Sign in") it opens on sign-in and new accounts land on Home. With
 * ?for=github-action (the website's "Install it" for the free GitHub Action)
 * it opens on sign-up, worded for that, and everyone lands on /github-action.
 * Sign-in is always strict: a wrong password never makes a throwaway company.
 */

import { takeAfterLogin } from "@/lib/afterLogin"
import { emailOn, forgotPassword } from "@/lib/teamApi"
import { siteUrl } from "@/lib/shareUrl"
import { useEffect, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { AlertCircle } from "lucide-react"
import LogoMark, { ArceoWordmark } from "@/components/shared/LogoMark"
import { Button } from "@/components/ui/Button"
import { FIELD, Label } from "@/components/prompts/ui"
import { apiFetch, setToken, setUser } from "@/lib/api"
import type { User } from "@/lib/types"
import { useWorkspaceStore } from "@/store/workspace"

interface AuthResponse { token: string; user: User & { workspace?: "agents" | "prompts" } }

export default function PromptsAuth() {
  const navigate = useNavigate()
  const prime = useWorkspaceStore((s) => s.prime)
  const load = useWorkspaceStore((s) => s.load)
  // ?mode=signin: sent here from the AI-app "Allow" page or a join link, where
  // making a new account would put the person in a new, empty company.
  const [params] = useSearchParams()
  const start = params.get("mode")
  const forPrompts = params.get("for") === "prompts"
  const forGitHubAction = params.get("for") === "github-action"
  const [mode, setMode] = useState<"signup" | "signin" | "forgot">(
    start === "signin" || start === "forgot" || start === "signup" ? start : forPrompts || forGitHubAction ? "signup" : "signin")
  const [mailOn, setMailOn] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  useEffect(() => { void emailOn().then(setMailOn) }, [])
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (mode === "forgot") {
      if (!email.trim()) { setError("Enter your email."); return }
      setBusy(true)
      try { await forgotPassword(email.trim()); setSentTo(email.trim()) }
      catch (err) { setError(err instanceof Error && err.message ? err.message : "Something went wrong.") }
      finally { setBusy(false) }
      return
    }
    if (!email.trim() || !password) { setError("Enter your email and a password."); return }
    if (mode === "signup" && password.length < 8) { setError("Password: 8+ characters."); return }
    setBusy(true)
    try {
      if (mode === "signup") {
        const r = await apiFetch<AuthResponse>("/api/auth/signup", {
          method: "POST", skipLogoutOn401: true,
          body: JSON.stringify({ email: email.trim(), password, name: email.split("@")[0], workspace: forPrompts ? "prompts" : "agents" }),
        })
        setToken(r.token); setUser(r.user); prime(forPrompts ? "prompts" : "agents")
        // Prompts people start in the library, where the first-time tour shows them around.
        navigate(takeAfterLogin() ?? (forPrompts ? "/prompts" : forGitHubAction ? "/github-action" : "/"))
      } else {
        const r = await apiFetch<AuthResponse>("/api/auth/login", {
          method: "POST", skipLogoutOn401: true, body: JSON.stringify({ email: email.trim(), password, strict: true }),
        })
        setToken(r.token); setUser(r.user)
        const ws = await load()
        navigate(takeAfterLogin() ?? (forGitHubAction ? "/github-action" : ws === "prompts" ? "/prompts" : "/"))
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : ""
      setError(mode === "signin" && /expired|log in again/i.test(msg) ? "That email and password don't match."
        : /already registered/i.test(msg) ? "Account exists. Sign in." : msg || "Something went wrong.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-page)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "var(--font-sans)" }}>
      <div style={{ width: "100%", maxWidth: 420, background: "var(--card)", borderRadius: 16, boxShadow: "var(--shadow-card-new)", padding: "36px clamp(20px, 6vw, 40px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 24 }}>
          <LogoMark size={28} /><ArceoWordmark height={12} />
          {(forPrompts || forGitHubAction) && (
            <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-400)", marginLeft: 4 }}>{forPrompts ? "Prompts" : "GitHub Action"}</span>
          )}
        </div>
        <h1 style={{ fontSize: "var(--fs-page)", fontWeight: 600, color: "var(--ink-900)", lineHeight: 1.25 }}>
          {mode === "signup"
            ? (forPrompts ? "Your team's AI prompts" : forGitHubAction ? "Install the free GitHub Action" : "Create your account")
            : mode === "forgot" ? "Reset your password" : "Welcome back"}
        </h1>
        <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", marginTop: 8, lineHeight: 1.5 }}>
          {mode === "signup"
            ? (forPrompts ? "Save once. Send anywhere." : forGitHubAction ? "Create an account and we'll walk you through it." : "Start your company's workspace.")
            : mode === "forgot" ? "We'll email you a link."
            : forPrompts ? "Sign in to your prompts." : forGitHubAction ? "Sign in to set up the GitHub Action." : "Sign in to Arceo."}
        </p>
        {mode !== "forgot" && (
          <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", marginTop: 8, lineHeight: 1.5 }}>
            {mode === "signup"
              ? "Joining a team? Use your invite link."
              : "No account? Ask your admin for an invite."}
          </p>
        )}
        {error && (
          <div role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 16, padding: "10px 12px", borderRadius: "var(--radius-md)", background: "var(--critical-bg)", color: "var(--critical)", fontSize: "var(--fs-small)" }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} /> {error}
          </div>
        )}
        {mode === "forgot" && sentTo ? (
          <p role="status" style={{ fontSize: "var(--fs-body)", color: "var(--ink-700)", marginTop: 20, lineHeight: 1.5 }}>
            If {sentTo} has an account, a link is on its way. It works for an hour.
          </p>
        ) : mode === "forgot" ? (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 20 }}>
            <div>
              <Label htmlFor="pa-email">Work email</Label>
              <input id="pa-email" type="email" inputMode="email" autoComplete="username"
                style={{ ...FIELD, height: 42 }} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button type="submit" loading={busy} size="lg">Email me a link</Button>
          </form>
        ) : (
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 20 }}>
          <div>
            {/* Sign-in takes whatever the account was created with (an email, or a
                plain username for invited accounts); sign-up needs a real email. */}
            <Label htmlFor="pa-email">{mode === "signup" ? "Work email" : "Email or username"}</Label>
            <input id="pa-email" type={mode === "signup" ? "email" : "text"} inputMode="email" autoComplete="username"
              style={{ ...FIELD, height: 42 }} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="pa-pw">Password</Label>
            <input id="pa-pw" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} style={{ ...FIELD, height: 42 }} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button type="submit" loading={busy} size="lg">{mode === "signup" ? "Create account" : "Sign in"}</Button>
          {mode === "signin" && mailOn && (
            <button type="button" onClick={() => { setMode("forgot"); setError(null); setSentTo(null) }} style={LINK_BTN}>
              Forgot password?
            </button>
          )}
        </form>
        )}
        <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", marginTop: 18, textAlign: "center" }}>
          {mode === "signup" ? "Already have an account? " : mode === "forgot" ? "Remembered it? " : "New here? "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null) }}
            style={{ ...LINK_BTN, color: "var(--ink-900)", fontWeight: 600, textDecoration: "underline" }}>
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
        <p style={{ fontSize: 12, color: "var(--ink-400)", marginTop: 14, textAlign: "center" }}>
          <a href={siteUrl("/trust")} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>Trust</a>
          {" · "}
          <a href={siteUrl("/subprocessors")} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>Subprocessors</a>
        </p>
      </div>
    </div>
  )
}

const LINK_BTN: React.CSSProperties = {
  border: 0, background: "none", padding: 0, color: "var(--ink-500)", cursor: "pointer", fontSize: "var(--fs-small)", alignSelf: "center",
}
