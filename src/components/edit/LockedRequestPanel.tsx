import { Lock } from 'lucide-react'
import { useState } from 'react'

/** The client's own request, shown for reference and never editable. */
export function LockedRequestPanel({ text }: { text: string }) {
  const [open, setOpen] = useState(false)

  return (
    <section className="mt-6 rounded-lg border border-line bg-white/60">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="locked-request"
        className="flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left"
      >
        <Lock className="size-3.5 shrink-0 text-muted" aria-hidden />
        <span className="text-sm font-semibold text-ink">Your original request (locked)</span>
        <span className="ml-auto text-[0.6875rem] text-muted">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div id="locked-request" className="border-t border-line px-4 py-3">
          <textarea
            readOnly
            value={text}
            rows={Math.min(12, Math.max(3, Math.ceil(text.length / 60)))}
            aria-label="Your original request, read only"
            className="w-full resize-y rounded-sm border border-line bg-paper px-3 py-2 text-sm leading-relaxed break-words text-muted outline-none"
          />
          <p className="mt-1.5 text-[0.6875rem] text-muted">This is what your freelancer received. It cannot be changed here.</p>
        </div>
      )}
    </section>
  )
}
