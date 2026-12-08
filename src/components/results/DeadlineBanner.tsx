import { CalendarClock, Quote } from 'lucide-react'

import { cx } from '../../lib/cx'
import { deadlineKindLabel, describeDeadline, type Deadline } from '../../lib/deadline'
import type { Citation } from './OriginalPanel'

const TONES = {
  bad: 'border-l-bad text-ink',
  warn: 'border-l-warn text-ink',
  indigo: 'border-l-indigo text-ink',
  neutral: 'border-l-line-strong text-ink',
} as const

const ICONS = {
  bad: 'text-bad',
  warn: 'text-warn-ink',
  indigo: 'text-indigo',
  neutral: 'text-muted',
} as const

export function DeadlineBanner({ deadline, onCite }: { deadline: Deadline; onCite: (citation: Citation) => void }) {
  const status = describeDeadline(deadline)

  return (
    <div
      role="status"
      className={cx('flex flex-col gap-3 border-y border-l-2 border-line py-3 pl-3 sm:flex-row sm:items-center sm:justify-between', TONES[status.tone])}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={cx('mt-0.5 inline-flex size-4 shrink-0 items-center justify-center', ICONS[status.tone])}>
          <CalendarClock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-display text-lg font-medium tracking-[-0.01em]">{status.short}</span>
            <span className="text-xs font-medium text-muted">
              {deadlineKindLabel(deadline.kind, deadline.needsConfirmation)} · {deadline.label}
            </span>
          </p>
          <button
            type="button"
            onClick={() => onCite({ start: deadline.quoteStart, end: deadline.quoteEnd })}
            className="mt-1 flex max-w-full items-center gap-1.5 text-left text-xs text-muted transition-colors hover:text-ink"
            title="Highlight this date in the original request"
          >
            <Quote className="size-3 shrink-0" aria-hidden />
            <span className="truncate italic">“{deadline.quote}”</span>
            <span className="shrink-0 font-semibold underline underline-offset-2">Show in request</span>
          </button>
        </div>
      </div>
      <p className="shrink-0 text-[0.6875rem] font-medium opacity-70 sm:text-right">
        {deadline.needsConfirmation ? 'Needs confirmation' : 'Detected from the client’s request'}
      </p>
    </div>
  )
}
