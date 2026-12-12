import { draftFingerprint } from './editCodec'
import { EDIT_LIMITS, type EditChecklistItem, type EditDecision, type EditGap, type EditLinkPayload, type EditSection, type EditableKind } from './editTypes'
import type { BriefSection, ChecklistItem, Draft } from './types'

/**
 * Turns the current draft into the payload the client opens.
 *
 * Only what the client needs travels: the title, the greeting, the brief
 * sections, the open decisions and the checklist. Internal notes, readiness,
 * pricing thoughts and the freelancer's identity are never included.
 *
 * IDs come from the draft's own stable ids (section ids are fixed literals,
 * checklist rows are `check_N`). They stay the same for as long as the draft
 * is not analysed again, which is exactly the window a shared link lives in.
 */

export type EditShareOptions = {
  kinds: readonly EditableKind[]
  includeRequest: boolean
  greeting?: string
  now?: number
}

const MARKER = /to be confirmed/i

/** A bullet's text with the marker ("To be confirmed:", "— To be confirmed.") removed. */
export function cleanGapLabel(text: string): string {
  const cleaned = text
    .replace(/to be confirmed\s*:?\s*/gi, '')
    .replace(/^[\s:—–,.;-]+|[\s:—–,.;-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || text.replace(MARKER, '').trim()
}

/** Open points in a section: bullets that are not settled yet. */
export function collectGaps(section: BriefSection): EditGap[] {
  const gaps: EditGap[] = []
  for (const bullet of section.bullets) {
    if (bullet.status === 'confirmed' && !MARKER.test(bullet.text)) continue
    if (gaps.length >= EDIT_LIMITS.gapsPerSection) break
    gaps.push({ id: `${section.id}:${bullet.id}`, label: cleanGapLabel(bullet.text).slice(0, EDIT_LIMITS.sectionTitle), value: '' })
  }
  return gaps
}

/** A readable due date turned into an ISO date, or undefined when it is not one. */
export function parseDueDate(value: string): string | undefined {
  const text = value.trim()
  if (!text || MARKER.test(text)) return undefined
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (iso) {
    const at = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])))
    if (at.getUTCFullYear() !== Number(iso[1]) || at.getUTCMonth() !== Number(iso[2]) - 1 || at.getUTCDate() !== Number(iso[3])) {
      return undefined
    }
    return text
  }
  const parsed = Date.parse(text)
  if (Number.isNaN(parsed)) return undefined
  const date = new Date(parsed)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function checklistItem(item: ChecklistItem): EditChecklistItem {
  const entry: EditChecklistItem = { id: item.id, title: item.title.slice(0, EDIT_LIMITS.checklistTitle) }
  const date = parseDueDate(item.due)
  if (date) entry.date = date
  return entry
}

/** True when there is at least one thing the client could fill in or sharpen. */
export function hasEditableContent(draft: Draft): boolean {
  if (draft.questions.some((question) => !question.answered) || draft.checklist.length > 0) return true
  return draft.brief.sections.some((section) => section.id !== 'questions' && (section.body.trim().length > 0 || collectGaps(section).length > 0))
}

/** How many open points the client will see marked "Needs your input". */
export function countOpenPoints(draft: Draft): number {
  const decisions = draft.questions.filter((question) => !question.answered).length
  const gaps = draft.brief.sections
    .filter((section) => section.id !== 'questions')
    .reduce((total, section) => total + collectGaps(section).length, 0)
  return decisions + gaps
}

export function buildEditPayload(input: {
  draft: Draft
  request?: string
  options: EditShareOptions
}): EditLinkPayload {
  const { draft, request, options } = input
  const now = options.now ?? Date.now()

  const sections: EditSection[] = draft.brief.sections
    // The open questions section is the freelancer's working list.
    .filter((section) => section.id !== 'questions')
    .slice(0, EDIT_LIMITS.sections)
    .map((section) => {
      const gaps = collectGaps(section)
      const entry: EditSection = {
        id: section.id,
        title: section.title.slice(0, EDIT_LIMITS.sectionTitle),
        body: section.body.slice(0, EDIT_LIMITS.sectionBody),
      }
      if (gaps.length === 0 && !MARKER.test(section.body)) entry.settled = true
      if (gaps.length > 0) entry.gaps = gaps
      return entry
    })

  const decisions: EditDecision[] = draft.questions
    .filter((question) => !question.answered)
    .slice(0, EDIT_LIMITS.decisions)
    .map((question) => {
      const entry: EditDecision = {
        id: question.id,
        q: question.question.slice(0, EDIT_LIMITS.decisionQuestion),
      }
      if (question.reason.trim()) entry.why = question.reason.slice(0, 300)
      if (question.answer.trim()) entry.value = question.answer.slice(0, EDIT_LIMITS.decisionValue)
      return entry
    })

  const checklist = draft.checklist.slice(0, EDIT_LIMITS.checklist).map(checklistItem)
  const greeting = options.greeting?.trim()
  const sharedRequest = options.includeRequest ? request?.trim() : ''

  const payload: EditLinkPayload = {
    v: 1,
    k: 'edit',
    t: (draft.brief.title || `${draft.analysis.projectLabel} brief`).slice(0, EDIT_LIMITS.title),
    ...(greeting ? { g: greeting.slice(0, EDIT_LIMITS.greeting) } : {}),
    b: draftFingerprint({ s: sections, d: decisions, l: checklist }),
    ...(sharedRequest ? { r: sharedRequest.slice(0, EDIT_LIMITS.request) } : {}),
    s: sections,
    d: decisions,
    l: checklist,
    e: [...options.kinds],
    c: Math.floor(now / 1000),
  }
  return payload
}
