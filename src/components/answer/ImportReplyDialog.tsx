import { Inbox, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { collectOpenQuestions } from '../../lib/answerBuild'
import { decodeReply, readHashPayload } from '../../lib/answerCodec'
import { decodeReturn } from '../../lib/editCodec'
import { useModalFocus } from '../edit/useModalFocus'
import { mergeReply, reviewReply, type ReviewResult, type ReviewRow } from '../../lib/answerMerge'
import { describeDecodeFailure, type AnswerReplyPayload } from '../../lib/answerTypes'
import { useStore } from '../../lib/session'
import type { Draft } from '../../lib/types'
import { useToast } from '../Toast'

const KIND_LABEL: Record<ReviewRow['kind'], string> = {
  answer: 'Will change to Confirmed',
  unsure: 'Client is not sure yet',
  skipped: 'No answer',
  already: 'Already applied',
  unmatched: 'No longer in your brief',
}

const KIND_TONE: Record<ReviewRow['kind'], string> = {
  answer: 'text-ok',
  unsure: 'text-warn-ink',
  skipped: 'text-muted',
  already: 'text-muted',
  unmatched: 'text-bad',
}

/**
 * The freelancer's import flow: paste a reply code, review every answer next to
 * the current draft, then apply. The reply link is detected in the URL hash on
 * load, and the browser keeps the reply only until it is applied.
 */
type PanelProps = {
  /** The Share menu draws the trigger, so the dialog hides its own button. */
  hideTrigger?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** A code handed over from the other import dialog, filled in on open. */
  initialCode?: string
  onCodeTaken?: () => void
  /** The pasted code is a client-changes code: open the other dialog with it. */
  onSwitch?: (target: 'changes', code: string) => void
}

export function ImportReplyDialog({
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
  const [reply, setReply] = useState<AnswerReplyPayload | null>(null)
  const [review, setReview] = useState<ReviewResult | null>(null)
  const [snapshot, setSnapshot] = useState<Draft | null>(null)
  const [done, setDone] = useState('')

  const examine = (raw: string, current: Draft | null) => {
    if (!current) {
      setError('Open the brief these answers belong to first, then paste the code again.')
      return
    }
    const decoded = decodeReply(raw)
    if (!decoded.ok) {
      setReply(null)
      setReview(null)
      // The two codes share a prefix, so the payload itself says which one it
      // is. Name the right dialog instead of repeating a decode error.
      setWrongKind(decodeReturn(raw).ok)
      setError(describeDecodeFailure(decoded.reason))
      return
    }
    setWrongKind(false)
    setReply(decoded.value)
    setReview(reviewReply(current, decoded.value, collectOpenQuestions(current)))
    setError('')
    setDone('')
  }

  // A reply link opens straight into the review screen.
  useEffect(() => {
    const raw = readHashPayload(window.location.hash, 'r')
    if (!raw) return
    setOpen(true)
    setCode(raw)
    examine(raw, session?.draft ?? null)
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    // Runs once: opening a reply link is a one-off event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const close = () => {
    setOpen(false)
    setCode('')
    setError('')
    setWrongKind(false)
    setReply(null)
    setReview(null)
    setSnapshot(null)
    setDone('')
  }

  const dialogRef = useModalFocus(open, close)

  // A code handed over from the other dialog is filled in when it opens.
  useEffect(() => {
    if (!open || !initialCode) return
    setCode(initialCode)
    onCodeTaken?.()
    // Fires once per handed-over code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode])

  const apply = () => {
    if (!draft || !reply) return
    const before = draft
    const result = mergeReply(draft, reply, collectOpenQuestions(draft))
    setDraft(result.draft)
    setSnapshot(before)
    setReview(null)
    setDone(
      `${result.summary.applied} answer${result.summary.applied === 1 ? '' : 's'} applied. Your brief is now ${result.draft.analysis.readiness}% ready.`,
    )
    if (result.summary.unsure > 0) {
      toast(
        `${result.summary.unsure} item${result.summary.unsure === 1 ? '' : 's'} kept open: the client is not sure yet.`,
      )
    }
  }

  const undo = () => {
    if (!snapshot) return
    setDraft(snapshot)
    setSnapshot(null)
    setDone('Import undone. The draft is back to how it was.')
    toast('Draft restored')
  }

  const rows = review?.rows ?? []
  const answers = rows.filter((row) => row.kind === 'answer')
  const unsure = rows.filter((row) => row.kind === 'unsure')
  const rest = rows.filter((row) => row.kind !== 'answer' && row.kind !== 'unsure')

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="The client answered your questions. Paste the answer code they sent."
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
        >
          <Inbox className="size-3.5" aria-hidden /> Import client answers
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
            aria-labelledby="import-reply-title"
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-xl bg-paper p-5 shadow-xl sm:rounded-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client answers</p>
                <h2 id="import-reply-title" className="mt-1 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                  Import client answers
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  The client answered the questions on your answer link. Your brief changes only after you apply the answers.
                </p>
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
                  <button
                    type="button"
                    onClick={close}
                    className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 border-t border-line pt-4">
                  <label
                    htmlFor="reply-code"
                    className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase"
                  >
                    Paste the client's answer code
                  </label>
                  <textarea
                    id="reply-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    rows={4}
                    spellCheck={false}
                    placeholder="Paste the answer code the client sent you. It starts with 1c. or 1r."
                    className="mt-1 w-full resize-y rounded-md border border-line bg-white px-3 py-2 text-xs leading-relaxed break-all text-ink outline-none focus-visible:border-clay"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => examine(code, draft)}
                      disabled={!code.trim()}
                      className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo disabled:opacity-40"
                    >
                      Review answers
                    </button>
                    <span className="text-[0.6875rem] text-muted">A sample code looks like 1r.eyJ2IjoxLCJrIjoicmVwbHkifQ</span>
                  </div>
                  {wrongKind ? (
                    <div className="mt-3 border-l-2 border-clay pl-3" role="status">
                      <p className="text-xs leading-relaxed text-ink">
                        This is a client changes code, not an answers code. It goes to the changes review.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCode('')
                          setError('')
                          setWrongKind(false)
                          onSwitch?.('changes', code)
                        }}
                        className="mt-1.5 inline-flex min-h-8 items-center rounded-md border border-line px-2.5 text-[0.6875rem] font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
                      >
                        Open Import client changes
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

                {review && (
                  <div className="mt-5 border-t border-line pt-4">
                    {!review.summary.matchedQuestionSet && (
                      <p className="mb-3 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink">
                        This reply was made from a different set of questions. Check each answer before you apply it.
                      </p>
                    )}

                    <p className="text-xs leading-relaxed text-muted">
                      {review.summary.applied} answer{review.summary.applied === 1 ? '' : 's'} will be applied,{' '}
                      {review.summary.unsure} kept open as not sure, {review.summary.skipped} skipped.
                    </p>

                    {answers.length > 0 && (
                      <ul className="mt-3 divide-y divide-line border-t border-line">
                        {answers.map((row) => (
                          <li key={row.id} className="py-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="min-w-0 text-sm leading-snug font-medium text-ink">{row.question || row.itemTitle}</p>
                              <span className={`text-[0.625rem] font-semibold tracking-[0.08em] uppercase ${KIND_TONE[row.kind]}`}>
                                {KIND_LABEL[row.kind]}
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-muted">
                              <span className="font-semibold text-ink">Client: </span>
                              {row.answer}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}

                    {unsure.length + rest.length > 0 && (
                      <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                        {[...unsure, ...rest].map((row) => (
                          <li key={`${row.kind}-${row.id}`} className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="min-w-0 text-xs leading-relaxed text-muted">{row.question || row.itemTitle || row.id}</span>
                            <span className={`text-[0.625rem] font-semibold tracking-[0.08em] uppercase ${KIND_TONE[row.kind]}`}>
                              {KIND_LABEL[row.kind]}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={apply}
                        disabled={answers.length === 0}
                        className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-xs font-semibold text-paper hover:bg-indigo disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Apply answers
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
