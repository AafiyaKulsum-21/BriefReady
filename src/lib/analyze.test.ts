import { describe, expect, test } from 'bun:test'

import { analyzeRequest } from './analyze'
import { checkDraft } from './guard'
import { scoreReadiness } from './readiness'
import type { ExtractedItem, Priority, Status } from './types'

function item(draft: ReturnType<typeof analyzeRequest>, title: string) {
  return draft.analysis.items.find((entry) => entry.title === title)
}

describe('evidence and conservatism', () => {
  const request =
    'Build a modern website quickly for my bakery. It should look nice and help people order cakes. I have a logo and some photos.'
  const draft = analyzeRequest(request)

  test('every quoted point maps back to the request', () => {
    const quoted = draft.analysis.items.filter((entry) => entry.quote)
    expect(quoted.length).toBeGreaterThan(3)
    for (const entry of quoted) {
      expect(entry.quoteStart).toBeDefined()
      expect(entry.quoteEnd).toBeDefined()
      expect(request.slice(entry.quoteStart, entry.quoteEnd)).toBe(entry.quote)
    }
  })

  test('does not invent a budget or a deadline', () => {
    expect(draft.analysis.items.some((entry) => entry.category === 'Budget' && entry.status === 'confirmed')).toBe(false)
    expect(draft.analysis.items.some((entry) => entry.category === 'Timeline' && entry.status === 'confirmed')).toBe(false)
    expect(item(draft, 'Budget')?.status).toBe('missing')
  })

  test('vague wording becomes Unclear, not Confirmed', () => {
    expect(item(draft, 'Visual direction')?.status).toBe('unclear')
    expect(item(draft, 'Timeline')?.status).toBe('unclear')
  })

  test('keeps the brief at fifteen sections', () => {
    expect(draft.brief.sections).toHaveLength(15)
  })
})

describe('negations and conditionals', () => {
  test('“no login” and “no payments” are constraints, not confirmed features', () => {
    const draft = analyzeRequest('Build a bakery website with no login and no online payments. I will send the photos.')
    expect(item(draft, 'Login and accounts')).toBeUndefined()
    expect(item(draft, 'Online payments')).toBeUndefined()
    expect(item(draft, 'Login and accounts not required')?.status).toBe('confirmed')
    expect(item(draft, 'Online payments not required')?.status).toBe('confirmed')
    expect(draft.analysis.items.filter((entry) => entry.category === 'Features' && entry.status === 'confirmed')).toHaveLength(0)
  })

  test('“maybe add a blog” is not agreed scope', () => {
    const draft = analyzeRequest('I need a portfolio site. Maybe add a blog.')
    expect(item(draft, 'Blog')).toBeUndefined()
    expect(item(draft, 'Blog (conditional)')?.status).toBe('unclear')
  })
})

describe('stated quantities', () => {
  test('a page count becomes a confirmed point and closes the missing decision', () => {
    const draft = analyzeRequest('Build a 5 page website for my bakery. It should look modern.')
    expect(item(draft, 'Page count: 5 pages')?.status).toBe('confirmed')
    expect(item(draft, 'Number of pages')).toBeUndefined()
  })
})

describe('conflicts', () => {
  test('a simple request with four features is flagged', () => {
    const draft = analyzeRequest(
      'I want a simple website with login, online payments, booking, chat, search and an admin panel.',
    )
    const conflict = draft.analysis.items.find((entry) => entry.title.startsWith('Conflict: simple scope'))
    expect(conflict?.status).toBe('unclear')
    expect(conflict?.quote).toBeTruthy()
    expect(conflict?.question).toBeTruthy()
  })

  test('a low budget with a premium expectation is flagged', () => {
    const draft = analyzeRequest('I need a premium logo but not too expensive.')
    expect(draft.analysis.items.some((entry) => entry.title === 'Conflict: low budget vs premium expectation')).toBe(true)
  })

  test('two stated deadlines are flagged', () => {
    const draft = analyzeRequest('The first draft is due 12 March 2027 and the final deadline is 20 April 2027.')
    expect(draft.analysis.items.some((entry) => entry.title === 'Conflict: two different deadlines')).toBe(true)
  })

  test('a launch date and a client event are not both deadlines', () => {
    const draft = analyzeRequest('Please launch by 12 March 2027, but the client event is on 20 April 2027.')
    expect(item(draft, 'Deadline: 12 March 2027')?.status).toBe('confirmed')
    expect(draft.analysis.items.some((entry) => entry.title.startsWith('Date needs confirmation: 20 April'))).toBe(true)
    expect(draft.analysis.items.some((entry) => entry.title === 'Conflict: two different deadlines')).toBe(false)
  })
})

