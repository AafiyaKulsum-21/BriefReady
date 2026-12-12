import { ArrowRight } from 'lucide-react'

/**
 * The running count of edits, plus the two actions the client needs. It stays
 * on screen so the count is never missed on a phone.
 */
export function ChangeBar({
  count,
  onReview,
  onCreate,
}: {
  count: number
  onReview: () => void
  onCreate: () => void
}) {
  return (
    <div className="sticky bottom-0 z-30 mt-6 border-t border-line bg-paper/95 px-1 py-3 backdrop-blur print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium text-muted tabular-nums" aria-live="polite">
          {count === 0 ? 'No changes yet' : `${count} change${count === 1 ? '' : 's'} so far`}
        </p>
        <button
          type="button"
          onClick={onReview}
          className="ml-auto inline-flex min-h-11 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
        >
          Review my changes
        </button>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-ink px-4 text-xs font-semibold text-paper transition-colors hover:bg-indigo"
        >
          Create my return link <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  )
}
