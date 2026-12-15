/**
 * "Allow this AI app": the one page of Sign in with Arceo a person sees
 * (backend prompts/oauth.py). An AI app such as Claude sends the browser here
 * as /connect/allow?request=<id>. Not signed in: sign in first, then come back.
 * Signed in: the app's name and the website it returns to, then Allow or Cancel.
 * Either answer sends the browser back to the app.
 */

import { useEffect, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { AlertCircle, Check, ScrollText } from "lucide-react"
import LogoMark, { ArceoWordmark } from "@/components/shared/LogoMark"
import { Button } from "@/components/ui/Button"
import { getUser, isLoggedIn } from "@/lib/api"
import { decideSignIn, getSignInRequest, type SignInRequest } from "@/lib/agentApi"
import { rememberAfterLogin } from "@/lib/afterLogin"

export default function ConnectAllow() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const id = params.get("request") ?? ""
  const [req, setReq] = useState<SignInRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<"allow" | "cancel" | null>(null)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (!isLoggedIn()) {
      rememberAfterLogin(`/connect/allow?request=${id}`)
      navigate("/login?for=prompts&mode=signin", { replace: true })
      return
    }
    if (!id) { setError("This link is missing a part. Start again from your AI app."); return }
    getSignInRequest(id).then(setReq).catch((e: Error) => setError(e.message))
  }, [id, navigate])

  async function answer(allow: boolean) {
    setBusy(allow ? "allow" : "cancel")
    try {
      const { redirect } = await decideSignIn(id, allow)
      setLeaving(true)
      window.location.assign(redirect)
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  const email = (getUser() as { email?: string } | null)?.email ?? ""

  return (
    <div style={{
      minHeight: "100vh", display: "grid", placeItems: "center", padding: "32px 16px",
      background: "var(--bg-page)", fontFamily: "var(--font-sans)", color: "var(--ink-900)",
    }}>
      <main style={{
        width: "100%", maxWidth: 420, background: "var(--card)", border: "1px solid var(--line)",
        borderRadius: 14, boxShadow: "var(--shadow-card-new)", padding: "28px 26px",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 22 }}>
          <LogoMark size={26} />
          <ArceoWordmark height={12} />
        </div>

        {error ? (
          <div role="alert" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <AlertCircle size={18} style={{ color: "var(--color-red-600)", flexShrink: 0, marginTop: 2 }} aria-hidden />
            <div>
              <h1 style={{ fontSize: 18, fontWeight: 600, margin: "0 0 6px" }}>This link doesn't work any more</h1>
              <p style={{ fontSize: 14, color: "var(--ink-500)", margin: 0, lineHeight: 1.5 }}>{error}</p>
            </div>
          </div>
        ) : !req ? (
          <div className="skeleton" style={{ height: 160 }} aria-busy="true" />
        ) : leaving ? (
          <p role="status" style={{ fontSize: 15, margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
            <Check size={17} aria-hidden /> Done. Taking you back to {req.app}…
          </p>
        ) : (
          <>
            <h1 style={{ fontSize: 20, fontWeight: 600, margin: "0 0 8px", lineHeight: 1.3 }}>
              {req.app} wants to use your Arceo prompts
            </h1>
            <p style={{ fontSize: 14, color: "var(--ink-500)", margin: "0 0 18px", lineHeight: 1.5 }}>
              Signed in as {email || "you"}.
            </p>

            <ul style={{ listStyle: "none", margin: "0 0 18px", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                "Find and use prompts from your team and the public library",
                "Save new prompts as drafts only you can see",
                "Get the prompts you send it from Arceo",
              ].map((t) => (
                <li key={t} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.45 }}>
                  <ScrollText size={16} style={{ color: "var(--ink-500)", flexShrink: 0, marginTop: 2 }} aria-hidden />
                  {t}
                </li>
              ))}
            </ul>

            <p style={{
              fontSize: 13, color: "var(--ink-600)", background: "var(--paper-2, #F4F4F5)", border: "1px solid var(--line)",
              borderRadius: 8, padding: "9px 11px", margin: "0 0 20px", lineHeight: 1.5,
            }}>
              After you allow it, you go back to <b style={{ overflowWrap: "anywhere" }}>{req.returns_to}</b>.
              Only allow apps you're adding yourself, right now.
            </p>

            <div style={{ display: "flex", gap: 10 }}>
              <Button onClick={() => void answer(true)} loading={busy === "allow"} disabled={busy !== null}
                style={{ flex: 1 }}>Allow</Button>
              <Button variant="secondary" onClick={() => void answer(false)} loading={busy === "cancel"}
                disabled={busy !== null} style={{ flex: 1 }}>Cancel</Button>
            </div>
            <p style={{ fontSize: 12, color: "var(--ink-400)", margin: "14px 0 0", lineHeight: 1.5 }}>
              You can disconnect it any time on the Connect an AI app page.
            </p>
          </>
        )}
      </main>
    </div>
  )
}
