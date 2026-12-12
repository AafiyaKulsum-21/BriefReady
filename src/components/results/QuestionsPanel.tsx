import { Check, Mail, MessageSquarePlus, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { AutoTextarea, CopyButton, EmptyState, Pill, PriorityBadge } from '../Bits'
import { cx } from '../../lib/cx'
import { clientMessage, questionsToText } from '../../lib/format'
import type { ClientQuestion, Priority } from '../../lib/types'

type Filter = 'all' | Priority

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

/**
 * The three working tiers. Priority stays editable on every card; moving a
 * question between tiers is done with the existing priority control.
 */
const TIERS: { priority: Priority; label: string; hint: string }[] = [
  { priority: 'high', label: 'Critical', hint: 'Answer before quoting or starting.' },
  { priority: 'medium', label: 'Important', hint: 'Shapes quality and how the work runs.' },
  { priority: 'low', label: 'Optional', hint: 'Can be cleared up later.' },
]

export function QuestionsPanel({ questions, onChange }: { questions: ClientQuestion[]; onChange: (questions: ClientQuestion[]) => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [showAnswered, setShowAnswered] = useState(true)
  const [expanded, setExpanded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newQuestion, setNewQuestion] = useState('')
  const [messageOpen, setMessageOpen] = useState(false)
  const [message, setMessage] = useState('')

  const update = (id: string, patch: Partial<ClientQuestion>) => {
    onChange(questions.map((question) => (question.id === id ? { ...question, ...patch } : question)))
  }

  const remove = (id: string) => onChange(questions.filter((question) => question.id !== id))

  const add = () => {
    const text = newQuestion.trim()
    if (!text) return
    onChange([
      ...questions,
      {
        id: `q_edit_${Date.now()}`,
        question: text,
        reason: 'Added manually.',
        priority: 'medium',
        category: 'Scope',
        related: 'Custom question',
        answered: false,
        answer: '',
      },
    ])
    setNewQuestion('')
    setAdding(false)
  }

  const unanswered = questions.filter((question) => !question.answered)

  /** Builds the message from the current questions, then lets the freelancer edit it. */
  const generateMessage = () => {
    setMessage(clientMessage(questions))
    setMessageOpen(true)
  }

  const filtered = questions
    .filter((question) => (filter === 'all' ? true : question.priority === filter))
    .filter((question) => (showAnswered ? true : !question.answered))
    .slice()
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])

  const visible = expanded ? filtered : filtered.slice(0, 8)
  const remaining = filtered.length - visible.length
  const numberById = new Map(visible.map((question, index) => [question.id, index + 1]))
  const sections = TIERS.map((tier) => ({ ...tier, items: visible.filter((question) => question.priority === tier.priority) })).filter(
    (section) => section.items.length > 0,
  )

  return (
    <div>
      <div className="border-y border-line">
        <div className="py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-lg">
            <h2 className="font-display text-xl font-medium text-ink">Questions for the client</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Each question closes a specific gap, is ordered by impact, and avoids jargon. The copied message is ready to
              paste into WhatsApp, email or Slack.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={generateMessage}
              disabled={unanswered.length === 0}
              title={
                unanswered.length === 0
                  ? 'Every question is answered — there is nothing left to ask.'
                  : 'Build a polite, client-ready message from the unanswered questions.'
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Mail className="size-3.5" aria-hidden /> Generate Client Message
            </button>
            <CopyButton text={questionsToText(questions)} label="Copy all questions" tone="solid" />
            <button
              type="button"
              onClick={() => setAdding((value) => !value)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
            >
              <MessageSquarePlus className="size-3.5" aria-hidden /> Add question
            </button>
          </div>
        </div>

          {adding && (
            <div className="mt-4 flex flex-col gap-2 border-l-2 border-clay pl-3 sm:flex-row">
            <input
              value={newQuestion}
              onChange={(event) => setNewQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') add()
              }}
              placeholder="e.g. Which pages should launch first?"
              aria-label="New question"
              className="h-10 flex-1 rounded-sm border border-line bg-white px-3 text-sm text-ink outline-none focus:border-clay"
            />
            <button
              type="button"
              onClick={add}
              disabled={!newQuestion.trim()}
              className="inline-flex h-10 items-center justify-center gap-1 rounded-md bg-ink px-4 text-xs font-semibold text-paper hover:bg-indigo disabled:opacity-40"
            >
              <Plus className="size-3.5" aria-hidden /> Add
            </button>
          </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-5 border-t border-line py-2">
        {(
          [
            ['all', 'All priorities'],
            ['high', 'High'],
            ['medium', 'Medium'],
            ['low', 'Low'],
          ] as [Filter, string][]
        ).map(([value, label]) => {
          const count = value === 'all' ? questions.length : questions.filter((q) => q.priority === value).length
          return (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cx(
                'inline-flex items-center gap-2 border-b-2 px-0 py-2 text-xs font-semibold transition-colors',
                filter === value ? 'border-clay text-ink' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              {label}
              <span className={cx('tabular-nums', filter === value ? 'text-clay' : 'text-muted')}>{count}</span>
            </button>
          )
        })}
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
          <input type="checkbox" checked={showAnswered} onChange={(event) => setShowAnswered(event.target.checked)} className="size-3.5 accent-indigo" />
          Show answered
        </label>
        </div>
      </div>

      {messageOpen && (
        <div className="mt-4 rounded-lg border border-line bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">Client message</p>
            <span className="text-[0.6875rem] text-muted">
              {unanswered.length} unanswered question{unanswered.length === 1 ? '' : 's'} included
            </span>
          </div>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={10}
            aria-label="Client message"
            className="mt-2 w-full resize-y rounded-sm border border-line bg-paper px-2.5 py-2 text-sm leading-relaxed text-ink outline-none focus:border-clay"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <CopyButton text={message} label="Copy message" toastText="Message copied" tone="solid" />
            <button
              type="button"
              onClick={generateMessage}
              className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
            >
              Regenerate
            </button>
            <button
              type="button"
              onClick={() => setMessageOpen(false)}
              className="inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold text-muted transition-colors hover:bg-mist hover:text-ink"
            >
              Close
            </button>
            <span className="text-[0.6875rem] text-muted">Edit before sending. Only unanswered questions are included.</span>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="No questions here" body="Change the filter, or add a question of your own." />
        </div>
      ) : (
        <div className="mt-5 space-y-7">
          {sections.map((section) => (
            <section key={section.priority}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-line pb-1.5">
                <h3 className="text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">{section.label}</h3>
                <p className="text-[0.6875rem] text-muted">{section.hint}</p>
              </div>
              <ul className="divide-y divide-line">
                {section.items.map((question) => {
                  const index = (numberById.get(question.id) ?? 1) - 1
                  return (
                    <li key={question.id} className="py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-xs text-clay tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <PriorityBadge priority={question.priority} />
                        <Pill tone="tbc">{question.category}</Pill>
                        {question.answered && (
                          <Pill tone="confirmed">
                            <Check className="size-3" aria-hidden /> Answered
                          </Pill>
                        )}
                        <button
                          type="button"
                          onClick={() => update(question.id, { answered: !question.answered })}
                          className={cx(
                            'ml-auto inline-flex h-7 items-center gap-1 border-l-2 px-2 text-[0.6875rem] font-semibold transition-colors',
                            question.answered ? 'border-ok text-ok hover:bg-ok-soft' : 'border-line text-muted hover:border-ok hover:text-ok',
                          )}
                        >
                          {question.answered ? 'Mark unanswered' : 'Mark answered'}
                        </button>
                      </div>

                      <AutoTextarea
                        value={question.question}
                        onChange={(value) => update(question.id, { question: value })}
                        aria-label={`Question ${index + 1}`}
                        className="mt-2 text-[0.9375rem] leading-relaxed font-medium text-ink"
                      />

                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        <span className="font-semibold text-ink">Why: </span>
                        {question.reason}
                      </p>
                      <p className="mt-1 text-[0.6875rem] text-muted">
                        Related item: <span className="font-medium text-ink">{question.related}</span>
                      </p>

                      <div className="mt-3 rounded-lg border border-blush bg-pale-pink p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">Client decision</p>
                          <span
                            className={cx(
                              'text-[0.625rem] font-semibold tracking-[0.08em] uppercase',
                              question.answered ? 'text-ok' : 'text-muted',
                            )}
                          >
                            {question.answered ? 'Decision recorded' : 'Awaiting client response'}
                          </span>
                        </div>
                        <label className="mt-2 block">
                          <span className="sr-only">Client decision</span>
                          <textarea
                            value={question.answer}
                            onChange={(event) => {
                              const answer = event.target.value
                              update(question.id, { answer, ...(answer.trim() ? { answered: true } : {}) })
                            }}
                            rows={2}
                            placeholder="Write what the client told you, or leave it empty until they reply."
                            aria-label={`Client decision for question ${index + 1}`}
                            className="w-full resize-y rounded-sm border border-line bg-white px-2.5 py-2 text-sm text-ink outline-none focus:border-clay"
                          />
                        </label>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1">
                        <CopyButton text={question.question} label="Copy" tone="quiet" />
                        <select
                          value={question.priority}
                          onChange={(event) => update(question.id, { priority: event.target.value as Priority })}
                          aria-label="Priority"
                          className="h-8 rounded-sm border border-line bg-white px-2 text-xs font-medium text-muted outline-none focus:border-clay"
                        >
                          <option value="high">High priority</option>
                          <option value="medium">Medium priority</option>
                          <option value="low">Low priority</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => remove(question.id)}
                          className="ml-auto inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors hover:bg-bad-soft hover:text-bad"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                          <span className="sr-only">Delete question</span>
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-3 inline-flex h-9 items-center rounded-md border border-dashed border-line-strong px-4 text-xs font-semibold text-muted transition-colors hover:border-clay hover:text-clay"
        >
          Show {remaining} more question{remaining === 1 ? '' : 's'}
        </button>
      )}

      <p className="mt-4 text-[0.6875rem] leading-relaxed text-muted">
        {questions.filter((q) => q.answered).length} of {questions.length} answered. Copying sends only the unanswered questions,
        with a short greeting and next-step note.
      </p>
    </div>
  )
}
