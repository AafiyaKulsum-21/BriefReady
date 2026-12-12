import { useState } from 'react'

import { KeywordChips } from './KeywordChips'
import { Pill, PriorityBadge } from '../Bits'
import { cx } from '../../lib/cx'
import { isAuditCategory, PROJECT_TYPE_LABEL, PROJECT_TYPES, TEMPLATE_LIMITS } from '../../lib/customTemplates'
import { AUDIT_CATEGORIES, type AuditCategory, type Priority, type ProjectType } from '../../lib/types'
import type { TemplateDraft } from '../../lib/session'

type Errors = Partial<Record<'title' | 'keywords' | 'whyItMatters' | 'defaultQuestion', string>>

const length = (value: string) => [...value].length

function problemsFor(draft: TemplateDraft): Errors {
  const errors: Errors = {}
  const title = draft.title.trim()
  if (length(title) < TEMPLATE_LIMITS.title.min) errors.title = `Use at least ${TEMPLATE_LIMITS.title.min} characters.`
  else if (length(title) > TEMPLATE_LIMITS.title.max) errors.title = `Keep the title under ${TEMPLATE_LIMITS.title.max} characters.`

  if (draft.keywords.length < TEMPLATE_LIMITS.keywords.min) errors.keywords = 'Add at least one word or phrase to look for.'
  else if (draft.keywords.length > TEMPLATE_LIMITS.keywords.max) errors.keywords = `Use at most ${TEMPLATE_LIMITS.keywords.max}.`
  else if (draft.keywords.some((keyword) => /^[^\p{L}\p{N}]+$/u.test(keyword))) {
    errors.keywords = 'A word or phrase with no letters or numbers cannot be matched.'
  } else if (draft.keywords.some((keyword) => length(keyword) > TEMPLATE_LIMITS.keyword.max)) {
    errors.keywords = `Keep each word or phrase under ${TEMPLATE_LIMITS.keyword.max} characters.`
  }

  const why = draft.whyItMatters.trim()
  if (length(why) < TEMPLATE_LIMITS.why.min) errors.whyItMatters = `Explain the impact in at least ${TEMPLATE_LIMITS.why.min} characters.`
  else if (length(why) > TEMPLATE_LIMITS.why.max) errors.whyItMatters = `Keep this under ${TEMPLATE_LIMITS.why.max} characters.`

  const question = draft.defaultQuestion.trim()
  if (length(question) < TEMPLATE_LIMITS.question.min) {
    errors.defaultQuestion = `Write the question in at least ${TEMPLATE_LIMITS.question.min} characters.`
  } else if (length(question) > TEMPLATE_LIMITS.question.max) {
    errors.defaultQuestion = `Keep the question under ${TEMPLATE_LIMITS.question.max} characters.`
  }

  return errors
}

/**
 * The create and edit form. It shows a live preview of how the check becomes a
 * Missing item, so the wording is seen exactly as the client would read it.
 */
