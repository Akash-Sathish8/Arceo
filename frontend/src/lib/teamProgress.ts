/** The admin's "Get your team started" list: what's done, from real state. */
export interface Progress { prompts: boolean; team: boolean; connected: boolean }

export function stepsLeft(p: Progress): number {
  return [p.prompts, p.team, p.connected].filter((x) => !x).length
}
