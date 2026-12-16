/**
 * "/" is Home: the three areas (Prompts, Security, Cost) side by side, for
 * every org. The agents dashboard lives at /agents. An old link with
 * ?connect=true (the connect form) is sent on to /agents.
 */

import { Navigate, useLocation } from "react-router-dom"
import Home from "@/pages/Home"

export default function HomeRoute() {
  const { search } = useLocation()
  if (new URLSearchParams(search).has("connect")) return <Navigate to={`/agents${search}`} replace />
  return <Home />
}

// One sign-in page for every door. ?for=prompts only changes its wording and
// where a new account lands (PromptsAuth reads it).
export function LoginGate({ PromptsAuth }: { PromptsAuth: React.ComponentType }) {
  return <PromptsAuth />
}
