import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { AnswerQuestionCard } from '../components/answer/AnswerQuestionCard'
import { ReadOnlyBriefView } from '../components/answer/ReadOnlyBriefView'
import { ReplyCodeCard } from '../components/answer/ReplyCodeCard'
import { buildReplyUrl, decodeAsk, encodeReply, readHashPayload } from '../lib/answerCodec'
import { describeDecodeFailure, MAX_ANSWER_LENGTH, type AnswerReplyPayload } from '../lib/answerTypes'
import { track } from '../lib/telemetry'

const DEFAULT_GREETING = 'A few quick details will help prepare an accurate quote.'
const ANSWER_KEY = 'briefready:answer:v1:'
const REPLY_KEY = 'briefready:answer-reply:v1:'

type StoredAnswers = { answers: Record<string, string>; unsure: string[] }

function loadStored(key: string): StoredAnswers | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredAnswers>
    const answers: Record<string, string> = {}
    if (parsed && typeof parsed.answers === 'object' && parsed.answers) {
      for (const [id, value] of Object.entries(parsed.answers)) {
        if (typeof value === 'string') answers[id] = value.slice(0, MAX_ANSWER_LENGTH)
      }
    }
    const unsure = Array.isArray(parsed?.unsure) ? parsed.unsure.filter((id): id is string => typeof id === 'string') : []
    return { answers, unsure }
  } catch {
    return null
  }
}

function loadReply(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">{children}</div>
}

function BrokenLink({ reason }: { reason: string }) {
  return (
    <Shell>
      <div className="rounded-lg border border-line bg-white p-6 shadow-sm sm:p-8">
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client answers</p>
        <h1 className="mt-2 font-display text-2xl font-medium tracking-[-0.02em] text-ink">This link cannot be opened</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{reason}</p>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Nothing is lost: ask your freelancer to send the link again, or to paste the questions into a message.
        </p>
        <Link to="/" className="mt-5 inline-flex h-10 items-center rounded-md border border-line px-4 text-xs font-semibold text-ink hover:bg-mist">
          Open BriefReady
        </Link>
      </div>
    </Shell>
  )
}

/**
 * The client's answer page. It reads the questions from the URL hash, keeps
 * in-progress answers in this browser only, and builds a reply link and code
 * that the client copies by hand.
 */
