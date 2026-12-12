import { describe, expect, test } from 'bun:test'

import { findKeywordMatch, runCustomRules } from './customRules'
import type { CustomDecisionTemplate } from './types'

function check(overrides: Partial<CustomDecisionTemplate> = {}): CustomDecisionTemplate {
  return {
    id: 'custom-website-1',
    projectType: 'website',
    title: 'Domain ownership',
    category: 'Technical',
    priority: 'high',
    keywords: ['domain', 'registrar', 'DNS'],
    whyItMatters: 'Without access, launch can stall for days.',
    defaultQuestion: 'Who owns the domain, and can you share registrar access?',
    enabled: true,
    createdOrder: 1,
    ...overrides,
  }
}

function run(text: string, templates: CustomDecisionTemplate[], coreItems: { title: string; category: string }[] = []) {
  return runCustomRules({ text, projectType: 'website', templates, coreItems })
}

describe('custom checks: matching', () => {
  test('a keyword never matches inside a longer word', () => {
    expect(findKeywordMatch('The header is redundant.', ['DNS'])).toBeNull()
    expect(findKeywordMatch('The dns record is set.', ['DNS'])).not.toBeNull()
  })

  test('matching ignores case and accepts multi-word phrases', () => {
    expect(findKeywordMatch('WE NEED Usage Rights FOR THE PRINT RUN', ['usage rights'])).not.toBeNull()
  })

  test('hyphens read the same as spaces', () => {
    expect(findKeywordMatch('We need print ready files.', ['print-ready'])).not.toBeNull()
    expect(findKeywordMatch('We need print-ready files.', ['print ready'])).not.toBeNull()
  })

  test('non-English words and emoji match', () => {
    expect(findKeywordMatch('ನಮಗೆ ಲೋಗೋ ಬೇಕು.', ['ಲೋಗೋ'])).not.toBeNull()
    expect(findKeywordMatch('Add a 🎂 to the hero.', ['🎂'])).not.toBeNull()
  })

  test('the earliest match wins, even when several keywords appear', () => {
    const match = findKeywordMatch('DNS is set. The registrar is X.', ['registrar', 'DNS'])
    expect(match?.keyword).toBe('DNS')
    expect(match?.index).toBe(0)
  })
})

describe('custom checks: items', () => {
  const request =
    'Hello. We need a website for our bakery. Analytics is already set up with Google Analytics. Thanks.'

  test('a mentioned check becomes Verified with the client’s exact sentence', () => {
    const analytics = check({
      id: 'custom-website-2',
      title: 'Analytics setup',
      keywords: ['Google Analytics'],
      createdOrder: 2,
    })
    const items = run(request, [analytics])
    expect(items).toHaveLength(1)
    expect(items[0].status).toBe('confirmed')
    expect(items[0].quote).toBe('Analytics is already set up with Google Analytics.')
    expect(request.slice(items[0].quoteStart, items[0].quoteEnd)).toBe(items[0].quote)
    expect(items[0].origin).toBe('custom')
    expect(items[0].matchedKeyword).toBe('Google Analytics')
    expect(items[0].question).toBeUndefined()
  })

  test('an unmentioned check becomes Missing with the user’s question and impact', () => {
    const items = run(request, [check()])
    expect(items[0].status).toBe('missing')
    expect(items[0].quote).toBeNull()
    expect(items[0].question).toBe('Who owns the domain, and can you share registrar access?')
    expect(items[0].why).toBe('Without access, launch can stall for days.')
    expect(items[0].category).toBe('Technical')
    expect(items[0].priority).toBe('high')
  })

  test('a disabled check produces no item, and other project types are ignored', () => {
    expect(run(request, [check({ enabled: false })])).toHaveLength(0)
    expect(run(request, [check({ projectType: 'video' })])).toHaveLength(0)
  })

  test('a check that repeats a built-in item is not listed twice', () => {
    expect(run(request, [check()], [{ title: 'Domain ownership', category: 'Technical' }])).toHaveLength(0)
    // Same title in another category is a different point, so it stays.
    expect(run(request, [check()], [{ title: 'Domain ownership', category: 'Scope' }])).toHaveLength(1)
  })

  test('missing checks come first, then priority, then order, then id', () => {
    const templates = [
      check({ id: 'custom-website-3', title: 'Low point', priority: 'low', createdOrder: 3, keywords: ['zzz'] }),
      check({ id: 'custom-website-1', title: 'High point', priority: 'high', createdOrder: 1, keywords: ['qqq'] }),
      check({ id: 'custom-website-2', title: 'Medium point', priority: 'medium', createdOrder: 2, keywords: ['yyy'] }),
    ]
    const items = run(request, templates)
    expect(items.map((item) => item.title)).toEqual(['High point', 'Medium point', 'Low point'])

    const again = run(request, [templates[1], templates[2], templates[0]])
    expect(again).toEqual(items)
  })
})
