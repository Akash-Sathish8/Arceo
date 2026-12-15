/**
 * On-screen walkthroughs for Arceo Prompts: one short tour per page, pointing at
 * the real buttons, in words a first-time user (or a child) can follow.
 *
 * - Each page's tour runs by itself the first time a person opens that page.
 * - "Show me how" in the top bar runs the current page's tour again, any time.
 *
 * Steps point at `data-tour="..."` hooks on the page. A hook that isn't on screen
 * (the sidebar on a phone) shows its step in the middle of the screen instead;
 * a step about something that isn't there at all (no prompts yet, a viewer who
 * can't add one) is left out. driver.js draws the spotlight; the boxes are
 * styled in index.css under "Walkthrough".
 */
import { useEffect, useRef } from "react"
import { driver, type DriveStep } from "driver.js"
import "driver.js/dist/driver.css"
import { getUser } from "@/lib/api"

export type WalkPage = "library" | "prompt" | "write" | "connect" | "team"

export interface WalkStep {
  /** The `data-tour` hook it points at; none = a message in the middle. */
  target?: string
  /** When the hook isn't visible: show the step in the middle, or leave it out. */
  missing?: "center" | "skip"
  title: string
  body: string
}

export const WALKTHROUGHS: Record<WalkPage, WalkStep[]> = {
  library: [
    { title: "Hi! These are your team's prompts", body: "A prompt is a message you give an AI like ChatGPT or Claude. Using one takes three steps. Let's look." },
    { target: "search", missing: "skip", title: "Find one", body: "Type what you want to do, like “reply to a customer”." },
    { target: "use", missing: "skip", title: "Open it", body: "Press Use. Then give it your context and send it to your AI." },
    { target: "new-prompt", missing: "skip", title: "Add your own", body: "Something you ask the AI a lot? Save it here, so your team can use it too." },
    { target: "get-started", missing: "skip", title: "Bring your team in", body: "Add prompts, invite your team and connect your AI. This list ticks itself off." },
    { target: "help", missing: "center", title: "Stuck? Press Show me how", body: "It's always up here. It shows you around whichever page you're on." },
  ],
  prompt: [
    { target: "blanks", missing: "skip", title: "Step 1: give it your context", body: "Type your own details in each box. Like a name, or an email you got." },
    { target: "send", missing: "skip", title: "Step 2: send it", body: "Press this and pick ChatGPT, Claude or Copy. The words go in for you." },
    { target: "preview", missing: "skip", title: "Want to check it first?", body: "Open this to see the whole message the AI will get." },
    { target: "owner", missing: "skip", title: "Change or share it", body: "Edit the words, share it with your team, or delete it." },
  ],
  write: [
    { target: "name", missing: "skip", title: "Step 1: give it a name", body: "Something short, so your team can find it. Like “Reply to an upset customer”." },
    { target: "body", missing: "skip", title: "Step 2: tell the AI what to do", body: "Write it like a message to a helpful assistant. Paste one you already use." },
    { target: "add-blank", missing: "skip", title: "Words that change each time?", body: "Press Add a blank. You'll fill it in each time you use the prompt, like a customer's name." },
    { target: "save", missing: "skip", title: "Step 3: save it", body: "Only you can see it at first. Share it with your team when you're happy." },
  ],
  connect: [
    { target: "address", missing: "skip", title: "Step 1: copy this", body: "It's your team's address. Your AI app needs it once." },
    { target: "apps", missing: "skip", title: "Step 2: pick your app", body: "Then follow the three little steps. At the end, press Allow." },
    { target: "try", missing: "skip", title: "Step 3: try it", body: "Ask your AI app for one of your team's prompts." },
  ],
  team: [
    { target: "invite", missing: "skip", title: "Invite people", body: "Make a link and send it in Slack or email. They join and pick their own password." },
    { target: "people", missing: "skip", title: "Your team", body: "Everyone who joined is here. Forgot a password? Make them a reset link." },
  ],
}

const KEY = (page: WalkPage, userId: string) => `arceo.walk.${page}.${userId}`

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === "undefined" ? undefined : localStorage } catch { return undefined }
}

export function walkSeen(page: WalkPage, userId: string | undefined, store: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  if (!userId || !store) return true          // no one to remember it for: don't nag
  try { return store.getItem(KEY(page, userId)) === "1" } catch { return true }
}

