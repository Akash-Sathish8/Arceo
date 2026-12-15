import type { Metadata } from "next";

// The page itself is a client component and cannot export metadata, so the
// route's title/description live here.
export const metadata: Metadata = {
  // Bare title — the root layout's template appends "· Arceo".
  title: "Book a demo",
  description:
    "Bring one AI agent or prompt. In 30 minutes we show you what it could break and what it will cost each month.",
  alternates: { canonical: "/book-demo" },
};

export default function BookDemoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
