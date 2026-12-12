import { questionSetHash, stableItemId } from './answerCodec'
import type { AnswerQuestion, AnswerReplyPayload } from './answerTypes'
import { recount } from './draft'
import type { Brief, ChecklistItem, Draft, ExtractedItem } from './types'

/**
 * Merges a client reply into the active draft.
 *
 * The function is pure: it never mutates its inputs. Answers are matched by the
 * stable item ID only, never by position or by text similarity. The client's
 * wording is stored verbatim, with its source recorded, so the brief can show
 * where a fact came from.
 */

export type ReviewRowKind = 'answer' | 'unsure' | 'skipped' | 'already' | 'unmatched'

export type ReviewRow = {
  id: string
  question: string
  itemTitle: string
  /** The item's status before the merge, or null when no item exists. */
  status: ExtractedItem['status'] | null
  kind: ReviewRowKind
  answer: string
}

export type MergeSummary = {
  applied: number
  unsure: number
  skipped: number
  already: number
  unmatched: number
  /** False when the reply was made from a different question set. */
  matchedQuestionSet: boolean
}

export type ReviewResult = { rows: ReviewRow[]; summary: MergeSummary }

function normalise(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '').trim()
}

function startsWithText(text: string, prefix: string): boolean {
  const body = normalise(text)
  const head = normalise(prefix)
  return head.length > 2 && body.startsWith(head)
}

function itemIdOf(item: ExtractedItem): string {
  return stableItemId(item.title, item.category)
}

/** Advisory only: a mismatch changes the warning, never the data. */
function matchedQuestionSet(questions: AnswerQuestion[], reply: AnswerReplyPayload): boolean {
  return Boolean(reply.h) && reply.h === questionSetHash(questions)
}

/** What the review screen shows, before anything is applied. */
export function reviewReply(
  draft: Draft,
  reply: AnswerReplyPayload,
  questions: AnswerQuestion[],
): ReviewResult {
  const byId = new Map(questions.map((question) => [question.id, question]))
  const items = new Map(draft.analysis.items.map((item) => [itemIdOf(item), item]))
  const rows: ReviewRow[] = []
  const seen = new Set<string>()

  const summary: MergeSummary = {
    applied: 0,
    unsure: 0,
    skipped: 0,
    already: 0,
    unmatched: 0,
    matchedQuestionSet: matchedQuestionSet(questions, reply),
  }

  for (const [id, rawAnswer] of Object.entries(reply.a)) {
    seen.add(id)
    const answer = rawAnswer.trim()
    const item = items.get(id)
    const question = byId.get(id)
    const kind: ReviewRowKind = !item
      ? 'unmatched'
      : answer.length === 0
        ? 'skipped'
        : item.status === 'confirmed' && item.clientAnswer === answer
          ? 'already'
          : 'answer'

    if (kind === 'answer') summary.applied++
    else if (kind === 'already') summary.already++
    else if (kind === 'unmatched') summary.unmatched++
    else summary.skipped++

    rows.push({
      id,
      question: question?.q ?? '',
      itemTitle: item?.title ?? '',
      status: item?.status ?? null,
      kind,
      answer,
    })
  }

  for (const id of reply.u ?? []) {
    if (seen.has(id)) continue
    seen.add(id)
    const item = items.get(id)
    const question = byId.get(id)
    if (!item) {
      summary.unmatched++
      rows.push({ id, question: question?.q ?? '', itemTitle: '', status: null, kind: 'unmatched', answer: '' })
      continue
    }
    summary.unsure++
    rows.push({ id, question: question?.q ?? '', itemTitle: item.title, status: item.status, kind: 'unsure', answer: '' })
  }

  for (const question of questions) {
    if (seen.has(question.id)) continue
    const item = items.get(question.id)
    summary.skipped++
    rows.push({
      id: question.id,
      question: question.q,
      itemTitle: item?.title ?? '',
      status: item?.status ?? null,
      kind: 'skipped',
      answer: '',
    })
  }

  return { rows, summary }
}

/**
 * The client's words replace a generated, still-open line. A line the
 * freelancer already settled is never touched, and nothing is paraphrased.
 */
function applyWording(brief: Brief, item: ExtractedItem, question: string, answer: string): Brief {
  const text = `${item.title}: ${answer}`

  return {
    ...brief,
    sections: brief.sections.map((section) => ({
      ...section,
      bullets: section.bullets.map((bullet) => {
        if (bullet.status === 'confirmed') return bullet
        const plain = bullet.text.replace(/^To be confirmed:\s*/i, '')
        if (startsWithText(plain, item.title)) return { ...bullet, text, status: 'confirmed' as const }
        if (question && startsWithText(plain, question)) {
          return { ...bullet, text: `${question} Client answer: ${answer}`, status: 'confirmed' as const }
        }
        return bullet
      }),
    })),
  }
}

function applyChecklist(checklist: ChecklistItem[], item: ExtractedItem, answer: string): ChecklistItem[] {
  const itemTitle = normalise(item.title)
  const withoutPrefix = normalise(item.title.replace(/^Client provides /i, ''))

  return checklist.map((row) => {
    if (row.status === 'confirmed') return row
    const rowTitle = normalise(row.title)
    if (rowTitle !== itemTitle && rowTitle !== withoutPrefix) return row
    return {
      ...row,
      status: 'confirmed' as const,
      source: row.source === 'Not specified' ? answer : row.source,
    }
  })
}

export function mergeReply(
  draft: Draft,
  reply: AnswerReplyPayload,
  questions: AnswerQuestion[],
  now: Date = new Date(),
): { draft: Draft; summary: MergeSummary } {
  const { rows, summary } = reviewReply(draft, reply, questions)
  const byId = new Map(questions.map((question) => [question.id, question]))
  const stampedAt = reply.c > 0 ? new Date(reply.c * 1000).toISOString() : now.toISOString()

  const answers = new Map<string, string>()
  for (const row of rows) {
    if (row.kind === 'answer') answers.set(row.id, row.answer)
  }
  const unsure = new Set(rows.filter((row) => row.kind === 'unsure').map((row) => row.id))

  let brief = draft.brief
  let checklist = draft.checklist

  const items = draft.analysis.items.map((item) => {
    const id = itemIdOf(item)
    const answer = answers.get(id)

    if (answer) {
      brief = applyWording(brief, item, byId.get(id)?.q ?? '', answer)
      checklist = applyChecklist(checklist, item, answer)
      return {
        ...item,
        status: 'confirmed' as const,
        clientAnswer: answer,
        clientDecision: answer,
        answerSource: 'client-answer' as const,
        clientAnsweredAt: stampedAt,
        clientUnsure: false,
      }
    }

    if (unsure.has(id)) return { ...item, clientUnsure: true }
    return item
  })

  // The questions tab follows the same answers, so every tab shows one state.
  const updatedQuestions = draft.questions.map((question) => {
    const match = items.find((item) => item.title === question.related)
    if (!match || !match.clientAnswer) return question
    return { ...question, answered: true, answer: match.clientAnswer }
  })

  const merged = recount({ ...draft, analysis: { ...draft.analysis, items }, brief, checklist, questions: updatedQuestions })
  return { draft: merged, summary: { ...summary, applied: answers.size } }
}
