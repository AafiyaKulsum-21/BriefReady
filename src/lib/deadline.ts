/**
 * Finds every date a client mentioned, and reads the surrounding sentence to
 * work out what the date is for.
 *
 * A date is not automatically a deadline: "we meet on 3 December" is a meeting,
 * "review on 10 December" is a review, and only "completed before 20 December"
 * is a deadline. When the sentence gives no clue at all, the date is returned
 * with `needsConfirmation: true` and is never presented as a definite deadline.
 *
 * Only dates the client actually wrote are used: explicit calendar dates,
 * "in three weeks" style relative dates, and weekdays such as "by next Friday".
 * The countdown is derived from today's date on every render, so a saved brief
 * keeps showing the right number of days left when it is reopened later.
 */

const DAY_MS = 86_400_000

const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const MONTH_PATTERN =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'

const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_PATTERN}(?:\\s*,?\\s*(\\d{4}))?\\b`, 'i')
const MONTH_DAY = new RegExp(`\\b${MONTH_PATTERN}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?\\b`, 'i')
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/
const NUMERIC_DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/
const SHORT_NUMERIC_DATE = /\b(\d{1,2})\/(\d{1,2})\b/
const RELATIVE_DATE = /\b(?:in|within|after)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?|months?)\b/i
const WEEKDAY_DATE = /\b(?:(?:by|before|due|on)\s+(?:next\s+)?|next\s+)(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

/** What the sentence around the date says the date is for. */
export type DateKind = 'deadline' | 'delivery' | 'meeting' | 'review' | 'event'

export type Deadline = {
  /** Midnight UTC of the date. */
  at: number
  daysLeft: number
  label: string
  quote: string
  quoteStart: number
  quoteEnd: number
  source: 'exact' | 'relative' | 'weekday'
  /** What the date appears to be for, read from its context. */
  kind: DateKind
  /** The whole sentence the date was found in, kept as evidence. */
  evidence: string
  evidenceStart: number
  evidenceEnd: number
  /** True when the sentence gives no usable clue about what the date is for. */
  needsConfirmation: boolean
}

export type DeadlineTone = 'bad' | 'warn' | 'indigo' | 'neutral'

function monthIndex(token: string): number {
  return MONTH_KEYS.indexOf(token.trim().toLowerCase().slice(0, 3))
}

function dateAt(year: number, month: number, day: number): number | null {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const at = Date.UTC(year, month - 1, day)
  const check = new Date(at)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return at
}

function resolveYear(yearToken: string | undefined, month: number, day: number, now: Date, today: number): number | null {
  if (yearToken) {
    const parsed = Number(yearToken)
    return dateAt(parsed < 100 ? 2000 + parsed : parsed, month, day)
  }
  const thisYear = dateAt(now.getFullYear(), month, day)
  if (thisYear === null) return null
  // A date that passed more than two months ago almost certainly means next year.
  if (thisYear - today < -60 * DAY_MS) return dateAt(now.getFullYear() + 1, month, day)
  return thisYear
}

export function formatDeadlineDate(at: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(at))
  } catch {
    return new Date(at).toISOString().slice(0, 10)
  }
}

/** The sentence a character index sits in. Used for evidence, not for quotes. */
function sentenceAround(text: string, index: number): { start: number; end: number } {
  const stop = (c: string) => c === '.' || c === '!' || c === '?' || c === '\n'
  let start = Math.max(0, Math.min(index, Math.max(0, text.length - 1)))
  while (start > 0 && !stop(text[start - 1])) start--
  let end = Math.max(0, Math.min(index, text.length - 1))
  while (end < text.length && !stop(text[end])) end++
  if (end < text.length && /[.!?]/.test(text[end])) end++
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end }
}

const MEETING_CONTEXT =
  /\b(meet(?:ing)?|call|zoom|teams|skype|catch ?up|sync|stand-?up|kick-?off|kickoff|interview|appointment|visit|discussion|discuss|walk ?through|demo)\b/i
const REVIEW_CONTEXT = /\b(review|feedback|revisions?|approval|approve|sign-?off|sign off|presentation to|present (?:it|the))\b/i
const DELIVERY_CONTEXT = /\b(deliver(?:y|ed)?|launch(?:ing)?|go[- ]?live|goes live|handover|hand over|submit|publish|final files)\b/i
const DEADLINE_CONTEXT = /\b(deadline|due|complete[ds]?|completing|finish(?:ed)?|ready|must be|no later than|latest|before|by|end of)\b/i

const CONTEXT_ORDER: { re: RegExp; kind: DateKind }[] = [
  { re: MEETING_CONTEXT, kind: 'meeting' },
  { re: REVIEW_CONTEXT, kind: 'review' },
  { re: DELIVERY_CONTEXT, kind: 'delivery' },
  { re: DEADLINE_CONTEXT, kind: 'deadline' },
]

/**
 * Reads the sentence around a date. A meeting or review wins over the word
 * "by", so "send the deck before the meeting on 3 March" stays a meeting date.
 */
function kindOf(value: string): DateKind | null {
  for (const rule of CONTEXT_ORDER) {
    if (rule.re.test(value)) return rule.kind
  }
  return null
}

const CLAUSE_BOUNDARY = /[,;:]|\s+(?:and|but|then|plus|while)\s+/gi

function afterLastBoundary(value: string): number {
  let end = 0
  for (const match of value.matchAll(new RegExp(CLAUSE_BOUNDARY.source, CLAUSE_BOUNDARY.flags))) {
    end = (match.index ?? 0) + match[0].length
  }
  return end
}

function beforeFirstBoundary(value: string): number {
  const match = new RegExp(CLAUSE_BOUNDARY.source, CLAUSE_BOUNDARY.flags).exec(value)
  return match ? (match.index ?? value.length) : value.length
}

export function classifyDateContext(
  text: string,
  index: number,
  allowSentenceFallback = true,
): { kind: DateKind; needsConfirmation: boolean } {
  const bounds = sentenceAround(text, index)
  const sentence = text.slice(bounds.start, bounds.end)
  // Two dates often share one sentence (“meet on 3 December … and review on 10
  // December”). Read the clause around each date first. Only when the sentence
  // mentions a single date may its wording explain that date: otherwise the
  // other date's verb would be borrowed (“launch by 12 March … the event is on
  // 20 April” must not make 20 April a launch).
  const clause = text.slice(
    bounds.start + afterLastBoundary(text.slice(bounds.start, index)),
    index + beforeFirstBoundary(text.slice(index, bounds.end)),
  )
  const kind = kindOf(clause) ?? (allowSentenceFallback ? kindOf(sentence) : null)
  if (kind) return { kind, needsConfirmation: false }
  return { kind: 'event', needsConfirmation: true }
}

type Candidate = { match: RegExpMatchArray; at: number; source: Deadline['source'] }

type Pattern = {
  re: RegExp
  source: Deadline['source']
  at: (match: RegExpMatchArray, now: Date, today: number) => number | null
}

const PATTERNS: Pattern[] = [
  {
    re: ISO_DATE,
    source: 'exact',
    at: (match) => dateAt(Number(match[1]), Number(match[2]), Number(match[3])),
  },
  {
    re: DAY_MONTH,
    source: 'exact',
    at: (match, now, today) => resolveYear(match[3], monthIndex(match[2]) + 1, Number(match[1]), now, today),
  },
  {
    re: MONTH_DAY,
    source: 'exact',
    at: (match, now, today) => resolveYear(match[3], monthIndex(match[1]) + 1, Number(match[2]), now, today),
  },
  {
    re: NUMERIC_DATE,
    source: 'exact',
    at: (match, now, today) => {
      let day = Number(match[1])
      let month = Number(match[2])
      if (day <= 12 && month > 12) {
        day = Number(match[2])
        month = Number(match[1])
      }
      return resolveYear(match[3], month, day, now, today)
    },
  },
  {
    re: SHORT_NUMERIC_DATE,
    source: 'exact',
    at: (match, now, today) =>
      Number(match[1]) > 12 ? resolveYear(undefined, Number(match[2]), Number(match[1]), now, today) : null,
  },
  {
    re: RELATIVE_DATE,
    source: 'relative',
    at: (match, _now, today) => {
      const raw = match[1].toLowerCase()
      const count = NUMBER_WORDS[raw] ?? Number(raw)
      const unit = match[2].toLowerCase()
      if (!Number.isFinite(count) || count <= 0) return null
      if (unit.startsWith('day')) return today + count * DAY_MS
      if (unit.startsWith('week')) return today + count * 7 * DAY_MS
      const base = new Date(today)
      return Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + count, base.getUTCDate())
    },
  },
  {
    re: WEEKDAY_DATE,
    source: 'weekday',
    at: (match, now, today) => {
      const index = WEEKDAYS.indexOf(match[1].toLowerCase())
      if (index === -1) return null
      let delta = (index - now.getDay() + 7) % 7
      if (delta === 0) delta = 7
      return today + delta * DAY_MS
    },
  },
]

/**
 * All dates in the text, each with the context that explains it. One entry per
 * calendar day: when the same day appears twice, the clearer mention wins.
 */
export function findDateMentions(text: string, now: Date = new Date()): Deadline[] {
  if (!text || text.trim().length < 4) return []

  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const candidates: Candidate[] = []

  for (const pattern of PATTERNS) {
    const flags = pattern.re.flags.includes('g') ? pattern.re.flags : `${pattern.re.flags}g`
    const re = new RegExp(pattern.re.source, flags)
    for (const match of text.matchAll(re)) {
      const at = pattern.at(match, now, today)
      if (at !== null) candidates.push({ match, at, source: pattern.source })
    }
  }

  // How many dates share each sentence, so a lone date can borrow the
  // sentence's wording while crowded ones only trust their own clause.
  const perSentence = new Map<number, number>()
  for (const { match } of candidates) {
    const bounds = sentenceAround(text, match.index ?? 0)
    perSentence.set(bounds.start, (perSentence.get(bounds.start) ?? 0) + 1)
  }

  const byDay = new Map<number, Deadline>()

  for (const { match, at, source } of candidates) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const bounds = sentenceAround(text, start)
    const context = classifyDateContext(text, start, (perSentence.get(bounds.start) ?? 1) === 1)
    const mention: Deadline = {
      at,
      daysLeft: Math.round((at - today) / DAY_MS),
      label: formatDeadlineDate(at),
      quote: text.slice(start, end).trim(),
      quoteStart: start,
      quoteEnd: end,
      source,
      kind: context.kind,
      evidence: text.slice(bounds.start, bounds.end),
      evidenceStart: bounds.start,
      evidenceEnd: bounds.end,
      needsConfirmation: context.needsConfirmation,
    }

    const existing = byDay.get(at)
    if (!existing || (existing.needsConfirmation && !mention.needsConfirmation)) byDay.set(at, mention)
  }

  return [...byDay.values()].sort((a, b) => a.quoteStart - b.quoteStart)
}

/**
 * The date the brief should count down to: the soonest date the client linked
 * to a deadline or delivery. Meeting and review dates are not treated as
 * submission deadlines, and ambiguous dates are left out entirely.
 */
export function findDeadline(text: string, now: Date = new Date()): Deadline | null {
  const firm = findDateMentions(text, now).filter(
    (mention) => !mention.needsConfirmation && (mention.kind === 'deadline' || mention.kind === 'delivery'),
  )
  if (firm.length === 0) return null
  const upcoming = firm.filter((mention) => mention.daysLeft >= 0).sort((a, b) => a.at - b.at)
  if (upcoming.length > 0) return upcoming[0]
  // Every deadline has passed: show the most recent one so it can be renegotiated.
  return [...firm].sort((a, b) => b.at - a.at)[0]
}

/** Short label for the date type, used by the banner and the reminder panel. */
export function deadlineKindLabel(kind: DateKind, needsConfirmation = false): string {
  if (needsConfirmation) return 'Date needs confirmation'
  switch (kind) {
    case 'delivery':
      return 'Delivery deadline'
    case 'meeting':
      return 'Meeting date'
    case 'review':
      return 'Review date'
    case 'event':
      return 'Scheduled event'
    default:
      return 'Client-mentioned deadline'
  }
}

export function describeDeadline(deadline: Deadline): { short: string; tone: DeadlineTone } {
  const { daysLeft } = deadline
  if (daysLeft < 0) {
    const overdue = Math.abs(daysLeft)
    return { short: `Overdue by ${overdue} day${overdue === 1 ? '' : 's'}`, tone: 'bad' }
  }
  if (daysLeft === 0) return { short: 'Due today', tone: 'warn' }
  if (daysLeft === 1) return { short: '1 day left', tone: 'warn' }
  if (daysLeft <= 3) return { short: `${daysLeft} days left`, tone: 'warn' }
  if (daysLeft <= 7) return { short: `${daysLeft} days left`, tone: 'indigo' }
  return { short: `${daysLeft} days left`, tone: 'neutral' }
}
