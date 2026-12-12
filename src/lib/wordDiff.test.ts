import { describe, expect, test } from 'bun:test'

import { sameValue, wordDiff } from './wordDiff'

const plain = (parts: { text: string; changed: boolean }[]) => parts.map((part) => part.text).join('')

describe('word comparison', () => {
  test('marks an inserted word and keeps the rest unchanged', () => {
    const parts = wordDiff('Launch on 1 March.', 'Launch on 3 March.')
    expect(plain(parts)).toBe('Launch on 3 March.')
    expect(parts.filter((part) => part.changed).map((part) => part.text.trim())).toEqual(['3'])
  })

  test('handles a full replacement', () => {
    const parts = wordDiff('Budget to be confirmed.', 'Budget is £3,000.')
    expect(plain(parts)).toBe('Budget is £3,000.')
    expect(parts.some((part) => part.changed)).toBe(true)
  })

  test('handles empty values on either side', () => {
    expect(wordDiff('', 'New text')).toEqual([{ text: 'New text', changed: true }])
    expect(wordDiff('Old text', '')).toEqual([{ text: 'Old text', changed: true }])
    expect(wordDiff('', '')).toEqual([])
  })

  test('identical values are one unchanged run', () => {
    const parts = wordDiff('Same words here.', 'Same words here.')
    expect(parts).toEqual([{ text: 'Same words here.', changed: false }])
  })

  test('keeps non-English text and emoji intact', () => {
    const parts = wordDiff('ಲಾಂಚ್ 1 ಮಾರ್ಚ್ 🎂', 'ಲಾಂಚ್ 5 ಮಾರ್ಚ್ 🎂')
    expect(plain(parts)).toBe('ಲಾಂಚ್ 5 ಮಾರ್ಚ್ 🎂')
    expect(parts.filter((part) => part.changed).map((part) => part.text.trim())).toEqual(['5'])
  })

  test('compares values while ignoring outer spaces', () => {
    expect(sameValue('  Launch  ', 'Launch')).toBe(true)
    expect(sameValue('Launch', 'Launch ')).toBe(true)
    expect(sameValue('Launch', 'Launch date')).toBe(false)
  })
})