export function markWalkSeen(page: WalkPage, userId: string | undefined, store: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  if (!userId || !store) return
  try { store.setItem(KEY(page, userId), "1") } catch { /* private mode: it just shows again next time */ }
}

/** The steps to show, given which hooks are on screen right now. */
export function planWalk(page: WalkPage, visible: (target: string) => Element | null): { step: WalkStep; el: Element | null }[] {
  const out: { step: WalkStep; el: Element | null }[] = []
  for (const step of WALKTHROUGHS[page]) {
    const el = step.target ? visible(step.target) : null
    if (step.target && !el && step.missing === "skip") continue
    out.push({ step, el })
  }
  return out
}

function visibleTarget(t: string): Element | null {
  const el = document.querySelector(`[data-tour="${t}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

let active: ReturnType<typeof driver> | null = null

/** Run a page's walkthrough now. `onFinish` runs on the last step's button, not on Skip. */
export function runWalkthrough(page: WalkPage, { onFinish, doneLabel = "Got it" }: { onFinish?: () => void; doneLabel?: string } = {}): void {
  if (active?.isActive()) active.destroy()
  const plan = planWalk(page, visibleTarget)
  if (!plan.length) return
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
  let finished = false

  const steps: DriveStep[] = plan.map(({ step, el }) => ({
    element: el ?? undefined,
    popover: {
      title: step.title,
      description: step.body,
      ...(el ? { side: "bottom" as const, align: "start" as const } : {}),
    },
  }))

  const d = driver({
    steps,
    animate: !reduce,
    smoothScroll: !reduce,
    allowClose: true,
    allowKeyboardControl: true,
    showProgress: plan.length > 1,
    progressText: "{{current}} of {{total}}",
    showButtons: ["next", "previous", "close"],
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: doneLabel,
    popoverClass: "arceo-tour",
    overlayColor: "#09090B",
    overlayOpacity: 0.5,
    stagePadding: 6,
    stageRadius: 10,
    // A look-only tour: clicks on the highlighted button don't fire mid-step.
    disableActiveInteraction: true,
    onPopoverRender: (popover, { state }) => {
      if (!d.isLastStep()) {
        const skip = document.createElement("button")
        skip.type = "button"
        skip.className = "arceo-tour-skip"
        skip.textContent = "Skip"
        skip.addEventListener("click", () => d.destroy())
        popover.footer.prepend(skip)
      }
      popover.closeButton.setAttribute("aria-label", "Close")
      popover.wrapper.setAttribute("role", "dialog")
      popover.wrapper.setAttribute("aria-label", plan[state.activeIndex ?? 0]?.step.title ?? "Show me how")
      requestAnimationFrame(() => popover.nextButton.focus())
    },
    onNextClick: () => {
      if (d.isLastStep()) { finished = true; d.destroy(); return }
      d.moveNext()
    },
    onDestroyed: () => { active = null; if (finished) onFinish?.() },
  })

  active = d
  markWalkSeen(page, getUser()?.id)
  d.drive()
}

const SHOW_ME_HOW = "arceo:show-me-how"

/** The top bar's "Show me how": asks whichever page is open to run its walkthrough. */
export function showMeHow(): void {
  window.dispatchEvent(new Event(SHOW_ME_HOW))
}

/**
 * Give a page its walkthrough: it runs by itself the first time (once `ready`,
 * so the buttons it points at are on screen) and again from "Show me how".
 */
export function useWalkthrough(page: WalkPage, { ready = true, doneLabel, onFinish }: { ready?: boolean; doneLabel?: string; onFinish?: () => void } = {}): () => void {
  const opts = useRef({ doneLabel, onFinish })
  opts.current = { doneLabel, onFinish }
  const run = useRef(() => runWalkthrough(page, opts.current))
  run.current = () => runWalkthrough(page, opts.current)

  useEffect(() => {
    const onAsk = () => run.current()
    window.addEventListener(SHOW_ME_HOW, onAsk)
    return () => window.removeEventListener(SHOW_ME_HOW, onAsk)
  }, [])

  useEffect(() => {
    if (!ready || walkSeen(page, getUser()?.id)) return
    const t = setTimeout(() => run.current(), 450)   // let the page lay out first
    return () => clearTimeout(t)
  }, [page, ready])

  useEffect(() => () => { if (active?.isActive()) active.destroy() }, [])
  return () => run.current()
}
