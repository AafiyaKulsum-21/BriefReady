import { Bell, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'

import { cx } from '../lib/cx'
import {
  formatReminderDate,
  groupReminders,
  isDueSoon,
  isOverdue,
  isUrgent,
  reminderKindLabel,
  useReminders,
  type Reminder,
} from '../lib/reminders'
import { useStore } from '../lib/session'
import { Pill } from './Bits'

type View = 'list' | 'diary'
type Filter = 'all' | 'pending' | 'done'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'done', label: 'Done' },
]

const PANEL_WIDTH = 360

export function ReminderBell() {
  const { reminders, pending, markDone, remove } = useReminders()
  const { session } = useStore()
  const { pathname } = useLocation()
  // On a brief the bell belongs to that brief; anywhere else it is the full
  // diary. A deadline from another brief must never look like it belongs to the
  // one on screen.
  const briefId = pathname === '/brief' && session?.draft ? session.id : null
  const belongsToBrief = (reminder: Reminder) => reminder.id.split('::')[0] === briefId
  const briefReminders = briefId ? reminders.filter(belongsToBrief) : reminders
  const briefPending = briefId ? pending.filter(belongsToBrief) : pending
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('list')
  const [filter, setFilter] = useState<Filter>('all')
  const [position, setPosition] = useState({ top: 0, left: 12, width: PANEL_WIDTH, maxHeight: 480 })

  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const lastPulse = useRef('')
  const homeVisits = useRef(0)
  const previousPath = useRef(pathname)

  if (previousPath.current !== pathname) {
    previousPath.current = pathname
    if (pathname === '/') homeVisits.current += 1
  }

  const urgent = briefPending.some((reminder) => isUrgent(reminder))

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 24)
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))
      const headerBottom = buttonRef.current?.closest('header')?.getBoundingClientRect().bottom ?? rect.bottom
      const top = Math.max(rect.bottom + 8, headerBottom + 8)
      setPosition({ top, left, width, maxHeight: Math.max(220, window.innerHeight - top - 16) })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (open) panelRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (pathname !== '/' || !urgent) return
    const key = String(homeVisits.current)
    if (lastPulse.current === key) return
    lastPulse.current = key

    const node = buttonRef.current
    if (!node || typeof node.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    node.animate(
      [
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgb(183 121 31 / 0)' },
        { transform: 'scale(1.08)', boxShadow: '0 0 0 6px rgb(183 121 31 / 0.16)' },
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgb(183 121 31 / 0)' },
        { transform: 'scale(1.05)', boxShadow: '0 0 0 4px rgb(183 121 31 / 0.12)' },
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgb(183 121 31 / 0)' },
      ],
      { duration: 1400, easing: 'ease-in-out' },
    )
  }, [pathname, urgent])

  const toggle = () => {
    if (!open) {
      setView('list')
      setFilter('all')
    }
    setOpen((value) => !value)
  }

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const visible = briefReminders.filter((reminder) => filter === 'all' || reminder.status === filter)
  const groups = groupReminders(visible)

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={`Deadline reminders${briefPending.length > 0 ? `, ${briefPending.length} pending` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="deadline-reminders"
        className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-transparent text-ink transition-colors hover:border-line-strong hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
      >
        <Bell className={cx('size-[18px]', urgent && 'text-warn-ink')} aria-hidden />
        {briefPending.length > 0 && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-sm bg-bad px-1 text-[10px] leading-none font-semibold tabular-nums text-paper"
          >
            {briefPending.length > 9 ? '9+' : briefPending.length}
          </span>
        )}
      </button>

      <span aria-live="polite" className="sr-only">
        {briefPending.length === 0 ? 'No pending deadlines' : `${briefPending.length} pending deadline${briefPending.length === 1 ? '' : 's'}`}
      </span>

      {open &&
        createPortal(
          <div
            id="deadline-reminders"
            ref={panelRef}
            role="dialog"
            aria-label="Deadline reminders"
            tabIndex={-1}
            style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}
            className="fixed z-[60] flex flex-col overflow-hidden border border-line bg-white shadow-[0_18px_50px_-30px_rgb(30_33_28/0.45)] outline-none print:hidden"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
              <p className="font-display text-base font-medium text-ink">
                {view === 'diary' ? 'Deadline diary' : 'Deadline reminders'}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-[0.6875rem] tabular-nums text-muted">{briefPending.length} pending</span>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close deadline reminders"
                  className="inline-flex size-6 items-center justify-center rounded-sm text-muted transition-colors hover:bg-mist hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
            </div>

            {view === 'list' ? (
              briefPending.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-muted">No pending deadlines.</p>
              ) : (
                <ul className="min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
                  {briefPending.map((reminder) => (
                    <ReminderRow key={reminder.id} reminder={reminder} showDate onDone={markDone} onRemove={remove} />
                  ))}
                </ul>
              )
            ) : (
              <>
                <div role="group" aria-label="Filter deadlines" className="flex shrink-0 gap-4 border-b border-line px-4 py-2">
                  {FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={filter === item.id}
                      onClick={() => setFilter(item.id)}
                      className={cx(
                        'border-b-2 px-0 py-1 text-[0.6875rem] font-semibold transition-colors',
                        filter === item.id ? 'border-clay text-ink' : 'border-transparent text-muted hover:text-ink',
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {groups.length === 0 ? (
                  <p className="px-4 py-10 text-center text-sm text-muted">
                    {filter === 'pending' ? 'No pending deadlines.' : filter === 'done' ? 'Nothing marked done yet.' : 'No deadlines yet.'}
                  </p>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {groups.map((group) => (
                      <section key={group.date}>
                        <h3 className="sticky top-0 z-10 border-b border-line/60 bg-paper px-4 py-1.5 text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                          {formatReminderDate(group.date, true)}
                        </h3>
                        <ul className="divide-y divide-line/70">
                          {group.items.map((reminder) => (
                            <ReminderRow key={reminder.id} reminder={reminder} onDone={markDone} onRemove={remove} />
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </>
            )}

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 py-2">
              <span className="text-[0.625rem] text-muted">Saved in this browser</span>
              <button
                type="button"
                onClick={() => {
                  if (view === 'list') {
                    setFilter('all')
                    setView('diary')
                  } else {
                    setView('list')
                  }
                }}
                className="text-xs font-semibold text-clay transition-colors hover:text-clay-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
              >
                {view === 'list' ? 'View all' : 'Back to pending'}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function ReminderRow({
  reminder,
  showDate = false,
  onDone,
  onRemove,
}: {
  reminder: Reminder
  showDate?: boolean
  onDone: (id: string) => void
  onRemove: (id: string) => void
}) {
  const done = reminder.status === 'done'

  return (
    <li className="px-4 py-3">
      <p className={cx('text-sm leading-snug', done ? 'text-muted line-through' : 'text-ink')}>
        {showDate && (
          <>
            <span className="font-semibold">{formatReminderDate(reminder.date)}</span>: {' '}
          </>
        )}
        {reminder.note}
        {reminder.client && <span className="text-muted"> (Client: {reminder.client})</span>}.
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Pill tone={reminder.needsConfirmation ? 'medium' : 'low'}>{reminderKindLabel(reminder)}</Pill>
        {isOverdue(reminder) && <Pill tone="high">Overdue</Pill>}
        {isDueSoon(reminder) && <Pill tone="medium">Due soon</Pill>}
        {done && <Pill tone="low">Done</Pill>}
        <span className="ml-auto inline-flex items-center gap-2">
          {!done && (
            <button
              type="button"
              onClick={() => onDone(reminder.id)}
              aria-label={`Mark ${formatReminderDate(reminder.date)} ${reminder.note} as done`}
              className="rounded-sm px-2 py-1 text-xs font-semibold text-clay transition-colors hover:bg-clay-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
            >
              Mark as done
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(reminder.id)}
            aria-label={`Delete ${formatReminderDate(reminder.date)} ${reminder.note}`}
            className="rounded-sm px-2 py-1 text-xs font-semibold text-muted transition-colors hover:bg-bad-soft hover:text-bad focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
          >
            Delete
          </button>
        </span>
      </div>
    </li>
  )
}
