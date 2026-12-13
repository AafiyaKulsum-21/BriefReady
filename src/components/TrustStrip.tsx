import { Check } from 'lucide-react'
import { Link } from 'react-router'

import { Container } from './Bits'

const POINTS = [
  {
    title: 'Rules, not guesses',
    text: 'Every line points back to a sentence the client wrote. No model fills the gaps.',
  },
  {
    title: 'Your text stays in the browser',
    text: 'The brief is built on your device and saved in this browser. It is not stored on a server.',
  },
  {
    title: 'No cookies, no ad trackers',
    text: 'Five simple counts, no account and no profile. You can turn them off at any time.',
  },
]

/** The short, checkable claims on the landing page. Keep them true. */
export function TrustStrip() {
  return (
    <section aria-label="How BriefReady treats your work" className="border-b border-line bg-white/60">
      <Container className="grid gap-5 py-6 sm:grid-cols-3 sm:gap-8 sm:py-7">
        {POINTS.map((point) => (
          <div key={point.title} className="flex gap-2.5">
            <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-ink">{point.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{point.text}</p>
            </div>
          </div>
        ))}
        <p className="text-xs text-muted sm:col-span-3">
          <Link to="/privacy" className="underline decoration-line underline-offset-4 hover:text-ink">
            Read what is counted and how to turn it off
          </Link>
        </p>
      </Container>
    </section>
  )
}
