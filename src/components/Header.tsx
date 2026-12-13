import { Link, useLocation } from 'react-router'

import { useStore } from '../lib/session'
import { Container, Logo } from './Bits'
import { useHeaderActions } from './HeaderSlot'
import { ReminderBell } from './ReminderBell'

const NAV = [
  { href: '/#how', label: 'How it works' },
  { href: '/#features', label: 'What comes back' },
  { href: '/#faq', label: 'FAQ' },
]

export function Header() {
  const { pathname } = useLocation()
  const onBrief = pathname === '/brief'
  const briefActions = useHeaderActions()
  // A new request starts from an empty box, so the saved draft is dropped here.
  const { reset } = useStore()

  return (
    <header className="sticky top-0 z-50 border-t-[3px] border-b border-t-clay border-b-line bg-paper print:hidden">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link to="/" aria-label="BriefReady home" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-clay">
          <Logo />
        </Link>

        {onBrief ? (
          <nav
            aria-label="Brief actions"
            className="no-scrollbar -mr-1 flex min-w-0 flex-1 items-center justify-end gap-2 overflow-x-auto px-1 sm:mr-0 sm:gap-3"
          >
            {briefActions}
            {briefActions && <span aria-hidden className="hidden h-5 w-px bg-line sm:block" />}
            <ReminderBell />
            <Link
              to="/"
              onClick={() => reset()}
              className="hidden text-[13px] font-medium text-muted underline decoration-line underline-offset-4 transition-colors hover:text-ink hover:decoration-clay sm:inline"
            >
              Start a new request
            </Link>
          </nav>
        ) : (
          <>
            <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
              {NAV.map((item) => (
                <Link key={item.href} to={item.href} className="text-[13px] font-medium text-muted transition-colors hover:text-ink">
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="flex items-center gap-2 sm:gap-3">
              <ReminderBell />
              <Link
                to="/#request"
                className="hidden h-10 items-center justify-center rounded-md bg-ink px-4 text-[13px] font-semibold tracking-[0.01em] text-paper transition-colors hover:bg-indigo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay sm:inline-flex sm:px-5"
              >
                Paste a request
              </Link>
            </div>
          </>
        )}
      </Container>
    </header>
  )
}
