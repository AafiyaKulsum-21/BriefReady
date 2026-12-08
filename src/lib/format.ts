import type { ChecklistItem, ClientQuestion, Draft, ExtractedItem, Priority, Status } from './types'

export const STATUS_LABEL: Record<Status, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
}

export const BULLET_LABEL: Record<Status, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'To be confirmed',
}

export const CHECK_LABEL: Record<ChecklistItem['status'], string> = {
  confirmed: 'Confirmed',
  tbc: 'To be confirmed',
  'not-requested': 'Not requested',
}

const tag = (status: Status) => (status === 'missing' ? 'To be confirmed' : STATUS_LABEL[status])

/** Confirmed and Unclear points quote the client; Missing points have no source. */
function evidenceLine(item: ExtractedItem): string {
  if (item.quote) return `Evidence: “${item.quote}”`
  return 'Evidence: not stated in the request.'
}

export function briefToMarkdown(draft: Draft, original?: string): string {
  const lines: string[] = [`# ${draft.brief.title}`, '']
  lines.push(`_Draft brief generated from the client's request. Items marked To be confirmed still need a client answer._`, '')
  lines.push(
    `Brief readiness: ${draft.analysis.readinessLabel} (${draft.analysis.readiness}% ready). ${draft.analysis.stats.confirmed} confirmed, ${draft.analysis.stats.unclear} unclear, ${draft.analysis.stats.missing} missing.`,
    '',
  )

  for (const section of draft.brief.sections) {
    lines.push(`## ${section.title}`, '')
    if (section.body) lines.push(section.body, '')
    for (const bullet of section.bullets) {
      lines.push(`- ${bullet.text} [${tag(bullet.status)}]`)
    }
    if (section.bullets.length) lines.push('')
  }

  lines.push(
    '## Requirement analysis',
    '',
    'Each Confirmed or Unclear point quotes the client’s own words. Missing points have no sentence because the request never addresses them.',
    '',
  )

  for (const status of ['confirmed', 'unclear', 'missing'] as Status[]) {
    const group = draft.analysis.items.filter((item) => item.status === status)
    if (group.length === 0) continue
    lines.push(`### ${STATUS_LABEL[status]} (${group.length})`, '')
    for (const item of group) {
      lines.push(`- ${item.title} — ${item.detail} ${evidenceLine(item)}`)
    }
    lines.push('')
  }

  lines.push('## Questions for the client', '')
  if (draft.questions.length === 0) {
    lines.push('_No questions — the request covers every essential decision._', '')
  } else {
    draft.questions.forEach((question, index) => {
      lines.push(`${index + 1}. ${question.question}`)
      lines.push(
        `   Priority: ${question.priority} · Area: ${question.category} · ${question.answered ? 'Answered' : 'Unanswered'}`,
      )
      if (question.answered && question.answer.trim()) lines.push(`   Client answer: ${question.answer.trim()}`)
    })
    lines.push('')
  }

  if (original) {
    lines.push('---', '', '## Original request (verbatim)', '', original.trim(), '')
  }
  return lines.join('\n')
}

export function checklistToText(items: ChecklistItem[]): string {
  const lines = ['# Deliverables checklist', '']
  for (const item of items) {
    const due = item.due ? ` — due: ${item.due}` : ''
    const source = item.source && item.source !== 'Not specified' ? ` — source: “${item.source}”` : ''
    lines.push(`- [${item.done ? 'x' : ' '}] ${item.title} — ${CHECK_LABEL[item.status]} — ${item.owner}${due}${source}`)
  }
  return lines.join('\n')
}

export function questionsToText(questions: ClientQuestion[]): string {
  const open = questions.filter((q) => !q.answered)
  const list = open.length ? open : questions
  const lines = [
    'Hi! Before I begin, I want to make sure I understand the project correctly.',
    '',
    ...list.map((q, i) => `${i + 1}. ${q.question}`),
    '',
    'Once I have these answers I will send a final scope, timeline and price.',
  ]
  return lines.join('\n')
}

const TIER_ORDER: Priority[] = ['high', 'medium', 'low']
const AREA_ORDER = ['Scope', 'Budget', 'Timeline', 'Content', 'Design', 'Technical', 'Approval']

const rank = (list: string[], value: string) => {
  const index = list.indexOf(value)
  return index === -1 ? list.length : index
}

/**
 * Critical first (budget, deadline, deliverables), then important, then
 * optional, and inside each tier by the part of the project it affects.
 */
export function orderQuestions(questions: ClientQuestion[]): ClientQuestion[] {
  return [...questions].sort(
    (a, b) =>
      rank(TIER_ORDER, a.priority) - rank(TIER_ORDER, b.priority) ||
      rank(AREA_ORDER, a.category) - rank(AREA_ORDER, b.category),
  )
}

/**
 * The client-facing message. Only unanswered questions are included, grouped in
 * the order they matter, with no internal labels such as Missing, Unclear or
 * High priority: the client sees a polite list, nothing else.
 */
export function clientMessage(questions: ClientQuestion[]): string {
  const open = orderQuestions(questions.filter((question) => !question.answered))

  if (open.length === 0) {
    return [
      'Hi! Thank you for confirming the project details.',
      '',
      'Everything I need for the first version is now clear, so I can prepare an accurate quotation and project timeline.',
      '',
      'Looking forward to hearing from you!',
    ].join('\n')
  }

  return [
    'Hi! Thank you for sharing your project requirements.',
    '',
    "Before proceeding, I'd like to clarify a few details:",
    '',
    ...open.map((question, index) => `${index + 1}. ${question.question}`),
    '',
    'Once these details are confirmed, I can prepare an accurate quotation and project timeline.',
    '',
    'Looking forward to hearing from you!',
  ].join('\n')
}

export function safeFilename(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'brief'
  )
}

export function formatTimestamp(iso: string): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return ''
  }
}
