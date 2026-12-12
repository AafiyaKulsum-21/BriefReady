import type { Draft } from './types'

/**
 * Assumption guard.
 *
 * Confirms that every quoted point still points at the original request, that
 * open brief lines are visibly marked "To be confirmed", and that confirmed
 * brief lines do not introduce numbers the client never wrote.
 */
export type GuardResult = {
  passed: boolean
  checked: number
  violations: string[]
}

export function checkDraft(draft: Draft, request: string): GuardResult {
  const violations: string[] = []
  let checked = 0

  for (const item of draft.analysis.items) {
    // A quote the client's own edit replaced is kept as history, not as support
    // for the new wording, so it is not checked against the client's new text.
    if (item.quoteSuperseded) continue
    if (!item.quote) continue
    checked++
    const exact =
      item.quoteStart !== undefined && item.quoteEnd !== undefined
        ? request.slice(item.quoteStart, item.quoteEnd)
        : ''
    if (exact.trim() !== item.quote.trim() && !request.includes(item.quote)) {
      violations.push(`Quote for “${item.title}” does not appear in the request.`)
    }
  }

  for (const section of draft.brief.sections) {
    for (const line of section.bullets) {
      checked++
      if (line.status !== 'confirmed' && !/to be confirmed/i.test(line.text)) {
        violations.push(`${section.title}: an open point is not marked “To be confirmed”.`)
        continue
      }
      if (line.status !== 'confirmed') continue
      const numbers = line.text.match(/\d[\d,.]*/g) ?? []
      for (const raw of numbers) {
        const number = raw.replace(/[.,]$/, '')
        if (number.length < 3) continue
        if (!request.includes(number) && !request.includes(number.replace(/,/g, ''))) {
          violations.push(`${section.title}: the number ${number} is not in the request.`)
        }
      }
    }
  }

  return { passed: violations.length === 0, checked, violations: [...new Set(violations)].slice(0, 20) }
}