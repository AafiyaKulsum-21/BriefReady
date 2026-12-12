import { describe, expect, test } from 'bun:test'

import { analyzeRequest } from './analyze'
import { checkSignature } from './customTemplates'
import { checkDraft } from './guard'
import { scoreReadiness } from './readiness'
import type { CustomDecisionTemplate } from './types'
import app from '../worker/index'

const REQUEST =
  'Hi, we need a website for our bakery. Analytics is already set up with Google Analytics. We have a logo and some photos. Thanks.'

function rule(overrides: Partial<CustomDecisionTemplate> = {}): CustomDecisionTemplate {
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

const RULES: CustomDecisionTemplate[] = [
  rule(),
  rule({
    id: 'custom-website-2',
    title: 'Analytics setup',
    priority: 'medium',
    keywords: ['Google Analytics'],
    whyItMatters: 'Tracking changes the build work and needs account access.',
    defaultQuestion: 'Which analytics tool should be installed, and who owns the account?',
    createdOrder: 2,
  }),
]

async function workerAnalyze(body: unknown) {
  const response = await app.request('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('custom checks: worker and fallback parity', () => {
  test('both paths return the same draft for the same text and checks', async () => {
    const result = await workerAnalyze({ request: REQUEST, customRules: RULES })
    expect(result.status).toBe(200)
    expect(result.body.draft).toEqual(analyzeRequest(REQUEST, RULES))
  })

  test('an invalid check is dropped by both paths, and the Worker reports it', async () => {
    const broken = { ...rule({ id: 'custom-website-9' }), title: 'x' }
    const result = await workerAnalyze({ request: REQUEST, customRules: [RULES[0], broken] })

    expect(result.body.draft).toEqual(analyzeRequest(REQUEST, [RULES[0]]))
    const ignored = result.body.customIgnored as { id: string; reason: string }[]
    expect(ignored).toHaveLength(1)
    expect(ignored[0].id).toBe('custom-website-9')
  })

  test('a request without checks keeps the old response shape', async () => {
    const result = await workerAnalyze({ request: REQUEST })
    expect(result.status).toBe(200)
    expect(result.body.customIgnored).toBeUndefined()
    expect(result.body.draft).toEqual(analyzeRequest(REQUEST))
  })
})

describe('custom checks: no checks means no change', () => {
  const texts = [
    REQUEST,
    'Need a logo + brand kit. Premium feel, not too corporate. Budget flexible.',
    'make me a website like airbnb but for dogs',
  ]

  test('the engine output is byte-for-byte identical with no checks', () => {
    for (const text of texts) {
      expect(JSON.stringify(analyzeRequest(text))).toBe(JSON.stringify(analyzeRequest(text, [])))
    }
  })

  test('no custom tag, checklist row or question appears without checks', () => {
    for (const text of texts) {
      const draft = analyzeRequest(text)
      expect(draft.analysis.items.some((item) => item.origin === 'custom')).toBe(false)
      expect(JSON.stringify(draft)).not.toContain('custom-')
    }
  })
})

describe('custom checks: the same guarantees as built-in items', () => {
  const draft = analyzeRequest(REQUEST, RULES)

  test('a custom item is never Verified without a quote from the client', () => {
    const custom = draft.analysis.items.filter((item) => item.origin === 'custom')
    expect(custom.length).toBeGreaterThan(1)
    for (const item of custom) {
      if (item.status !== 'confirmed') continue
      expect(item.quote).toBeTruthy()
      expect(REQUEST.slice(item.quoteStart, item.quoteEnd)).toBe(item.quote)
    }
  })

  test('the assumption guard passes on a draft with custom items', () => {
    expect(checkDraft(draft, REQUEST).passed).toBe(true)
  })

  test('readiness counts custom items with the same weights', () => {
    expect(draft.analysis.readiness).toBe(scoreReadiness(draft.analysis.items).readiness)
    // A missing high-priority check lowers the score exactly as a missing
    // built-in point of the same weight does; a confirmed one raises it.
    const onlyMissing = analyzeRequest(REQUEST, [RULES[0]])
    expect(onlyMissing.analysis.readiness).toBeLessThan(analyzeRequest(REQUEST).analysis.readiness)
    expect(scoreReadiness(draft.analysis.items).possible).toBe(scoreReadiness(analyzeRequest(REQUEST).analysis.items).possible + 5)
  })

  test('a missing check adds a checklist row, a question and an open brief line', () => {
    expect(draft.checklist.some((row) => row.title === 'Domain ownership' && row.status === 'tbc')).toBe(true)
    expect(draft.questions.some((question) => question.question === RULES[0].defaultQuestion)).toBe(true)
    expect(JSON.stringify(draft.brief)).toContain(RULES[0].defaultQuestion)
    expect(draft.analysis.items.find((item) => item.id === 'custom-website-2')?.status).toBe('confirmed')
  })

  test('the draft records the checks it ran with, and none when there are no checks', () => {
    expect(draft.customSignature).toBe(checkSignature('website', RULES))
    expect(analyzeRequest(REQUEST).customSignature).toBeUndefined()
  })

  test('the check signature changes only when the checks change', () => {
    expect(checkSignature('website', RULES)).toBe(checkSignature('website', [...RULES]))
    expect(checkSignature('website', RULES)).not.toBe(checkSignature('website', [RULES[0]]))
    expect(checkSignature('video', RULES)).toBe('')
  })
})
