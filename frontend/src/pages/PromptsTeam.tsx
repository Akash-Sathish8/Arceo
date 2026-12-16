/**
 * /prompts/team (admins): who's on the team, the invite links that bring new
 * people in, reset links for anyone locked out, groups (GroupsSection), and whether prompts can be
 * shared outside the company. Production has no email service, so every link
 * is shown once here for the admin to paste into Slack or email.
 */

import { useCallback, useEffect, useState } from "react"
import { Copy, Link2, Users } from "lucide-react"
import GroupsSection from "@/components/prompts/GroupsSection"
import { SimpleHeader } from "@/components/prompts/simple"
import { useWalkthrough } from "@/components/prompts/Walkthrough"
import ErrorState from "@/components/shared/ErrorState"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { CARD, EYEBROW, FIELD, PAGE_PAD, Pill } from "@/components/prompts/ui"
import { getUser } from "@/lib/api"
import {
  createLink, deleteCompany, downloadExport, emailInvites, emailOn, getCompany, joinUrl, renameCompany, listLinks, listMembers, makeResetLink, removeMember, restoreMember, revokeLink, setRole, setSharing,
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
  const [role, setLinkRole] = useState<LinkRole>("editor")
  const [size, setSize] = useState<25 | 100 | 250>(25)
  const [days, setDays] = useState<7 | 30>(7)
  const [domain, setDomain] = useState("")
  const [mailOn, setMailOn] = useState(false)
  const [emails, setEmails] = useState("")
  const [mailNote, setMailNote] = useState<string | null>(null)
  const [confirmName, setConfirmName] = useState("")
  useEffect(() => { void emailOn().then(setMailOn) }, [])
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
    const l = await createLink(role, { maxUses: size, days, emailDomain: domain })
    setFresh(joinUrl(l.token!))
    copy(joinUrl(l.token!), "Invite link copied")
    refresh()
  })

  // Paste a list (commas, spaces or new lines); one link for the batch, sized to it.
  const sendEmails = () => run("mail", async () => {
    const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)
    if (!list.length) return
    const r = await emailInvites(list, role, { days, emailDomain: domain })
    const bits = [`Sent ${r.sent}.`]
    if (r.skipped.length) bits.push(`${r.skipped.length} already here.`)
    if (r.invalid.length) bits.push(`Check: ${r.invalid.slice(0, 3).join(", ")}${r.invalid.length > 3 ? "…" : ""}`)
    if (r.failed.length) bits.push(`Didn't send: ${r.failed.slice(0, 3).join(", ")}${r.failed.length > 3 ? "…" : ""}`)
    setMailNote(bits.join(" "))
    toast(r.sent ? `Invites sent: ${r.sent}` : "Nothing sent", r.sent ? undefined : "error")
    if (r.sent) setEmails("")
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
          One link for your whole team.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
          <label htmlFor="tm-role" style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>Role</label>
          <select id="tm-role" value={role} onChange={(e) => setLinkRole(e.target.value as LinkRole)} style={{ ...FIELD, width: "auto", minWidth: 220 }}>
            <option value="editor">Editor: use, write, share</option>
            <option value="viewer">Viewer: use only</option>
          </select>
          <Button size="lg" loading={busy === "link"} onClick={makeLink}>Get invite link</Button>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>Link options</summary>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
            <label style={OPT}>People
              <select aria-label="How many people" value={size} onChange={(e) => setSize(Number(e.target.value) as 25 | 100 | 250)} style={{ ...FIELD, width: "auto" }}>
                <option value={25}>Up to 25</option><option value={100}>Up to 100</option><option value={250}>Up to 250</option>
              </select>
            </label>
            <label style={OPT}>Lasts
              <select aria-label="How long it works" value={days} onChange={(e) => setDays(Number(e.target.value) as 7 | 30)} style={{ ...FIELD, width: "auto" }}>
                <option value={7}>7 days</option><option value={30}>30 days</option>
              </select>
            </label>
            <label style={OPT}>Only emails at
              <input aria-label="Only emails at this domain" placeholder="acme.com (optional)" value={domain}
                onChange={(e) => setDomain(e.target.value)} style={{ ...FIELD, width: 190 }} />
            </label>
          </div>
        </details>
        {mailOn && (
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: "pointer", fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>Email invites</summary>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10, maxWidth: 560 }}>
              <textarea aria-label="Emails to invite" placeholder="Paste emails" rows={4} value={emails}
                onChange={(e) => setEmails(e.target.value)} style={{ ...FIELD, height: "auto", padding: "10px 12px", resize: "vertical" }} />
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Button variant="secondary" loading={busy === "mail"} disabled={!emails.trim()} onClick={sendEmails}>Send invites</Button>
                <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)" }}>Uses the role and options above.</span>
              </div>
              {mailNote && <p role="status" style={{ ...P, margin: 0 }}>{mailNote}</p>}
            </div>
          </details>
        )}
        {fresh && <FreshLink url={fresh} note="Copied. Shown once." />}
        {live.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={EYEBROW}>Active links</div>
            {live.map((l) => (
              <div key={l.id} style={ROW}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {ROLE_LABEL[l.role]} link{l.created_by ? ` from ${l.created_by}` : ""}
                  <span style={{ color: "var(--ink-500)" }}> · {l.use_count} of {l.max_uses} used · until {day(l.expires_at)}{l.email_domain ? ` · @${l.email_domain} only` : ""}</span>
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
              {m.active && !m.is_self ? (
                <select aria-label={`Role for ${m.name || m.email}`} value={m.role} disabled={busy === `role${m.id}`}
                  onChange={(e) => {
                    const next = e.target.value as Member["role"]
                    void run(`role${m.id}`, async () => { await setRole(m.id, next); toast(`Now ${ROLE_LABEL[next].toLowerCase()}`); refresh() })
                  }}
                  style={{ ...FIELD, width: "auto", height: 30, padding: "0 8px", fontSize: "var(--fs-small)" }}>
                  <option value="admin">Admin</option><option value="editor">Editor</option><option value="viewer">Viewer</option>
                </select>
              ) : (
                <Pill>{m.active ? ROLE_LABEL[m.role] ?? m.role : "Removed"}</Pill>
              )}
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

      <GroupsSection members={members} />

      <details style={{ ...CARD, padding: "16px 20px" }}>
        <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 500, color: "var(--ink-700)" }}>Company settings</summary>
        <div style={{ marginTop: 14 }}>
      <div>
        <h2 style={H2}>Company name</h2>
        <p style={P}>Shown on invite links.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (company?.trim()) void run("name", async () => { const r = await renameCompany(company); setCompany(r.name); setSavedName(r.name); useWorkspaceStore.getState().setCompany(r.name); toast("Saved") }) }}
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

      <div style={{ marginTop: 20 }}>
        <h2 style={H2}>Your data</h2>
        <p style={P}>Download everything.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <Button variant="secondary" loading={busy === "json"} onClick={() => run("json", () => downloadExport("json"))}>Export all (JSON)</Button>
          <Button variant="ghost" loading={busy === "csv"} onClick={() => run("csv", () => downloadExport("csv"))}>Prompts (CSV)</Button>
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <h2 style={H2}>Delete company</h2>
        <p style={P}>Removes everyone and everything. Can't be undone.</p>
        <form onSubmit={(e) => { e.preventDefault(); void run("delete", () => deleteCompany(confirmName)) }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <input aria-label="Type the company name to confirm" placeholder={`Type ${savedName ?? "the company name"}`} value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)} style={{ ...FIELD, flex: "1 1 220px", maxWidth: 360 }} />
          <Button type="submit" variant="destructive" loading={busy === "delete"}
            disabled={!savedName || confirmName.trim().toLowerCase() !== savedName.trim().toLowerCase()}>Delete company</Button>
        </form>
      </div>
        </div>
      </details>
    </div>
  )
}

const OPT: React.CSSProperties = { display: "inline-flex", gap: 6, alignItems: "center", fontSize: "var(--fs-small)", color: "var(--ink-700)" }
const H2: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, fontSize: 18, fontWeight: 600, margin: 0, color: "var(--ink-900)" }
const P: React.CSSProperties = { fontSize: 15, color: "var(--ink-500)", lineHeight: 1.5, margin: "6px 0 0" }
const ROW: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid var(--line)", fontSize: "var(--fs-body)",
}
