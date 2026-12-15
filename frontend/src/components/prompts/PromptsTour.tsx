/**
 * The first-time tour of the Prompt library: five short steps pointing at the
 * real buttons, for someone who has never used Prompts (a new teammate at a
 * client). Shown once per person in this browser; "Take the tour" replays it.
 *
 * driver.js draws the spotlight and the step boxes (styled in index.css under
 * "Prompts tour"). The steps point at `data-tour="..."` hooks:
 *   search      the library's search box          (pages/PromptLibrary.tsx)
 *   send        the first prompt's Send button    (pages/PromptLibrary.tsx)
 *   new-prompt  the New prompt button             (pages/PromptLibrary.tsx)
 *   connect     "Connect an AI app" in the sidebar (components/layout/Sidebar.tsx)
 * A hook that isn't on screen (the sidebar on a phone) shows its step in the
 * middle of the screen instead; a step about something that isn't there at all
 * (no prompts yet, or a viewer who can't add them) is left out. Every company
 * starts with an empty library, so the usual first tour is welcome, New
 * prompt, Connect, ending on "Add your first prompt".
 */
import { driver, type DriveStep } from "driver.js"
import "driver.js/dist/driver.css"

export type TourTarget = "search" | "send" | "new-prompt" | "get-started" | "connect"

export interface TourStepSpec {
  target?: TourTarget
  /** When the target isn't visible: show the step centered, or leave it out. */
  missing?: "center" | "skip"
  /** Only worth showing once the library has prompts in it (search an empty list?). */
  needsPrompts?: boolean
  title: string
  body: string
}

export const TOUR_STEPS: TourStepSpec[] = [
  {
    title: "Welcome to Prompts",
    body: "This is your team's shared list of good instructions for AI. Use them in ChatGPT, Claude and other AI apps.",
  },
  {
    target: "search", missing: "skip",
    title: "Find one",
    body: "Say what you want to do, like “reply to an upset customer”.",
    needsPrompts: true,
  },
  {
    target: "send", missing: "skip",
    title: "Send it",
    body: "Pick a prompt, fill in the blanks, and Send opens it in your AI app with the words already typed.",
  },
  {
    target: "new-prompt", missing: "skip",
    title: "Save your own",
    body: "Something you ask AI a lot? Save it here. We'll tell you if your team already has one.",
  },
  {
    target: "get-started", missing: "skip",
    title: "Bring your team in",
    body: "Add a few prompts, invite your team with a link, and connect your AI app. This list ticks itself off as you go.",
  },
  {
    target: "connect", missing: "center",
    title: "Optional: connect your AI app",
    body: "Connect Claude or ChatGPT once, then just ask it for your Arceo prompts.",
  },
]

const KEY = (userId: string) => `arceo.promptsTour.seen.${userId}`

export function tourSeen(userId: string | undefined, store: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  if (!userId || !store) return true          // no one to remember it for: don't nag
  try { return store.getItem(KEY(userId)) === "1" } catch { return true }
}

export function markTourSeen(userId: string | undefined, store: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  if (!userId || !store) return
  try { store.setItem(KEY(userId), "1") } catch { /* private mode: it just shows again next time */ }
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === "undefined" ? undefined : localStorage } catch { return undefined }
}

/** The steps to show, given which hooks are on screen right now. */
export function planTour(visible: (t: TourTarget) => Element | null): { spec: TourStepSpec; el: Element | null }[] {
  const out: { spec: TourStepSpec; el: Element | null }[] = []
  const hasPrompts = !!visible("send")   // the first card's Send button
  for (const spec of TOUR_STEPS) {
    if (spec.needsPrompts && !hasPrompts) continue
    const el = spec.target ? visible(spec.target) : null
    if (spec.target && !el && spec.missing === "skip") continue
    out.push({ spec, el })
  }
  return out
}

function visibleTarget(t: TourTarget): Element | null {
  const el = document.querySelector(`[data-tour="${t}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

/**
 * Start the tour now. `onFinish` runs when they press the last step's button
 * ("Try one now"), not when they skip or close it.
 */
export function startPromptsTour({ userId, onFinish, doneLabel = "Try one now" }: { userId?: string; onFinish?: () => void; doneLabel?: string }): () => void {
  const plan = planTour(visibleTarget)
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
  let finished = false

  const steps: DriveStep[] = plan.map(({ spec, el }) => ({
    element: el ?? undefined,
    popover: {
      title: spec.title,
      description: spec.body,
      // No element: driver.js puts the box in the middle of the screen.
      ...(el ? { side: "bottom" as const, align: "start" as const } : {}),
    },
  }))

  const d = driver({
    steps,
    animate: !reduce,
    smoothScroll: !reduce,
    allowClose: true,
    allowKeyboardControl: true,
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    showButtons: ["next", "previous", "close"],
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: doneLabel,
    popoverClass: "arceo-tour",
    overlayColor: "#09090B",
    overlayOpacity: 0.45,
    stagePadding: 6,
    stageRadius: 8,
    // A look-only tour: clicks on the highlighted button don't fire mid-step.
    disableActiveInteraction: true,
    onPopoverRender: (popover, { state }) => {
      // "Skip" on every step but the last, as a plain text button on the left.
      if (!d.isLastStep()) {
        const skip = document.createElement("button")
        skip.type = "button"
        skip.className = "arceo-tour-skip"
        skip.textContent = "Skip"
        skip.addEventListener("click", () => d.destroy())
        popover.footer.prepend(skip)
      }
      popover.closeButton.setAttribute("aria-label", "Close the tour")
      popover.wrapper.setAttribute("role", "dialog")
      popover.wrapper.setAttribute("aria-label", plan[state.activeIndex ?? 0]?.spec.title ?? "Tour")
      // Keyboard people land on the main button of each step.
      requestAnimationFrame(() => popover.nextButton.focus())
    },
    onNextClick: () => {
      if (d.isLastStep()) { finished = true; d.destroy(); return }
      d.moveNext()
    },
    onDestroyed: () => { if (finished) onFinish?.() },
  })

  markTourSeen(userId)
  d.drive()
  return () => { if (d.isActive()) d.destroy() }
}
