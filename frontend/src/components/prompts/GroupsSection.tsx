/**
 * The Team page's Groups section (admins). Make a group, pick who's in it,
 * rename it, delete it. A prompt shared with a group shows only to its
 * members, its author and admins (backend store.prompt_rule).
 *
 * Deleting a group with prompts shared to it warns with the count first: those
 * prompts go back to being their authors' drafts (backend delete_group).
 */

import { useEffect, useState } from "react"
import { Layers } from "lucide-react"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { CARD, FIELD } from "@/components/prompts/ui"
import {
  createGroup, deleteGroup, listGroups, peopleLine, renameGroup, setGroupMembers, type Group,
} from "@/lib/groupsApi"
import type { Member } from "@/lib/teamApi"

const H2: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, fontSize: 18, fontWeight: 600, margin: 0, color: "var(--ink-900)" }
const P: React.CSSProperties = { fontSize: 15, color: "var(--ink-500)", lineHeight: 1.5, margin: "6px 0 0" }
const SMALL: React.CSSProperties = { fontSize: "var(--fs-small)", color: "var(--ink-500)" }
const ROW: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 0", borderTop: "1px solid var(--line)" }

const prompts = (n: number) => `${n} ${n === 1 ? "prompt" : "prompts"}`

/** One group: its name and counts, and the three things an admin does to it. */
function GroupRow({ group, members, onChanged }: { group: Group; members: Member[]; onChanged: (g: Group | null) => void }) {
  const [mode, setMode] = useState<"view" | "people" | "rename" | "delete">("view")
  const [picked, setPicked] = useState<Set<string>>(new Set(group.members.map((m) => m.id)))
  const [name, setName] = useState(group.name)
  const [busy, setBusy] = useState(false)

  // Start each edit from what's saved.
  useEffect(() => {
    if (mode === "people") setPicked(new Set(group.members.map((m) => m.id)))
    if (mode === "rename") setName(group.name)
  }, [mode, group])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } catch (e) { toast((e as Error).message, "error") } finally { setBusy(false) }
  }

  const count = group.members.length
  return (
    <div style={ROW}>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontWeight: 600, color: "var(--ink-900)", overflowWrap: "anywhere" }}>{group.name}</div>
        <div style={SMALL}>
          {count} {count === 1 ? "person" : "people"} · {prompts(group.prompt_count)}
          {count > 0 && <> · {peopleLine(group.members)}</>}
        </div>
      </div>

      {mode === "view" && (
        <div style={{ display: "flex", gap: 4 }}>
          <Button size="sm" variant="ghost" onClick={() => setMode("people")}>People</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("rename")}>Rename</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("delete")}>Delete</Button>
        </div>
      )}

      {mode === "rename" && (
        <form style={{ display: "flex", gap: 6, flexBasis: "100%" }}
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            void run(async () => { const g = await renameGroup(group.id, name); onChanged(g); setMode("view"); toast("Renamed") })
          }}>
          <input aria-label="Group name" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)}
            style={{ ...FIELD, height: 34, maxWidth: 280 }} />
          <Button size="sm" type="submit" loading={busy}>Save</Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setMode("view")}>Cancel</Button>
        </form>
      )}

      {mode === "delete" && (
        <div style={{ flexBasis: "100%", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)" }}>
            Delete {group.name}?
            {group.prompt_count > 0
              ? ` Its ${prompts(group.prompt_count)} go back to drafts: only their authors will see them until they're shared again.`
              : " No prompts are shared with it."}
          </span>
          <Button size="sm" variant="destructive" loading={busy}
            onClick={() => void run(async () => {
              const r = await deleteGroup(group.id)
              onChanged(null)
              toast(r.prompts_unshared ? `Deleted. ${prompts(r.prompts_unshared)} back to drafts.` : "Deleted")
            })}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("view")}>Cancel</Button>
        </div>
      )}

      {mode === "people" && (
        <div style={{ flexBasis: "100%" }}>
          <fieldset style={{ border: 0, padding: 0, margin: "4px 0 0", display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 220px), 1fr))" }}>
            <legend style={{ ...SMALL, marginBottom: 6 }}>Who's in {group.name}</legend>
            {members.map((m) => (
              <label key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 15, color: "var(--ink-800)", cursor: "pointer", minWidth: 0 }}>
                <input type="checkbox" checked={picked.has(m.id)}
                  onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n })} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {m.name || m.email}{m.is_self && <span style={{ color: "var(--ink-500)" }}> (you)</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
            <Button size="sm" loading={busy}
              onClick={() => void run(async () => {
                const g = await setGroupMembers(group.id, [...picked]); onChanged(g); setMode("view"); toast("Saved")
              })}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("view")}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function GroupsSection({ members }: { members: Member[] | null }) {
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => { listGroups().then((r) => setGroups(r.groups)).catch(() => setGroups([])) }, [])
  const active = (members ?? []).filter((m) => m.active)

  function changed(id: string, g: Group | null) {
    setGroups((gs) => (gs ?? []).flatMap((x) => (x.id !== id ? [x] : g ? [g] : []))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })))
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      const g = await createGroup(name)
      setGroups((gs) => [...(gs ?? []), g].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })))
      setName("")
      toast(`Made ${g.name}. Pick who's in it.`)
    } catch (err) {
      toast((err as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={{ ...CARD, padding: "18px 20px", marginBottom: 16 }} data-tour="groups">
      <h2 style={H2}>
        <Layers size={16} /> Groups {groups && groups.length > 0 && <span style={{ color: "var(--ink-400)", fontWeight: 400 }}>{groups.length}</span>}
      </h2>
      <p style={P}>Share a prompt with just one group. Admins see them all.</p>

      <form onSubmit={add} style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0 4px" }}>
        <input aria-label="New group name" placeholder="Sales, Support, Legal..." value={name} maxLength={60}
          onChange={(e) => setName(e.target.value)} style={{ ...FIELD, height: 36, flex: "1 1 220px", maxWidth: 320 }} />
        <Button type="submit" loading={busy} disabled={!name.trim()}>Make group</Button>
      </form>

      {groups === null && <div className="skeleton" style={{ height: 56, borderRadius: 8, marginTop: 12 }} />}
      {groups?.map((g) => <GroupRow key={g.id} group={g} members={active} onChanged={(next) => changed(g.id, next)} />)}
      {groups?.length === 0 && (
        <p style={{ ...P, marginTop: 10 }}>
          No groups yet. Make one for a team, like Sales, and the prompts shared with it stay with them.
        </p>
      )}
    </section>
  )
}
