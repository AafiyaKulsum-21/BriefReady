import { RotateCcw } from 'lucide-react'
import { useState } from 'react'

import type { EditSection } from '../../lib/editTypes'

/**
 * One brief section in client mode. Settled text carries the "From your
 * request" label; open points become small highlighted fields. The freelancer's
 * wording is shown beside a client change, never replaced silently.
 */
export function ClientEditableSection({
  section,
  index,
  editableSection,
  editableGaps,
  editableNote,
  body,
  gapValues,
  note,
  onBody,
  onBodyRevert,
  onGap,
  onGapRevert,
  onNote,
}: {
  section: EditSection
  index: number
  editableSection: boolean
  editableGaps: boolean
  editableNote: boolean
  body: string
  gapValues: Record<string, string>
  note: string
  onBody: (value: string) => void
  onBodyRevert: () => void
  onGap: (id: string, value: string) => void
  onGapRevert: (id: string) => void
  onNote: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const bodyChanged = body.trim() !== section.body.trim()
  const gaps = section.gaps ?? []

  return (
    <section id={`edit-${section.id}`} className="scroll-mt-24 border-t border-line py-5">
      <div className="flex items-start gap-3">
        <span className="w-6 shrink-0 pt-1 font-display text-xs text-clay tabular-nums">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl leading-tight font-medium tracking-[-0.02em] text-ink">{section.title}</h2>
            {section.settled && (
              <span className="inline-flex items-center border-l-2 border-ok py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.1em] text-ok uppercase">
                From your request
              </span>
            )}
            {bodyChanged && (
              <span className="inline-flex items-center border-l-2 border-clay py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.1em] text-clay uppercase">
                Changed
              </span>
            )}
          </div>

          {section.quote && (
            <p className="mt-1 text-xs leading-relaxed text-muted italic">“{section.quote}”</p>
          )}

          {editing ? (
            <textarea
              value={body}
              onChange={(event) => onBody(event.target.value)}
              rows={Math.min(10, Math.max(3, Math.ceil(body.length / 60)))}
              maxLength={8000}
              aria-label={`${section.title} text`}
              className="mt-2 w-full resize-y rounded-md border border-line bg-white px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay"
            />
          ) : (
            <p className="mt-2 text-[0.875rem] leading-relaxed text-muted">{body || 'Nothing written here yet.'}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {editableSection && (
              <button
                type="button"
                onClick={() => setEditing((current) => !current)}
                className="inline-flex min-h-8 items-center rounded-sm px-1 text-xs font-semibold text-clay underline decoration-line underline-offset-4 hover:text-clay-ink"
              >
                {editing ? 'Done editing' : 'Edit this section'}
              </button>
            )}
            {bodyChanged && (
              <>
                <button
                  type="button"
                  onClick={onBodyRevert}
                  className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-[0.6875rem] font-semibold text-muted hover:text-ink"
                >
                  <RotateCcw className="size-3" aria-hidden /> Revert
                </button>
                <span className="text-[0.6875rem] text-muted">Before: {section.body}</span>
              </>
            )}
            {editableNote && (
              <button
                type="button"
                onClick={() => setNoteOpen((current) => !current)}
                aria-expanded={noteOpen}
                className="ml-auto inline-flex min-h-8 items-center rounded-sm px-1 text-xs font-semibold text-muted hover:text-ink"
              >
                {noteOpen ? 'Hide note' : note.trim() ? 'Edit note' : 'Add a note'}
              </button>
            )}
          </div>

          {noteOpen && editableNote && (
            <label className="mt-2 block">
              <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">A note beside this section</span>
              <textarea
                value={note}
                onChange={(event) => onNote(event.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Anything you want to explain, in your own words."
                className="mt-1 w-full resize-y rounded-md border border-line bg-white px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay"
              />
            </label>
          )}

          {gaps.length > 0 && (
            <ul className="mt-3 space-y-3">
              {gaps.map((gap) => {
                const value = gapValues[gap.id] ?? ''
                const changed = value.trim().length > 0
                return (
                  <li key={gap.id} className="border-l-2 border-warn pl-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-warn-ink uppercase">Needs your input</span>
                      {changed && (
                        <>
                          <span className="text-[0.625rem] font-semibold tracking-[0.1em] text-clay uppercase">Changed</span>
                          <button
                            type="button"
                            onClick={() => onGapRevert(gap.id)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-[0.6875rem] font-semibold text-muted hover:text-ink"
                          >
                            <RotateCcw className="size-3" aria-hidden /> Revert
                          </button>
                        </>
                      )}
                    </div>
                    <label className="mt-1 block">
                      <span className="text-xs leading-relaxed text-muted">
                        {gap.label || 'We still need your input here.'}
                      </span>
                      <input
                        value={value}
                        onChange={(event) => onGap(gap.id, event.target.value)}
                        readOnly={!editableGaps}
                        maxLength={2000}
                        placeholder={editableGaps ? 'Type the detail here' : 'Your freelancer will ask you about this.'}
                        className="mt-1 min-h-11 w-full rounded-md border border-warn/60 bg-white px-3 text-sm text-ink outline-none focus-visible:border-clay read-only:bg-mist/40 read-only:text-muted"
                      />
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
