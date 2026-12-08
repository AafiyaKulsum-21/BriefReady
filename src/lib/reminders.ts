import { useCallback, useEffect, useRef, useState } from 'react'

import { findDateMentions, type DateKind } from './deadline'
import { useStore } from './session'
import type { Draft } from './types'

export type ReminderStatus = 'pending' | 'done'

/** A date kept in this browser's diary, with what the client's sentence said it was for. */
export type Reminder = {
  id: string
  title: string
  client: string | null
  /** UTC calendar date, YYYY-MM-DD. */
  date: string
  note: string
  /** Deadline, delivery, meeting, review or an unclear scheduled event. */
  kind: DateKind
  /** True when the sentence gave no clue and the client must confirm the date. */
  needsConfirmation: boolean
  status: ReminderStatus
  addedAt: string
}

const KEY = 'briefready:reminders:v1'
const MAX_REMINDERS = 60
const DAY_MS = 86_400_000

const REMINDER_KINDS: DateKind[] = ['deadline', 'delivery', 'meeting', 'review', 'event']

const STOP_NAMES = new Set([
  'a',
  'an',
  'and',
  'best',
  'by',
  'client',
  'due',
  'friday',
  'from',
  'monday',
  'my',
  'next',
  'our',
  'regards',
  'saturday',
  'sunday',
  'thanks',
  'the',
  'this',
  'thursday',
  'today',
  'tomorrow',
  'tuesday',
  'wednesday',
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
])

