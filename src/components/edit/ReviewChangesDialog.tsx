import { Inbox, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useToast } from '../Toast'
import { useModalFocus } from './useModalFocus'

import { decodeReply } from '../../lib/answerCodec'
import { decodeReturn } from '../../lib/editCodec'
import { applyMerge, planMerge, previewReadiness, type MergeChoice, type MergeRow } from '../../lib/editMerge'
import { describeEditFailure, type EditReturnPayload } from '../../lib/editTypes'
import { useStore } from '../../lib/session'
import type { Draft } from '../../lib/types'
import { wordDiff } from '../../lib/wordDiff'

const GROUP_ORDER = ['Open decisions', 'Open points', 'Sections', 'Checklist dates', 'Notes']

const SITUATION_LABEL: Record<MergeRow['situation'], string> = {
  clean: 'Ready to accept',
  already: 'Already in your brief',
  conflict: 'You changed this too',
  unchanged: 'No change',
  orphan: 'Could not be matched',
  add: 'Will add a note',
}

const SITUATION_TONE: Record<MergeRow['situation'], string> = {
  clean: 'text-ok',
  already: 'text-muted',
  conflict: 'text-warn-ink',
  unchanged: 'text-muted',
  orphan: 'text-bad',
  add: 'text-indigo',
}

function defaultChoices(rows: MergeRow[]): Record<string, MergeChoice> {
  const choices: Record<string, MergeChoice> = {}
  for (const row of rows) {
    // Never overwrite the freelancer's newer work by default, and never accept
    // a conflict without a deliberate choice.
    if (row.situation === 'clean' || row.situation === 'add') choices[row.key] = { action: 'accept' }
    else choices[row.key] = { action: 'decline' }
  }
  return choices
}

