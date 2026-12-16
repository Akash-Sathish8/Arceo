/**
 * One prompt, made obvious (2026-12-14: "a 5 year old should be able to use it").
 *
 * Using it: two big numbered steps, "1 Give it your context" and "2 Send it to
 * your AI", with the whole message one click away. Plain warnings show only
 * when something applies. Change / Share / Delete are small buttons below;
 * the cost is folded under "Cost".
 *
 * Writing it (new prompt, or Change it): "1 Give it a name", "2 Tell the AI
 * what to do" (with Add a blank and the "already in the library?" check),
 * "3 Save it". Description, kind of work, blanks, usage and live cost are
 * folded under "More options". Each view has its own walkthrough.
 */

import { useCommunity } from "@/store/workspace"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { ArrowLeft, Copy, GitFork, Globe, Layers, Pencil, Plus, Send, Trash2, Users, X } from "lucide-react"
import ErrorState from "@/components/shared/ErrorState"
import EmptyState from "@/components/shared/EmptyState"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { CostPanel } from "@/components/prompts/ScorePanels"
import Warnings from "@/components/prompts/Warnings"
import SendDialog, { BlankFields } from "@/components/prompts/SendDialog"
import SendButton, { forgetPrompt } from "@/components/prompts/SendButton"
import { OUTLINE, SimpleHeader, StepCard } from "@/components/prompts/simple"
import { useWalkthrough } from "@/components/prompts/Walkthrough"
import DuplicateCheck, { useDuplicateSaveGuard } from "@/components/prompts/DuplicateCheck"
import PromptText from "@/components/prompts/PromptText"
import { CARD, EYEBROW, FIELD, Label, PAGE_PAD, SegControl, TD, TH } from "@/components/prompts/ui"
import {
  OUTPUT_PRESETS, blankName, createPrompt, deletePrompt, dismissReason, forkPrompt, getPrompt, modelName, publishPrompt,
  scorePrompt, tokensToWords, unpublishPrompt, updatePrompt, wordsToTokens,
  type CostSummary, type DangerSummary, type FixResult, type Prompt, type PromptDraft, type VariableSpec,
} from "@/lib/promptsApi"
import { shareUrl } from "@/lib/shareUrl"
import { useGroups, type Group } from "@/lib/groupsApi"
import { getUser } from "@/lib/api"
import { CATEGORIES, blankPlaceholder, fillPrompt, variablesIn } from "@/lib/promptFormat"
import { needsDuplicateCheckOnSave, sendableDraft, toDraft, withServerDismissed } from "@/lib/promptDraft"
import type { MatchDraft } from "@/lib/similarApi"

const BIG_FIELD: React.CSSProperties = { ...FIELD, height: 48, fontSize: 16, padding: "0 14px" }

const FALLBACK_MODELS = ["claude-haiku-4-5", "claude-sonnet-4-6", "gpt-5", "gpt-5-mini", "gpt-4o-mini", "gemini-2-5-flash"]

const EMPTY: PromptDraft = {
  title: "", description: "", use_case: "", body: "", variables: {}, tools: [],
  expected_output_tokens: 330, runs_per_day: 20, model: null, dismissed: [],
}

// First run (#17): a realistic, deliberately risky prompt, so the first screen
// shows the product working. The banner points at Fix it for me.
const EXAMPLE: PromptDraft = {
  ...EMPTY,
  title: "Support email to reply",
  use_case: "Customer support",
  body: "Read the customer's email below and send a reply. If they ask for their money back, issue a refund.\n{{email}}",
  variables: { email: { sample: "Hi, I was charged twice this month. Please refund the extra charge. Thanks, Sam" } },
  expected_output_tokens: 330,
  runs_per_day: 40,
}

