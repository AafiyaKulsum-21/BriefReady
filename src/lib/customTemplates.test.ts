import { describe, expect, test } from 'bun:test'

import {
  emptyTemplateStore,
  exportTemplates,
  mergeTemplateImport,
  migrateTemplateStore,
  parseTemplateImport,
  readTemplateStore,
  templateId,
  validateTemplate,
  validateTemplates,
} from './customTemplates'
import type { CustomDecisionTemplate } from './types'

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

function template(overrides: Partial<CustomDecisionTemplate> = {}): CustomDecisionTemplate {
  return {
    id: 'custom-website-1',
    projectType: 'website',
    title: 'Domain ownership',
    category: 'Technical',
    priority: 'high',
    keywords: ['domain', 'registrar'],
    whyItMatters: 'Without access, launch can stall for days.',
    defaultQuestion: 'Who owns the domain, and can you share registrar access?',
    enabled: true,
    createdOrder: 1,
    ...overrides,
  }
}

describe('custom checks: validation', () => {
  test('accepts a complete check and fills safe defaults', () => {
    const result = validateTemplate(valid({ enabled: undefined, createdOrder: undefined }), 7)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.enabled).toBe(true)
    expect(result.value.createdOrder).toBe(7)
  })

  test('rejects each field limit with a plain reason', () => {
    const cases: Record<string, unknown>[] = [
      valid({ title: 'ab' }),
      valid({ title: 'x'.repeat(81) }),
      valid({ keywords: [] }),
      valid({ keywords: ['a'] }),
      valid({ keywords: ['...', '!!!'] }),
      valid({ keywords: Array.from({ length: 21 }, (_, index) => `word ${index}`) }),
      valid({ whyItMatters: 'too short' }),
      valid({ defaultQuestion: 'why?' }),
      valid({ projectType: 'spaceship' }),
      valid({ category: 'Not a category' }),
      valid({ priority: 'urgent' }),
      valid({ id: '' }),
    ]
    for (const entry of cases) expect(validateTemplate(entry).ok).toBe(false)
  })

  test('duplicate keywords are collapsed and unknown keys rejected', () => {
    const result = validateTemplate(valid({ keywords: ['Domain', 'domain', 'DNS'] }))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.keywords).toEqual(['Domain', 'DNS'])
    const polluted = JSON.parse(`{"id":"custom-website-1","__proto__":{"polluted":true}}`) as unknown
    expect(validateTemplate(polluted).ok).toBe(false)
  })

  test('a bad entry is dropped alone, and its id is reported', () => {
    const result = validateTemplates([valid(), valid({ id: 'custom-website-2', title: 'x' })])
    expect(result.valid).toHaveLength(1)
    expect(result.ignored).toHaveLength(1)
    expect(result.ignored[0].id).toBe('custom-website-2')
  })
})

describe('custom checks: sharing', () => {
  test('export then import gives the same checks back', () => {
    const templates = [template(), template({ id: 'custom-video-2', projectType: 'video', title: 'Aspect ratios' })]
    const text = exportTemplates(templates)
    const parsed = parseTemplateImport(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.problems).toHaveLength(0)
    expect(parsed.templates.map((entry) => ({ id: entry.id, title: entry.title, keywords: entry.keywords }))).toEqual(
      templates.map((entry) => ({ id: entry.id, title: entry.title, keywords: entry.keywords })),
    )
  })

  test('the exported text has a stable shape and no order or dates', () => {
    const text = exportTemplates([template()])
    const parsed = JSON.parse(text) as { format: string; version: number; templates: Record<string, unknown>[] }
    expect(parsed.format).toBe('briefready-custom-templates')
    expect(parsed.version).toBe(1)
    expect(parsed.templates[0].createdOrder).toBeUndefined()
    expect(Object.keys(parsed.templates[0])).toEqual([
      'id',
      'projectType',
      'title',
      'category',
      'priority',
      'keywords',
      'whyItMatters',
      'defaultQuestion',
      'enabled',
    ])
    expect(exportTemplates([template()])).toBe(text)
  })

  test('a broken or foreign paste is refused with a friendly reason', () => {
    for (const text of ['', 'not json', '{"format":"something-else","version":1,"templates":[]}', '{"format":"briefready-custom-templates","version":9,"templates":[]}']) {
      const parsed = parseTemplateImport(text)
      expect(parsed.ok).toBe(false)
    }
  })

  test('valid entries import while bad entries are listed', () => {
    const payload = {
      format: 'briefready-custom-templates',
      version: 1,
      templates: [valid(), valid({ id: 'custom-website-2', priority: 'urgent' })],
    }
    const parsed = parseTemplateImport(JSON.stringify(payload))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.templates).toHaveLength(1)
    expect(parsed.problems).toHaveLength(1)
    expect(parsed.problems[0].label).toBe('Domain ownership')
  })

  test('an oversized paste is refused before parsing', () => {
    expect(parseTemplateImport('x'.repeat(200_001)).ok).toBe(false)
  })
})

describe('custom checks: merge choices', () => {
  const existing = [template()]
  const incoming = [template(), template({ id: 'custom-website-9', title: 'Analytics setup', keywords: ['analytics'] })]

  test('skip keeps mine and adds only the new check', () => {
    const result = mergeTemplateImport(existing, incoming, 'skip', 2)
    expect(result.added).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.templates).toHaveLength(2)
    expect(result.nextOrder).toBe(3)
  })

  test('keep both gives the imported copy a new identifier', () => {
    const result = mergeTemplateImport(existing, incoming, 'both', 2)
    expect(result.added).toBe(2)
    expect(new Set(result.templates.map((entry) => entry.id)).size).toBe(result.templates.length)
  })

  test('replace overwrites mine but keeps its place in the list', () => {
    const result = mergeTemplateImport(existing, [template({ whyItMatters: 'A different explanation of the risk.' })], 'replace', 2)
    expect(result.replaced).toBe(1)
    expect(result.templates).toHaveLength(1)
    expect(result.templates[0].createdOrder).toBe(1)
    expect(result.templates[0].whyItMatters).toBe('A different explanation of the risk.')
  })
})

describe('custom checks: store', () => {
  test('an absent key gives an empty list', () => {
    const read = readTemplateStore(null)
    expect(read.store).toEqual(emptyTemplateStore())
    expect(read.notice).toBe('')
  })

  test('unreadable data gives an empty list, a calm note, and is not rewritten', () => {
    const read = readTemplateStore('{not json')
    expect(read.store.templates).toHaveLength(0)
    expect(read.notice).toMatch(/could not be read/i)
  })

  test('an unknown version is refused rather than guessed', () => {
    expect(migrateTemplateStore({ version: 2, nextOrder: 1, templates: [] })).toBeNull()
    expect(readTemplateStore(JSON.stringify({ version: 2, templates: [] })).store.templates).toHaveLength(0)
  })

  test('a stored list loads with a repaired next order', () => {
    const read = readTemplateStore(JSON.stringify({ version: 1, nextOrder: 1, templates: [valid({ createdOrder: 5 })] }))
    expect(read.store.templates).toHaveLength(1)
    expect(read.store.nextOrder).toBe(6)
  })

  test('identifiers use the project type and a counter, never a date', () => {
    expect(templateId('website', 3)).toBe('custom-website-3')
    expect(templateId('website', 3)).toBe(templateId('website', 3))
  })
})