/** The client's wording with changed words marked, never rendered as HTML. */
function ChangedText({ from, to }: { from: string; to: string }) {
  return (
    <p className="mt-1 text-xs leading-relaxed text-ink">
      {wordDiff(from, to).map((part, index) =>
        part.changed ? (
          <mark key={index} className="bg-warn-soft text-ink">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
  )
}

/**
 * The freelancer's import flow: paste a return code, review every change next
 * to the current draft, then apply. A return link opens straight into the
 * review, and nothing touches the draft before the freelancer confirms.
 */
type PanelProps = {
  /** The Share menu draws the trigger, so the dialog hides its own button. */
  hideTrigger?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** A code handed over from the other import dialog, filled in on open. */
  initialCode?: string
  onCodeTaken?: () => void
  /** The pasted code is a client-answers code: open the other dialog with it. */
  onSwitch?: (target: 'answers', code: string) => void
}

export function ImportClientEdits({
  hideTrigger = false,
  open: openProp,
  onOpenChange,
  initialCode = '',
  onCodeTaken,
  onSwitch,
}: PanelProps = {}) {
  const { session, setDraft } = useStore()
  const toast = useToast()
  const draft = session?.draft ?? null

  const [internalOpen, setInternalOpen] = useState(false)
  const open = openProp ?? internalOpen
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInternalOpen(next)
    onOpenChange?.(next)
  }
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [wrongKind, setWrongKind] = useState(false)
  const [reply, setReply] = useState<EditReturnPayload | null>(null)
  const [choices, setChoices] = useState<Record<string, MergeChoice>>({})
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [snapshot, setSnapshot] = useState<Draft | null>(null)
  const [done, setDone] = useState('')

  const plan = useMemo(() => (draft && reply ? planMerge(draft, reply, draft.editLinks) : null), [draft, reply])
  const dialogRef = useModalFocus(open, () => setOpen(false))

  const examine = (raw: string, current: Draft | null) => {
    setDone('')
    if (!current) {
      setError('Open the brief these edits belong to first, then paste the code again.')
      return
    }
    const decoded = decodeReturn(raw)
    if (!decoded.ok) {
      setReply(null)
      // Both codes share a prefix, so the payload says which one it is. Point
      // to the right dialog instead of repeating a decode error.
      setWrongKind(decodeReply(raw).ok)
      setError(describeEditFailure(decoded.reason))
      return
    }
    setWrongKind(false)
    const nextPlan = planMerge(current, decoded.value, current.editLinks)
    setReply(decoded.value)
    setChoices(defaultChoices(nextPlan.rows))
    setEditing({})
    setError('')
  }

  // A return link opens straight into the review screen.
  useEffect(() => {
    // The hash key is `e`: the answer-link feature already claims `r` here.
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const raw = params.get('e')?.trim() || null
    if (!raw) return
    setOpen(true)
    setCode(raw)
    examine(raw, session?.draft ?? null)
    window.history.replaceState(null, '', window.location.pathname)
    // Runs once: opening a return link is a one-off event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const close = () => {
    setOpen(false)
    setCode('')
    setError('')
    setWrongKind(false)
    setReply(null)
    setChoices({})
    setEditing({})
    setSnapshot(null)
    setDone('')
  }

  const apply = () => {
    if (!draft || !reply || !plan) return
    const before = draft
    const result = applyMerge(draft, reply, plan, choices)
    setDraft(result.draft)
    setSnapshot(before)
    setDone(
      `${result.applied} change${result.applied === 1 ? '' : 's'} applied${result.declined > 0 ? `, ${result.declined} declined` : ''}. Your brief is now ${result.draft.analysis.readiness}% ready.`,
    )
    toast(`${result.applied} client change${result.applied === 1 ? '' : 's'} applied`)
  }

  const undo = () => {
    if (!snapshot) return
    setDraft(snapshot)
    setSnapshot(null)
    setDone('Import undone. The draft is back to how it was.')
    toast('Draft restored')
  }

  // A code handed over from the other dialog is filled in when it opens.
  useEffect(() => {
    if (!open || !initialCode) return
    setCode(initialCode)
    onCodeTaken?.()
    // Fires once per handed-over code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode])

  const preview = draft && reply && plan ? previewReadiness(draft, reply, plan, choices) : null
  const rows = plan?.rows ?? []
  const groups = GROUP_ORDER.map((group) => ({ group, rows: rows.filter((row) => row.group === group) })).filter(
    (entry) => entry.rows.length > 0,
  )

  const decide = (row: MergeRow, action: MergeChoice['action']) => {
    setChoices((current) => ({ ...current, [row.key]: { action, text: current[row.key]?.text } }))
  }

  const acceptAllClean = () => {
    setChoices((current) => {
      const next = { ...current }
      for (const row of rows) {
        if (row.situation === 'clean' || row.situation === 'add') next[row.key] = { action: 'accept', text: next[row.key]?.text }
      }
      return next
    })
  }

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="The client changed the brief. Paste the change code they sent."
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
        >
          <Inbox className="size-3.5" aria-hidden /> Import client changes
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 sm:items-center sm:p-6 print:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close()
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-edit-title"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-xl bg-paper p-5 shadow-xl sm:rounded-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client changes</p>
                <h2 id="import-edit-title" className="mt-1 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                  Review client changes
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  The client changed the brief text on your edit link. Accept or decline each change.
                </p>
                {plan && (
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    {rows.length} change{rows.length === 1 ? '' : 's'} from your client.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={close}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-mist hover:text-ink"
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">Close</span>
              </button>
            </div>

            {done ? (
              <div className="mt-5 border-t border-line pt-4">
                <p className="text-sm leading-relaxed text-ink">{done}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {snapshot && (
                    <button
                      type="button"
                      onClick={undo}
                      className="inline-flex h-9 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
                    >
                      Undo this import
                    </button>
                  )}
                  <button type="button" onClick={close} className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo">
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 border-t border-line pt-4">
                  <label htmlFor="edit-code" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                    Paste the client’s change code
                  </label>
                  <textarea
                    id="edit-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    rows={4}
                    spellCheck={false}
                    placeholder="Paste the change code the client sent you. It starts with 1c. or 1r."
                    className="mt-1 w-full resize-y rounded-md border border-line bg-white px-3 py-2 text-xs leading-relaxed break-all text-ink outline-none focus-visible:border-clay"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => examine(code, draft)}
                      disabled={!code.trim()}
                      className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo disabled:opacity-40"
                    >
                      Review changes
                    </button>
                    <span className="text-[0.6875rem] text-muted">A change link works too: open it in this browser.</span>
                  </div>
                  {wrongKind ? (
                    <div className="mt-3 border-l-2 border-clay pl-3" role="status">
                      <p className="text-xs leading-relaxed text-ink">
                        This is a client answers code, not a changes code. It goes to the answers review.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCode('')
                          setError('')
                          setWrongKind(false)
                          onSwitch?.('answers', code)
                        }}
                        className="mt-1.5 inline-flex min-h-8 items-center rounded-md border border-line px-2.5 text-[0.6875rem] font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
                      >
                        Open Import client answers
                      </button>
                    </div>
                  ) : (
                    error && (
                      <p className="mt-3 border-l-2 border-bad pl-3 text-xs leading-relaxed text-bad" role="alert">
                        {error}
                      </p>
                    )
                  )}
                </div>

                {plan && reply && (
                  <div className="mt-5 border-t border-line pt-4">
                    {!plan.baseMatched && (
                      <p className="mb-3 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink">
                        This return was made from a version of the brief that is no longer saved here. Check each change before you
                        apply it.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={acceptAllClean}
                        className="inline-flex h-8 items-center rounded-md border border-line px-3 text-[0.6875rem] font-semibold text-ink hover:border-line-strong hover:bg-mist"
                      >
                        Accept all clean changes
                      </button>
                      {preview && (
                        <p className="text-[0.6875rem] text-muted tabular-nums">
                          Readiness would go from {preview.from}% to {preview.to}%.
                        </p>
                      )}
                    </div>

                    <div className="mt-3 space-y-4">
                      {groups.map((group) => (
                        <section key={group.group}>
                          <h3 className="border-b border-line pb-1 text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">
                            {group.group}
                          </h3>
                          <ul className="divide-y divide-line">
                            {group.rows.map((row) => {
                              const choice = choices[row.key] ?? { action: 'decline' }
                              const accepted = choice.action === 'accept'
                              const disabled = row.situation === 'orphan' || row.situation === 'unchanged'
                              return (
                                <li key={row.key} className="py-3">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <p className="min-w-0 text-sm leading-snug font-medium text-ink">{row.label}</p>
                                    <span className={`text-[0.625rem] font-semibold tracking-[0.08em] uppercase ${SITUATION_TONE[row.situation]}`}>
                                      {SITUATION_LABEL[row.situation]}
                                    </span>
                                  </div>

                                  <p className="mt-1 text-xs leading-relaxed text-muted">{row.effect}</p>

                                  {row.situation === 'conflict' ? (
                                    <div className="mt-2 space-y-2 rounded-md border border-warn/50 bg-white p-2.5">
                                      <div>
                                        <p className="text-[0.625rem] font-semibold tracking-[0.08em] text-muted uppercase">You had</p>
                                        <p className="text-xs leading-relaxed text-ink">{row.master}</p>
                                      </div>
                                      <div>
                                        <p className="text-[0.625rem] font-semibold tracking-[0.08em] text-muted uppercase">The client sent</p>
                                        <ChangedText from={row.from} to={row.to} />
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        <button
                                          type="button"
                                          onClick={() => decide(row, 'decline')}
                                          aria-pressed={!accepted}
                                          className={`inline-flex min-h-8 items-center rounded-md border px-2 text-[0.6875rem] font-semibold ${
                                            !accepted ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:bg-mist'
                                          }`}
                                        >
                                          Keep mine
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => decide(row, 'accept')}
                                          aria-pressed={accepted}
                                          className={`inline-flex min-h-8 items-center rounded-md border px-2 text-[0.6875rem] font-semibold ${
                                            accepted ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:bg-mist'
                                          }`}
                                        >
                                          Take the client’s
                                        </button>
                                        <label className="mt-1 w-full">
                                          <span className="text-[0.625rem] font-semibold tracking-[0.08em] text-muted uppercase">
                                            Edit combined text
                                          </span>
                                          <textarea
                                            value={editing[row.key] ?? ''}
                                            onChange={(event) => setEditing((current) => ({ ...current, [row.key]: event.target.value }))}
                                            rows={2}
                                            placeholder="Write the version you want to keep, then accept it."
                                            className="mt-0.5 w-full resize-y rounded-sm border border-line bg-paper px-2 py-1.5 text-xs text-ink outline-none focus-visible:border-clay"
                                          />
                                          {editing[row.key]?.trim() && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setChoices((current) => ({
                                                  ...current,
                                                  [row.key]: { action: 'accept', text: editing[row.key] },
                                                }))
                                              }
                                              className="mt-1 inline-flex min-h-8 items-center rounded-md border border-line px-2 text-[0.6875rem] font-semibold text-ink hover:bg-mist"
                                            >
                                              Use my combined text
                                            </button>
                                          )}
                                        </label>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="mt-1">
                                      {row.from && <p className="text-xs leading-relaxed text-muted">Before: {row.from}</p>}
                                      {row.to ? <ChangedText from="" to={row.to} /> : <p className="text-xs text-muted">(left blank)</p>}
                                    </div>
                                  )}

                                  {!disabled && row.situation !== 'conflict' && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      <button
                                        type="button"
                                        onClick={() => decide(row, 'accept')}
                                        aria-pressed={accepted}
                                        className={`inline-flex min-h-8 items-center rounded-md border px-2 text-[0.6875rem] font-semibold ${
                                          accepted ? 'border-ok bg-ok-soft text-ok' : 'border-line text-ink hover:bg-mist'
                                        }`}
                                      >
                                        Accept
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => decide(row, 'decline')}
                                        aria-pressed={!accepted}
                                        className={`inline-flex min-h-8 items-center rounded-md border px-2 text-[0.6875rem] font-semibold ${
                                          !accepted ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:bg-mist'
                                        }`}
                                      >
                                        Decline
                                      </button>
                                    </div>
                                  )}
                                </li>
                              )
                            })}
                          </ul>
                        </section>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                      <button
                        type="button"
                        onClick={apply}
                        className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-xs font-semibold text-paper hover:bg-indigo"
                      >
                        Apply accepted changes
                      </button>
                      <button
                        type="button"
                        onClick={close}
                        className="inline-flex h-9 items-center rounded-md px-3 text-xs font-semibold text-muted transition-colors hover:bg-mist hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
