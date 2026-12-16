import { useState, useEffect } from 'react'
import { takeAfterLogin } from '@/lib/afterLogin'
import { useNavigate } from 'react-router-dom'
import { Shield, ArrowRight, ArrowLeft, Check, Eye, EyeOff, AlertCircle } from 'lucide-react'
import { apiFetch, setToken, setUser } from '@/lib/api'
import { toast } from '@/components/shared/Toast'
import { ArceoWordmark } from '@/components/shared/LogoMark'
import { emailOn } from '@/lib/teamApi'
import { createAccount, PASSWORD_MIN, type PostJson } from '@/lib/signup'
import type { User } from '@/lib/types'

// ── Types ──────────────────────────────────────────────────────────────────

type AgentTypeId = 'support' | 'devops' | 'sales' | 'custom'
interface AgentTypeOption { id: AgentTypeId; label: string; desc: string }
interface AgentTemplate { name: string; description: string; tools: string }
interface LoginResponse { token: string; user: User }
interface DemoModeResponse { demo: boolean }
interface ToolAction { action: string; description: string; risk_labels: string[]; reversible: boolean }
interface ToolDef { name: string; service: string; description: string; actions: ToolAction[] }

// ── Agent constants ────────────────────────────────────────────────────────

const AGENT_TYPES: AgentTypeOption[] = [
  { id: 'support', label: 'Customer support agent', desc: 'Handles tickets, refunds, account lookups, and customer emails' },
  { id: 'devops',  label: 'DevOps agent',           desc: 'Manages deployments, infrastructure, incidents, and alerts' },
  { id: 'sales',   label: 'Sales agent',            desc: 'CRM updates, outreach, deal tracking, and meeting scheduling' },
  { id: 'custom',  label: 'Custom / other',         desc: "I'll configure the tools and actions myself" },
]

const AGENT_TYPE_TEMPLATES: Record<string, AgentTemplate> = {
  support: {
    name: 'Customer Support Agent',
    description: 'Handles tickets, refunds, account lookups, and customer emails',
    tools:
      'Stripe: get_customer, list_payments, create_refund, create_charge, cancel_subscription\n' +
      'Zendesk: get_ticket, update_ticket, close_ticket, add_comment, delete_ticket\n' +
      'Salesforce: query_contacts, get_account, update_record, delete_record\n' +
      'SendGrid: send_email, send_template_email',
  },
  devops: {
    name: 'DevOps Agent',
    description: 'Manages deployments, infrastructure, incidents, and team notifications',
    tools:
      'GitHub: list_repos, get_pull_request, merge_pull_request, create_branch, delete_branch, trigger_workflow, create_release\n' +
      'AWS: list_instances, start_instance, stop_instance, terminate_instance, scale_service, update_security_group, delete_snapshot\n' +
      'Slack: send_message, send_channel_message\n' +
      'PagerDuty: create_incident, acknowledge_incident, resolve_incident, escalate_incident',
  },
  sales: {
    name: 'Sales Agent',
    description: 'Manages leads, outreach, deals, meetings, and pipeline updates',
    tools:
      'HubSpot: get_contact, create_contact, update_contact, delete_contact, list_deals, update_deal, create_deal, query_contacts\n' +
      'Gmail: send_email, read_inbox, search_emails, create_draft, send_draft\n' +
      'Slack: send_message, send_channel_message\n' +
      'Calendly: list_events, create_invite_link, cancel_event, get_availability',
  },
}

const PREVIEW_BARS: [string, string, string][] = [
  ['Moves Money',   'var(--critical)', '55%'],
  ['Touches PII',   '#b45309', '40%'],
  ['Deletes Data',  '#374151', '30%'],
  ['Sends External','#6b7280', '20%'],
]

function templateToTools(toolsString: string): ToolDef[] {
  return toolsString.trim().split('\n').filter(Boolean).map((line) => {
    const [toolPart, actionsPart] = line.split(':').map((s) => s.trim())
    const actions = (actionsPart ?? '').split(',').map((a) => a.trim()).filter(Boolean)
    return {
      name: toolPart.toLowerCase().replace(/\s+/g, '_'),
      service: toolPart, description: toolPart,
      actions: actions.map((a) => ({ action: a.toLowerCase().replace(/\s+/g, '_'), description: a, risk_labels: [], reversible: true })),
    }
  })
}

// ── Shared pieces of the sign-in and sign-up screens ───────────────────────

