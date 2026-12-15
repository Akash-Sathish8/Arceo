/**
 * Starter packs: a new team's library is empty, so this offers the prompts Arceo
 * wrote for common work, by kind of work. Ticked ones are copied in as the
 * person's own drafts (nobody else sees them yet); "Share with my team" then
 * publishes them to the team in one go.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, X } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { toast } from "@/components/shared/Toast"
import { publishPrompt } from "@/lib/promptsApi"
import { addStarters, listStarters, type StarterGroup } from "@/lib/teamApi"
import { useIsMobile } from "@/lib/useIsMobile"

const MAX = 40

export default function StarterPicker({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const headId = useId()
  const mobile = useIsMobile()
  const [groups, setGroups] = useState<StarterGroup[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<string[] | null>(null)
  const [shared, setShared] = useState(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (!d.open) { try { d.showModal() } catch { d.setAttribute("open", "") } }
    const onCancel = (e: Event) => { e.preventDefault(); closeRef.current() }
    d.addEventListener("cancel", onCancel)
    return () => { d.removeEventListener("cancel", onCancel); if (d.open) d.close() }
  }, [])

  useEffect(() => {
    listStarters().then((g) => { setGroups(g); setKind(g[0]?.use_case ?? null) }).catch((e: Error) => setError(e.message))
  }, [])

  const group = useMemo(() => groups?.find((g) => g.use_case === kind) ?? null, [groups, kind])
  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else if (n.size < MAX) n.add(id)
    return n
  })
  const allInGroup = !!group && group.prompts.every((p) => picked.has(p.id))

  async function add() {
    setBusy(true)
    try {
      const ids = await addStarters([...picked])
      setAdded(ids)
      onAdded()
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add those.", "error")
    } finally { setBusy(false) }
  }

  async function share() {
    if (!added) return
    setBusy(true)
    let failed = 0
    for (const id of added) {
      try { await publishPrompt(id, "org") } catch { failed++ }
    }
    setBusy(false)
    setShared(true)
    onAdded()
    toast(failed ? `Shared ${added.length - failed}. ${failed} need a look before sharing: open them from the library.` : "Shared with your team")
  }

  let content: React.ReactNode
  if (error) content = <p style={P}>{error}</p>
  else if (!groups) content = <div className="skeleton" style={{ height: 240, borderRadius: 8 }} aria-busy="true" />
  else if (!groups.length) content = <p style={P}>There are no starter prompts right now. Write your first one instead.</p>
  else if (added) {
    content = (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ ...P, color: "var(--ink-900)" }}>
          <Check size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
          Added {added.length} {added.length === 1 ? "prompt" : "prompts"} to your library. {shared ? "Your team can use them now." : "Only you can see them for now."}
        </p>
        <p style={P}>Edit any of them to fit how your team works. Change a word, add a blank, or delete what you don't need.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!shared && <Button loading={busy} onClick={share}>Share with my team</Button>}
          <Button variant={shared ? "primary" : "ghost"} onClick={onClose}>{shared ? "Done" : "Not yet"}</Button>
        </div>
      </div>
    )
  } else {
    content = (
      <div style={{ display: "flex", flexDirection: mobile ? "column" : "row", gap: 16, minHeight: 0 }}>
        <div role="tablist" aria-label="Kinds of work" style={{
          display: "flex", flexDirection: mobile ? "row" : "column", gap: 4, flexShrink: 0, width: mobile ? "auto" : 190,
          overflowX: mobile ? "auto" : undefined, scrollbarWidth: "none",
        }}>
          {groups.map((g) => {
            const n = g.prompts.filter((p) => picked.has(p.id)).length
            return (
              <button key={g.use_case} role="tab" type="button" aria-selected={kind === g.use_case} onClick={() => setKind(g.use_case)}
                style={{
                  textAlign: "left", border: 0, borderRadius: 8, padding: "7px 10px", cursor: "pointer", whiteSpace: "nowrap",
                  fontSize: "var(--fs-small)", background: kind === g.use_case ? "var(--ink-900)" : "transparent",
                  color: kind === g.use_case ? "var(--paper)" : "var(--ink-700)",
                }}>
                {g.use_case}{n ? ` · ${n}` : ""}
              </button>
            )
          })}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {group && (
            <>
              <button type="button" onClick={() => setPicked((s) => {
                const n = new Set(s)
                for (const p of group.prompts) { if (allInGroup) n.delete(p.id); else if (n.size < MAX) n.add(p.id) }
                return n
              })} style={{ border: 0, background: "none", padding: 0, cursor: "pointer", fontSize: "var(--fs-small)", color: "var(--ink-900)", textDecoration: "underline", marginBottom: 8 }}>
                {allInGroup ? "Untick all" : `Tick all ${group.prompts.length}`}
              </button>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: mobile ? "45vh" : "min(560px, calc(90vh - 230px))", overflowY: "auto" }}>
                {group.prompts.map((p) => (
                  <label key={p.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 6px", borderRadius: 6, cursor: "pointer" }}>
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} style={{ marginTop: 3, accentColor: "var(--ink-900)", flexShrink: 0 }} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: "var(--fs-body)", color: "var(--ink-900)", fontWeight: 500 }}>{p.title}</span>
                      {p.description && <span style={{ display: "block", ...P, marginTop: 2 }}>{p.description}</span>}
                    </span>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  return createPortal(
    <dialog ref={ref} aria-labelledby={headId}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      style={{
        border: 0, margin: 0, inset: 0, width: "100%", height: "100%", maxWidth: "100%", maxHeight: "100%",
        boxSizing: "border-box", padding: mobile ? 0 : 16, background: "rgba(15,15,15,0.4)", color: "var(--ink-900)",
        display: "flex", alignItems: mobile ? "flex-end" : "center", justifyContent: "center", overflow: "auto",
      }}>
      <div style={{
        width: "100%", maxWidth: mobile ? "100%" : 760, maxHeight: mobile ? "92%" : "90vh", overflow: "auto", boxSizing: "border-box",
        background: "var(--card)", boxShadow: "var(--shadow-lg)", borderRadius: mobile ? "14px 14px 0 0" : 14,
        padding: mobile ? "18px 16px calc(18px + env(safe-area-inset-bottom))" : "20px 24px",
        display: "flex", flexDirection: "column", gap: 12,
      }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={headId} style={{ fontSize: "var(--fs-title)", fontWeight: 600, margin: 0 }}>{added ? "Added" : "Add a few prompts to start"}</h2>
            {!added && <p style={{ ...P, marginTop: 4 }}>Ready-made prompts for common work. Pick some, then make them your own.</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose}
            style={{ border: 0, background: "none", cursor: "pointer", color: "var(--ink-400)", padding: 2, lineHeight: 0 }}>
            <X size={18} />
          </button>
        </div>
        {content}
        {!added && groups && groups.length > 0 && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <span style={{ ...P, marginTop: 0, marginRight: "auto" }}>{picked.size ? `${picked.size} picked${picked.size >= MAX ? " (the most at once)" : ""}` : "Nothing picked yet"}</span>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button disabled={!picked.size} loading={busy} onClick={add}>
              {picked.size ? `Add ${picked.size} ${picked.size === 1 ? "prompt" : "prompts"}` : "Add"}
            </Button>
          </div>
        )}
      </div>
    </dialog>,
    document.body,
  )
}

const P: React.CSSProperties = { fontSize: "var(--fs-small)", color: "var(--ink-500)", lineHeight: 1.45, margin: 0 }
