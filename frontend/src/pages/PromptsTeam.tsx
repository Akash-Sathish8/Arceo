/**
 * /prompts/team (admins): who's on the team, the invite links that bring new
 * people in, reset links for anyone locked out, and whether prompts can be
 * shared outside the company. Production has no email service, so every link
 * is shown once here for the admin to paste into Slack or email.
 */

import { useCallback, useEffect, useState } from "react"
import { Copy, Link2, Users } from "lucide-react"
import { SimpleHeader } from "@/components/prompts/simple"
import { useWalkthrough } from "@/components/prompts/Walkthrough"
import ErrorState from "@/components/shared/ErrorState"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { CARD, EYEBROW, FIELD, PAGE_PAD, Pill } from "@/components/prompts/ui"
import { getUser } from "@/lib/api"
import {
  createLink, getCompany, joinUrl, renameCompany, listLinks, listMembers, makeResetLink, removeMember, restoreMember, revokeLink, setSharing,
  type LinkRole, type Member, type TeamLink,
} from "@/lib/teamApi"
import { useWorkspaceStore } from "@/store/workspace"

const ROLE_LABEL: Record<string, string> = { admin: "Admin", editor: "Editor", viewer: "Viewer" }
const STATE_LABEL: Record<TeamLink["state"], string> = { active: "Working", off: "Turned off", expired: "Expired", full: "Used up" }

function day(iso: string) {
  return new Date(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function copy(text: string, what = "Link copied") {
  navigator.clipboard.writeText(text).then(() => toast(what), () => toast("Couldn't copy. Copy it by hand.", "error"))
}

/** A link shown once, ready to copy. */
function FreshLink({ url, note }: { url: string; note: string }) {
  return (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: "var(--bg-page)", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, minWidth: 0 }}>
        <input readOnly aria-label="Link" value={url} onFocus={(e) => e.currentTarget.select()}
          style={{ ...FIELD, flex: 1, minWidth: 0, fontFamily: "var(--font-mono)", fontSize: "var(--fs-small)" }} />
        <Button icon={<Copy size={14} />} onClick={() => copy(url)}>Copy</Button>
      </div>
      <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", margin: 0, lineHeight: 1.45 }}>{note}</p>
    </div>
  )
}

