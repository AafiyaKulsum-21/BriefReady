import { RotateCcw } from 'lucide-react'
import { useState } from 'react'

import type { EditDecision } from '../../lib/editTypes'

/**
 * One open decision in client mode. Settled wording stays neutral; the answer
 * field is the one thing highlighted as "Needs your input".
 */
export function ClientEditableDecision({
  decision,
  index,
  editable,
  value,
  onChange,
  onRevert,
}: {
  decision: EditDecision
  index: number
  editable: boolean
  value: string
  onChange: (value: string) => void
  onRevert: () => void
}) {
  const [showOriginal, setShowOriginal] = useState(false)
  const original = decision.value ?? ''
  const changed = value.trim() !== original.trim()

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-xs text-clay tabular-nums">{String(index + 1).padStart(2, '0')}</span>
        <span className="inline-flex items-center gap-1 border-l-2 border-warn py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.12em] text-warn-ink uppercase">
          Needs your input
        </span>
        {changed && (
          <>
            <span className="inline-flex items-center gap-1 border-l-2 border-clay py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">
              Changed
            </span>
            <button
              type="button"
              onClick={onRevert}
              className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1.5 text-[0.6875rem] font-semibold text-muted transition-colors hover:text-ink"
            >
              <RotateCcw className="size-3" aria-hidden /> Revert
            </button>
          </>
        )}
      </div>

      <label className="mt-2 block">
        <span className="text-[0.9375rem] leading-relaxed font-medium text-ink">{decision.q}</span>
        {decision.why && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{decision.why}</span>}
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={!editable}
          rows={2}
          maxLength={2000}
          placeholder={editable ? 'Type your answer here' : 'Your freelancer will ask you about this separately.'}
          className="mt-2 w-full resize-y rounded-md border border-warn/60 bg-white px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay read-only:bg-mist/40 read-only:text-muted"
        />
      </label>

      {changed && original.trim() && (
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setShowOriginal((current) => !current)}
            aria-expanded={showOriginal}
            className="inline-flex min-h-8 items-center rounded-sm px-1 text-[0.6875rem] font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
          >
            {showOriginal ? 'Hide original' : 'See original'}
          </button>
          {showOriginal && <p className="mt-1 border-l-2 border-line pl-2 text-xs leading-relaxed text-muted">Before: {original}</p>}
        </div>
      )}
    </li>
  )
}
