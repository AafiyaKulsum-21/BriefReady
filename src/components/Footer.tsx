import { Link } from 'react-router'

import { Container, Logo } from './Bits'

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line print:hidden">
      <Container className="grid gap-10 py-12 lg:grid-cols-[1.4fr_0.8fr_1fr] lg:gap-16">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">
            A working brief before the work starts. Paste the client’s words, answer the gaps, and quote from the same document.
          </p>
        </div>
        <div>
          <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-muted uppercase">The product</p>
          <ul className="mt-4 space-y-2.5 text-sm text-muted">
            <li>
              <Link to="/#how" className="transition-colors hover:text-ink">
                How it works
              </Link>
            </li>
            <li>
              <Link to="/#features" className="transition-colors hover:text-ink">
                What comes back
              </Link>
            </li>
            <li>
              <Link to="/#faq" className="transition-colors hover:text-ink">
                Questions
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-muted uppercase">What it will not do</p>
          <ul className="mt-4 space-y-2.5 text-sm text-muted">
            <li>It will not invent a requirement.</li>
            <li>It will not hide a missing decision.</li>
            <li>It will not send your text to any third-party service.</li>
          </ul>
        </div>
      </Container>
      <Container className="flex flex-col gap-2 border-t border-line py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>BriefReady, built for the person who has to quote the work.</p>
        <p>Drafts stay in this browser. No account and no server storage.</p>
      </Container>
    </footer>
  )
}