export default function PromptsTeam() {
  const me = getUser()
  const community = useWorkspaceStore((s) => s.community)
  const loadWorkspace = useWorkspaceStore((s) => s.load)
  const setCommunity = useWorkspaceStore((s) => s.setCommunity)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [links, setLinks] = useState<TeamLink[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<LinkRole>("editor")
  const [fresh, setFresh] = useState<string | null>(null)
  const [reset, setReset] = useState<{ id: string; url: string; email: string } | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [company, setCompany] = useState<string | null>(null)
  const [savedName, setSavedName] = useState<string | null>(null)
  useEffect(() => { getCompany().then((c) => { setCompany(c.name); setSavedName(c.name) }).catch(() => {}) }, [])

  const refresh = useCallback(() => {
    Promise.all([listMembers(), listLinks()])
      .then(([m, l]) => { setMembers(m); setLinks(l); setError(null) })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => { refresh(); if (community === null) loadWorkspace() }, [refresh, community, loadWorkspace])
  useWalkthrough("team", { ready: me?.role === "admin" && members !== null })

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    try { await fn() } catch (e) { toast(e instanceof Error ? e.message : "Something went wrong.", "error") } finally { setBusy(null) }
  }

  const makeLink = () => run("link", async () => {
    const l = await createLink(role)
    setFresh(joinUrl(l.token!))
    copy(joinUrl(l.token!), "Invite link copied")
    refresh()
  })

  // The switch moves at once; it goes back if the save fails.
  const flip = (on: boolean) => run("share", async () => {
    setCommunity(on)
    const r = await setSharing(on).catch((e) => { setCommunity(!on); throw e })
    setCommunity(r.community)
    toast(on ? "Outside sharing on"
      : r.now_team_only ? `Outside sharing off. ${r.now_team_only} now team-only.` : "Outside sharing off")
  })

  if (me?.role !== "admin") {
    return (
      <div style={{ padding: PAGE_PAD }}>
        <SimpleHeader title="Your team" />
        <ErrorState message="Admins only. Ask one for an invite link." />
      </div>
    )
  }

  const live = (links ?? []).filter((l) => l.state === "active")
  const active = (members ?? []).filter((m) => m.active)

  return (
    <div style={{ padding: PAGE_PAD, maxWidth: 920 }}>
      <SimpleHeader title="Your team" line="Invite people. Share prompts." />
      {error && <ErrorState message={error} onRetry={refresh} />}

      <section style={{ ...CARD, padding: "18px 20px", marginBottom: 16 }} data-tour="invite">
        <h2 style={H2}><Link2 size={16} /> Invite people</h2>
        <p style={P}>
          One link, up to 25 people, 7 days.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
          <label htmlFor="tm-role" style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>Role</label>
          <select id="tm-role" value={role} onChange={(e) => setRole(e.target.value as LinkRole)} style={{ ...FIELD, width: "auto", minWidth: 220 }}>
            <option value="editor">Editor: use, write, share</option>
            <option value="viewer">Viewer: use only</option>
          </select>
          <Button size="lg" loading={busy === "link"} onClick={makeLink}>Get invite link</Button>
        </div>
        {fresh && <FreshLink url={fresh} note="Copied. Shown once." />}
        {live.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={EYEBROW}>Active links</div>
            {live.map((l) => (
              <div key={l.id} style={ROW}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {ROLE_LABEL[l.role]} link{l.created_by ? ` from ${l.created_by}` : ""}
                  <span style={{ color: "var(--ink-500)" }}> · {l.use_count} of {l.max_uses} used · until {day(l.expires_at)}</span>
                </span>
                <Button size="sm" variant="ghost" loading={busy === l.id} onClick={() => run(l.id, async () => { await revokeLink(l.id); toast("Link off"); refresh() })}>Turn off</Button>
              </div>
            ))}
          </div>
        )}
        {links && links.length > live.length && (
          <p style={{ ...P, marginTop: 10 }}>{links.length - live.length} inactive ({[...new Set(links.filter((l) => l.state !== "active").map((l) => STATE_LABEL[l.state].toLowerCase()))].join(", ")}).</p>
        )}
      </section>

      <section style={{ ...CARD, padding: "18px 20px", marginBottom: 16 }} data-tour="people">
        <h2 style={H2}><Users size={16} /> People {members && <span style={{ color: "var(--ink-400)", fontWeight: 400 }}>{active.length}</span>}</h2>
        <p style={P}>Locked out? Send a reset link.</p>
        {members === null && !error && <div className="skeleton" style={{ height: 80, borderRadius: 8, marginTop: 12 }} />}
        {(members ?? []).map((m) => (
          <div key={m.id}>
            <div style={{ ...ROW, opacity: m.active ? 1 : 0.6 }}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <span style={{ fontWeight: 500 }}>{m.name || m.email}</span>
                {m.name && <span style={{ color: "var(--ink-500)" }}> {m.email}</span>}
                {m.is_self && <span style={{ color: "var(--ink-500)" }}> (you)</span>}
              </span>
              <Pill>{m.active ? ROLE_LABEL[m.role] ?? m.role : "Removed"}</Pill>
              {!m.is_self && m.active && removing !== m.id && (
                <>
                  <Button size="sm" variant="ghost" loading={busy === `r${m.id}`} onClick={() => run(`r${m.id}`, async () => {
                    const r = await makeResetLink(m.id)
                    setReset({ id: m.id, url: joinUrl(r.token), email: r.email })
                    copy(joinUrl(r.token), "Reset link copied")
                  })}>Reset link</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(m.id)}>Remove</Button>
                </>
              )}
              {removing === m.id && (
                <>
                  <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>Remove {m.name || m.email}?</span>
                  <Button size="sm" variant="destructive" loading={busy === `x${m.id}`} onClick={() => run(`x${m.id}`, async () => {
                    await removeMember(m.id); setRemoving(null); toast("Removed"); refresh()
                  })}>Remove</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
                </>
              )}
              {!m.active && (
                <Button size="sm" variant="ghost" loading={busy === `u${m.id}`} onClick={() => run(`u${m.id}`, async () => { await restoreMember(m.id); toast("Added back"); refresh() })}>Add back</Button>
              )}
            </div>
            {reset?.id === m.id && <FreshLink url={reset.url} note={`Copied. Send to ${reset.email}. One use, 24 hours.`} />}
          </div>
        ))}
        {members && active.length === 1 && (
          <p style={{ ...P, marginTop: 10 }}>Just you so far.</p>
        )}
      </section>

      <details style={{ ...CARD, padding: "16px 20px" }}>
        <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 500, color: "var(--ink-700)" }}>Company settings</summary>
        <div style={{ marginTop: 14 }}>
      <div>
        <h2 style={H2}>Company name</h2>
        <p style={P}>Shown on invite links.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (company?.trim()) void run("name", async () => { const r = await renameCompany(company); setCompany(r.name); setSavedName(r.name); toast("Saved") }) }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <input aria-label="Company name" value={company ?? ""} maxLength={80} onChange={(e) => setCompany(e.target.value)}
            style={{ ...FIELD, flex: "1 1 220px", maxWidth: 360 }} />
          <Button type="submit" variant="secondary" loading={busy === "name"} disabled={!company?.trim() || company.trim() === savedName}>Save</Button>
        </form>
      </div>

      <div style={{ marginTop: 20 }}>
        <h2 style={H2}>Outside sharing</h2>
        <label style={{ display: "flex", gap: 12, alignItems: "flex-start", marginTop: 8, cursor: "pointer" }}>
          <input type="checkbox" role="switch" checked={!!community} disabled={community === null}
            onChange={(e) => flip(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2, accentColor: "var(--ink-900)", flexShrink: 0 }} />
          <span style={P}>
            <span style={{ color: "var(--ink-900)", fontWeight: 500 }}>Share with other companies, and see theirs.</span><br />
            Off: everything stays in your team.
          </span>
        </label>
      </div>
        </div>
      </details>
    </div>
  )
}

const H2: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, fontSize: 18, fontWeight: 600, margin: 0, color: "var(--ink-900)" }
const P: React.CSSProperties = { fontSize: 15, color: "var(--ink-500)", lineHeight: 1.5, margin: "6px 0 0" }
const ROW: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid var(--line)", fontSize: "var(--fs-body)",
}
