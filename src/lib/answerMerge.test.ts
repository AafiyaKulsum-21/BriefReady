import { describe, expect, test } from 'bun:test'

import { analyzeRequest } from './analyze'
import { buildAskPayload, collectOpenQuestions } from './answerBuild'
import { questionSetHash } from './answerCodec'
import { mergeReply, reviewReply } from './answerMerge'
import type { AnswerReplyPayload } from './answerTypes'

const REQUEST =
  'Build a modern website quickly for my bakery. It should look nice and help people order cakes. I have a logo and some photos.'

function setup() {
  const draft = analyzeRequest(REQUEST)
  const questions = collectOpenQuestions(draft)
  const payload = buildAskPayload({ draft, questions, includeBrief: true })
  return { draft, questions, payload }
}

describe('answer merge', () => {
  test('answered items become confirmed, unsure items stay open, inputs are untouched', () => {
    const { draft, questions } = setup()
    expect(questions.length).toBeGreaterThan(2)

    const before = JSON.stringify(draft)
    const reply: AnswerReplyPayload = {
      v: 1,
      k: 'reply',
      h: questionSetHash(questions),
      a: { [questions[0].id]: 'The budget is £3,000.', [questions[1].id]: 'Launch by 1 March.' },
      u: [questions[2].id],
      c: 1700000000,
    }

    const review = reviewReply(draft, reply, questions)
    expect(review.summary.applied).toBe(2)
    expect(review.summary.unsure).toBe(1)
    expect(review.summary.matchedQuestionSet).toBe(true)

    const { draft: merged, summary } = mergeReply(draft, reply, questions)

    expect(JSON.stringify(draft)).toBe(before)
    expect(summary.applied).toBe(2)
    expect(summary.skipped).toBeGreaterThan(0)

    const applied = merged.analysis.items.filter((item) => item.clientAnswer)
    expect(applied).toHaveLength(2)
    for (const item of applied) expect(item.status).toBe('confirmed')
    expect(applied[0].answerSource).toBe('client-answer')
    expect(applied[0].clientDecision).toBe(applied[0].clientAnswer)

    expect(merged.analysis.items.some((item) => item.clientUnsure)).toBe(true)
    expect(merged.analysis.readiness).toBeGreaterThan(draft.analysis.readiness)
    expect(merged.analysis.stats.confirmed).toBe(draft.analysis.stats.confirmed + 2)

    // The client's words reach the brief verbatim, and the questions tab follows.
    expect(JSON.stringify(merged.brief)).toContain('The budget is £3,000.')
    expect(merged.questions.some((question) => question.answered && question.answer === 'Launch by 1 March.')).toBe(true)
  })

  test('importing the same reply twice changes nothing', () => {
    const { draft, questions } = setup()
    const reply: AnswerReplyPayload = {
      v: 1,
      k: 'reply',
      h: questionSetHash(questions),
      a: { [questions[0].id]: 'The budget is £3,000.' },
      c: 1700000000,
    }

    const first = mergeReply(draft, reply, questions)
    const second = mergeReply(first.draft, reply, questions)

    expect(second.summary.applied).toBe(0)
    expect(second.summary.already).toBe(1)
    expect(second.draft.analysis.readiness).toBe(first.draft.analysis.readiness)
    expect(JSON.stringify(second.draft.brief)).toBe(JSON.stringify(first.draft.brief))
    expect(JSON.stringify(second.draft.checklist)).toBe(JSON.stringify(first.draft.checklist))
  })

  test('an unknown ID is reported, never applied silently', () => {
    const { draft, questions } = setup()
    const reply: AnswerReplyPayload = {
      v: 1,
      k: 'reply',
      h: 'stale-hash',
      a: { unknown_item: 'Something else entirely.', [questions[0].id]: 'The budget is £2,000.' },
      c: 1700000000,
    }

    const review = reviewReply(draft, reply, questions)
    expect(review.summary.unmatched).toBe(1)
    expect(review.summary.matchedQuestionSet).toBe(false)

    const { draft: merged } = mergeReply(draft, reply, questions)
    expect(merged.analysis.items.some((item) => item.clientAnswer === 'Something else entirely.')).toBe(false)
  })

  test('the outbound payload carries questions only, and the brief only when asked', () => {
    const { draft, questions } = setup()
    const withBrief = buildAskPayload({ draft, questions, includeBrief: true })
    const withoutBrief = buildAskPayload({ draft, questions, includeBrief: false })

    expect(withBrief.b).toBeDefined()
    expect(withoutBrief.b).toBeUndefined()
    expect(withBrief.qs).toHaveLength(questions.length)
    expect(JSON.stringify(withoutBrief)).not.toContain('readiness')
    expect(withoutBrief.qs.every((question) => question.q.length > 0 && question.why.length > 0)).toBe(true)
  })
})
