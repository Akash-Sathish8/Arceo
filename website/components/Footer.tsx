import Link from "next/link";
import { LogoWordmark } from "./Logo";
import { APP_URL } from "@/lib/site";

export default function Footer() {
  return (
    <footer className="mt-auto border-t bg-white">
      <div className="container-site flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <LogoWordmark height={14} title="Arceo" />
          <span className="text-[13px] text-ink-3">© {new Date().getFullYear()} Arceo</span>
          {/* claudeai.directory's listing badge, as their page gives it. Their check looks
              for this link on arceoai.app, so keep it in the server-rendered footer. */}
          <a href="https://www.claudeai.directory/launches/arceo" target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element -- their hosted SVG, used as given */}
            <img src="https://www.claudeai.directory/badge/arceo" alt="Arceo - Listed on Claude AI Directory" width="220" height="54" />
          </a>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-ink-2">
          <Link href="/#prompts" className="hover:text-ink">Prompts</Link>
          <Link href="/#security" className="hover:text-ink">Security</Link>
          <Link href="/#cost" className="hover:text-ink">Cost</Link>
          <Link href="/github-action" className="hover:text-ink">GitHub Action</Link>
          <Link href="/book-demo" className="hover:text-ink">Book a demo</Link>
          <Link href="/trust" className="hover:text-ink">Trust</Link>
          <Link href="/subprocessors" className="hover:text-ink">Subprocessors</Link>
          {APP_URL && <a href={`${APP_URL}/login`} className="hover:text-ink">Sign in</a>}
        </nav>
      </div>
    </footer>
  );
}