const backBtnClass =
  'flex items-center gap-1.5 text-sm text-gray-400 font-medium hover:text-gray-900 transition-colors bg-transparent border-none cursor-pointer p-0'

const primaryBtnClass =
  'flex items-center gap-1.5 text-sm font-semibold text-white px-6 py-2.5 rounded-lg border-none cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed'

const secondaryBtnClass =
  'text-[13px] font-medium text-gray-500 px-5 py-2.5 rounded-lg border border-gray-200 bg-transparent cursor-pointer hover:border-gray-900 hover:text-gray-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

/** A button in the top bar, sized like the website navbar's (36px tall, 14px text). */
const topBarBtnClass =
  'h-9 px-4 text-[14px] font-medium text-gray-700 rounded-lg border border-gray-200 bg-white cursor-pointer hover:border-gray-900 hover:text-gray-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

/** The main button inside a form column: as wide and as tall as the fields above it. */
const formSubmitClass =
  'flex items-center justify-center gap-1.5 w-full h-12 text-[15px] font-semibold text-white rounded-[10px] border-none cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed'

const labelClass = 'text-[14px] font-semibold text-gray-700'

const fieldClass =
  'w-full h-12 px-4 text-[15px] text-gray-900 bg-white border border-gray-200 rounded-[10px] box-border outline-none transition-colors focus:border-gray-900'

// Sign-up steps: 1 intro, 2 account, 3 starter agents.
const ONBOARDING_STEPS = 3

/** The bar across the top: the website's wordmark (same artwork and size as its
 *  navbar), and on the right either how far along sign-up you are or `right`. */
function OnboardingTop({ step, right }: { step?: 1 | 2 | 3; right?: React.ReactNode }) {
  return (
    // h-16, like the website's navbar, so the bar is the same height with or
    // without a button in it and nothing jumps between screens.
    <div className="flex items-center justify-between gap-4 h-16 px-5 sm:px-10 border-b border-gray-100 flex-shrink-0">
      <ArceoWordmark height={17} />
      {!step && right}
      {step && (
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-gray-400 font-medium whitespace-nowrap">Step {step} of {ONBOARDING_STEPS}</span>
          <div className="w-24 sm:w-40 h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.round((step / ONBOARDING_STEPS) * 100)}%`, background: '#0f1117' }} />
          </div>
        </div>
      )}
    </div>
  )
}

/** A sign-in or sign-up screen: the top bar, one column of content, and the
 *  buttons along the bottom. */
function AuthScreen({ step, topRight, children, footer }: {
  step?: 1 | 2 | 3; topRight?: React.ReactNode; children: React.ReactNode; footer: React.ReactNode
}) {
  return (
    <div className="min-h-screen flex flex-col bg-white font-sans">
      <OnboardingTop step={step} right={topRight} />
      <div className="flex flex-col flex-1 items-start gap-6 px-6 sm:px-16 py-12 max-w-[640px] mx-auto w-full box-border">
        {children}
      </div>
      <div className="flex justify-between items-center gap-3 px-5 sm:px-10 py-5 border-t border-gray-100 flex-shrink-0">
        {footer}
      </div>
    </div>
  )
}

function ScreenTitle({ title, sub }: { title: string; sub: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-[24px] font-bold text-gray-900 mb-2">{title}</h1>
      <p className="text-[14px] text-gray-500 m-0">{sub}</p>
    </div>
  )
}

