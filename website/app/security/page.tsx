import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import AuditChain from "@/components/security/AuditChain";
import SdkPayload from "@/components/security/SdkPayload";
import TenantWall from "@/components/security/TenantWall";
import KeyEnvelope from "@/components/security/KeyEnvelope";

/* Every line here is checked against the code:
   - audit log: backend/db.py audit_entry_hash + log_audit, /api/audit/verify in
     main.py, alembic 0007_audit_hash_chain (append-only trigger + its message)
   - SDK: sdk/arceo/_capture.py report_llm_call (payload shape, capture_prompts)
   - captured content: alembic 0014_llm_captures (separate, purgeable table)
   - tenant isolation: alembic 0002_rls_tenant_isolation (ENABLE + FORCE RLS,
     org_isolation predicate); the app runs as the restricted arceo_app role
   - credentials: backend/vault.py encrypt_credential (per-credential DEK,
     AES-256-GCM, 12-byte nonce, DEK wrapped by the master key); bcrypt in auth.py
   - prompt inbox: backend/prompts/sends.py (24h, delivered once, 7-day purge)
   - hosting: docs/DEPLOYMENT_CONTRACT.md §9 (Vercel + Neon Postgres), Dockerfile
   - review: docs/security/backend (2026-07-28), HIGH-001..004 fixed in PRs #124–#126 */

export const metadata: Metadata = {
  title: "Security",
  description:
    "How Arceo protects your data, with the code that does it: a tamper-evident audit log, row-level security between companies, per-key encryption, and an SDK that never sends your conversations.",
  alternates: { canonical: "/security" },
};

const HASH_CODE = `def audit_entry_hash(prev_hash, org_id, action, resource,
                     detail, user_id, user_email, timestamp):
    content = "|".join([
        prev_hash or "", org_id or "", action or "",
        resource or "", detail or "", str(user_id or ""),
        user_email or "", timestamp or "",
    ])
    return hashlib.sha256(content.encode()).hexdigest()`;

const TRIGGER_CODE = `CREATE TRIGGER trg_audit_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION _audit_append_only();`;

const RLS_CODE = `ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON agents USING (
     current_setting('app.current_org', true) IS NULL
  OR current_setting('app.current_org', true) = 'system'
  OR org_id = current_setting('app.current_org', true)
) WITH CHECK ( ...the same three lines... );`;

function Code({ children, label }: { children: string; label: string }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 font-mono text-[12px] text-ink-3">{label}</figcaption>
      <pre className="overflow-x-auto rounded-lg border bg-white p-4 font-mono text-[12.5px] leading-[1.7] text-ink-2">{children}</pre>
    </figure>
  );
}

