/**
 * Which product this org's app opens on: 'prompts' (founders/agencies who came
 * for the prompt library) or 'agents' (agent governance). Cached in
 * localStorage so the first paint is right; the server is the source of truth.
 */

import { useEffect } from 'react'
import { create } from 'zustand'
import { apiFetch, isLoggedIn } from '@/lib/api'

export type Workspace = 'agents' | 'prompts'
const KEY = 'arceo.workspace'

function cached(): Workspace | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'agents' || v === 'prompts' ? v : null
  } catch {
    return null
  }
}

function remember(v: Workspace): void {
  try { localStorage.setItem(KEY, v) } catch { /* ignore */ }
}

interface WorkspaceStore {
  workspace: Workspace | null
  /** Whether this company shares with, and sees prompts from, other companies
   *  (Team page switch; off by default). null until loaded. */
  community: boolean | null
  /** The company's name (Team page). null until loaded. */
  company: string | null
  setCompany: (v: string) => void
  setCommunity: (v: boolean) => void
  load: () => Promise<Workspace>
  set: (v: Workspace) => Promise<void>
  /** After login/signup, before navigating. */
  prime: (v: Workspace) => void
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  workspace: cached(),
  community: null,
  company: null,
  setCompany: (v) => set({ company: v }),
  setCommunity: (v) => set({ community: v }),
  load: async () => {
    if (!isLoggedIn()) return get().workspace ?? 'agents'
    try {
      const r = await apiFetch<{ workspace: Workspace; community?: boolean; company?: string | null }>('/api/workspace', { skipLogoutOn401: true })
      remember(r.workspace)
      set({ workspace: r.workspace, community: !!r.community, company: r.company ?? null })
      return r.workspace
    } catch {
      return get().workspace ?? 'agents'
    }
  },
  set: async (v) => {
    remember(v)
    set({ workspace: v })
    try {
      // keepalive: the switch is often followed straight away by a navigation,
      // which would otherwise cancel the save and revert the choice on reload.
      await apiFetch('/api/workspace', { method: 'PUT', body: JSON.stringify({ workspace: v }), keepalive: true })
    } catch { /* view preference: keep the local choice even if the save fails */ }
  },
  prime: (v) => { remember(v); set({ workspace: v }) },
}))

export function clearWorkspaceCache(): void {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}

/** Whether this company shares prompts outside itself (loads it once if needed).
 *  Treated as off until known, so "Everyone" never flashes up and disappears. */
export function useCommunity(): boolean {
  const community = useWorkspaceStore((s) => s.community)
  const load = useWorkspaceStore((s) => s.load)
  useEffect(() => { if (community === null) void load() }, [community, load])
  return community === true
}

/** The simple Prompts app: just prompts, team and connecting an AI app (no agent
 *  security, cost or builder tools in the menus). */
export function usePromptsMode(): boolean {
  return useWorkspaceStore((s) => s.workspace) === 'prompts'
}
