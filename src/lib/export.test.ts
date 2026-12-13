import { afterEach, describe, expect, test } from 'bun:test'

import { analyzeRequest } from './analyze'
import { downloadPdf } from './clipboard'
import { briefToMarkdown, clientMessage } from './format'

const REQUEST =
  'Build a 5 page website for my bakery. It should look modern. Budget is 2000 dollars. Deadline is 15 January 2027.'
const draft = analyzeRequest(REQUEST)

describe('markdown export', () => {
  test('carries classifications with evidence, questions and the original message', () => {
    const markdown = briefToMarkdown(draft, REQUEST)
    expect(markdown).toContain('## Requirement analysis')
    expect(markdown).toContain('### Confirmed')
    expect(markdown).toContain('Evidence: “Build a 5 page website for my bakery.”')
    expect(markdown).toContain('Evidence: not stated in the request.')
    expect(markdown).toContain('## Questions for the client')
    expect(markdown).toContain('Priority: high')
    expect(markdown).toContain('## Original request (verbatim)')
    expect(markdown).toContain(REQUEST)
  })
})

describe('pdf export', () => {
  const originalDocument = globalThis.document
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL

  afterEach(() => {
    globalThis.document = originalDocument
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
  })

  test('writes readable PDF text with the brief, evidence and questions', async () => {
    let blob: Blob | null = null
    const link = { href: '', download: '', click() {}, remove() {} } as unknown as HTMLAnchorElement
    globalThis.document = { createElement: () => link, body: { appendChild() {} } } as unknown as Document
    URL.createObjectURL = ((value: Blob) => {
      blob = value
      return 'blob:test'
    }) as typeof URL.createObjectURL
    URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL

    downloadPdf('brief.pdf', briefToMarkdown(draft, REQUEST))
    expect(blob).not.toBeNull()
    const text = await blob!.text()

    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/BaseFont /Helvetica')
    expect(text).toContain('Project overview')
    expect(text).toContain('Requirement analysis')
    expect(text).toContain('Questions for the client')
    expect(text).toContain('Evidence:')
    expect(text).toContain('Original request')
    expect(text).toContain('BRIEF READINESS')
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]')
    expect(text).toContain('Client Project Brief')
    expect(text).toContain('Page 2 of')
    expect(text).toContain('Generated')
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    // Base-14 Helvetica is single-byte, so the export must stay ASCII.
    expect(/[^\x00-\x7F]/.test(text)).toBe(false)
  })
})

describe('client message', () => {
  test('includes only unanswered questions and no internal labels', () => {
    const questions = draft.questions.map((question, index) =>
      index === 0 ? { ...question, answered: true, answer: 'Confirmed by the client' } : question,
    )
    const message = clientMessage(questions)

    expect(message).toContain('Hi! Thank you for sharing your project requirements.')
    expect(message).toContain('Looking forward to hearing from you!')
    expect(message).not.toMatch(/Missing|Unclear|High priority|priority/i)
    expect(message).not.toContain(questions[0].question)
    for (const question of questions.filter((entry) => !entry.answered)) expect(message).toContain(question.question)
  })

  test('thanks the client when everything is answered', () => {
    const message = clientMessage(draft.questions.map((question) => ({ ...question, answered: true })))
    expect(message).toContain('Thank you for confirming the project details.')
    expect(message).not.toMatch(/^\d+\./m)
  })
})
