import { describe, expect, test } from 'bun:test'

import { buildEditPayload, cleanGapLabel, collectGaps, countOpenPoints, hasEditableContent, parseDueDate } from './editBuild'
import { draftFingerprint, snapshotOf } from './editCodec'
import { applyMerge, planMerge, previewReadiness, type MergeChoice } from './editMerge'
import type { EditLinkPayload, EditReturnPayload } from './editTypes'
import type { Draft } from './types'

function draft(): Draft {
  return {
    analysis: {
      projectType: 'website',
      projectLabel: 'Website',
      summary: 'A bakery site.',
      items: [
        {
          id: 'i1',
          title: 'Budget',
          status: 'confirmed',
          category: 'Budget',
          detail: 'The client gave a budget.',
          quote: 'Budget is £3,000.',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'i2',
          title: 'Deadline',
          status: 'missing',
          category: 'Timeline',
          detail: 'No deadline was given.',
          quote: null,
          priority: 'high',
          confidence: 'low',
        },
      ],
      stats: { confirmed: 1, unclear: 0, missing: 1, deliverables: 1, questions: 2 },
      readiness: 50,
      readinessLabel: 'Medium',
      openDecisions: 1,
    },
    brief: {
      title: 'Bakery website brief',
      sections: [
        {
          id: 'scope',
          title: 'Scope of work',
          body: 'A five page website.',
          bullets: [
            { id: 'b_1', text: 'Payment method: To be confirmed.', status: 'missing' },
            { id: 'b_2', text: 'Photo gallery included.', status: 'confirmed' },
          ],
        },
        { id: 'timeline', title: 'Timeline', body: 'Launch on the agreed date.', bullets: [] },
        {
          id: 'questions',
          title: 'Open questions',
          body: 'Working list.',
          bullets: [{ id: 'b_9', text: 'Owner of the domain? To be confirmed.', status: 'missing' }],
        },
      ],
    },
    checklist: [
      { id: 'check_1', title: 'Five page website', status: 'tbc', owner: 'Builder', due: 'To be confirmed', source: 'Not specified', done: false },
      { id: 'check_2', title: 'Photo gallery', status: 'tbc', owner: 'Builder', due: 'Mon, March 1, 2027', source: 'Not specified', done: false },
    ],
    questions: [
      {
        id: 'q_1',
        question: 'Who owns the domain?',
        reason: 'Without it, launch can stall.',
        priority: 'high',
        category: 'Technical',
        related: 'Deadline',
        answered: false,
        answer: '',
      },
      {
        id: 'q_2',
        question: 'What budget is agreed?',
        reason: 'It sets the price.',
        priority: 'high',
        category: 'Budget',
        related: 'Budget',
        answered: false,
        answer: '',
      },
    ],
  }
}

function payloadOf(base: Draft, request = 'Hi, we need a website for our bakery. Budget is £3,000.'): EditLinkPayload {
  return buildEditPayload({
    draft: base,
    request,
    options: { kinds: ['decision', 'gap', 'section', 'date', 'note'], includeRequest: true, greeting: 'Please review.', now: 1_800_000_000_000 },
  })
}

function replyWith(payload: EditLinkPayload, changes: EditReturnPayload['ch']): EditReturnPayload {
  return { v: 1, k: 'return', b: payload.b, ch: changes, c: 1_800_000_100 }
}

function acceptAll(rows: ReturnType<typeof planMerge>['rows']): Record<string, MergeChoice> {
  const choices: Record<string, MergeChoice> = {}
  for (const row of rows) choices[row.key] = { action: 'accept' }
  return choices
}

describe('edit payload builder', () => {
  test('cleans a gap label and keeps the section id in the gap id', () => {
    const base = draft()
    const gaps = collectGaps(base.brief.sections[0])
    expect(gaps).toHaveLength(1)
    expect(gaps[0].id).toBe('scope:b_1')
    expect(gaps[0].label).toBe('Payment method')
    expect(cleanGapLabel('Launch date: To be confirmed.')).toBe('Launch date')
  })

  test('leaves the internal questions section out of the shared brief', () => {
    const payload = payloadOf(draft())
    expect(payload.s.map((section) => section.id)).toEqual(['scope', 'timeline'])
    expect(payload.d.map((decision) => decision.id)).toEqual(['q_1', 'q_2'])
    expect(payload.r).toContain('bakery')
    expect(JSON.stringify(payload)).not.toContain('Working list.')
  })

  test('the original request can be left out, and the fingerprint ignores it', () => {
    const withRequest = payloadOf(draft())
    const without = buildEditPayload({
      draft: draft(),
      request: 'secret words',
      options: { kinds: [], includeRequest: false, now: 1_800_000_000_000 },
    })
    expect(without.r).toBeUndefined()
    expect(draftFingerprint({ s: without.s, d: without.d, l: without.l })).toBe(withRequest.b)
  })

  test('dates are read from the checklist text, and a non-date is left blank', () => {
    expect(parseDueDate('Mon, March 1, 2027')).toBe('2027-03-01')
    expect(parseDueDate('2027-03-01')).toBe('2027-03-01')
    expect(parseDueDate('To be confirmed')).toBeUndefined()
    const payload = payloadOf(draft())
    expect(payload.l.find((item) => item.id === 'check_2')?.date).toBe('2027-03-01')
    expect(payload.l.find((item) => item.id === 'check_1')?.date).toBeUndefined()
  })

  test('counts the open points and knows when there is nothing to edit', () => {
    expect(countOpenPoints(draft())).toBe(3)
    expect(hasEditableContent(draft())).toBe(true)
    const empty: Draft = { ...draft(), checklist: [], questions: [], brief: { title: 'T', sections: [] } }
    expect(hasEditableContent(empty)).toBe(false)
  })
})