const CLIENT_PATTERNS = [
  /\b[Cc]lient(?:\s*[Nn]ame)?\s*[:\-–]\s*([\p{Lu}][\p{L}'’.-]+(?:\s+[\p{Lu}][\p{L}'’.-]+)?)/u,
  /\b(?:[Ff]or|[Ff]rom)\s+([\p{Lu}][\p{L}'’.-]+)\b/u,
  /\b(?:[Ii]'m|[Ii] am)\s+([\p{Lu}][\p{L}'’.-]+)\b/u,
  /(?:^|\n)\s*(?:thanks|thank you|regards|best)[,!\s]+([\p{Lu}][\p{L}'’.-]+)\s*[.!]?\s*$/imu,
]

const SUBJECT_TAIL_STOP = new Set(['and', 'after', 'before', 'by', 'due', 'for', 'in', 'on', 'to', 'with', 'within'])

/** Labels that name no work, so they are never stitched into a note. */
const GENERIC_LABELS = new Set(['other', 'project'])

const FOR_SUBJECT =
  /\bfor\s+(?:my|our|the|a|an)\s+([\p{L}\d][\p{L}\d'’&-]*(?:\s+[\p{L}\d][\p{L}\d'’&-]*){0,2})/iu

const NAMED_SUBJECT =
  /\b(website|site|shop|store|logo|app|page|pages|posts?|brand|video|deck|portfolio|design|copy|landing|presentation|campaign)\b/i

function extractClient(request: string): string | null {
  for (const pattern of CLIENT_PATTERNS) {
    const match = request.match(pattern)
    const raw = match?.[1]?.replace(/\s+/g, ' ').trim()
    const name = raw?.replace(/['’]s$/i, '').replace(/[.,;:!?'’]+$/, '').trim()
    if (name && !STOP_NAMES.has(name.toLowerCase())) return name
  }
  return null
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function shortTitle(request: string, projectLabel: string): string {
  const match = request.match(FOR_SUBJECT)
  const words = match?.[1]?.replace(/\s+/g, ' ').trim().split(' ') ?? []
  while (words.length > 0 && SUBJECT_TAIL_STOP.has(words[words.length - 1].toLowerCase())) words.pop()
  const subject = words.join(' ')
  const generic = GENERIC_LABELS.has(projectLabel.toLowerCase())
  if (subject) {
    const label = projectLabel.toLowerCase()
    const title = NAMED_SUBJECT.test(subject) || generic ? subject : `${subject} ${label}`
    return capitalize(title).slice(0, 60)
  }
  // With no subject in the request, name the work instead of repeating a
  // placeholder label, so a note reads “deliver the project”, not “deliver the other”.
  return generic ? 'project' : projectLabel
}

function noteSubject(title: string, projectLabel: string): string {
  const lowerTitle = title.toLowerCase()
  const lowerLabel = projectLabel.toLowerCase()
  if (lowerTitle.includes(lowerLabel)) return lowerTitle
  if (/\b(website|site|logo|app|pages?|posts?|video|deck|portfolio|design|copy|presentation|campaign|branding)\b/i.test(title)) {
    return lowerTitle
  }
  return `${lowerTitle} ${lowerLabel}`
}

/** What the reminder asks the freelancer to do, written for the date's own type. */
function reminderNote(kind: DateKind, subject: string, needsConfirmation: boolean): string {
  if (needsConfirmation) return `confirm the date for the ${subject}`
  switch (kind) {
    case 'meeting':
      return `meeting about the ${subject}`
    case 'review':
      return `client review of the ${subject}`
    case 'delivery':
      return `deliver the ${subject}`
    default:
      return `submit the ${subject}`
  }
}

function buildReminders(briefId: string, request: string, draft: Draft): Reminder[] {
  const mentions = findDateMentions(request)
  if (mentions.length === 0) return []

  const title = shortTitle(request, draft.analysis.projectLabel)
  const client = extractClient(request)
  const subject = noteSubject(title, draft.analysis.projectLabel)
  const addedAt = new Date().toISOString()

  return mentions.map((mention) => ({
    // One reminder per brief, date and type: re-analysing or re-saving the same
    // brief can never add a second copy.
    id: `${briefId}::${mention.at}::${mention.kind}`,
    title,
    client,
    date: new Date(mention.at).toISOString().slice(0, 10),
    note: reminderNote(mention.kind, subject, mention.needsConfirmation),
    kind: mention.kind,
    needsConfirmation: mention.needsConfirmation,
    status: 'pending' as ReminderStatus,
    addedAt,
  }))
}

function dateAtUtc(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const at = Date.UTC(year, month - 1, day)
  const check = new Date(at)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return at
}

function isReminder(value: unknown): value is Reminder {
  if (!value || typeof value !== 'object') return false
  const reminder = value as Partial<Reminder>
  return (
    typeof reminder.id === 'string' &&
    typeof reminder.title === 'string' &&
    (reminder.client === null || typeof reminder.client === 'string') &&
    typeof reminder.date === 'string' &&
    dateAtUtc(reminder.date) !== null &&
    typeof reminder.note === 'string' &&
    (reminder.status === 'pending' || reminder.status === 'done') &&
    typeof reminder.addedAt === 'string' &&
    (reminder.kind === undefined || REMINDER_KINDS.includes(reminder.kind)) &&
    (reminder.needsConfirmation === undefined || typeof reminder.needsConfirmation === 'boolean')
  )
}

function loadReminders(): Reminder[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isReminder)
      .map((reminder) => ({
        ...reminder,
        // Reminders saved before dates were classified stay valid deadlines.
        kind: reminder.kind ?? 'deadline',
        needsConfirmation: reminder.needsConfirmation === true,
      }))
      .slice(0, MAX_REMINDERS)
  } catch {
    return []
  }
}

/** Stable identity used to stop the same event being added twice. */
function reminderKey(reminder: Reminder): string {
  // The brief id is part of the identity, so the same date and wording in two
  // different briefs is kept as two reminders.
  const briefId = reminder.id.split('::')[0] ?? ''
  return `${briefId}|${reminder.date}|${reminder.title}|${reminder.note}`
}

export function reminderKindLabel(reminder: Reminder): string {
  if (reminder.needsConfirmation) return 'Needs confirmation'
  switch (reminder.kind) {
    case 'meeting':
      return 'Meeting'
    case 'review':
      return 'Review'
    case 'delivery':
      return 'Delivery'
    case 'event':
      return 'Scheduled event'
    default:
      return 'Deadline'
  }
}