describe('assumption guard', () => {
  test('passes on generated drafts and checks their lines', () => {
    const samples = [
      'Build a modern website quickly for my bakery. It should look nice and help people order cakes. I have a logo and some photos.',
      'I need a premium logo but not too expensive. I have a coffee shop.',
      'We need a landing page for our productivity app with pricing, testimonials and a demo form. We will provide the copy.',
    ]
    for (const request of samples) {
      const draft = analyzeRequest(request)
      const guard = checkDraft(draft, request)
      expect(guard.violations).toEqual([])
      expect(guard.passed).toBe(true)
      expect(guard.checked).toBeGreaterThan(10)
    }
  })

  test('reports a quote that is not in the request', () => {
    const request = 'Build a website for my bakery.'
    const draft = analyzeRequest(request)
    draft.analysis.items[0].quote = 'a sentence the client never wrote'
    const guard = checkDraft(draft, request)
    expect(guard.passed).toBe(false)
    expect(guard.violations[0]).toContain('does not appear')
  })
})

describe('source evidence and relevance', () => {
  const request = 'I need around 10 Instagram posts for my clothing brand. Make it look premium and modern.'
  const draft = analyzeRequest(request)

  test('extracts the stated platform, quantity and business type with their sentence', () => {
    for (const title of ['Platform: Instagram', 'Quantity: approximately 10 posts', 'Business type: clothing brand']) {
      const entry = item(draft, title)
      expect(entry?.status).toBe('confirmed')
      expect(entry?.quote).toContain('10 Instagram posts')
      expect(request.slice(entry!.quoteStart, entry!.quoteEnd)).toBe(entry!.quote)
    }
  })

  test('does not re-ask for a quantity the client already gave', () => {
    expect(item(draft, 'Number of posts')).toBeUndefined()
    expect(draft.questions.some((question) => /how many posts/i.test(question.question))).toBe(false)
  })

  test('a social content package does not acquire website requirements', () => {
    const irrelevant = draft.analysis.items.filter((entry) =>
      /payment gateway|login|user accounts|e-?commerce|hosting|domain/i.test(entry.title),
    )
    expect(irrelevant).toEqual([])
  })

  test('missing points have no quote instead of an invented source', () => {
    const missing = draft.analysis.items.filter((entry) => entry.status === 'missing')
    expect(missing.length).toBeGreaterThan(0)
    for (const entry of missing) expect(entry.quote).toBeNull()
  })
})

describe('readiness score', () => {
  const make = (status: Status, priority: Priority) =>
    ({
      id: 'x',
      title: 'x',
      status,
      category: 'Scope',
      detail: '',
      quote: null,
      priority,
      confidence: 'high',
    }) as ExtractedItem

  test('confirmed counts fully, unclear one third, missing nothing', () => {
    expect(scoreReadiness([make('confirmed', 'high')]).readiness).toBe(100)
    expect(scoreReadiness([make('unclear', 'high')]).readiness).toBe(33)
    expect(scoreReadiness([make('missing', 'high')]).readiness).toBe(0)
  })

  test('a missing high-priority decision costs more than a missing low one', () => {
    const withMissingHigh = scoreReadiness([make('confirmed', 'high'), make('missing', 'high')])
    const withMissingLow = scoreReadiness([make('confirmed', 'high'), make('missing', 'low')])
    expect(withMissingHigh.readiness).toBeLessThan(withMissingLow.readiness)
  })

  test('the analysed draft uses the documented score', () => {
    const analysed = analyzeRequest(
      'Build a 5 page website for my bakery. It should look modern. Budget is 2000 dollars. Deadline is 15 January 2027.',
    )
    const expected = scoreReadiness(analysed.analysis.items)
    expect(analysed.analysis.readiness).toBe(expected.readiness)
    expect(analysed.analysis.readinessLabel).toBe(expected.readinessLabel)
  })
})

describe('question quality', () => {
  test('questions are unique and ordered by impact', () => {
    const draft = analyzeRequest('Build a modern website quickly for my bakery. It should look nice.')
    const seen = new Set<string>()
    for (const question of draft.questions) {
      const key = question.question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      expect(seen.has(key)).toBe(false)
      seen.add(key)
    }
    const order: Record<Priority, number> = { high: 0, medium: 1, low: 2 }
    const priorities = draft.questions.map((question) => order[question.priority])
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b))
  })
})