describe('client edit merge', () => {
  test('a clean change is ready to accept and shows what it does', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'q_1', kind: 'decision', from: '', to: 'My husband owns it.' }])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    expect(plan.baseMatched).toBe(true)
    expect(plan.rows[0].situation).toBe('clean')
    expect(plan.rows[0].effect).toContain('marks')
  })

  test('applies a decision answer, clears the marker and records the client as the source', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'q_1', kind: 'decision', from: '', to: 'My husband owns it.' }])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    const result = applyMerge(base, reply, plan, acceptAll(plan.rows))

    expect(result.applied).toBe(1)
    const question = result.draft.questions.find((entry) => entry.id === 'q_1')
    expect(question?.answered).toBe(true)
    expect(question?.answer).toBe('My husband owns it.')
    const item = result.draft.analysis.items.find((entry) => entry.title === 'Deadline')
    expect(item?.status).toBe('confirmed')
    expect(item?.answerSource).toBe('client-edit')
    expect(item?.clientAnsweredAt).toBe('2027-01-15T08:01:40.000Z')
    // The original request is untouched.
    expect(base.analysis.items[1].status).toBe('missing')
    // A previously open bullet for that item is now settled.
    const timeline = result.draft.brief.sections.find((section) => section.id === 'timeline')
    expect(timeline?.body).toBe('Launch on the agreed date.')
  })

  test('a changed settled fact keeps its quote but no longer uses it as support', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'q_2', kind: 'decision', from: '', to: '£4,000, not £3,000.' }])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    const result = applyMerge(base, reply, plan, acceptAll(plan.rows))
    const budget = result.draft.analysis.items.find((entry) => entry.title === 'Budget')
    expect(budget?.status).toBe('confirmed')
    expect(budget?.clientAnswer).toBe('£4,000, not £3,000.')
    expect(budget?.quote).toBe('Budget is £3,000.')
    expect(budget?.quoteSuperseded).toBe(true)
  })

  test('fills a gap, replaces a section and adds a note without touching the text', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [
      { id: 'scope:b_1', kind: 'gap', from: '', to: 'Online payment with Stripe.' },
      { id: 'timeline', kind: 'section', from: 'Launch on the agreed date.', to: 'Launch on 1 March.' },
      { id: 'timeline', kind: 'note', from: '', to: 'March suits us because the shop opens then.' },
    ])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    const result = applyMerge(base, reply, plan, acceptAll(plan.rows))

    const scope = result.draft.brief.sections.find((section) => section.id === 'scope')
    const filled = scope?.bullets.find((bullet) => bullet.id === 'b_1')
    expect(filled?.text).toBe('Online payment with Stripe.')
    expect(filled?.status).toBe('confirmed')

    const timeline = result.draft.brief.sections.find((section) => section.id === 'timeline')
    expect(timeline?.body).toBe('Launch on 1 March.')
    expect(result.draft.clientNotes).toEqual([
      { sectionId: 'timeline', text: 'March suits us because the shop opens then.', from: 'client', at: '2027-01-15T08:01:40.000Z' },
    ])
  })

  test('sets a checklist date and rejects a date that is not real', () => {
    const base = draft()
    const payload = payloadOf(base)
    const good = replyWith(payload, [{ id: 'check_1', kind: 'date', from: '', to: '2027-03-01' }])
    const plan = planMerge(base, good, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    expect(plan.rows[0].situation).toBe('clean')
    const result = applyMerge(base, good, plan, acceptAll(plan.rows))
    expect(result.draft.checklist.find((item) => item.id === 'check_1')?.due).toBe('2027-03-01')

    const bad = replyWith(payload, [{ id: 'check_1', kind: 'date', from: '', to: '2027-02-30' }])
    const badPlan = planMerge(base, bad, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    expect(badPlan.rows[0].situation).toBe('orphan')
  })

  test('a conflict is never resolved silently and shows all three values', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'timeline', kind: 'section', from: 'Launch on the agreed date.', to: 'Launch on 1 March.' }])
    const edited: Draft = {
      ...base,
      brief: {
        ...base.brief,
        sections: base.brief.sections.map((section) =>
          section.id === 'timeline' ? { ...section, body: 'Launch on 15 April after the refit.' } : section,
        ),
      },
    }
    const plan = planMerge(edited, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    expect(plan.rows[0].situation).toBe('conflict')
    expect(plan.rows[0].master).toBe('Launch on 15 April after the refit.')
    expect(plan.rows[0].to).toBe('Launch on 1 March.')

    // Declining keeps the freelancer's newer work.
    const declined = applyMerge(edited, reply, plan, {})
    expect(declined.applied).toBe(0)
    expect(declined.draft.brief.sections.find((section) => section.id === 'timeline')?.body).toBe('Launch on 15 April after the refit.')

    // The combined text wins when the freelancer writes it.
    const combined = applyMerge(edited, reply, plan, { [plan.rows[0].key]: { action: 'accept', text: 'Launch on 1 March, refit done by 20 March.' } })
    expect(combined.draft.brief.sections.find((section) => section.id === 'timeline')?.body).toBe('Launch on 1 March, refit done by 20 March.')
  })

  test('an already applied change is listed as done and applying again duplicates nothing', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [
      { id: 'q_1', kind: 'decision', from: '', to: 'My husband owns it.' },
      { id: 'timeline', kind: 'section', from: 'Launch on the agreed date.', to: 'Launch on 1 March.' },
    ])
    const links = [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }]
    const first = applyMerge(base, reply, planMerge(base, reply, links), acceptAll(planMerge(base, reply, links).rows))
    const second = planMerge(first.draft, reply, links)
    expect(second.rows.every((row) => row.situation === 'already')).toBe(true)
    const again = applyMerge(first.draft, reply, second, acceptAll(second.rows))
    expect(again.draft.questions.filter((question) => question.answered)).toHaveLength(1)
    expect(again.draft.clientNotes ?? []).toHaveLength(0)
  })

  test('importing the same note twice keeps one copy, and a newer note replaces it', () => {
    const base = draft()
    const payload = payloadOf(base)
    const links = [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }]
    const reply = replyWith(payload, [{ id: 'timeline', kind: 'note', from: '', to: 'March suits us.' }])
    const first = applyMerge(base, reply, planMerge(base, reply, links), acceptAll(planMerge(base, reply, links).rows))
    expect(first.draft.clientNotes).toHaveLength(1)

    const again = planMerge(first.draft, reply, links)
    expect(again.rows[0].situation).toBe('already')
    const second = applyMerge(first.draft, reply, again, acceptAll(again.rows))
    expect(second.draft.clientNotes).toHaveLength(1)

    const newer = replyWith(payload, [{ id: 'timeline', kind: 'note', from: '', to: 'April suits us better.' }])
    const third = planMerge(second.draft, newer, links)
    const applied = applyMerge(second.draft, newer, third, acceptAll(third.rows))
    expect(applied.draft.clientNotes).toHaveLength(1)
    expect(applied.draft.clientNotes?.[0].text).toBe('April suits us better.')
  })

  test('unmatched IDs are reported as orphans and never applied', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [
      { id: 'gone', kind: 'decision', from: '', to: 'Answer.' },
      { id: 'check_9', kind: 'date', from: '', to: '2027-03-01' },
    ])
    const plan = planMerge(base, reply, [])
    expect(plan.baseMatched).toBe(false)
    expect(plan.rows.every((row) => row.situation === 'orphan')).toBe(true)
    const result = applyMerge(base, reply, plan, acceptAll(plan.rows))
    expect(result.applied).toBe(0)
  })

  test('no base snapshot still allows item-by-item review', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'q_1', kind: 'decision', from: '', to: 'Ours.' }])
    const plan = planMerge(base, reply, [])
    expect(plan.baseMatched).toBe(false)
    expect(plan.rows[0].situation).toBe('clean')
  })

  test('declining every row leaves the draft exactly as it was', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'timeline', kind: 'section', from: 'Launch on the agreed date.', to: 'Launch on 1 March.' }])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    const before = JSON.stringify(base)
    const result = applyMerge(base, reply, plan, {})
    expect(result.applied).toBe(0)
    expect(JSON.stringify(base)).toBe(before)
    expect(result.draft.brief).toEqual(base.brief)
  })

  test('the readiness preview equals the result after applying', () => {
    const base = draft()
    const payload = payloadOf(base)
    const reply = replyWith(payload, [{ id: 'q_1', kind: 'decision', from: '', to: 'Ours.' }])
    const plan = planMerge(base, reply, [{ b: payload.b, createdAt: 1, snapshot: snapshotOf(payload) }])
    const choices = acceptAll(plan.rows)
    const preview = previewReadiness(base, reply, plan, choices)
    const result = applyMerge(base, reply, plan, choices)
    expect(preview.to).toBe(result.draft.analysis.readiness)
    expect(preview.to).toBeGreaterThan(preview.from)
  })
})