export function reminderDaysLeft(date: string, now: Date = new Date()): number {
  const at = dateAtUtc(date)
  if (at === null) return 0
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((at - today) / DAY_MS)
}

export function isOverdue(reminder: Reminder, now?: Date): boolean {
  return reminder.status === 'pending' && reminderDaysLeft(reminder.date, now) < 0
}

export function isDueSoon(reminder: Reminder, now?: Date): boolean {
  const days = reminderDaysLeft(reminder.date, now)
  return reminder.status === 'pending' && days >= 0 && days <= 1
}

export function isUrgent(reminder: Reminder, now?: Date): boolean {
  return reminder.status === 'pending' && reminderDaysLeft(reminder.date, now) <= 2
}

export function sortReminders(reminders: Reminder[]): Reminder[] {
  return [...reminders].sort((a, b) => a.date.localeCompare(b.date) || a.addedAt.localeCompare(b.addedAt))
}

export function formatReminderDate(date: string, withYear = false): string {
  const at = dateAtUtc(date)
  if (at === null) return date
  const value = new Date(at)
  const day = value.getUTCDate()
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th'
  const month = new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' }).format(value)
  return `${day}${suffix} ${month}${withYear ? ` ${value.getUTCFullYear()}` : ''}`
}

export function groupReminders(reminders: Reminder[]): { date: string; items: Reminder[] }[] {
  const groups: { date: string; items: Reminder[] }[] = []
  for (const reminder of sortReminders(reminders)) {
    const last = groups[groups.length - 1]
    if (last && last.date === reminder.date) last.items.push(reminder)
    else groups.push({ date: reminder.date, items: [reminder] })
  }
  return groups
}

/**
 * Builds the local deadline diary from requests that are analysed while the
 * app is open, and keeps it in `localStorage` beside the saved drafts.
 *
 * Every date in the client's message becomes its own entry, labelled with what
 * the sentence said it was for. Dates that appear in more than one sentence,
 * or briefs that are analysed again, never create duplicates.
 */
export function useReminders() {
  const { session, history } = useStore()
  const [reminders, setReminders] = useState<Reminder[]>(loadReminders)
  const seen = useRef<Set<string> | null>(null)

  // Existing saved drafts are left exactly as they were: only requests analysed
  // in this session, or newly saved from now on, create diary entries.
  if (seen.current === null) {
    const ids = new Set(history.map((entry) => entry.id))
    if (session?.draft) ids.add(session.id)
    seen.current = ids
  }

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(reminders))
    } catch {
      /* storage blocked or full: keep working in memory */
    }
  }, [reminders])

  useEffect(() => {
    const ids = seen.current
    if (!ids) return

    const fresh: Reminder[] = []
    const consider = (id: string, request: string, draft: Draft) => {
      if (!id || ids.has(id)) return
      ids.add(id)
      fresh.push(...buildReminders(id, request, draft))
    }

    if (session?.draft) consider(session.id, session.request, session.draft)
    for (const entry of history) consider(entry.id, entry.request, entry.draft)

    if (fresh.length === 0) return
    setReminders((previous) => {
      const knownIds = new Set(previous.map((reminder) => reminder.id))
      const knownKeys = new Set(previous.map(reminderKey))
      const additions: Reminder[] = []
      for (const reminder of fresh) {
        const key = reminderKey(reminder)
        if (knownIds.has(reminder.id) || knownKeys.has(key)) continue
        knownIds.add(reminder.id)
        knownKeys.add(key)
        additions.push(reminder)
      }
      if (additions.length === 0) return previous
      return [...additions, ...previous].slice(0, MAX_REMINDERS)
    })
  }, [session, history])

  const markDone = useCallback((id: string) => {
    setReminders((previous) => previous.map((reminder) => (reminder.id === id ? { ...reminder, status: 'done' } : reminder)))
  }, [])

  const remove = useCallback((id: string) => {
    setReminders((previous) => previous.filter((reminder) => reminder.id !== id))
  }, [])

  const pending = sortReminders(reminders.filter((reminder) => reminder.status === 'pending'))

  return { reminders, pending, markDone, remove }
}
