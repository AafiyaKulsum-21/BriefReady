import { Link2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { CopyButton } from '../Bits'
import { SelectBox } from './SelectBox'
import { buildAskPayload, collectOpenQuestions } from '../../lib/answerBuild'
import { buildAnswerUrl, encodeAsk } from '../../lib/answerCodec'
import { track } from '../../lib/telemetry'
import type { Draft } from '../../lib/types'

const DEFAULT_GREETING = 'A few quick details will help prepare an accurate quote.'

/**
 * The freelancer's share panel. The link is rebuilt as selections change, so
 * there is no separate generate step. The link holds questions only: nothing
 * is uploaded, and the client's answers stay in their browser until they send
 * them back.
 */
export function ShareAnswerPanel({ draft }: { draft: Draft }) {
  const open = useMemo(() => collectOpenQuestions(draft), [draft])
  const [panelOpen, setPanelOpen] = useState(false)
  const [excluded, setExcluded] = useState<string[]>([])
  const [includeBrief, setIncludeBrief] = useState(false)
  const [greeting, setGreeting] = useState('')

  const selected = open.filter((question) => !excluded.includes(question.id))
  const selectedKey = selected.map((question) => question.id).join(',')

  const url = useMemo(() => {
    if (!panelOpen || selected.length === 0) return ''
    const encoded = encodeAsk(buildAskPayload({ draft, questions: selected, greeting, includeBrief }))
    return buildAnswerUrl(window.location.origin, encoded, includeBrief)
    // `selectedKey` stands in for the selection, so the memo follows a plain string.
  }, [panelOpen, draft, selectedKey, greeting, includeBrief]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!panelOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [panelOpen])

  const tooLong = url.length > 2000
  // The compact form of the same link: the part a chat app cannot cut.
  const code = url.split('#d=')[1]?.split('&view=')[0] ?? ''

  const toggle = (id: string, include: boolean) => {
    setExcluded((current) => (include ? current.filter((value) => value !== id) : [...current, id]))
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPanelOpen(true)
          track('share_link_created')
        }}
        disabled={open.length === 0}
        title={
          open.length === 0
            ? 'Everything is already confirmed, so there is nothing to ask.'
            : 'Build one link that asks your client about the open points.'
        }
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-paper transition-colors hover:bg-indigo disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Link2 className="size-3.5" aria-hidden /> Create client answer link
      </button>

      {panelOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 sm:items-center sm:p-6 print:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPanelOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-answer-title"
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-xl bg-paper p-5 shadow-xl sm:rounded-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client answers</p>
                <h2 id="share-answer-title" className="mt-1 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                  Create a client answer link
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {open.length} open question{open.length === 1 ? '' : 's'}. The client answers each one on its own page,
                  then sends you an answer code to import.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-mist hover:text-ink"
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">Close</span>
              </button>
            </div>

            <fieldset className="mt-5 border-t border-line pt-4">
              <legend className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                Questions to include
              </legend>
              <ul className="mt-2 divide-y divide-line">
                {open.map((question) => {
                  const checked = !excluded.includes(question.id)
                  return (
                    <li key={question.id}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) => toggle(question.id, event.target.checked)}
                          className="mt-1 size-4 shrink-0 accent-indigo"
                        />
                        <span className="min-w-0 text-sm leading-relaxed text-ink">{question.q}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </fieldset>

            <div className="mt-4 border-t border-line pt-4">
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={includeBrief}
                  onChange={(event) => setIncludeBrief(event.target.checked)}
                  className="mt-1 size-4 shrink-0 accent-indigo"
                />
                <span className="min-w-0 text-sm leading-relaxed text-ink">
                  Include a read-only view of the brief
                  <span className="mt-0.5 block text-xs text-muted">The link gets longer, but the client can read the plan.</span>
                </span>
              </label>
            </div>

            <div className="mt-4">
              <label htmlFor="answer-greeting" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                Greeting for your client
              </label>
              <input
                id="answer-greeting"
                value={greeting}
                onChange={(event) => setGreeting(event.target.value)}
                placeholder={DEFAULT_GREETING}
                className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus-visible:border-clay"
              />
            </div>

            <div className="mt-4 border-t border-line pt-4">
              {selected.length === 0 ? (
                <p className="border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink">
                  Select at least one question to make a link.
                </p>
              ) : (
                <>
                  <SelectBox label="Client answer link" value={url} rows={4} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <CopyButton text={url} label="Copy link" copiedLabel="Copied link" toastText="Copied link — ready to paste" tone="solid" />
                    <CopyButton text={code} label="Copy code" copiedLabel="Copied code" toastText="Copied answer code — no chat app will cut it" />
                  </div>
                  <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-muted tabular-nums">
                    <span>
                      {selected.length} of {open.length} question{open.length === 1 ? '' : 's'} included
                    </span>
                    <span>{url.length.toLocaleString()} characters</span>
                  </p>
                  {tooLong && (
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      This link is long. Copy code gives you a shorter form that always arrives in one piece.
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="mt-5 space-y-2 border-t border-line pt-4">
              <p className="text-xs leading-relaxed text-muted">
                This link contains your questions only. Nothing is uploaded; the client's answers stay in their browser until
                they send them back to you.
              </p>
              <p className="text-xs leading-relaxed text-muted">
                Anyone who has the link can read the questions in it, so send it only to your client.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
