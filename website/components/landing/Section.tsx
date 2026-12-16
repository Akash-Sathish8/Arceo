/* One part of the homepage: a small label, a headline, an optional line and
   buttons, then the part's walk-through. The id is what the top bar's links
   jump to; scroll-mt keeps the headline clear of the 64px sticky bar. */

export default function Section({
  id,
  label,
  title,
  body,
  actions,
  children,
}: {
  id: string;
  label: string;
  title: React.ReactNode;
  body?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16 border-t">
      <div className="container-site pt-14 pb-16 sm:pt-20 sm:pb-24">
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">{label}</p>
        <h2
          id={`${id}-title`}
          className="mt-3 max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]"
        >
          {title}
        </h2>
        {body && <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">{body}</p>}
        {actions && <div className="mt-7 flex flex-wrap gap-3">{actions}</div>}
        <div className="mt-10 sm:mt-12">{children}</div>
      </div>
    </section>
  );
}
