import { RotateCcw } from 'lucide-react'

import type { EditChecklistItem } from '../../lib/editTypes'

/** The deliverables with editable dates. Dependencies are shown, not editable. */
export function ClientChecklist({
  items,
  editable,
  dates,
  onChange,
  onRevert,
}: {
  items: EditChecklistItem[]
  editable: boolean
  dates: Record<string, string>
  onChange: (id: string, value: string) => void
  onRevert: (id: string) => void
}) {
  if (items.length === 0) return null

  return (
    <section className="border-t border-line py-5">
      <h2 className="font-display text-xl leading-tight font-medium tracking-[-0.02em] text-ink">Deliverables and dates</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Change a date if you know a better one. The order of work is set by your freelancer.</p>

      <ul className="mt-3 divide-y divide-line border-t border-line">
        {items.map((item) => {
          const value = dates[item.id] ?? item.date ?? ''
          const changed = value !== (item.date ?? '')
          return (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 text-sm font-medium text-ink">{item.title}</span>
                <label className="flex items-center gap-2 text-[0.6875rem] text-muted">
                  <span className="shrink-0">Date</span>
                  <input
                    type="date"
                    value={value}
                    onChange={(event) => onChange(item.id, event.target.value)}
                    readOnly={!editable}
                    aria-label={`Date for ${item.title}`}
                    className="min-h-11 rounded-md border border-line bg-white px-2 text-xs text-ink outline-none focus-visible:border-clay read-only:bg-mist/40 read-only:text-muted"
                  />
                </label>
                {changed && (
                  <button
                    type="button"
                    onClick={() => onRevert(item.id)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-[0.6875rem] font-semibold text-muted hover:text-ink"
                  >
                    <RotateCcw className="size-3" aria-hidden /> Revert
                  </button>
                )}
              </div>
              {changed && item.date && <p className="mt-1 text-[0.6875rem] text-muted">Before: {item.date}</p>}
              {item.dependsOn && item.dependsOn.length > 0 && (
                <p className="mt-1 text-[0.6875rem] text-muted">Starts after: {item.dependsOn.join(', ')}</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
