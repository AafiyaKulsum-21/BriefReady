import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { LockedRequestPanel } from '../components/edit/LockedRequestPanel'
import { ChangeBar } from '../components/edit/ChangeBar'
import { ClientChecklist } from '../components/edit/ClientChecklist'
import { ClientEditableDecision } from '../components/edit/ClientEditableDecision'
import { ClientEditableSection } from '../components/edit/ClientEditableSection'
import { ReturnCard } from '../components/edit/ReturnCard'
import { readHashPayload } from '../lib/answerCodec'
import { buildReturnUrl, decodeEdit, encodeReturn } from '../lib/editCodec'
import { describeEditFailure, type EditChange, type EditLinkPayload, type EditReturnPayload } from '../lib/editTypes'

/**
 * The client's editing page behind `/brief/edit#d=…`.
 *
 * It reads the brief from the URL hash, keeps in-progress edits in this
 * browser only, and builds a small return link that carries just the changes.
 * Nothing is uploaded and there is no sign-in.
 */

const DEFAULT_GREETING = 'Please review this brief and fill in anything marked below.'
const DRAFT_KEY = 'briefready:client-edit:v1:'
const RETURN_KEY = 'briefready:client-edit-return:v1:'

type Values = Record<string, string>

function baseValue(payload: EditLinkPayload, kind: EditChange['kind'], id: string): string {
  if (kind === 'decision') return payload.d.find((entry) => entry.id === id)?.value ?? ''
  if (kind === 'section') return payload.s.find((entry) => entry.id === id)?.body ?? ''
  if (kind === 'date') return payload.l.find((entry) => entry.id === id)?.date ?? ''
  if (kind === 'gap') {
    for (const section of payload.s) {
      const gap = section.gaps?.find((entry) => entry.id === id)
      if (gap) return gap.value
    }
  }
  return ''
}

function loadDraft(key: string): { values: Values; name: string } {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { values: {}, name: '' }
    const parsed = JSON.parse(raw) as { values?: unknown; name?: unknown }
    const values: Values = {}
    if (parsed && typeof parsed.values === 'object' && parsed.values) {
      for (const [id, value] of Object.entries(parsed.values)) {
        if (typeof value === 'string') values[id] = value.slice(0, 2000)
      }
    }
    return { values, name: typeof parsed.name === 'string' ? parsed.name.slice(0, 60) : '' }
  } catch {
    return { values: {}, name: '' }
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[46rem] px-5 py-8 sm:py-12">{children}</div>
}

function BrokenLink({ reason }: { reason: string }) {
  return (
    <Shell>
      <div className="rounded-lg border border-line bg-white p-6 shadow-sm sm:p-8">
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Client edit link</p>
        <h1 className="mt-2 font-display text-2xl font-medium tracking-[-0.02em] text-ink">This link cannot be opened</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{reason}</p>
        <p className="mt-3 text-xs leading-relaxed text-muted">Nothing is lost: ask your freelancer to send the link again.</p>
        <Link to="/" className="mt-5 inline-flex h-10 items-center rounded-md border border-line px-4 text-xs font-semibold text-ink hover:bg-mist">
          Open BriefReady
        </Link>
      </div>
    </Shell>
  )
}

