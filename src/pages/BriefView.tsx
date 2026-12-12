import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { ReadOnlyBriefView } from '../components/answer/ReadOnlyBriefView'
import { decodeAsk, readHashPayload } from '../lib/answerCodec'
import { describeDecodeFailure } from '../lib/answerTypes'

/** The read-only brief behind `/brief/view#d=…`. No inputs and no editing. */
export function BriefViewPage() {
  const [raw] = useState(() => readHashPayload(window.location.hash, 'd'))
  const [parsed] = useState(() => (raw ? decodeAsk(raw) : { ok: false as const, reason: 'format' as const }))

  // A different link in the same tab only changes the hash, which would leave
  // the old brief on screen. Reload so the new payload is read.
  useEffect(() => {
    const onHashChange = () => window.location.reload()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (!parsed.ok) {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">
        <div className="rounded-lg border border-line bg-white p-6 shadow-sm sm:p-8">
          <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Read only</p>
          <h1 className="mt-2 font-display text-2xl font-medium tracking-[-0.02em] text-ink">This link cannot be opened</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{describeDecodeFailure(parsed.reason)}</p>
          <Link
            to="/"
            className="mt-5 inline-flex h-10 items-center rounded-md border border-line px-4 text-xs font-semibold text-ink hover:bg-mist"
          >
            Open BriefReady
          </Link>
        </div>
      </div>
    )
  }

  const payload = parsed.value

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">
      <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Read only</p>
      <h1 className="mt-2 font-display text-3xl leading-tight font-medium tracking-[-0.03em] text-ink">{payload.t}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        This brief comes from your freelancer. It is shown for reference and cannot be edited here.
      </p>

      <div className="mt-5">
        {payload.b ? (
          <ReadOnlyBriefView data={payload.b} />
        ) : (
          <div className="rounded-lg border border-line bg-white p-6 shadow-sm">
            <p className="text-sm leading-relaxed text-muted">
              The brief itself was not included in this link. Ask your freelancer for a link with the brief included.
            </p>
          </div>
        )}
      </div>

      <div className="mt-6">
        <Link
          to={`/brief/answer#d=${raw ?? ''}`}
          className="inline-flex min-h-11 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
        >
          Back to the questions
        </Link>
      </div>
    </div>
  )
}
