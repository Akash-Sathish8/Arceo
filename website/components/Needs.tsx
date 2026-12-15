import { Check } from "lucide-react";

/* "What you need": the short list under each page's headline, so a reader
   knows the cost of starting before they read how it works. */

export default function Needs({ items }: { items: React.ReactNode[] }) {
  return (
    <div className="mt-7 max-w-[540px]">
      <h2 className="text-[14px] font-semibold text-ink">What you need</h2>
      <ul className="mt-2.5 flex flex-col gap-2">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2.5 text-[15px] leading-snug text-ink-2">
            <Check className="mt-[3px] size-4 shrink-0 text-ink-3" strokeWidth={2.25} aria-hidden />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
