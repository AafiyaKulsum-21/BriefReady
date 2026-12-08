import { ArrowDown, ArrowUp, Download, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { CopyButton, EmptyState } from '../Bits'
import { downloadText } from '../../lib/clipboard'
import { cx } from '../../lib/cx'
import { CHECK_LABEL, checklistToText } from '../../lib/format'
import type { ChecklistItem } from '../../lib/types'

type Filter = 'all' | 'confirmed' | 'tbc' | 'not-requested'

const STATUS_OPTIONS: { value: ChecklistItem['status']; label: string }[] = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'tbc', label: 'To be confirmed' },
  { value: 'not-requested', label: 'Not requested' },
]

const STATUS_CHIP: Record<ChecklistItem['status'], string> = {
  confirmed: 'border-ok text-ok',
  tbc: 'border-warn text-warn-ink',
  'not-requested': 'border-line-strong text-muted',
}

export function ChecklistPanel({ items, onChange }: { items: ChecklistItem[]; onChange: (items: ChecklistItem[]) => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [hideDone, setHideDone] = useState(false)

  const update = (id: string, patch: Partial<ChecklistItem>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const remove = (id: string) => onChange(items.filter((item) => item.id !== id))

  const move = (index: number, direction: -1 | 1) => {
    const next = [...items]
    const target = index + direction
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  const add = () => {
    onChange([
      ...items,
      {
        id: `check_edit_${Date.now()}`,
        title: 'New deliverable',
        status: 'tbc',
        owner: 'To be confirmed',
        due: 'To be confirmed',
        source: 'Added manually',
        done: false,
      },
    ])
  }

  const counts = {
    all: items.length,
    confirmed: items.filter((i) => i.status === 'confirmed').length,
    tbc: items.filter((i) => i.status === 'tbc').length,
    'not-requested': items.filter((i) => i.status === 'not-requested').length,
  }

  const visible = items.filter((item) => {
    if (filter !== 'all' && item.status !== filter) return false
    if (hideDone && item.done) return false
    return true
  })

  return (
    <div className="border-y border-line">
      <div className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-medium text-ink">Deliverables checklist</h2>
          <p className="mt-0.5 text-xs text-muted">
            {items.filter((i) => i.done).length} of {items.length} complete · confirmed rows are safe to quote
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton text={checklistToText(items)} label="Copy checklist" tone="ghost" />
          <button
            type="button"
            onClick={() => downloadText('deliverables-checklist.txt', checklistToText(items), 'text/plain;charset=utf-8')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
          >
            <Download className="size-3.5" aria-hidden /> Export
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-5 border-t border-line py-2">
        {(
          [
            ['all', 'All'],
            ['confirmed', 'Confirmed'],
            ['tbc', 'To be confirmed'],
            ['not-requested', 'Not requested'],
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
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
          <input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} className="size-3.5 accent-indigo" />
          Hide completed
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="border-t border-line py-4">
          <EmptyState title="No rows here" body="Try another status filter, or add a deliverable of your own." />
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {visible.map((item) => {
            const index = items.findIndex((i) => i.id === item.id)
            return (
              <li key={item.id} className={cx('py-3.5', item.done && 'opacity-60')}>
                <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
                  <label className="flex cursor-pointer items-center pt-1">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={(event) => update(item.id, { done: event.target.checked })}
                      className="size-4 accent-indigo"
                    />
                    <span className="sr-only">Mark {item.title} complete</span>
                  </label>
                  <input
                    value={item.title}
                    onChange={(event) => update(item.id, { title: event.target.value })}
                    aria-label="Deliverable"
                    className={cx(
                      'h-8 min-w-0 flex-1 rounded-sm border border-transparent bg-transparent px-1 text-sm font-medium text-ink outline-none transition-colors hover:border-line focus-visible:border-line-strong',
                      item.done && 'line-through',
                    )}
                  />
                  <select
                    value={item.status}
                    onChange={(event) => update(item.id, { status: event.target.value as ChecklistItem['status'] })}
                    aria-label={`Status for ${item.title}`}
                    className={cx('h-7 shrink-0 cursor-pointer appearance-none border-l-2 bg-transparent pr-1 pl-2 text-[0.625rem] font-semibold tracking-[0.08em] uppercase outline-none', STATUS_CHIP[item.status])}
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2 pl-6 sm:grid-cols-[1fr_1fr_auto]">
                  <label className="flex items-center gap-1.5 text-[0.6875rem] text-muted">
                    <span className="shrink-0">Owner</span>
                    <input
                      value={item.owner}
                      onChange={(event) => update(item.id, { owner: event.target.value })}
                      className="h-7 w-full min-w-0 rounded-sm border border-line bg-paper/60 px-1.5 text-xs text-ink outline-none focus:border-clay"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[0.6875rem] text-muted">
                    <span className="shrink-0">Due</span>
                    <input
                      value={item.due}
                      onChange={(event) => update(item.id, { due: event.target.value })}
                      className="h-7 w-full min-w-0 rounded-sm border border-line bg-paper/60 px-1.5 text-xs text-ink outline-none focus:border-clay"
                    />
                  </label>
                  <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => move(index, -1)}
                      disabled={index <= 0}
                      className="inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors hover:bg-mist hover:text-ink disabled:opacity-30"
                    >
                      <ArrowUp className="size-3.5" aria-hidden />
                      <span className="sr-only">Move up</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, 1)}
                      disabled={index >= items.length - 1}
                      className="inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors hover:bg-mist hover:text-ink disabled:opacity-30"
                    >
                      <ArrowDown className="size-3.5" aria-hidden />
                      <span className="sr-only">Move down</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(item.id)}
                      className="inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors hover:bg-bad-soft hover:text-bad"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      <span className="sr-only">Delete {item.title}</span>
                    </button>
                  </div>
                </div>

                <p className="mt-2 pl-6 text-[0.6875rem] leading-relaxed text-muted">
                  <span className="font-semibold text-ink">Source: </span>
                  {item.source === 'Not specified' ? (
                    'Not specified in the request'
                  ) : item.source === 'Added manually' ? (
                    'Added manually'
                  ) : (
                    <span className="italic">“{item.source}”</span>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex flex-col gap-3 border-t border-line py-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={add}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-md border border-dashed border-line-strong px-4 text-xs font-semibold text-muted transition-colors hover:border-clay hover:text-clay"
        >
          <Plus className="size-3.5" aria-hidden /> Add deliverable
        </button>
        <p className="max-w-xl text-[0.6875rem] leading-relaxed text-muted">
          Statuses: {STATUS_OPTIONS.map((option) => CHECK_LABEL[option.value]).join(' · ')}. Rows marked “To be confirmed” are not
          agreed work. Do not quote them as included.
        </p>
      </div>
    </div>
  )
}
