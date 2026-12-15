/**
 * "Get your team started": the admin's three first jobs on a new, empty
 * company, each ticked from real state (not from clicks): prompts in the
 * library, someone else on the team (or a link out), an AI app connected.
 * Hides itself when all three are done, or when dismissed (per person).
 */

import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Check, X } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { CARD } from "@/components/prompts/ui"
import { listConnections } from "@/lib/agentApi"
import { getUser } from "@/lib/api"
import { listPrompts } from "@/lib/promptsApi"
import { listLinks, listMembers } from "@/lib/teamApi"
import { stepsLeft, type Progress } from "@/lib/teamProgress"

const key = (uid?: string) => `arceo.getStarted.hidden.${uid ?? "anon"}`

export default function GetStarted({ libraryCount, onStarters, reload }: { libraryCount: number; onStarters: () => void; reload: number }) {
  const navigate = useNavigate()
  const user = getUser()
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key(user?.id)) === "1" } catch { return false } })
  const [p, setP] = useState<Progress | null>(null)

  useEffect(() => {
    if (hidden || user?.role !== "admin") return
    let live = true
    Promise.all([
      listPrompts("mine").then((r) => r.prompts.length).catch(() => 0),
      listMembers().then((m) => m.filter((x) => x.active).length).catch(() => 1),
      listLinks().then((l) => l.length).catch(() => 0),
      listConnections(true).then((c) => c.filter((x) => !x.revoked_at).length).catch(() => 0),
    ]).then(([mine, people, links, conns]) => {
      if (live) setP({ prompts: mine + libraryCount > 0, team: people > 1 || links > 0, connected: conns > 0 })
    })
    return () => { live = false }
  }, [hidden, user?.role, libraryCount, reload])

  if (hidden || user?.role !== "admin" || !p || stepsLeft(p) === 0) return null
  const hide = () => { try { localStorage.setItem(key(user?.id), "1") } catch { /* ignore */ } setHidden(true) }

  const steps = [
    {
      done: p.prompts, title: "Add your team's prompts",
      body: "Write the prompts your team keeps retyping, or start from a few ready-made ones.",
      actions: <><Button size="sm" onClick={onStarters}>Add a starter pack</Button><Button size="sm" variant="ghost" onClick={() => navigate("/prompts/new")}>Write one</Button></>,
    },
    {
      done: p.team, title: "Invite your team",
      body: "Make an invite link and paste it into Slack or email. People pick their own password.",
      actions: <Button size="sm" onClick={() => navigate("/prompts/team")}>Make an invite link</Button>,
    },
    {
      done: p.connected, title: "Connect your AI app",
      body: "On Claude Team or ChatGPT Business, add Arceo once for the whole company. Then everyone finds the team's prompts right in the chat.",
      actions: <Button size="sm" onClick={() => navigate("/prompts/connect")}>Connect</Button>,
    },
  ]

  return (
    <section id="get-started" data-tour="get-started" aria-labelledby="gs-title" style={{ ...CARD, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <h2 id="gs-title" style={{ fontSize: "var(--fs-title)", fontWeight: 600, margin: 0, flex: 1 }}>Get your team started</h2>
        <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)" }}>{3 - stepsLeft(p)} of 3 done</span>
        <button type="button" aria-label="Hide" onClick={hide} style={{ border: 0, background: "none", cursor: "pointer", color: "var(--ink-400)", padding: 2, lineHeight: 0 }}>
          <X size={16} />
        </button>
      </div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {steps.map((s, i) => (
          <li key={s.title} style={{ display: "flex", gap: 12, padding: "10px 0", borderTop: i ? "1px solid var(--line)" : undefined, alignItems: "flex-start", flexWrap: "wrap" }}>
            <span aria-hidden style={{
              width: 22, height: 22, borderRadius: 11, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
              fontSize: 12, fontWeight: 600, background: s.done ? "var(--ink-900)" : "var(--bg-page)", color: s.done ? "var(--paper)" : "var(--ink-500)",
            }}>
              {s.done ? <Check size={13} /> : i + 1}
            </span>
            <span style={{ flex: "1 1 240px", minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 500, color: s.done ? "var(--ink-500)" : "var(--ink-900)", textDecoration: s.done ? "line-through" : undefined }}>
                {s.title}<span className="sr-only">{s.done ? " (done)" : ""}</span>
              </span>
              {!s.done && <span style={{ display: "block", fontSize: "var(--fs-small)", color: "var(--ink-500)", marginTop: 2, lineHeight: 1.45 }}>{s.body}</span>}
            </span>
            {!s.done && <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{s.actions}</span>}
          </li>
        ))}
      </ol>
    </section>
  )
}
