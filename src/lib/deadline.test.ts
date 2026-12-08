import { describe, expect, test } from 'bun:test'

import { describeDeadline, findDateMentions, findDeadline } from './deadline'

const NOW = new Date('2026-12-08T09:00:00Z')

describe('date context', () => {
  test('reads a submission deadline from the sentence', () => {
    const [mention] = findDateMentions('I need the website completed before 20 December 2026.', NOW)
    expect(mention.kind).toBe('deadline')
    expect(mention.needsConfirmation).toBe(false)
    expect(mention.daysLeft).toBe(12)
    expect(mention.quote).toBe('20 December 2026')
  })

  test('separates a deadline, a meeting and a review in one message', () => {
    const mentions = findDateMentions(
      'The site is due 20 December 2026. We meet on 3 December 2026 for a kickoff, and I want a review on 10 December 2026.',
      NOW,
    )
    expect(mentions.map((mention) => mention.kind)).toEqual(['deadline', 'meeting', 'review'])
  })

  test('an unexplained date needs confirmation and is not a deadline', () => {
    const [mention] = findDateMentions('4 March 2027 works for me.', NOW)
    expect(mention.needsConfirmation).toBe(true)
    expect(findDeadline('4 March 2027 works for me.', NOW)).toBeNull()
  })

  test('the primary deadline ignores meetings even when they come first', () => {
    const request = 'We meet on 3 December 2026 to plan, and the website is due 20 December 2026.'
    expect(findDeadline(request, NOW)?.quote).toBe('20 December 2026')
  })

  test('an overdue deadline is reported as overdue', () => {
    const deadline = findDeadline('The website was due 1 December 2026.', NOW)
    expect(deadline).not.toBeNull()
    const status = describeDeadline(deadline!)
    expect(status.tone).toBe('bad')
    expect(status.short).toContain('Overdue')
  })

  test('a relative date still resolves without inventing a date', () => {
    const deadline = findDeadline('We want to launch in 3 weeks.', NOW)
    expect(deadline?.kind).toBe('delivery')
    expect(deadline?.daysLeft).toBe(21)
  })
})
