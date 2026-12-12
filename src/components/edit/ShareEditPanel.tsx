import { Share2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { CopyButton } from '../Bits'
import { SelectBox } from '../answer/SelectBox'
import { useModalFocus } from './useModalFocus'
import { hasEditableContent } from '../../lib/editBuild'
import { buildEditPayload } from '../../lib/editBuild'
import { buildEditUrl, encodeEdit, snapshotOf } from '../../lib/editCodec'
import { EDITABLE_KINDS, type EditLinkRecord, type EditableKind } from '../../lib/editTypes'
import type { Draft } from '../../lib/types'

const KIND_LABEL: Record<EditableKind, string> = {
  decision: 'Answers to open decisions',
  gap: '“To be confirmed” points inside sections',
  section: 'Wording of brief sections',
  date: 'Checklist dates',
  note: 'Notes beside sections',
}

const DEFAULT_GREETING = 'Please review this brief and fill in anything marked below.'

/**
 * The freelancer's share panel. The link is rebuilt as options change, so there
 * is no separate generate step. The whole brief lives in the URL hash; nothing
 * is uploaded, and the client's edits stay in their browser until they send
 * their return link back.
 */
export function ShareEditPanel({
  draft,
  request,
  onRecord,
  hideTrigger = false,
  open: openProp,
  onOpenChange,
}: {
  draft: Draft
  request: string
  onRecord: (record: EditLinkRecord) => void
  /** The Share menu draws the trigger, so the panel hides its own button. */
  hideTrigger?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = openProp ?? internalOpen
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInternalOpen(next)
    onOpenChange?.(next)
  }
  const [kinds, setKinds] = useState<EditableKind[]>([...EDITABLE_KINDS])
  const [includeRequest, setIncludeRequest] = useState(true)
  const [greeting, setGreeting] = useState('')
  const [issuedAt] = useState(() => Date.now())

  const available = hasEditableContent(draft)

  const payload = useMemo(
    () =>
      buildEditPayload({
        draft,
        request,
        options: { kinds, includeRequest, greeting, now: issuedAt },
      }),
    [draft, request, kinds, includeRequest, greeting, issuedAt],
  )

  const url = useMemo(() => buildEditUrl(window.location.origin, encodeEdit(payload)), [payload])
  const tooLong = url.length > 2000
  // The compact form of the same payload: what a chat app cannot truncate.
  const code = url.slice(url.indexOf('#d=') + 3)
  const linkId = payload.b

  // Record the link that was shown, so a return can be compared with the exact
  // values the client saw. One record per fingerprint, newest five kept.
  useEffect(() => {
    if (!open) return
    const existing = draft.editLinks ?? []
    if (existing.some((entry) => entry.b === linkId)) return
    const record: EditLinkRecord = { b: linkId, createdAt: Math.floor(issuedAt / 1000), snapshot: snapshotOf(payload) }
    onRecord(record)
    // The link is recorded once per fingerprint; greeting changes do not alter it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, linkId])

  const dialogRef = useModalFocus(open, () => setOpen(false))

  const toggle = (kind: EditableKind, include: boolean) => {
    setKinds((current) => (include ? [...current.filter((entry) => entry !== kind), kind] : current.filter((entry) => entry !== kind)))
  }

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!available}
          title={available ? 'Let your client fill in the open points in place.' : 'There is nothing for the client to edit yet.'}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-paper transition-colors hover:bg-indigo disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Share2 className="size-3.5" aria-hidden /> Share
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 sm:items-center sm:p-6 print:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false)
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-edit-title"
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-xl bg-paper p-5 shadow-xl sm:rounded-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client changes</p>
                <h2 id="share-edit-title" className="mt-1 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                  Share a link the client can change
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Your client opens one page, fills in the open points and sends their changes back as a link.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-mist hover:text-ink"
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">Close</span>
              </button>
            </div>

            <fieldset className="mt-5 border-t border-line pt-4">
              <legend className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">What your client can edit</legend>
              <ul className="mt-1 divide-y divide-line">
                {EDITABLE_KINDS.map((kind) => (
                  <li key={kind}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={kinds.includes(kind)}
                        onChange={(event) => toggle(kind, event.target.checked)}
                        className="size-4 shrink-0 accent-indigo"
                      />
                      <span className="min-w-0 text-sm leading-relaxed text-ink">{KIND_LABEL[kind]}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>

            <div className="mt-4 border-t border-line pt-4">
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={includeRequest}
                  onChange={(event) => setIncludeRequest(event.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-indigo"
                />
                <span className="min-w-0 text-sm leading-relaxed text-ink">
                  Include the original request
                  <span className="mt-0.5 block text-xs text-muted">Your client sees it locked for reference. Leaving it out makes the link shorter.</span>
                </span>
              </label>
            </div>

            <div className="mt-4">
              <label htmlFor="edit-greeting" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                Greeting for your client
              </label>
              <input
                id="edit-greeting"
                value={greeting}
                onChange={(event) => setGreeting(event.target.value)}
                placeholder={DEFAULT_GREETING}
                className="mt-1 min-h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus-visible:border-clay"
              />
            </div>

            <div className="mt-4 border-t border-line pt-4">
              <SelectBox label="Client change link" value={url} rows={4} code />
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyButton text={url} label="Copy link" copiedLabel="Copied link" toastText="Copied link — ready to paste" tone="solid" />
                <CopyButton text={code} label="Copy code" copiedLabel="Copied code" toastText="Copied change code — no chat app will cut it" />
              </div>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-muted tabular-nums">
                <span>
                  {payload.d.length} decision{payload.d.length === 1 ? '' : 's'} · {payload.s.reduce((total, section) => total + (section.gaps ?? []).length, 0)} open
                  point{payload.s.reduce((total, section) => total + (section.gaps ?? []).length, 0) === 1 ? '' : 's'} ·{' '}
                  {payload.l.length} checklist row{payload.l.length === 1 ? '' : 's'}
                </span>
                <span>{url.length.toLocaleString()} characters</span>
              </p>
              {tooLong && (
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  This link is long. Copy code gives you a shorter form that always arrives in one piece.
                </p>
              )}
            </div>

            <div className="mt-5 space-y-2 border-t border-line pt-4">
              <p className="text-xs leading-relaxed text-muted">
                This link contains your brief. Nothing is uploaded; edits stay in the client’s browser until they send their return
                link back to you.
              </p>
              <p className="text-xs leading-relaxed text-muted">Anyone who has this link can read the brief inside it, so send it only to your client.</p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
