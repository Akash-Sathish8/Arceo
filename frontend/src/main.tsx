import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppShell from '@/components/layout/AppShell'
import CommandPalette from '@/components/layout/CommandPalette'
import { ToastContainer } from '@/components/shared/Toast'
import { isLoggedIn } from '@/lib/api'
import HomeRoute, { LoginGate } from '@/pages/HomeRoute'
import Authority from '@/pages/Authority'
import PromptsAuth from '@/pages/PromptsAuth'
import GitHubActionSetup from '@/pages/GitHubActionSetup'
import AgentDetail from '@/pages/AgentDetail'
import History from '@/pages/History'
import Workflows from '@/pages/Workflows'
import Sandbox from '@/pages/Sandbox'
import SimulationDetail from '@/pages/SimulationDetail'
import SweepDetail from '@/pages/SweepDetail'
import Comparison from '@/pages/Comparison'
import Settings from '@/pages/Settings'
import Approvals from '@/pages/Approvals'
import CostPortfolio from '@/pages/CostPortfolio'
import SpendDashboard from '@/pages/SpendDashboard'
import NotFound from '@/pages/NotFound'
import PromptLibrary from '@/pages/PromptLibrary'
import PromptDetail from '@/pages/PromptDetail'
import PromptsConnect from '@/pages/PromptsConnect'
import PromptsTeam from '@/pages/PromptsTeam'
import JoinTeam from '@/pages/JoinTeam'
import ConnectAllow from '@/pages/ConnectAllow'
import { rememberAfterLogin } from '@/lib/afterLogin'
import PublicPrompt from '@/pages/PublicPrompt'
import PromptWorkflows from '@/pages/PromptWorkflows'
import PromptWorkflowBuilder from '@/pages/PromptWorkflowBuilder'
import Battles from '@/pages/Battles'
import BattleDetail from '@/pages/BattleDetail'
import PublicBattle from '@/pages/PublicBattle'
import CreatorProfile from '@/pages/CreatorProfile'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
    },
  },
})

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  if (!isLoggedIn()) {
    // A link into Prompts signs in on the Prompts page and comes back to it afterwards.
    const here = window.location.pathname + window.location.search
    const forPrompts = /^\/prompt(s|-workflows|-compare)(\/|$|\?)/.test(here)
    // The website's "Install it" for the free GitHub Action: sign up (or in), then the walkthrough.
    const forGitHubAction = window.location.pathname === '/github-action'
    if (forPrompts || forGitHubAction) rememberAfterLogin(here)
    if (forGitHubAction) return <Navigate to="/login?for=github-action" replace />
    let prompts = forPrompts
    try { prompts ||= localStorage.getItem('arceo.workspace') === 'prompts' } catch { /* ignore */ }
    return <Navigate to={prompts ? '/login?for=prompts' : '/login'} replace />
  }
  return <>{children}</>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/login" element={<LoginGate PromptsAuth={PromptsAuth} />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <HomeRoute />
                </ProtectedRoute>
              }
            />
            <Route path="/agents" element={<ProtectedRoute><Authority /></ProtectedRoute>} />
            <Route
              path="/agent/:agentId"
              element={
                <ProtectedRoute>
                  <AgentDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/agent/:agentId/spend"
              element={
                <ProtectedRoute>
                  <CostPortfolio />
                </ProtectedRoute>
              }
            />
            <Route
              path="/spend"
              element={
                <ProtectedRoute>
                  <SpendDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <History />
                </ProtectedRoute>
              }
            />
            <Route path="/executions" element={<Navigate to="/history" replace />} />
            <Route path="/audit" element={<Navigate to="/history?view=audit" replace />} />
            <Route
              path="/workflows"
              element={
                <ProtectedRoute>
                  <Workflows />
                </ProtectedRoute>
              }
            />
            <Route
              path="/sandbox"
              element={
                <ProtectedRoute>
                  <Sandbox />
                </ProtectedRoute>
              }
            />
            <Route
              path="/sandbox/:simulationId"
              element={
                <ProtectedRoute>
                  <SimulationDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/sweep/:sweepId"
              element={
                <ProtectedRoute>
                  <SweepDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/compare"
              element={
                <ProtectedRoute>
                  <Comparison />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/approvals"
              element={
                <ProtectedRoute>
                  <Approvals />
                </ProtectedRoute>
              }
            />
            <Route path="/github-action" element={<ProtectedRoute><GitHubActionSetup /></ProtectedRoute>} />
            <Route path="/prompts" element={<ProtectedRoute><PromptLibrary /></ProtectedRoute>} />
            <Route path="/prompt-workflows" element={<ProtectedRoute><PromptWorkflows /></ProtectedRoute>} />
            <Route path="/prompt-workflows/:workflowId" element={<ProtectedRoute><PromptWorkflowBuilder /></ProtectedRoute>} />
            <Route path="/prompts/connect" element={<ProtectedRoute><PromptsConnect /></ProtectedRoute>} />
            <Route path="/prompts/team" element={<ProtectedRoute><PromptsTeam /></ProtectedRoute>} />
            <Route path="/join/:token" element={<JoinTeam />} />
            {/* Sign in with Arceo: the page an AI app sends you to. Handles signed-out itself. */}
            <Route path="/connect/allow" element={<ConnectAllow />} />
            <Route path="/prompts/:promptId" element={<ProtectedRoute><PromptDetail /></ProtectedRoute>} />
            <Route path="/prompt-compare" element={<ProtectedRoute><Battles /></ProtectedRoute>} />
            <Route path="/prompt-compare/:battleId" element={<ProtectedRoute><BattleDetail /></ProtectedRoute>} />
            {/* Public, unauthenticated share page. */}
            <Route path="/p/:promptId" element={<PublicPrompt />} />
            <Route path="/c/:battleId" element={<PublicBattle />} />
            <Route path="/u/:authorId" element={<CreatorProfile publicView />} />
            <Route path="/creators/:authorId" element={<ProtectedRoute><CreatorProfile /></ProtectedRoute>} />
            <Route path="*" element={<ProtectedRoute><NotFound /></ProtectedRoute>} />
          </Routes>
        </AppShell>
        <CommandPalette />
        <ToastContainer />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