export function BriefEditPage() {
  const [raw] = useState(() => readHashPayload(window.location.hash, 'd'))
  const [parsed] = useState(() => (raw ? decodeEdit(raw) : { ok: false as const, reason: 'format' as const }))
  const payload = parsed.ok ? parsed.value : null

  const draftKey = `${DRAFT_KEY}${payload?.b ?? ''}`
  const returnKey = `${RETURN_KEY}${payload?.b ?? ''}`

  const [values, setValues] = useState<Values>(() => (payload ? loadDraft(`${DRAFT_KEY}${payload.b}`).values : {}))
  const [name, setName] = useState(() => (payload ? loadDraft(`${DRAFT_KEY}${payload.b}`).name : ''))
  const [reviewOpen, setReviewOpen] = useState(false)
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')

  // A different link in the same tab only changes the hash, so reload.
  useEffect(() => {
    const onHashChange = () => window.location.reload()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!payload) return
    if (code) return
    try {
      localStorage.setItem(draftKey, JSON.stringify({ values, name }))
      setNotice('')
    } catch {
      setNotice('This browser will not save your edits, so a refresh will clear them. Send your return link before you leave.')
    }
  }, [values, name, draftKey, payload, code])

  const changes = useMemo<EditChange[]>(() => {
    if (!payload) return []
    const list: EditChange[] = []
    const add = (kind: EditChange['kind'], id: string, value: string) => {
      const from = baseValue(payload, kind, id)
      const to = value.trim()
      if (to === from.trim()) return
      if (!to && !from.trim()) return
      list.push({ id, kind, from, to })
    }
    for (const decision of payload.d) add('decision', decision.id, values[`decision:${decision.id}`] ?? '')
    for (const section of payload.s) {
      for (const gap of section.gaps ?? []) add('gap', gap.id, values[`gap:${gap.id}`] ?? '')
    }
    for (const section of payload.s) add('section', section.id, values[`section:${section.id}`] ?? section.body)
    for (const item of payload.l) add('date', item.id, values[`date:${item.id}`] ?? item.date ?? '')
    for (const section of payload.s) add('note', section.id, values[`note:${section.id}`] ?? '')
    return list
  }, [payload, values])

  if (!parsed.ok || !payload) return <BrokenLink reason={describeEditFailure(parsed.ok ? 'format' : parsed.reason)} />

  const allowed = (kind: EditChange['kind']) => payload.e.includes(kind)
  const set = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }))
  const clear = (key: string) => setValues((current) => {
    const next = { ...current }
    delete next[key]
    return next
  })

  const labelFor = (change: EditChange): string => {
    if (change.kind === 'decision') return payload.d.find((entry) => entry.id === change.id)?.q ?? change.id
    if (change.kind === 'section' || change.kind === 'note') return payload.s.find((entry) => entry.id === change.id)?.title ?? change.id
    if (change.kind === 'date') return payload.l.find((entry) => entry.id === change.id)?.title ?? change.id
    for (const section of payload.s) {
      const gap = section.gaps?.find((entry) => entry.id === change.id)
      if (gap) return `${section.title}: ${gap.label}`
    }
    return change.id
  }

  const revert = (change: EditChange) => clear(`${change.kind}:${change.id}`)

  const openPoints =
    payload.d.filter((decision) => !(decision.value ?? '').trim()).length +
    payload.s.reduce((total, section) => total + (section.gaps ?? []).length, 0)

  const createReturn = () => {
    const reply: EditReturnPayload = {
      v: 1,
      k: 'return',
      b: payload.b,
      ch: changes,
      ...(name.trim() ? { n: name.trim() } : {}),
      c: Math.floor(Date.now() / 1000),
    }
    const encoded = encodeReturn(reply)
    setCode(encoded)
    setReviewOpen(false)
    try {
      localStorage.removeItem(draftKey)
      localStorage.setItem(returnKey, encoded)
    } catch {
      /* storage blocked: the return link is still on screen */
    }
    window.setTimeout(() => document.getElementById('client-return')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const keepEditing = () => {
    setCode('')
    try {
      localStorage.removeItem(returnKey)
    } catch {
      /* storage blocked */
    }
  }

  const clearAll = () => {
    setValues({})
    setCode('')
    try {
      localStorage.removeItem(draftKey)
      localStorage.removeItem(returnKey)
    } catch {
      /* storage blocked */
    }
  }

  const returnLink = code ? buildReturnUrl(window.location.origin, code) : ''

  return (
    <Shell>
      <header>
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Your brief to review</p>
        <h1 className="mt-2 font-display text-3xl leading-tight font-medium tracking-[-0.03em] text-ink">{payload.t}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{payload.g?.trim() || DEFAULT_GREETING}</p>
        <p className="mt-3 text-xs text-muted tabular-nums">
          {openPoints === 0 ? 'Nothing is waiting on you.' : `${openPoints} item${openPoints === 1 ? '' : 's'} need your input.`}
        </p>
      </header>

      {payload.d.length > 0 && (
        <section className="mt-6 border-y border-line">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line py-3">
            <h2 className="font-display text-xl font-medium text-ink">Open decisions</h2>
            <p className="text-[0.6875rem] text-muted">Answer what you can. Blank answers are simply skipped.</p>
          </div>
          <ul className="divide-y divide-line">
            {payload.d.map((decision, index) => (
              <ClientEditableDecision
                key={decision.id}
                decision={decision}
                index={index}
                editable={allowed('decision')}
                value={values[`decision:${decision.id}`] ?? decision.value ?? ''}
                onChange={(value) => set('decision:' + decision.id, value)}
                onRevert={() => clear(`decision:${decision.id}`)}
              />
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
          <h2 className="font-display text-xl font-medium text-ink">The brief</h2>
          <p className="text-[0.6875rem] text-muted">Settled points are marked “From your request”.</p>
        </div>
        {payload.s.map((section, index) => (
          <ClientEditableSection
            key={section.id}
            section={section}
            index={index}
            editableSection={allowed('section')}
            editableGaps={allowed('gap')}
            editableNote={allowed('note')}
            body={values[`section:${section.id}`] ?? section.body}
            gapValues={Object.fromEntries((section.gaps ?? []).map((gap) => [gap.id, values[`gap:${gap.id}`] ?? '']))}
            note={values[`note:${section.id}`] ?? ''}
            onBody={(value) => set('section:' + section.id, value)}
            onBodyRevert={() => clear(`section:${section.id}`)}
            onGap={(id, value) => set('gap:' + id, value)}
            onGapRevert={(id) => clear(`gap:${id}`)}
            onNote={(value) => set('note:' + section.id, value)}
          />
        ))}
      </div>

      <ClientChecklist
        items={payload.l}
        editable={allowed('date')}
        dates={Object.fromEntries(payload.l.map((item) => [item.id, values[`date:${item.id}`] ?? item.date ?? '']))}
        onChange={(id, value) => set('date:' + id, value)}
        onRevert={(id) => clear(`date:${id}`)}
      />

      {payload.r && <LockedRequestPanel text={payload.r} />}

      {reviewOpen && (
        <section className="mt-6 rounded-lg border border-line bg-white p-5 shadow-sm" aria-label="Review my changes">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">Review my changes</h2>
            <span className="text-[0.6875rem] text-muted tabular-nums">{changes.length} change{changes.length === 1 ? '' : 's'}</span>
          </div>
          {changes.length === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-muted">You have not changed anything yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-t border-line">
              {changes.map((change) => (
                <li key={`${change.kind}:${change.id}`} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 text-sm font-medium text-ink">{labelFor(change)}</p>
                    <button
                      type="button"
                      onClick={() => revert(change)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-[0.6875rem] font-semibold text-muted hover:text-ink"
                    >
                      <RotateCcw className="size-3" aria-hidden /> Revert
                    </button>
                  </div>
                  {change.from && <p className="mt-1 text-xs leading-relaxed text-muted">Before: {change.from}</p>}
                  <p className="mt-0.5 text-xs leading-relaxed text-ink">{change.to || '(left blank)'}</p>
                </li>
              ))}
            </ul>
          )}
          <label className="mt-3 block border-t border-line pt-3">
            <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Your first name (optional)</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              className="mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus-visible:border-clay"
            />
          </label>
        </section>
      )}

      {code && <ReturnCard link={returnLink} code={code} empty={changes.length === 0} onKeepEditing={keepEditing} />}

      <ChangeBar count={changes.length} onReview={() => setReviewOpen((current) => !current)} onCreate={createReturn} />

      {notice && (
        <p className="mt-4 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink" role="status">
          {notice}
        </p>
      )}

      <footer className="mt-8 border-t border-line pt-4">
        <p className="text-xs leading-relaxed text-muted">Your edits stay in this browser until you send them. Nothing is uploaded.</p>
        <button
          type="button"
          onClick={clearAll}
          className="mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
        >
          Clear my edits
        </button>
      </footer>
    </Shell>
  )
}
