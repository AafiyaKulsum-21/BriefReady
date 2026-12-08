import { ChevronDown, Quote, X } from 'lucide-react'
import { useState } from 'react'

import { CopyButton } from '../Bits'
import { formatTimestamp } from '../../lib/format'
import { cx } from '../../lib/cx'

export type Citation = { start: number; end: number }

export function OriginalPanel({
  text,
  active,
  onClear,
  analyzedAt,
}: {
  text: string
  active: Citation | null
  onClear: () => void
  analyzedAt: string
}) {
  const [open, setOpen] = useState(true)

  let before = text
  let middle = ''
  let after = ''
  if (active && active.start >= 0 && active.end > active.start && active.end <= text.length) {
    before = text.slice(0, active.start)
    middle = text.slice(active.start, active.end)
    after = text.slice(active.end)
  }

  return (
    <aside id="original-panel" className="order-2 scroll-mt-24 print:hidden lg:order-1 lg:sticky lg:top-24">
      <div className="border-y border-line">
        <div className="flex items-center justify-between gap-2 border-b border-line px-0 py-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-medium text-ink">Original request</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-[0.6875rem] text-muted">
              <span className="inline-flex size-1.5 rounded-full bg-ok" aria-hidden />
              Verbatim · never edited
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <CopyButton text={text} label="Copy" tone="quiet" icon={false} />
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="original-text"
              className="inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors hover:bg-mist hover:text-ink"
            >
              <ChevronDown className={cx('size-4 transition-transform', !open && '-rotate-90')} aria-hidden />
              <span className="sr-only">{open ? 'Collapse original request' : 'Expand original request'}</span>
            </button>
          </div>
        </div>

        {open && (
          <div className="px-0 py-4">
            {active && middle ? (
              <button
                type="button"
                onClick={onClear}
                className="mb-2 inline-flex items-center gap-1 border-l-2 border-warn py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.08em] text-warn-ink uppercase"
              >
                <Quote className="size-3" aria-hidden /> Highlighted source
                <X className="size-3" aria-hidden />
              </button>
            ) : null}
            <div id="original-text" className="max-h-[46vh] overflow-y-auto overscroll-contain pr-1 text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-ink lg:max-h-[calc(100vh-19rem)]">
              {before}
              {middle && (
                <mark className="bg-warn-soft/70 px-0.5 text-ink decoration-warn decoration-2 underline-offset-2">
                  {middle}
                </mark>
              )}
              {after}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[0.6875rem] text-muted">
              <span>{text.length.toLocaleString()} characters</span>
              {analyzedAt && <span>Analyzed {formatTimestamp(analyzedAt)}</span>}
            </div>
          </div>
        )}
      </div>
      <p className="mt-2 px-1 text-[0.6875rem] leading-relaxed text-muted">
        Click any quote in the analysis to highlight it here. Quotes are copied from this text, not paraphrased.
      </p>
    </aside>
  )
}
