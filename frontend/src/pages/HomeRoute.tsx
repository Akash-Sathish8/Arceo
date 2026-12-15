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

export function LoginGate({ Login, PromptsAuth }: { Login: React.ComponentType; PromptsAuth: React.ComponentType }) {
  const forPrompts = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("for") === "prompts"
  return forPrompts ? <PromptsAuth /> : <Login />
}
