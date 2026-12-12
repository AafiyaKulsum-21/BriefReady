import { Pencil, Quote, X } from 'lucide-react'
import { useState } from 'react'

import { Pill, StatusBadge } from '../Bits'
import { cx } from '../../lib/cx'
import type { ExtractedItem, Status } from '../../lib/types'
import type { Citation } from './OriginalPanel'

const GROUP_ORDER = [
  'Deliverables',
  'Client context',
  'Features',
  'Pages & sections',
  'Content & assets',
  'Responsibilities',
  'Design direction',
  'Technical',
  'Timeline',
  'Budget',
  'Definition of done',
  'Scope',
  'Constraints',
]

type Filter = 'all' | Status

export function AnalysisPanel({
  items,
  onCite,
  onUpdate,
}: {
  items: ExtractedItem[]
  onCite: (citation: Citation) => void
  onUpdate: (id: string, patch: Partial<ExtractedItem>) => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<string | null>(null)

  const counts = {
    all: items.length,
    confirmed: items.filter((i) => i.status === 'confirmed').length,
    unclear: items.filter((i) => i.status === 'unclear').length,
    missing: items.filter((i) => i.status === 'missing').length,
  }

  const visible = filter === 'all' ? items : items.filter((i) => i.status === filter)

  const STATUS_ORDER: Record<Status, number> = { confirmed: 0, unclear: 1, missing: 2 }
  const ordered = [...visible].sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    if (byStatus !== 0) return byStatus
    const aIndex = GROUP_ORDER.indexOf(a.category)
    const bIndex = GROUP_ORDER.indexOf(b.category)
    return (aIndex === -1 ? GROUP_ORDER.length : aIndex) - (bIndex === -1 ? GROUP_ORDER.length : bIndex)
  })

  return (
    <div>
      <div className="flex flex-wrap items-center gap-5 border-b border-line">
        {(
          [
            ['all', 'All items'],
            ['confirmed', 'Confirmed'],
            ['unclear', 'Unclear'],
            ['missing', 'Missing'],
          ] as [Filter, string][]
        ).map(([value, label]) => (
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
            <span className={cx('tabular-nums', filter === value ? 'text-clay' : 'text-muted')}>{counts[value]}</span>
          </button>
        ))}
      </div>

      {ordered.length === 0 ? (
        <div className="mt-6 border-y border-line py-10 text-center">
          <p className="font-display text-lg text-ink">Nothing here</p>
          <p className="mt-1 text-sm text-muted">No items match this filter.</p>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {ordered.map((item) => (
            <AnalysisCard
              key={item.id}
              item={item}
              editing={editing === item.id}
              onCancel={() => setEditing(null)}
              onSave={(patch) => {
                onUpdate(item.id, patch)
                setEditing(null)
              }}
              onCite={onCite}
            />
          ))}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-ok" aria-hidden /> Explicitly stated
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-warn" aria-hidden /> Needs interpretation
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-bad" aria-hidden /> Needs a client answer
        </span>
      </div>
    </div>
  )
}

function AnalysisCard({
  item,
  editing,
  onCancel,
  onSave,
  onCite,
}: {
  item: ExtractedItem
  editing: boolean
  onCancel: () => void
  onSave: (patch: Partial<ExtractedItem>) => void
  onCite: (citation: Citation) => void
}) {
  const [title, setTitle] = useState(item.title)
  const [detail, setDetail] = useState(item.detail)
  const [status, setStatus] = useState<Status>(item.status)
  const [decisionDraft, setDecisionDraft] = useState(item.clientDecision ?? '')
  const [editingDecision, setEditingDecision] = useState(false)

  const startDecisionEdit = () => {
    setDecisionDraft(item.clientDecision ?? '')
    setEditingDecision(true)
  }

  const saveDecision = () => {
    onSave({ clientDecision: decisionDraft.trim() })
    setEditingDecision(false)
  }

  const cancelDecision = () => {
    setDecisionDraft(item.clientDecision ?? '')
    setEditingDecision(false)
  }

  const hasDecision = Boolean(item.clientDecision?.trim())

  return (
    <article className="rounded-lg border border-line bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[1.0625rem] leading-snug font-medium tracking-[-0.015em] text-ink">{item.title}</h3>
          <p className="mt-1 text-[0.6875rem] font-medium tracking-[0.08em] text-muted uppercase">
            {item.category}
            {item.priority === 'high' && item.status !== 'confirmed' ? ' · important' : ''}
          </p>
          {item.origin === 'custom' && <Pill tone="tbc" className="mt-1.5">My check</Pill>}
        </div>
        <StatusBadge status={item.status} />
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <label className="block">
            <span className="text-xs font-medium text-muted">Title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink outline-none focus:border-clay"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Detail</span>
            <textarea
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              rows={3}
              className="mt-1 w-full resize-y rounded-sm border border-line bg-paper px-2.5 py-2 text-sm text-ink outline-none focus:border-clay"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as Status)}
              className="mt-1 h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink outline-none focus:border-clay"
            >
              <option value="confirmed">Confirmed</option>
              <option value="unclear">Unclear</option>
              <option value="missing">Missing</option>
            </select>
          </label>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSave({ title: title.trim() || item.title, detail: detail.trim() || item.detail, status })}
              className="inline-flex h-8 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo"
            >
              Save
            </button>
            <button type="button" onClick={onCancel} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted hover:text-ink">
              <X className="size-3.5" aria-hidden /> Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm leading-relaxed text-muted">{item.detail}</p>

          {!item.quote && item.status === 'missing' && (
            <p className="mt-3 border-l-2 border-line pl-3 text-[0.6875rem] leading-relaxed text-muted">
              Not stated in the request — there is no sentence to quote.
            </p>
          )}

          {item.quote && (
            <button
              type="button"
              onClick={() => {
                if (item.quoteStart !== undefined && item.quoteEnd !== undefined) {
                  onCite({ start: item.quoteStart, end: item.quoteEnd })
                }
              }}
              className="mt-3 flex w-full items-start gap-2 border-l-2 border-line pl-3 text-left transition-colors hover:border-clay"
            >
              <Quote className="mt-0.5 size-3.5 shrink-0 text-clay" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.8125rem] leading-relaxed text-ink italic">“{item.quote}”</span>
                <span className="mt-1 block text-[0.6875rem] font-semibold text-clay">Show in original request →</span>
              </span>
            </button>
          )}

          {item.why && (
            <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted">
              <span className="font-semibold text-ink">Why it matters: </span>
              {item.why}
            </p>
          )}

          {item.question && (
            <div className="mt-3 rounded-md border-l-2 border-clay bg-cream px-3 py-2.5">
              <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">Ask the client</p>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">{item.question}</p>
            </div>
          )}

          <div className="mt-3 rounded-lg border border-blush bg-pale-pink p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">Client decision</p>
              <span
                className={cx(
                  'text-[0.625rem] font-semibold tracking-[0.08em] uppercase',
                  hasDecision ? 'text-ok' : 'text-muted',
                )}
              >
                {hasDecision ? 'Decision recorded' : item.status === 'confirmed' ? 'No note yet' : 'Awaiting client decision'}
              </span>
            </div>

            {editingDecision ? (
              <div className="mt-2 space-y-2">
                <textarea
                  value={decisionDraft}
                  onChange={(event) => setDecisionDraft(event.target.value)}
                  rows={3}
                  placeholder="Record the client’s answer here."
                  aria-label="Client decision"
                  className="w-full resize-y rounded-sm border border-line bg-white px-2.5 py-2 text-sm text-ink outline-none focus:border-clay"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveDecision}
                    className="inline-flex h-8 items-center rounded-md bg-ink px-3 text-xs font-semibold text-paper hover:bg-indigo"
                  >
                    Save decision
                  </button>
                  <button
                    type="button"
                    onClick={cancelDecision}
                    className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted hover:text-ink"
                  >
                    <X className="size-3.5" aria-hidden /> Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                {hasDecision ? (
                  <div className="mt-2 rounded-md border border-line bg-white/80 px-3 py-2">
                    <p className="text-[0.625rem] font-semibold tracking-[0.08em] text-muted uppercase">Saved client response</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink">“{item.clientDecision}”</p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    {item.status === 'confirmed'
                      ? 'This point is already confirmed. Write the client’s words here if you have them.'
                      : 'No response recorded yet.'}
                  </p>
                )}
                <button
                  type="button"
                  onClick={startDecisionEdit}
                  className="mt-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-clay transition-colors hover:bg-white/70"
                >
                  <Pencil className="size-3" aria-hidden /> {hasDecision ? 'Edit decision' : 'Add decision'}
                </button>
              </>
            )}
          </div>

        </>
      )}
    </article>
  )
}