export function TemplateEditor({
  initial,
  defaults,
  onSave,
  onCancel,
}: {
  initial?: { id: string; projectType: ProjectType; title: string; category: AuditCategory; priority: Priority; keywords: string[]; whyItMatters: string; defaultQuestion: string; enabled: boolean }
  defaults?: Partial<TemplateDraft>
  onSave: (draft: TemplateDraft) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState<TemplateDraft>({
    id: initial?.id,
    projectType: initial?.projectType ?? defaults?.projectType ?? 'website',
    title: initial?.title ?? defaults?.title ?? '',
    category: initial?.category ?? defaults?.category ?? 'Scope',
    priority: initial?.priority ?? defaults?.priority ?? 'high',
    keywords: initial?.keywords ? [...initial.keywords] : defaults?.keywords ? [...defaults.keywords] : [],
    whyItMatters: initial?.whyItMatters ?? defaults?.whyItMatters ?? '',
    defaultQuestion: initial?.defaultQuestion ?? defaults?.defaultQuestion ?? '',
    enabled: initial?.enabled ?? defaults?.enabled ?? true,
  })
  const [attempted, setAttempted] = useState(false)

  const errors = problemsFor(draft)
  const valid = Object.keys(errors).length === 0

  const set = <K extends keyof TemplateDraft>(key: K, value: TemplateDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  const submit = () => {
    setAttempted(true)
    if (!valid) return
    onSave({
      ...draft,
      title: draft.title.trim(),
      whyItMatters: draft.whyItMatters.trim(),
      defaultQuestion: draft.defaultQuestion.trim(),
    })
  }

  const showError = (key: keyof Errors) => (attempted ? errors[key] : undefined)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      className="space-y-4"
    >
      <div>
        <p className="font-display text-xl font-medium text-ink">{initial ? 'Edit check' : 'New check'}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          A check runs on every new request for its project type. It only becomes Verified when the client's own words
          mention it.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Project type</span>
          <select
            value={draft.projectType}
            onChange={(event) => set('projectType', event.target.value as ProjectType)}
            className="mt-1 h-10 w-full rounded-md border border-line bg-white px-2 text-sm text-ink outline-none focus-visible:border-clay"
          >
            {PROJECT_TYPES.map((type) => (
              <option key={type} value={type}>
                {PROJECT_TYPE_LABEL[type]}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Priority</span>
          <select
            value={draft.priority}
            onChange={(event) => set('priority', event.target.value as Priority)}
            className="mt-1 h-10 w-full rounded-md border border-line bg-white px-2 text-sm text-ink outline-none focus-visible:border-clay"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>

      <div>
        <label htmlFor="check-title" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
          Title
        </label>
        <input
          id="check-title"
          value={draft.title}
          onChange={(event) => set('title', event.target.value)}
          placeholder="e.g. Domain ownership"
          aria-invalid={Boolean(showError('title'))}
          aria-describedby={showError('title') ? 'check-title-error' : undefined}
          className={cx(
            'mt-1 h-10 w-full rounded-md border bg-white px-3 text-sm text-ink outline-none focus-visible:border-clay',
            showError('title') ? 'border-bad' : 'border-line',
          )}
        />
        {showError('title') && (
          <p id="check-title-error" className="mt-1 text-xs text-bad" role="alert">
            {errors.title}
          </p>
        )}
      </div>

      <label className="block">
        <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Category</span>
        <select
          value={draft.category}
          onChange={(event) => set('category', isAuditCategory(event.target.value) ? event.target.value : 'Scope')}
          className="mt-1 h-10 w-full rounded-md border border-line bg-white px-2 text-sm text-ink outline-none focus-visible:border-clay"
        >
          {AUDIT_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Words or phrases to look for</span>
        <div className="mt-1">
          <KeywordChips value={draft.keywords} onChange={(next) => set('keywords', next)} invalid={Boolean(showError('keywords'))} />
        </div>
        {showError('keywords') && (
          <p className="mt-1 text-xs text-bad" role="alert">
            {errors.keywords}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="check-why" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
          Why it matters
        </label>
        <textarea
          id="check-why"
          value={draft.whyItMatters}
          onChange={(event) => set('whyItMatters', event.target.value)}
          rows={2}
          maxLength={TEMPLATE_LIMITS.why.max}
          placeholder="e.g. Without access, launch can stall for days."
          aria-invalid={Boolean(showError('whyItMatters'))}
          className={cx(
            'mt-1 w-full resize-y rounded-md border bg-white px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay',
            showError('whyItMatters') ? 'border-bad' : 'border-line',
          )}
        />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          {showError('whyItMatters') ? (
            <p className="text-xs text-bad" role="alert">
              {errors.whyItMatters}
            </p>
          ) : (
            <span className="text-[0.6875rem] text-muted">Shown as the business impact of leaving this open.</span>
          )}
          <span className="text-[0.6875rem] text-muted tabular-nums">
            {length(draft.whyItMatters)} / {TEMPLATE_LIMITS.why.max}
          </span>
        </div>
      </div>

      <div>
        <label htmlFor="check-question" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
          Default client question
        </label>
        <textarea
          id="check-question"
          value={draft.defaultQuestion}
          onChange={(event) => set('defaultQuestion', event.target.value)}
          rows={2}
          maxLength={TEMPLATE_LIMITS.question.max}
          placeholder="e.g. Who owns the domain, and can you share registrar access?"
          aria-invalid={Boolean(showError('defaultQuestion'))}
          className={cx(
            'mt-1 w-full resize-y rounded-md border bg-white px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:border-clay',
            showError('defaultQuestion') ? 'border-bad' : 'border-line',
          )}
        />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          {showError('defaultQuestion') ? (
            <p className="text-xs text-bad" role="alert">
              {errors.defaultQuestion}
            </p>
          ) : (
            <span className="text-[0.6875rem] text-muted">The question is added to your client questions when this is open.</span>
          )}
          <span className="text-[0.6875rem] text-muted tabular-nums">
            {length(draft.defaultQuestion)} / {TEMPLATE_LIMITS.question.max}
          </span>
        </div>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(event) => set('enabled', event.target.checked)}
          className="size-4 accent-indigo"
        />
        <span className="text-sm text-ink">On. This check runs on new requests.</span>
      </label>

      <div className="rounded-lg border border-line bg-paper p-3">
        <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Preview as an open point</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <PriorityBadge priority={draft.priority} />
          <Pill tone="tbc">{draft.category}</Pill>
          <Pill tone="tbc">My check</Pill>
        </div>
        <p className="mt-2 font-display text-base font-medium text-ink">{draft.title.trim() || 'Your check title'}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          <span className="font-semibold text-ink">Why it matters: </span>
          {draft.whyItMatters.trim() || 'Your explanation of the impact.'}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink">{draft.defaultQuestion.trim() || 'Your client question.'}</p>
        <p className="mt-2 border-t border-line pt-2 text-[0.6875rem] leading-relaxed text-muted">
          If the client mentions any of these words, this will show as Verified with their exact quote.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <button
          type="submit"
          disabled={!valid}
          className="inline-flex h-10 items-center rounded-md bg-ink px-4 text-sm font-semibold text-paper transition-colors hover:bg-indigo disabled:cursor-not-allowed disabled:opacity-40"
        >
          Save check
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-10 items-center rounded-md px-3 text-sm font-semibold text-muted transition-colors hover:bg-mist hover:text-ink"
        >
          Cancel
        </button>
        {!valid && attempted && <span className="text-xs text-muted">Fix the highlighted fields to save.</span>}
      </div>

    </form>
  )
}