export default function SecurityPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-12 sm:pt-20 sm:pb-16">
          <h1 className="max-w-[15ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[60px]">
            Security you can check yourself.
          </h1>
          <p className="mt-5 max-w-[600px] text-[17px] leading-relaxed text-ink-2">
            This page shows the code that protects your data, and lets you try the parts that can run in a browser. The
            audit log below uses Arceo&apos;s own hash function.
          </p>
        </section>

        {/* The centrepiece: try to tamper with the log. */}
        <section aria-labelledby="audit" className="border-y bg-white">
          <div className="container-site grid gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
            <div className="flex min-w-0 flex-col gap-6">
              <h2 id="audit" className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
                Nobody can quietly rewrite the audit log.
              </h2>
              <p className="text-[16px] leading-relaxed text-ink-2">
                Every change in Arceo adds a row: who did it, what changed, and when. Each row also stores a SHA-256 hash of
                its own contents joined to the hash of the row before it. Change one past entry and its hash no longer
                matches, so the check stops there and nothing after it can be proven.
              </p>
              <p className="text-[16px] leading-relaxed text-ink-2">
                Postgres also refuses to update or delete any row of the log, for every database account, Arceo&apos;s
                own included. Your admins can run the same check from the app at any time.
              </p>
              <Code label="backend/db.py">{HASH_CODE}</Code>
              <Code label="alembic 0007_audit_hash_chain">{TRIGGER_CODE}</Code>
            </div>
            <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
              <AuditChain />
              <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
                Six entries from a sample company, hashed in your browser with the function on the left.
              </p>
            </div>
          </div>
        </section>

        {/* What the SDK sends: text right, payload left, to break the rhythm. */}
        <section aria-labelledby="sdk" className="container-site grid gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
          <div className="order-2 min-w-0 lg:order-1">
            <SdkPayload />
          </div>
          <div className="order-1 flex min-w-0 flex-col gap-5 lg:order-2">
            <h2 id="sdk" className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
              The SDK reports usage. Your conversations stay with you.
            </h2>
            <p className="text-[16px] leading-relaxed text-ink-2">
              To forecast spend, Arceo&apos;s Python SDK sends one small report after each AI call: the model, the token
              counts, how long it took, and the roles and tool names involved. That is the whole message.
            </p>
            <p className="text-[16px] leading-relaxed text-ink-2">
              If you route calls through Arceo&apos;s proxy instead, Arceo does see the full request, because checking it
              is the point. That content goes to its own table, kept apart from the audit log so it can be deleted on
              request.
            </p>
          </div>
        </section>

        <section aria-labelledby="tenants" className="border-y bg-white">
          <div className="container-site py-14 sm:py-20">
            <h2 id="tenants" className="max-w-[22ch] text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
              The database itself keeps companies apart.
            </h2>
            <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-14">
              <div className="flex min-w-0 flex-col gap-5">
                <p className="text-[16px] leading-relaxed text-ink-2">
                  Each request sets the signed-in company on its database connection. Row-level security on every
                  company-owned table then filters by it, so a query that forgets its company filter still can&apos;t read another
                  company&apos;s rows. Asking for one by its id returns not found.
                </p>
                <p className="text-[16px] leading-relaxed text-ink-2">
                  The policy is forced, which binds the table owner too, and the app connects as a restricted account
                  rather than the owner. The two wider lines are for Arceo&apos;s own background jobs, which run without
                  a signed-in company.
                </p>
                <Code label="alembic 0002_rls_tenant_isolation, for the agents table">{RLS_CODE}</Code>
              </div>
              <div className="min-w-0">
                <TenantWall />
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="keys" className="container-site py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <div className="flex min-w-0 flex-col gap-5">
              <h2 id="keys" className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
                Each key you give us gets its own lock.
              </h2>
              <p className="text-[16px] leading-relaxed text-ink-2">
                When you add a key for Stripe, Anthropic or anything else, Arceo makes a fresh 256-bit key just for it,
                encrypts your key with AES-256-GCM, and locks that fresh key with a master key kept outside the database.
                If one data key ever leaked, it would open one credential.
              </p>
              <p className="text-[16px] leading-relaxed text-ink-2">Your Arceo password is stored as a bcrypt hash.</p>
            </div>
            <div className="min-w-0 lg:pt-2">
              <KeyEnvelope />
            </div>
          </div>
        </section>

        <section aria-labelledby="rest" className="border-t bg-white">
          <div className="container-site grid gap-8 py-14 sm:py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <h2 id="rest" className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Also worth knowing</h2>
            <dl className="divide-y border-y">
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Hosting</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  The hosted app runs on Vercel with data in Postgres on Neon. You can also run the same product inside
                  your own network from our Docker image.
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Prompts you send</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  A prompt sent from the library to your coding agent waits up to 24 hours, is handed over once, and is
                  deleted a week after it expires.
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Last review</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  A security review of the backend in July 2026 found no critical issues. The four high-severity findings
                  were fixed in the days after.
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="container-site flex flex-col gap-5 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-16">
          <p className="max-w-[560px] text-[18px] leading-relaxed text-ink">
            We send the full July 2026 review to anyone evaluating Arceo.
          </p>
          <Button asChild className="h-11 w-fit px-5 text-[15px]">
            <Link href="/book-demo">Ask for the report</Link>
          </Button>
        </section>
      </main>
      <Footer />
    </>
  );
}