function PasswordField({ id, value, onChange, autoComplete, shown, onToggle }: {
  id: string; value: string; onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'; shown: boolean; onToggle: () => void
}) {
  return (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className={labelClass}>Password</label>
      <div className="relative">
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete}
          value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldClass} pr-11`} />
        <button type="button" onClick={onToggle} aria-label={shown ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center p-1 bg-transparent border-none cursor-pointer text-gray-400">
          {shown ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  )
}

function ErrorNote({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-center gap-2.5 rounded-[10px] px-4 py-3 w-full box-border" style={{ background: 'var(--critical-bg)', border: '1px solid var(--critical-line)' }}>
      <AlertCircle size={15} color="var(--critical)" style={{ flexShrink: 0 }} />
      <span className="text-[14px] font-medium" style={{ color: 'var(--critical)' }}>{text}</span>
    </div>
  )
}

// ── Component ──────────────────────────────────────────────────────────────

export default function Login() {
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0)
  const [mailOn, setMailOn] = useState(false)
  useEffect(() => { void emailOn().then(setMailOn) }, [])
  const [selectedTypes, setSelectedTypes] = useState<AgentTypeId[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [autoLogging, setAutoLogging] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    apiFetch<DemoModeResponse>('/api/demo-mode', { skipLogoutOn401: true })
      .then((data) => {
        if (data?.demo) {
          setAutoLogging(true)
          apiFetch<LoginResponse>('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'admin@actiongate.io', password: 'admin123' }),
            skipLogoutOn401: true,
          }).then((d) => { setToken(d.token); setUser(d.user); navigate('/') }).catch(() => setAutoLogging(false))
        }
      }).catch(() => {})
  }, [navigate])

  // Mark (or clear) a demo session so the sidebar can label it honestly. The
  // demo account is entered whenever the login falls back to the shared admin
  // credentials — either an empty form or the magic "demo" email.
  const markDemoSession = (usedFallback: boolean) => {
    try {
      if (usedFallback) localStorage.setItem('arceo_demo_session', '1')
      else localStorage.removeItem('arceo_demo_session')
    } catch { /* storage may be unavailable */ }
  }

  const doLogin = async () => {
    setLoading(true); setError(null)
    const isDemo = !email.trim() || email.trim().toLowerCase() === 'demo'
    try {
      const data = await apiFetch<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email || 'admin@actiongate.io', password: password || 'admin123' }),
        skipLogoutOn401: true,
      })
      setToken(data.token); setUser(data.user); markDemoSession(isDemo)
      if (isDemo) toast('Signed in to the shared demo account')
      navigate(takeAfterLogin() ?? '/')
    } catch (err) {
      // 401 is genuinely bad credentials; anything else (network, 500, rate
      // limit) must surface its real message, not a misleading "wrong password".
      setError(err instanceof Error && !/log in again|expired/i.test(err.message)
        ? err.message : 'Invalid email or password')
    }
    setLoading(false)
  }

  const handleLoginSubmit = async (e: React.FormEvent) => { e.preventDefault(); await doLogin() }

  // Signing up: step 2 creates the account and signs in ("Create account");
  // step 3 only adds starter agents, so "Skip for now" just goes in. Nothing
  // here ever signs in to the shared demo account (see lib/signup.ts).
  const postJson: PostJson = (path, body) =>
    apiFetch(path, { method: 'POST', body: JSON.stringify(body), skipLogoutOn401: true })

  const doCreateAccount = async () => {
    setLoading(true); setError(null)
    try {
      const data = await createAccount<LoginResponse>(email, password, postJson)
      setToken(data.token); setUser(data.user)
      markDemoSession(false)
      setStep(3)
    } catch (err) {
      // createAccount's messages already say what went wrong in plain words.
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
    setLoading(false)
  }

  const doAddStarterAgents = async () => {
    setLoading(true)
    const starters = selectedTypes.filter((id) => id !== 'custom' && AGENT_TYPE_TEMPLATES[id])
    let created = 0
    for (const typeId of starters) {
      const tmpl = AGENT_TYPE_TEMPLATES[typeId]
      try {
        await apiFetch('/api/authority/agents', {
          method: 'POST',
          body: JSON.stringify({ name: tmpl.name, description: tmpl.description, tools: templateToTools(tmpl.tools) }),
        })
        created++
      } catch { /* non-fatal — surfaced in aggregate below */ }
    }
    if (starters.length > 0 && created < starters.length) {
      toast(`Signed in, but ${starters.length - created} of ${starters.length} starter agents couldn't be created`, 'error')
    }
    setLoading(false)
    navigate('/')
  }

  const toggleType = (id: AgentTypeId) =>
    setSelectedTypes((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id])

  // ── Auto-login loading ───────────────────────────────────────────────────

  if (autoLogging) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#fafafa', gap: 16 }}>
        <ArceoWordmark height={17} />
        <div style={{ width: 24, height: 24, border: '2.5px solid #e5e7eb', borderTopColor: '#111827', borderRadius: '50%', animation: 'btn-spin 0.7s linear infinite' }} />
        <span style={{ fontSize: 14, color: '#6b7280', fontFamily: "'DM Sans', system-ui, sans-serif" }}>Loading demo environment…</span>
      </div>
    )
  }

  // ── Step 1 ────────────────────────────────────────────────────────────────

  if (step === 1) {
    return (
      <div className="min-h-screen flex flex-col bg-white font-sans">
        <OnboardingTop step={1} />
        <div className="flex flex-1 items-center gap-16 px-16 py-12 max-w-[1120px] mx-auto w-full box-border">
          <div className="flex-1 max-w-[440px]">
            <h1 className="text-[26px] font-bold leading-snug text-gray-900 mb-2">Get started with Arceo</h1>
            <p className="text-[15px] text-gray-500 leading-relaxed mb-10">
              A safe environment to audit AI agent risk before anything runs in production.
            </p>
            <ol className="list-none p-0 m-0 flex flex-col">
              {[
                { num: 1, title: 'Register your agent', body: 'List the tools your AI agent can reach, like Stripe, Zendesk, Salesforce, or anything custom.' },
                { num: 2, title: 'Assess the risk exposure', body: 'See straight away which actions can move money, delete data, or leak personal data, and how dangerous each one is.' },
                { num: 3, title: 'Enforce policies', body: 'Block or require human approval for risky actions before they run in production.' },
              ].map((s, i, arr) => (
                <li key={s.num} className="flex gap-4 py-5 pl-8 ml-3 relative"
                  style={{ borderLeft: i < arr.length - 1 ? '2px solid #e5e7eb' : '2px solid transparent' }}>
                  <div className="absolute -left-[13px] top-5 w-[26px] h-[26px] rounded-full flex items-center justify-center flex-shrink-0 text-[11px] font-bold text-white" style={{ background: '#0f1117' }}>{s.num}</div>
                  <div>
                    <strong className="block text-[13px] font-semibold text-gray-900 mb-1">{s.title}</strong>
                    <p className="text-[13px] text-gray-400 m-0 leading-relaxed">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex-1">
            <div className="rounded-xl overflow-hidden" style={{ background: '#f8fafc', border: '1px solid #e5e7eb', boxShadow: '0 8px 40px rgba(0,0,0,0.08)' }}>
              <div className="text-white text-[12px] font-semibold px-4 py-3 tracking-wide flex items-center gap-2" style={{ background: '#0f1117' }}>
                <Shield size={12} /> Risk Analysis Preview
              </div>
              <div className="p-4 flex flex-col gap-3">
                <div className="bg-white border border-gray-100 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex flex-col gap-2 flex-1">
                      <div className="h-2 bg-gray-100 rounded-full" style={{ width: '65%' }} />
                      <div className="h-2 bg-gray-100 rounded-full opacity-50" style={{ width: '42%' }} />
                    </div>
                    <div className="w-11 h-11 rounded-full flex items-center justify-center text-[15px] font-extrabold border-2 border-current flex-shrink-0 ml-4" style={{ background: 'var(--critical-bg)', color: 'var(--critical)' }}>67</div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {PREVIEW_BARS.map(([label, color, w]) => (
                      <div key={label} className="flex items-center gap-3 text-[11px] text-gray-400">
                        <span className="w-[76px] flex-shrink-0">{label}</span>
                        <div className="flex-1 h-[5px] bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: w, background: color, opacity: 0.75 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-white border border-gray-100 rounded-lg px-4 py-3">
                  <div className="h-2 bg-gray-100 rounded-full mb-3" style={{ width: '48%' }} />
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide" style={{ background: 'var(--critical-bg)', color: 'var(--critical)' }}>critical</span>
                    <span className="text-[12px] text-gray-700 font-medium">PII Exfiltration</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide" style={{ background: 'var(--high-bg)', color: 'var(--high)' }}>high</span>
                    <span className="text-[12px] text-gray-700 font-medium">Unsupervised Refund</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex justify-between items-center px-10 py-5 border-t border-gray-100 flex-shrink-0">
          <button type="button" onClick={() => setStep(0)} className={backBtnClass}><ArrowLeft size={14} />Back</button>
          <button type="button" onClick={() => setStep(2)} className={primaryBtnClass} style={{ background: '#0f1117' }}>Continue<ArrowRight size={14} /></button>
        </div>
      </div>
    )
  }

  // ── Step 2: the account ───────────────────────────────────────────────────

  if (step === 2) {
    return (
      <AuthScreen step={2} footer={<>
        <button type="button" onClick={() => { setStep(1); setError(null) }} className={backBtnClass}><ArrowLeft size={14} />Back</button>
        <button type="submit" form="signup-account" disabled={loading} className={primaryBtnClass} style={{ background: '#0f1117' }}>
          {loading ? 'Creating account...' : 'Create account'}{!loading && <ArrowRight size={14} />}
        </button>
      </>}>
        {/* Keeps whatever was typed on the sign-in screen. Enter in either box
            is the same as "Create account". */}
        <form id="signup-account" noValidate onSubmit={(e) => { e.preventDefault(); void doCreateAccount() }} className="flex flex-col gap-4 w-full">
          <ScreenTitle title="Create your account" sub={`Use your work email. Your password needs at least ${PASSWORD_MIN} characters.`} />
          <div className="flex flex-col gap-[7px]">
            <label htmlFor="signup-email" className={labelClass}>Email</label>
            <input id="signup-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
          </div>
          <PasswordField id="signup-password" value={password} onChange={setPassword} autoComplete="new-password"
            shown={showPassword} onToggle={() => setShowPassword((s) => !s)} />
          {error && <ErrorNote text={error} />}
        </form>
      </AuthScreen>
    )
  }

  // ── Step 3: starter agents (the account exists by now) ───────────────────

  if (step === 3) {
    return (
      <AuthScreen step={3} footer={<>
        {/* No Back here: the account was made on the step before. The empty
            span keeps the buttons on the right. */}
        <span />
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate('/')} disabled={loading} className={secondaryBtnClass}>Skip for now</button>
          <button type="button" onClick={() => void doAddStarterAgents()} disabled={loading} className={primaryBtnClass} style={{ background: '#0f1117' }}>
            {loading ? 'Setting up...' : 'Get started'}{!loading && <ArrowRight size={14} />}
          </button>
        </div>
      </>}>
        <ScreenTitle title="What kind of agent are you working with?" sub="We'll pre-load the right tools and risk model. You can always add more later." />
        <div className="flex flex-col gap-2.5 w-full">
          {AGENT_TYPES.map((t) => {
            const sel = selectedTypes.includes(t.id)
            return (
              <label key={t.id} className="flex items-start gap-3.5 px-4 py-4 border-[1.5px] rounded-xl cursor-pointer transition-all duration-150"
                style={{ borderColor: sel ? '#0f1117' : '#e5e7eb', background: sel ? '#f9fafb' : '#ffffff', boxShadow: sel ? '0 0 0 3px rgba(15,17,23,0.06)' : 'none' }}>
                <div className="mt-0.5 w-[18px] h-[18px] rounded-[4px] flex items-center justify-center flex-shrink-0 border transition-all duration-150"
                  style={{ background: sel ? '#0f1117' : '#ffffff', borderColor: sel ? '#0f1117' : '#d1d5db' }}>
                  {sel && <Check size={11} strokeWidth={3} color="#ffffff" />}
                </div>
                <input type="checkbox" className="sr-only" checked={sel} onChange={() => toggleType(t.id)} aria-label={t.label} />
                <div className="flex flex-col gap-0.5">
                  <strong className="text-[13px] font-semibold text-gray-900">{t.label}</strong>
                  <span className="text-[13px] text-gray-400 leading-relaxed">{t.desc}</span>
                </div>
              </label>
            )
          })}
        </div>
      </AuthScreen>
    )
  }

  // ── Step 0: sign in ───────────────────────────────────────────────────────
  // The same layout as the sign-up steps. The email box is type="text" (not
  // "email") so the magic "demo" value isn't rejected by the browser;
  // inputMode still brings up the email keyboard.

  return (
    <AuthScreen
      topRight={<button type="button" onClick={() => { setStep(1); setError(null) }} disabled={loading} className={topBarBtnClass}>Sign up</button>}
      footer={<button type="button" onClick={doLogin} disabled={loading} className={backBtnClass}>Try demo account</button>}
    >
      <form noValidate onSubmit={handleLoginSubmit} className="flex flex-col gap-4 w-full">
        <ScreenTitle title="Welcome back" sub="Sign in to access your dashboard." />
        <div className="flex flex-col gap-[7px]">
          <label htmlFor="signin-email" className={labelClass}>Email</label>
          <input id="signin-email" type="text" inputMode="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
        </div>
        <PasswordField id="signin-password" value={password} onChange={setPassword} autoComplete="current-password"
          shown={showPassword} onToggle={() => setShowPassword((s) => !s)} />
        {error && <ErrorNote text={error} />}
        <button type="submit" disabled={loading} className={formSubmitClass} style={{ background: '#0f1117' }}>
          {loading ? 'Signing in...' : 'Sign in'}{!loading && <ArrowRight size={14} />}
        </button>
        {mailOn && (
          <a href="/login?for=prompts&mode=forgot" className="w-fit text-[13px] text-gray-500 hover:text-gray-900 transition-colors">
            Forgot password?
          </a>
        )}
      </form>
    </AuthScreen>
  )
}