function VariablesTable({ names, vars, untrusted, onChange }: {
  names: string[]
  vars: Record<string, VariableSpec>
  untrusted: string[]
  onChange: (name: string, spec: VariableSpec) => void
}) {
  if (names.length === 0) {
    return <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", lineHeight: 1.5, margin: 0 }}>
      No blanks yet. Press <b>Add a blank</b> to make one.
    </p>
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 480, tableLayout: "fixed" }}>
        <colgroup><col style={{ width: 96 }} /><col /><col style={{ width: 90 }} /><col style={{ width: 196 }} /></colgroup>
        <thead>
          <tr>
            <th style={TH}>Blank</th>
            <th style={TH}>Example</th>
            <th style={TH}>Usual words</th>
            <th style={TH}>Written by</th>
          </tr>
        </thead>
        <tbody>
          {names.map((n) => {
            const spec = vars[n] ?? {}
            const isUntrusted = spec.untrusted ?? untrusted.includes(n)
            return (
              <tr key={n}>
                <td style={{ ...TD, fontWeight: 600, overflowWrap: "anywhere" }}>{blankName(n)}</td>
                <td style={TD}>
                  <textarea aria-label={`Example for ${n}`} rows={2} value={spec.sample ?? ""}
                    onChange={(e) => onChange(n, { ...spec, sample: e.target.value || undefined })}
                    style={{ ...FIELD, resize: "vertical" }} />
                </td>
                <td style={TD}>
                  <input aria-label={`Typical length of ${n} in words`} type="number" min={0}
                    value={spec.expected_tokens != null ? tokensToWords(spec.expected_tokens) : ""}
                    onChange={(e) => onChange(n, { ...spec, expected_tokens: e.target.value ? wordsToTokens(Number(e.target.value)) : undefined })}
                    style={FIELD} />
                </td>
                <td style={TD}>
                  <select aria-label={`Where ${n} comes from`}
                    value={spec.untrusted == null ? "auto" : spec.untrusted ? "untrusted" : "trusted"}
                    onChange={(e) => onChange(n, { ...spec, untrusted: e.target.value === "auto" ? undefined : e.target.value === "untrusted" })}
                    style={FIELD}>
                    <option value="auto">Guess: {isUntrusted ? "someone else" : "you"}</option>
                    <option value="untrusted">Someone else</option>
                    <option value="trusted">Me</option>
                  </select>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OutputLength({ tokens, onChange }: { tokens: number | null; onChange: (t: number | null) => void }) {
  const preset = OUTPUT_PRESETS.find((p) => p.tokens === tokens)
  const [custom, setCustom] = useState(!preset && tokens != null)
  const value = custom ? "custom" : preset?.key ?? "custom"
  return (
    <div>
      <Label>Answer length</Label>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <SegControl
          options={[...OUTPUT_PRESETS.map((p) => ({ value: p.key, label: p.label })), { value: "custom", label: "Words" }] as const}
          value={value as "short" | "medium" | "long" | "custom"}
          onChange={(v) => {
            if (v === "custom") { setCustom(true); return }
            setCustom(false)
            onChange(OUTPUT_PRESETS.find((p) => p.key === v)!.tokens)
          }}
        />
        {value === "custom" ? (
          <input aria-label="Answer length in words" type="number" min={1} style={{ ...FIELD, width: 100 }}
            value={tokens != null ? tokensToWords(tokens) : ""} placeholder="words"
            onChange={(e) => onChange(e.target.value ? wordsToTokens(Number(e.target.value)) : null)} />
        ) : (
          <span style={{ fontSize: "var(--fs-micro)", color: "var(--ink-500)" }}>{preset?.hint}</span>
        )}
      </div>
    </div>
  )
}

/** Owners: who can see it, and the share link. */
/** Share with the team, one group (any group for an admin, your own for anyone
 *  else), or everyone when the company allows it; or stop sharing. */
function ShareButtons({ prompt, groups, onShare, onUnshare, blocked }: {
  prompt: Prompt | null
  /** The groups this person may share with. */
  groups: Group[]
  onShare: (visibility: "public" | "org" | "group", groupId?: string) => void
  onUnshare: () => void
  blocked: boolean
}) {
  // Outside sharing is the company's choice (Team page): off, only the team.
  const community = useCommunity()
  const [picking, setPicking] = useState(false)
  const [groupId, setGroupId] = useState("")
  const published = prompt?.status === "published"
  const link = published && prompt?.visibility === "public" ? shareUrl("p", prompt.id) : null
  if (!published) {
    const only = groups.length === 1 ? groups[0] : null
    return (
      <>
        <Button icon={<Users size={15} />} onClick={() => onShare("org")} disabled={blocked}>Share with my team</Button>
        {only && (
          <Button variant="ghost" icon={<Layers size={15} />} onClick={() => onShare("group", only.id)} disabled={blocked}>Share with {only.name}</Button>
        )}
        {groups.length > 1 && !picking && (
          <Button variant="ghost" icon={<Layers size={15} />} onClick={() => { setGroupId(groups[0].id); setPicking(true) }} disabled={blocked}>Share with a group</Button>
        )}
        {groups.length > 1 && picking && (
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            <select aria-label="Group" value={groupId} onChange={(e) => setGroupId(e.target.value)}
              style={{ ...FIELD, width: "auto", height: 36, padding: "0 8px" }}>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <Button onClick={() => { onShare("group", groupId); setPicking(false) }} disabled={blocked || !groupId}>Share</Button>
            <Button variant="ghost" onClick={() => setPicking(false)}>Cancel</Button>
          </span>
        )}
        {community && <Button variant="ghost" icon={<Globe size={15} />} onClick={() => onShare("public")} disabled={blocked}>Share with everyone</Button>}
      </>
    )
  }
  // Already shared: saved changes reach the team at once, so the only choice left is to stop.
  return (
    <>
      {prompt!.visibility === "public" && (
        <Button variant="ghost" icon={<Globe size={15} />} onClick={() => onShare("public")} disabled={blocked}>Share changes</Button>
      )}
      {link && (
        <Button variant="ghost" icon={<Copy size={15} />} onClick={() => navigator.clipboard?.writeText(link).then(() => toast("Link copied"))}>Copy link</Button>
      )}
      <Button variant="ghost" icon={<X size={15} />} onClick={onUnshare}>Stop sharing</Button>
    </>
  )
}

function BackToPrompts() {
  return (
    <Link to="/prompts" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 15, color: "var(--ink-500)", textDecoration: "none", marginBottom: 12 }}>
      <ArrowLeft size={16} /> All prompts
    </Link>
  )
}

const SUMMARY: React.CSSProperties = { cursor: "pointer", fontSize: 15, color: "var(--ink-700)", fontWeight: 500 }

export default function PromptDetail() {
  const { promptId } = useParams()
  const [search, setSearch] = useSearchParams()
  const isNew = !promptId || promptId === "new"
  const showExample = isNew && search.get("example") === "1"
  const navigate = useNavigate()

  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [draft, setDraft] = useState<PromptDraft>(showExample ? EXAMPLE : EMPTY)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [live, setLive] = useState<{ cost: CostSummary; danger: DangerSummary } | null>(null)
  const [scoring, setScoring] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [preFix, setPreFix] = useState<{ body: string; variables: Record<string, VariableSpec> } | null>(null)
  const [sending, setSending] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [exampleTip, setExampleTip] = useState(showExample)
  const dirty = useRef(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const guard = useDuplicateSaveGuard()

  // `live` drops an answer for a prompt the person has already left, so a slow
  // reply for A can't fill the page for B (and a Save there can't overwrite B).
  const load = useCallback(() => {
    setConfirmDelete(false)
    if (isNew) { setPrompt(null); return }
    let live = true
    setPrompt(null)
    getPrompt(promptId!)
      .then((p) => { if (!live) return; setPrompt(p); setDraft(toDraft(p)); setLoadError(null); setValues({}); dirty.current = false })
      .catch((e: Error) => { if (live) setLoadError(e.message) })
    return () => { live = false }
  }, [isNew, promptId])

  useEffect(load, [load])

  // Viewers can read, fill in and send prompts, but not add, change or share them.
  const canWrite = (getUser()?.role ?? "") !== "viewer"
  const owned = isNew || !!prompt?.owned
  const mayEdit = owned && canWrite
  // Groups: an admin may share with any of them, anyone else with their own (the server checks too).
  const { groups, isAdmin } = useGroups()
  const shareable = (groups ?? []).filter((g) => isAdmin || g.mine)
  const groupName = (id?: string | null) => (id ? groups?.find((g) => g.id === id)?.name : undefined)
  const sharedWith = prompt?.visibility === "group" ? (groupName(prompt.group_id) ?? "a group") : null
  // Owners open on the read view too; Edit (or ?edit=1) shows the form.
  const editing = canWrite && (isNew || (owned && search.get("edit") === "1"))
  // Each view has its own on-screen walkthrough (first visit, and "Show me how").
  useWalkthrough(editing ? "write" : "prompt", { ready: isNew || !!prompt })

  // Leaving the browser tab with unsaved edits asks first.
  useEffect(() => {
    if (!editing) return
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = "" } }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [editing])
  const names = useMemo(() => variablesIn(draft.body), [draft.body])

  function setEditing(on: boolean) {
    const next = new URLSearchParams(search)
    if (on) next.set("edit", "1"); else next.delete("edit")
    setSearch(next, { replace: true })
  }

  // Live cost while writing (debounced). Readers see the stored one.
  useEffect(() => {
    if (!editing || !draft.body.trim()) { setLive(null); return }
    let alive = true
    setScoring(true)
    const t = setTimeout(() => {
      scorePrompt(draft, prompt?.id)
        .then((r) => { if (alive) setLive({ cost: r.cost, danger: r.danger }) })
        .catch(() => { /* the stored numbers still show; a failed live check isn't worth a toast */ })
        .finally(() => { if (alive) setScoring(false) })
    }, 600)
    return () => { alive = false; clearTimeout(t) }
  }, [editing, draft, prompt?.id])

  const set = (patch: Partial<PromptDraft>) => { dirty.current = true; setDraft((d) => ({ ...d, ...patch })) }

  const cost = (editing ? live?.cost : null) ?? prompt?.cost_summary ?? null
  const danger = (editing ? live?.danger : null) ?? prompt?.danger_summary ?? null
  const modelOptions = useMemo(() => {
    const fromCost = (cost?.models ?? []).filter((m) => m.available && m.model_key).map((m) => m.model_key!)
    return Array.from(new Set([...(draft.model ? [draft.model] : []), ...(fromCost.length ? fromCost : FALLBACK_MODELS)]))
  }, [cost, draft.model])

  const matchDraft: MatchDraft = useMemo(() => ({
    body: draft.body, title: draft.title, description: draft.description, use_case: draft.use_case, variables: draft.variables,
  }), [draft.body, draft.title, draft.description, draft.use_case, draft.variables])

  async function save(opts: { stayEditing?: boolean } = {}): Promise<Prompt | null> {
    if (!draft.title.trim() || !draft.body.trim()) { toast("Add a name and text first.", "error"); return null }
    // "Is this already in the library?" once more, carefully, before anything is
    // saved. Only when the text is new: a saved prompt whose text didn't change
    // was already checked (and kept) when it was first saved.
    if (needsDuplicateCheckOnSave(isNew ? null : prompt, draft.body)
      && !(await guard.confirmSaveAgainstDuplicates(matchDraft, { excludeId: prompt?.id }))) return null
    setSaving(true)
    try {
      const vars = Object.fromEntries(Object.entries(draft.variables).filter(([k]) => names.includes(k)))
      const body = { ...draft, variables: vars }
      const p = isNew ? await createPrompt(body) : await updatePrompt(promptId!, body)
      forgetPrompt(p.id)
      dirty.current = false
      setPrompt(p); setDraft(toDraft(p)); setExampleTip(false); setPreFix(null)
      if (isNew) navigate(`/prompts/${p.id}`, { replace: true })
      else if (!opts.stayEditing) setEditing(false)
      toast("Saved")
      return p
    } catch (e) {
      toast((e as Error).message, "error")
      return null
    } finally {
      setSaving(false)
    }
  }

  async function share(visibility: "public" | "org" | "group", groupId?: string) {
    const saved = dirty.current || isNew ? await save({ stayEditing: true }) : prompt
    if (!saved) return
    try {
      const p = await publishPrompt(saved.id, visibility, groupId)
      forgetPrompt(saved.id)
      setPrompt(p); setDraft(toDraft(p))
      toast(visibility === "public" ? "Shared with everyone"
        : visibility === "group" ? `Shared with ${groupName(groupId) ?? "the group"}` : "Shared with your team")
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }

  function applyFix(r: FixResult) {
    setPreFix({ body: draft.body, variables: draft.variables })
    set({ body: r.body, variables: { ...draft.variables, ...r.variables } })
    setExampleTip(false)
  }

  function undoFix() {
    if (!preFix) return
    set({ body: preFix.body, variables: preFix.variables })
    setPreFix(null)
  }

  // A saved prompt with no unsaved edits is marked on the server first (it may
  // refuse: some risks can't be dismissed), and only then on the page. While
  // editing, the mark rides along with the next Save, like every other change.
  async function onDismiss(reasonId: string, dismissed: boolean) {
    const next = dismissed ? [...new Set([...draft.dismissed, reasonId])] : draft.dismissed.filter((d) => d !== reasonId)
    if (prompt?.owned && !dirty.current) {
      const p = await dismissReason(prompt.id, reasonId, dismissed)
      setPrompt(p); setDraft(toDraft(p))
      return
    }
    set({ dismissed: next })
  }

  // Insert a {{blank}} at the cursor with its name selected, so the person
  // types the name straight over it instead of learning the brace syntax.
  function addBlank() {
    const el = bodyRef.current
    let name = "text"
    for (let i = 2; names.includes(name); i++) name = `text_${i}`
    const token = `{{${name}}}`
    const start = el?.selectionStart ?? draft.body.length
    const end = el?.selectionEnd ?? draft.body.length
    set({ body: draft.body.slice(0, start) + token + draft.body.slice(end) })
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(start + 2, start + 2 + name.length)
    })
  }

  async function onFork() {
    try {
      const p = await forkPrompt(prompt!.id)
      toast("Copied to your prompts")
      navigate(`/prompts/${p.id}?edit=1`)
    } catch (e) { toast((e as Error).message, "error") }
  }

  async function onDelete() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    try { await deletePrompt(prompt!.id); forgetPrompt(prompt!.id); toast("Deleted"); navigate("/prompts") }
    catch (e) { toast((e as Error).message, "error") }
  }

  async function onUnshare() {
    try {
      const p = await unpublishPrompt(prompt!.id)
      forgetPrompt(prompt!.id)
      if (!p) {
        // It went back to being its author's private draft, which only they can open.
        toast("Unshared")
        navigate("/prompts")
        return
      }
      setPrompt(p); setDraft(toDraft(p))
      toast("Unshared")
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }

  function cancelEdit() {
    if (dirty.current && !window.confirm("Discard changes?")) return
    if (prompt) setDraft(toDraft(prompt))
    dirty.current = false
    setPreFix(null)
    setEditing(false)
  }

  if (loadError) {
    // A prompt that's gone (deleted, unshared, or someone's private draft) gets a way
    // back, not a "Try again" that can never work.
    if (/not found/i.test(loadError)) {
      return (
        <div style={{ padding: PAGE_PAD }}>
          <EmptyState title="Prompt not found"
            body="Deleted, private, or a bad link."
            action={<Button onClick={() => navigate("/prompts")}>Back to prompts</Button>} />
        </div>
      )
    }
    return <div style={{ padding: PAGE_PAD }}><ErrorState message={loadError} onRetry={load} /></div>
  }
  if (isNew && !canWrite) {
    return (
      <div style={{ padding: PAGE_PAD }}>
        <EmptyState title="View-only account"
          body="Ask an admin to add prompts."
          action={<Button onClick={() => navigate("/prompts")}>Back to prompts</Button>} />
      </div>
    )
  }
  if (!isNew && !prompt) {
    return <div style={{ padding: PAGE_PAD }} aria-busy="true"><div className="skeleton" style={{ height: 30, width: 260 }} /></div>
  }

  const blocked = (danger?.publish_blockers?.length ?? 0) > 0
  const sendable = editing ? sendableDraft(prompt, draft, danger) : prompt!
  const sendDialog = sending && (
    <SendDialog prompt={sendable} signedIn initialValues={editing ? undefined : values}
      // The blanks are already on the page (step 1), so Send goes straight to picking an AI.
      startAt={editing ? undefined : "choose"}
      onClose={() => setSending(false)} />
  )

  // ── Read view: two numbered steps and one big button ─────────────────────
  if (!editing && prompt) {
    const status = owned
      ? (prompt.status === "published"
          ? (sharedWith ? `Shared with ${sharedWith}.` : prompt.visibility === "org" ? "Shared with your team." : "Shared with everyone.")
          : "Only you can see this.")
      : prompt.author_name ? `From ${prompt.author_name}.` : null
    const hasBlanks = names.length > 0
    return (
      <div style={{ padding: PAGE_PAD, maxWidth: 860 }}>
        <SimpleHeader
          back={<BackToPrompts />}
          title={prompt.title}
          line={[prompt.description, status].filter(Boolean).join(" ") || undefined}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Warnings prompt={prompt} compact={!owned} editable={mayEdit}
            onChanged={(p) => { setPrompt(p); setDraft((d) => withServerDismissed(d, p)) }} />
          {hasBlanks && (
            <StepCard n={1} tour="blanks" title="Give it your context" hint="Stays private until you send.">
              <BlankFields names={names} values={values} variables={prompt.variables} idPrefix="read"
                onChange={(n, v) => setValues((cur) => ({ ...cur, [n]: v }))} />
            </StepCard>
          )}
          <StepCard n={hasBlanks ? 2 : 1} title="Send it" hint="ChatGPT, Claude, or copy.">
            <Button size="lg" data-tour="send" icon={<Send size={16} />} onClick={() => setSending(true)}>Send it</Button>
            <details data-tour="preview" style={{ marginTop: 16 }}>
              <summary style={SUMMARY}>Full message</summary>
              <div style={{ marginTop: 10, padding: 14, borderRadius: 10, background: "var(--paper-2)" }}>
                <PromptText body={fillPrompt(prompt.body, values, blankPlaceholder)} />
              </div>
            </details>
          </StepCard>
        </div>

        {(mayEdit || canWrite) && (
          <div data-tour="owner" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 22 }}>
            {mayEdit ? (
              <>
                <Button variant="secondary" style={OUTLINE} icon={<Pencil size={15} />} onClick={() => setEditing(true)}>Edit</Button>
                <ShareButtons prompt={prompt} groups={shareable} blocked={blocked} onShare={(v, g) => void share(v, g)} onUnshare={() => void onUnshare()} />
                <Button variant="ghost" icon={<Trash2 size={15} />} onClick={onDelete}>
                  {confirmDelete ? "Confirm delete" : "Delete"}
                </Button>
              </>
            ) : (
              <Button variant="secondary" style={OUTLINE} icon={<GitFork size={15} />} onClick={onFork}>Copy to mine</Button>
            )}
          </div>
        )}
        {mayEdit && blocked && (
          <p style={{ fontSize: 14, color: "var(--ink-500)", margin: "8px 0 0" }}>Remove private details to share.</p>
        )}

        <details style={{ marginTop: 26 }}>
          <summary style={SUMMARY}>Cost</summary>
          <div style={{ marginTop: 12 }}>
            <CostPanel cost={cost} runsPerDay={prompt.runs_per_day} preferredModel={prompt.model} />
          </div>
        </details>
        {sendDialog}
      </div>
    )
  }

  // ── Writing view: name, words, save. Everything else under "More options". ──
  const saveButton = (tour?: string) => (
    <Button size="lg" data-tour={tour} loading={saving || guard.checking} onClick={() => void save()}>
      {isNew ? "Save" : "Save changes"}
    </Button>
  )
  return (
    <div style={{ padding: PAGE_PAD, maxWidth: 860 }}>
      <SimpleHeader
        back={isNew ? <BackToPrompts /> : undefined}
        title={isNew ? "Add a prompt" : "Edit prompt"}
        line={isNew
          ? "Private until you share."
          : prompt?.status === "published" ? `${sharedWith ?? "Your team"} sees changes on save.` : "Private until you share."}
        action={!isNew ? <Button variant="ghost" icon={<X size={15} />} onClick={cancelEdit}>Cancel</Button> : undefined}
      />

      {exampleTip && (
        <div style={{ ...CARD, display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 16, background: "var(--accent-soft)" }}>
          <div style={{ flex: 1, fontSize: 15, color: "var(--accent-ink)", lineHeight: 1.5 }}>
            <b>An example.</b> Risky on purpose. Press <b>Fix it for me</b>.
          </div>
          <button type="button" aria-label="Dismiss tip" onClick={() => setExampleTip(false)} style={{ border: 0, background: "none", cursor: "pointer", color: "var(--accent-ink)" }}><X size={15} /></button>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <StepCard n={1} title="Name it">
          <input id="p-title" data-tour="name" aria-label="Name" style={BIG_FIELD} value={draft.title}
            placeholder="Reply to an upset customer" onChange={(e) => set({ title: e.target.value })} />
        </StepCard>

        <StepCard n={2} title="Write the ask" hint="Or paste one you use.">
          <textarea
            ref={bodyRef}
            id="p-body" data-tour="body" aria-label="What should the AI do?" rows={9} value={draft.body}
            placeholder={"Write a kind reply to this customer.\n{{customer_email}}"}
            onChange={(e) => set({ body: e.target.value })}
            style={{ ...BIG_FIELD, height: "auto", lineHeight: 1.55, resize: "vertical", padding: "12px 14px" }}
          />
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
            <Button variant="secondary" style={OUTLINE} data-tour="add-blank" icon={<Plus size={15} />} onClick={addBlank}>Add a blank</Button>
            <span style={{ fontSize: 14, color: "var(--ink-500)", flex: "1 1 240px", lineHeight: 1.45 }}>
              For words that change each time.
            </span>
          </div>
          <DuplicateCheck draft={matchDraft} excludeId={prompt?.id}
            renderAction={(m) => <SendButton promptId={m.id} title={m.title} compact />}
            onKeepWriting={() => bodyRef.current?.focus()} />
        </StepCard>

        <Warnings danger={danger} promptId={prompt?.id} fixDraft={draft} editable
          onFixed={applyFix} onUndoFix={preFix ? undoFix : undefined} onDismiss={onDismiss} />

        <StepCard n={3} title={isNew ? "Save it" : "Save changes"}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            {saveButton("save")}
            {draft.body.trim() && <Button variant="ghost" icon={<Send size={15} />} onClick={() => setSending(true)}>Test send</Button>}
          </div>
        </StepCard>

        <details style={{ ...CARD, padding: "14px 18px" }}>
          <summary style={SUMMARY}>More options</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <Label htmlFor="p-desc">One-line summary</Label>
                <input id="p-desc" style={FIELD} value={draft.description}
                  placeholder="Long email to three points" onChange={(e) => set({ description: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-use">Kind of work</Label>
                <input id="p-use" style={FIELD} value={draft.use_case} list="p-categories"
                  placeholder="Pick or type" onChange={(e) => set({ use_case: e.target.value })} />
                <datalist id="p-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
            </div>
            {names.length > 0 && (
              <div>
                <div style={{ ...EYEBROW, marginBottom: 8 }}>Your blanks</div>
                <VariablesTable
                  names={names} vars={draft.variables} untrusted={danger?.untrusted_variables ?? []}
                  onChange={(n, spec) => set({ variables: { ...draft.variables, [n]: spec } })}
                />
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
              <div>
                <Label htmlFor="p-runs">Uses a day</Label>
                <input id="p-runs" type="number" min={0} style={FIELD}
                  value={draft.runs_per_day ?? ""} placeholder="e.g. 20"
                  onChange={(e) => set({ runs_per_day: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <div>
                <Label htmlFor="p-model">Which AI?</Label>
                <select id="p-model" style={FIELD} value={draft.model ?? ""}
                  onChange={(e) => set({ model: e.target.value || null })}>
                  <option value="">Any (cheapest)</option>
                  {modelOptions.map((m) => <option key={m} value={m}>{modelName(m)}</option>)}
                </select>
              </div>
            </div>
            <OutputLength tokens={draft.expected_output_tokens} onChange={(t) => set({ expected_output_tokens: t })} />
            <div aria-busy={scoring}>
              {cost ? <CostPanel cost={cost} runsPerDay={draft.runs_per_day} preferredModel={draft.model} writing />
                : <p style={{ fontSize: 14, color: "var(--ink-500)", margin: 0 }}>Write something to see the cost.</p>}
            </div>
            <details>
              <summary style={{ cursor: "pointer", fontSize: 14, color: "var(--ink-500)" }}>Developer tools</summary>
              <input aria-label="Tools it can use" style={{ ...FIELD, marginTop: 8 }} value={draft.tools.join(", ")}
                placeholder="gmail.send_email, stripe.create_refund"
                onChange={(e) => set({ tools: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
            </details>
          </div>
        </details>
      </div>
      {sendDialog}
      {guard.sheet}
    </div>
  )
}
