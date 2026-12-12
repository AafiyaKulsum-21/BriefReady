import { questionSetHash, stableItemId } from './answerCodec'
import type { AnswerArea, AnswerLinkPayload, AnswerPriority, AnswerQuestion, ReadOnlyBrief } from './answerTypes'
import type { Draft, ExtractedItem } from './types'

/**
 * Turns the current draft's open items into a client question set.
 *
 * Only items that are Unclear or Missing are included: those are the points a
 * client answer can settle. Confirmed items are never asked about again.
 */

export type OpenQuestion = AnswerQuestion & {
  /** The item this question closes, for the review screen only. */
  itemTitle: string
  category: string
}

export function areaForCategory(category: string): AnswerArea {
  if (category === 'Budget') return 'price'
  if (category === 'Timeline') return 'timeline'
  if (
    category === 'Deliverables' ||
    category === 'Features' ||
    category === 'Pages & sections' ||
    category === 'Scope' ||
    category === 'Design direction' ||
    category === 'Definition of done' ||
    category === 'Responsibilities'
  ) {
    return 'scope'
  }
  return 'other'
}

export function priorityFor(item: ExtractedItem): AnswerPriority {
  if (item.priority === 'high') return 'critical'
  if (item.priority === 'medium') return 'important'
  return 'nice'
}

function lowerFirst(value: string): string {
  return value ? value.charAt(0).toLowerCase() + value.slice(1) : value
}

/** The reason line the client reads. Names the effect on scope, timeline or price. */
function whyFor(item: ExtractedItem, area: AnswerArea): string {
  const reason = item.why?.trim()
  if (reason) return reason
  switch (area) {
    case 'price':
      return 'It decides what the work can include for the budget.'
    case 'timeline':
      return 'It decides the deadline and what can be delivered in time.'
    case 'scope':
      return 'It changes what is included in the work.'
    default:
      return 'It affects what can be quoted.'
  }
}

function questionFor(item: ExtractedItem): string {
  const asked = item.question?.trim()
  if (asked) return asked
  if (item.status === 'missing') return `Could you tell me more about ${lowerFirst(item.title)}?`
  return `Could you confirm ${lowerFirst(item.title)}?`
}

/**
 * Every open item becomes one question. Items are deduplicated by their stable
 * ID, so a link never asks the same thing twice.
 */
export function collectOpenQuestions(draft: Draft): OpenQuestion[] {
  const questions: OpenQuestion[] = []
  const seen = new Set<string>()

  for (const item of draft.analysis.items) {
    if (item.status === 'confirmed') continue
    const id = stableItemId(item.title, item.category)
    if (seen.has(id)) continue
    seen.add(id)
    const area = areaForCategory(item.category)
    questions.push({
      id,
      q: questionFor(item).slice(0, 500),
      why: whyFor(item, area).slice(0, 300),
      p: priorityFor(item),
      area,
      itemTitle: item.title,
      category: item.category,
    })
  }

  const order: Record<AnswerPriority, number> = { critical: 0, important: 1, nice: 2 }
  return questions.sort((a, b) => order[a.p] - order[b.p])
}

/** The read-only brief, with internal labels removed and no numbers or notes. */
export function readOnlyBriefFrom(draft: Draft): ReadOnlyBrief {
  const sections = draft.brief.sections
    // The open-questions section is the freelancer's own working list.
    .filter((section) => section.id !== 'questions')
    .map((section) => ({
      title: section.title,
      body: section.body.trim(),
      bullets: section.bullets
        .map((bullet) => bullet.text.replace(/^To be confirmed:\s*/i, '').trim())
        .filter((text) => text.length > 0),
    }))
    .filter((section) => section.body.length > 0 || section.bullets.length > 0)

  const deliverablesSection = draft.brief.sections.find((section) => section.id === 'deliverables')
  const deliverables = (deliverablesSection?.bullets ?? [])
    .map((bullet) => bullet.text.replace(/^To be confirmed:\s*/i, '').replace(/\.$/, '').trim())
    .filter((text) => text.length > 0)

  return { sections, deliverables }
}

export function buildAskPayload(input: {
  draft: Draft
  questions: AnswerQuestion[]
  greeting?: string
  includeBrief?: boolean
  now?: number
}): AnswerLinkPayload {
  const { draft, questions, greeting, includeBrief = false, now = Date.now() } = input
  const greetingText = greeting?.trim()

  return {
    v: 1,
    k: 'ask',
    t: draft.brief.title || `${draft.analysis.projectLabel} brief`,
    g: greetingText ? greetingText.slice(0, 400) : undefined,
    qs: questions.map((question) => ({
      id: question.id,
      q: question.q,
      why: question.why,
      p: question.p,
      area: question.area ?? 'other',
    })),
    b: includeBrief ? readOnlyBriefFrom(draft) : undefined,
    c: Math.floor(now / 1000),
    h: questionSetHash(questions),
  }
}
