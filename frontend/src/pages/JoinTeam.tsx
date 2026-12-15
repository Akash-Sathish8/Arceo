/**
 * /join/:token, the page behind a team's invite link or a password reset link
 * (backend/prompts/team_router.py). No email service: the admin copies the link
 * from the Team page into Slack or email.
 *
 *   join, signed out   → name, email, own password → into the team's library
 *   join, signed in    → "Move my account into <company>" when they're alone in
 *                        their old company; otherwise join with another email
 *   reset              → choose a new password (signs out everywhere else)
 */

import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { AlertCircle } from "lucide-react"
import LogoMark, { ArceoWordmark } from "@/components/shared/LogoMark"
import { Button } from "@/components/ui/Button"
import { FIELD, Label } from "@/components/prompts/ui"
import { isLoggedIn, setToken, setUser } from "@/lib/api"
import { rememberAfterLogin } from "@/lib/afterLogin"
import { openLink, redeemLink, type LinkInfo, type Session } from "@/lib/teamApi"
import { useWorkspaceStore } from "@/store/workspace"

const ROLE_WORDS: Record<string, string> = {
  editor: "You'll be able to use, write and share prompts.",
  viewer: "You'll be able to find and use the team's prompts.",
}

function signOutHere() {
  setToken(null)
  try { localStorage.removeItem("arceo_user") } catch { /* ignore */ }
}

export default function JoinTeam() {
  const { token = "" } = useParams()
  const navigate = useNavigate()
  const prime = useWorkspaceStore((s) => s.prime)
  const [info, setInfo] = useState<LinkInfo | null>(null)
  const [dead, setDead] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    openLink(token)
      .then((r) => { if (live) { setInfo(r); setDead(null) } })
      .catch((e: Error) => { if (live) setDead(e.message) })
    return () => { live = false }
  }, [token, reload])

  function enter(r: Session) {
    setToken(r.token)
    setUser(r.user)
    prime(r.user.workspace ?? "prompts")
    navigate("/prompts", { replace: true })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (info?.kind === "join" && !email.trim()) { setError("Enter your work email."); return }
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return }
    setBusy(true)
    try {
      enter(await redeemLink(token, info?.kind === "reset" ? { password } : { email: email.trim(), name: name.trim(), password }))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.")
    } finally {
      setBusy(false)
    }
  }

  async function move() {
    setError(null)
    setBusy(true)
    try { enter(await redeemLink(token, { move: true })) } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.")
    } finally { setBusy(false) }
  }

  function signInFirst() {
    rememberAfterLogin(`/join/${token}`)
    navigate("/login?for=prompts&mode=signin")
  }

  const signedIn = isLoggedIn() && !!info?.signed_in_as
  let title = "", lede = "", body: React.ReactNode = null

  if (dead) {
    title = "This link doesn't work"
    lede = dead
    body = (
      <p style={NOTE}>
        Invite links last 7 days and reset links last a day. Already on the team? <Link to="/login?for=prompts&mode=signin">Sign in</Link>.
      </p>
    )
  } else if (!info) {
    body = <div className="skeleton" style={{ height: 180, borderRadius: 10, marginTop: 20 }} aria-busy="true" />
  } else if (info.kind === "reset") {
    title = "Choose a new password"
    lede = `For ${info.email ?? "your account"} on ${info.company}. You'll be signed out everywhere else.`
    body = (
      <form onSubmit={submit} style={FORM}>
        <div>
          <Label htmlFor="jt-pw">New password</Label>
          <input id="jt-pw" type="password" autoComplete="new-password" style={{ ...FIELD, height: 42 }} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" loading={busy} size="lg">Save and sign in</Button>
      </form>
    )
  } else if (signedIn && info.already_member) {
    title = `You're already on ${info.company}`
    lede = `Signed in as ${info.signed_in_as}.`
    body = <div style={{ marginTop: 20 }}><Button size="lg" onClick={() => navigate("/prompts")}>Open the library</Button></div>
  } else if (signedIn) {
    title = `Join ${info.company} on Arceo Prompts`
    lede = `${info.invited_by ? `${info.invited_by} invited you.` : "You've been invited."} You're signed in as ${info.signed_in_as}.`
    body = info.can_move ? (
      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <p style={NOTE}>
          Move this account into {info.company}. Your prompts and workflows come with you and stay yours.
          AI apps you connected will ask you to sign in again.
        </p>
        <Button size="lg" loading={busy} onClick={move}>Move my account into {info.company}</Button>
        <Button variant="ghost" onClick={() => { signOutHere(); setReload((n) => n + 1) }}>Join with a different email</Button>
      </div>
    ) : (
      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <p style={NOTE}>
          This account belongs to a company with other people in it, so it can't move. Join with a different email instead.
        </p>
        <Button size="lg" onClick={() => { signOutHere(); setReload((n) => n + 1) }}>Join with a different email</Button>
      </div>
    )
  } else {
    title = `Join ${info.company} on Arceo Prompts`
    lede = `${info.invited_by ? `${info.invited_by} invited you. ` : ""}${ROLE_WORDS[info.role ?? ""] ?? ""}`
    body = (
      <>
        <form onSubmit={submit} style={FORM}>
          <div>
            <Label htmlFor="jt-name">Your name</Label>
            <input id="jt-name" autoComplete="name" style={{ ...FIELD, height: 42 }} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="jt-email">Work email</Label>
            <input id="jt-email" type="email" inputMode="email" autoComplete="username" style={{ ...FIELD, height: 42 }} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="jt-pw">Choose a password</Label>
            <input id="jt-pw" type="password" autoComplete="new-password" style={{ ...FIELD, height: 42 }} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button type="submit" loading={busy} size="lg">Join {info.company}</Button>
        </form>
        <p style={{ ...NOTE, marginTop: 18, textAlign: "center" }}>
          Already have an Arceo account?{" "}
          <button type="button" onClick={signInFirst} style={LINKISH}>Sign in to move it here</button>
        </p>
      </>
    )
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-page)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "var(--font-sans)" }}>
      <div style={{ width: "100%", maxWidth: 440, background: "var(--card)", borderRadius: 16, boxShadow: "var(--shadow-card-new)", padding: "36px clamp(20px, 6vw, 40px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 24 }}>
          <LogoMark size={28} /><ArceoWordmark height={12} />
          <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-400)", marginLeft: 4 }}>Prompts</span>
        </div>
        {title && <h1 style={{ fontSize: "var(--fs-page)", fontWeight: 600, color: "var(--ink-900)", lineHeight: 1.25, overflowWrap: "anywhere" }}>{title}</h1>}
        {lede && <p style={{ ...NOTE, marginTop: 8 }}>{lede}</p>}
        {error && (
          <div role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 16, padding: "10px 12px", borderRadius: "var(--radius-md)", background: "var(--critical-bg)", color: "var(--critical)", fontSize: "var(--fs-small)" }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {error}
              {/already has an Arceo account/.test(error) && <> <button type="button" onClick={signInFirst} style={{ ...LINKISH, color: "inherit" }}>Sign in</button></>}
            </span>
          </div>
        )}
        {body}
      </div>
    </div>
  )
}

const NOTE: React.CSSProperties = { fontSize: "var(--fs-small)", color: "var(--ink-500)", lineHeight: 1.5, margin: 0 }
const FORM: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 14, marginTop: 20 }
const LINKISH: React.CSSProperties = {
  border: 0, background: "none", padding: 0, color: "var(--ink-900)", fontWeight: 600, textDecoration: "underline", cursor: "pointer", fontSize: "inherit",
}
