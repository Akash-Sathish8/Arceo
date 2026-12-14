/* The stored layout of one credential, from backend/vault.py encrypt_credential:
   a fresh 32-byte data key per credential, AES-256-GCM with a 12-byte nonce,
   the data key wrapped by the master key. Widths are to scale for a short key. */

const PARTS = [
  { name: "Wrapped data key", bytes: "60 bytes", note: "Your credential's own 256-bit key, locked by the master key.", grow: 60, tone: "bg-[#e4e4e7]" },
  { name: "Nonce", bytes: "12 bytes", note: "New for every encryption.", grow: 12, tone: "bg-[#d4d4d8]" },
  { name: "Ciphertext + tag", bytes: "≈ 80 bytes", note: "The key you gave us, sealed. The 16-byte tag fails on any change.", grow: 80, tone: "bg-[#27272a]" },
];

export default function KeyEnvelope() {
  return (
    <figure className="rounded-lg border bg-white p-4 sm:p-5">
      <div className="flex h-10 overflow-hidden rounded-md border" aria-hidden="true">
        {PARTS.map((p) => (
          <div key={p.name} className={p.tone} style={{ flexGrow: p.grow }} />
        ))}
      </div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-[repeat(3,minmax(0,1fr))]">
        {PARTS.map((p) => (
          <div key={p.name}>
            <dt className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
              <span className={`size-2.5 shrink-0 rounded-sm border ${p.tone}`} />
              {p.name}
              <span className="font-normal text-ink-3">{p.bytes}</span>
            </dt>
            <dd className="mt-1 text-[13px] leading-relaxed text-ink-3">{p.note}</dd>
          </div>
        ))}
      </dl>
      <figcaption className="mt-4 border-t pt-3 text-[13px] text-ink-3">
        One stored Stripe key, as its bytes sit in Postgres.
      </figcaption>
    </figure>
  );
}