export function BriefAnswerPage() {
  const [raw] = useState(() => readHashPayload(window.location.hash, 'd'))
  const [parsed] = useState(() => (raw ? decodeAsk(raw) : { ok: false as const, reason: 'format' as const }))
  const payload = parsed.ok ? parsed.value : null

  const storageKey = `${ANSWER_KEY}${payload?.h ?? ''}`
  const replyKey = `${REPLY_KEY}${payload?.h ?? ''}`

  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    if (!payload) return {}
    return loadStored(`${ANSWER_KEY}${payload.h}`)?.answers ?? {}
  })
  const [unsure, setUnsure] = useState<string[]>(() => {
    if (!payload) return []
    return loadStored(`${ANSWER_KEY}${payload.h}`)?.unsure ?? []
  })
  const [replyCode, setReplyCode] = useState<string>(() => (payload ? loadReply(`${REPLY_KEY}${payload.h}`) : ''))
  const [notice, setNotice] = useState('')
  const [showBrief, setShowBrief] = useState(false)

  // A different link opened in the same tab only changes the hash, so the page
  // would keep the old questions. Start again from the new payload instead.
  useEffect(() => {
    const onHashChange = () => window.location.reload()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!payload) return
    try {
      localStorage.setItem(storageKey, JSON.stringify({ answers, unsure }))
      setNotice('')
    } catch {
      setNotice('This browser will not save your answers, so a refresh will clear them. Send your reply before you leave the page.')
    }
  }, [answers, unsure, storageKey, payload])

  if (!parsed.ok || !payload) {
    return <BrokenLink reason={describeDecodeFailure(parsed.ok ? 'format' : parsed.reason)} />
  }

  const total = payload.qs.length
  const answered = payload.qs.filter(
    (question) => (answers[question.id] ?? '').trim().length > 0 || unsure.includes(question.id),
  ).length
  const minutes = Math.max(1, Math.round(total * 0.75))

  const setAnswer = (id: string, value: string) => {
    setAnswers((current) => ({ ...current, [id]: value.slice(0, MAX_ANSWER_LENGTH) }))
    setUnsure((current) => current.filter((value) => value !== id))
    clearReply()
  }

  const setUnsureFor = (id: string, value: boolean) => {
    setUnsure((current) => (value ? [...current.filter((entry) => entry !== id), id] : current.filter((entry) => entry !== id)))
    if (value) setAnswers((current) => ({ ...current, [id]: '' }))
    clearReply()
  }

  const clearReply = () => {
    if (!replyCode) return
    setReplyCode('')
    try {
      localStorage.removeItem(replyKey)
    } catch {
      /* storage blocked: the on-screen reply is still valid */
    }
  }

  const clearAll = () => {
    setAnswers({})
    setUnsure([])
    setReplyCode('')
    try {
      localStorage.removeItem(storageKey)
      localStorage.removeItem(replyKey)
    } catch {
      /* storage blocked */
    }
  }

  const generate = () => {
    const collected: Record<string, string> = {}
    for (const question of payload.qs) {
      const value = (answers[question.id] ?? '').trim()
      if (value) collected[question.id] = value
    }
    const reply: AnswerReplyPayload = {
      v: 1,
      k: 'reply',
      h: payload.h,
      a: collected,
      u: unsure.length ? unsure : undefined,
      c: Math.floor(Date.now() / 1000),
    }
    const encoded = encodeReply(reply)
    setReplyCode(encoded)
    track('client_answer_saved')
    try {
      // The draft answers are no longer needed once the reply exists, so they
      // are removed from this browser. The reply itself is kept for a refresh.
      localStorage.removeItem(storageKey)
      localStorage.setItem(replyKey, encoded)
    } catch {
      /* storage blocked: the reply is still on screen */
    }
    window.setTimeout(() => {
      document.getElementById('client-reply')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }

  const replyLink = replyCode ? buildReplyUrl(window.location.origin, replyCode) : ''

  return (
    <Shell>
      <header>
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client answers</p>
        <h1 className="mt-2 font-display text-3xl leading-tight font-medium tracking-[-0.03em] text-ink">{payload.t}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{payload.g?.trim() || DEFAULT_GREETING}</p>
        <p className="mt-3 text-xs text-muted">
          {total} question{total === 1 ? '' : 's'}, about {minutes} minute{minutes === 1 ? '' : 's'}
        </p>
      </header>

      <div className="mt-5">
        <div className="h-1.5 w-full overflow-hidden bg-line" role="presentation">
          <div
            className="h-full bg-indigo transition-[width] duration-500"
            style={{ width: `${total === 0 ? 0 : Math.round((answered / total) * 100)}%` }}
          />
        </div>
        <p className="mt-1.5 text-xs font-medium text-muted tabular-nums" aria-live="polite">
          {answered} of {total} answered
        </p>
      </div>

      {payload.b && (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setShowBrief((value) => !value)}
            aria-expanded={showBrief}
            className="inline-flex min-h-11 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
          >
            {showBrief ? 'Hide the brief' : 'View the brief'}
          </button>
          {showBrief && (
            <div className="mt-3">
              <ReadOnlyBriefView data={payload.b} />
            </div>
          )}
        </div>
      )}

      <div className="mt-6 space-y-4">
        {payload.qs.map((question, index) => (
          <AnswerQuestionCard
            key={question.id}
            question={question}
            index={index}
            answer={answers[question.id] ?? ''}
            unsure={unsure.includes(question.id)}
            onChange={(value) => setAnswer(question.id, value)}
            onUnsure={(value) => setUnsureFor(question.id, value)}
          />
        ))}
      </div>

      <div className="mt-6 rounded-lg border border-line bg-white p-5 shadow-sm">
        <p className="text-sm leading-relaxed text-muted">
          {answered === total
            ? 'Every question has an answer. Make your reply and send it back.'
            : `${total - answered} question${total - answered === 1 ? '' : 's'} still blank. Blank answers are simply skipped.`}
        </p>
        <button
          type="button"
          onClick={generate}
          className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-md bg-ink px-4 text-sm font-semibold text-paper transition-colors hover:bg-indigo sm:w-auto"
        >
          Generate my reply
        </button>
      </div>

      {replyCode && (
        <div id="client-reply" className="mt-5 scroll-mt-6">
          <ReplyCodeCard link={replyLink} code={replyCode} />
          <button
            type="button"
            onClick={clearReply}
            className="mt-3 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
          >
            Change my answers
          </button>
        </div>
      )}

      {notice && (
        <p className="mt-5 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink" role="status">
          {notice}
        </p>
      )}

      <footer className="mt-8 border-t border-line pt-4">
        <p className="text-xs leading-relaxed text-muted">
          Your answers stay in this browser until you send them. Nothing is uploaded.
        </p>
        <button
          type="button"
          onClick={clearAll}
          className="mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
        >
          Clear my answers
        </button>
      </footer>
    </Shell>
  )
}
