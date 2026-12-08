import { findDateMentions } from './deadline'
import type { ExtractedItem } from './types'

/**
 * Contradiction detection for the analysis backend.
 *
 * Every conflict points at a real phrase in the request. Conflicts are
 * returned as high-priority Unclear points so the existing UI can show them
 * without any layout changes.
 */

export type Conflict = {
  title: string
  detail: string
  why: string
  question: string
  quote: string
  quoteStart: number
  quoteEnd: number
}

type Span = { quote: string; quoteStart: number; quoteEnd: number; term: string }

function sentenceBounds(text: string, index: number) {
  const stop = (c: string) => c === '.' || c === '!' || c === '?' || c === '\n'
  let start = Math.max(0, Math.min(index, Math.max(0, text.length - 1)))
  while (start > 0 && !stop(text[start - 1])) start--
  let end = Math.max(0, Math.min(index, text.length - 1))
  while (end < text.length && !stop(text[end])) end++
  if (end < text.length && /[.!?]/.test(text[end])) end++
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end }
}

function spanAt(text: string, index: number, term = ''): Span {
  const bounds = sentenceBounds(text, index)
  return { quote: text.slice(bounds.start, bounds.end), quoteStart: bounds.start, quoteEnd: bounds.end, term }
}

function first(text: string, pattern: RegExp): Span | null {
  const match = new RegExp(pattern.source, pattern.flags.replace('g', '')).exec(text)
  if (!match || match.index === undefined) return null
  return spanAt(text, match.index, match[0])
}

function distinct(text: string, pattern: RegExp): string[] {
  const values = new Set<string>()
  for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))) {
    const value = match[0].trim().toLowerCase()
    if (value) values.add(value)
  }
  return [...values]
}

export function detectConflicts(text: string, items: ExtractedItem[]): Conflict[] {
  const conflicts: Conflict[] = []
  const features = items.filter((item) => item.category === 'Features' && item.status === 'confirmed').length

  const simple = first(text, /\b(simple|basic|small|minimal)\b/i)
  const expansive = first(text, /\b(full (?:website|site)|complete solution|all features|everything|end to end|like (?:amazon|uber|airbnb))\b/i)
  if (simple && (features >= 4 || expansive)) {
    conflicts.push({
      title: 'Conflict: simple scope vs large feature list',
      detail: `The request asks for something “${simple.term}” but ${features >= 4 ? `names ${features} separate features` : 'also describes a complete, all-features build'}.`,
      why: 'A simple build and a large feature list imply different budgets, timelines and levels of polish.',
      question: 'Which features are essential for the first version, and which can wait for a later phase?',
      ...simple,
    })
  }

  const cheap = first(text, /\b(cheap|low[- ]budget|small budget|tight budget|affordable|not too expensive)\b/i)
  const premium = first(text, /\b(premium|luxury|custom|unique|high[- ]end|like apple)\b/i)
  if (cheap && premium) {
    conflicts.push({
      title: 'Conflict: low budget vs premium expectation',
      detail: 'The request asks for a premium or custom result while also describing the budget as cheap or tight.',
      why: 'Premium imagery, custom design and polish take more time than a low budget usually covers.',
      question: 'Which matters more for the first version: a lower cost, or a premium finish? What budget range is realistic?',
      ...cheap,
    })
  }

  const loginForbidden =
    /\b(?:no|without)\s+(?:a\s+)?(?:login|sign\s?in|user accounts?)\b|\blogin\s+(?:is\s+)?not\s+(?:needed|required)\b/i.test(text)
  const accountsRequired = /\b(?:user|customer)\s+accounts?\b|\baccount\s+(?:area|page|dashboard)\b|\bmembers?\s+(?:area|login)\b/i.test(text)
  if (loginForbidden && accountsRequired) {
    conflicts.push({
      title: 'Conflict: no login vs user accounts',
      detail: 'The request says login is not needed, but also asks for user or customer accounts.',
      why: 'Accounts require login, password resets, data storage and privacy work.',
      question: 'Do customers need to create an account, or should checkout and enquiries work without one?',
      ...(first(text, /\b(?:no|without)\s+(?:a\s+)?(?:login|sign\s?in)\b/i) ?? first(text, /\buser accounts?\b/i) ?? spanAt(text, 0)),
    })
  }

  const paymentForbidden =
    /\b(?:no|without)\s+(?:online\s+)?(?:payments?|checkout|payment gateway)\b|\bpayments?\s+(?:is\s+)?not\s+(?:needed|required)\b/i.test(text)
  const checkoutRequired = /\b(?:checkout|cart|online ordering|buy online|accept payments?)\b/i.test(text)
  if (paymentForbidden && checkoutRequired) {
    conflicts.push({
      title: 'Conflict: no payments vs online checkout',
      detail: 'The request rules out payments but also asks for checkout or online ordering.',
      why: 'A checkout needs a payment provider, security and refund rules; an enquiry form does not.',
      question: 'Should customers pay on the site, or should the site collect an order enquiry and payment happen separately?',
      ...(first(text, /\b(?:no|without)\s+(?:online\s+)?payments?\b/i) ?? first(text, /\bcheckout\b/i) ?? spanAt(text, 0)),
    })
  }

  if (/\bandroid only\b/i.test(text) && /\biphone|\bios\b/i.test(text)) {
    const span = first(text, /\bandroid only\b/i) ?? spanAt(text, 0)
    conflicts.push({
      title: 'Conflict: Android-only vs iPhone users',
      detail: 'The request limits the app to Android while also mentioning iPhone or iOS users.',
      why: 'Supporting both platforms changes the build, testing and store publishing work.',
      question: 'Which platform must launch first, and do iPhone users need the app at launch too?',
      ...span,
    })
  }

  const clientContent = first(text, /\b(?:i|we)\s*(?:will|'ll|shall)\s+(?:provide|send|write|supply)\b[^.!?\n]{0,40}\b(?:content|copy|text|photos)\b/i)
  const builderContent = first(text, /\byou\s*(?:will|'ll|shall|need to)\s+(?:write|provide|create)\b[^.!?\n]{0,30}\b(?:content|copy|text)\b/i)
  if (clientContent && builderContent) {
    conflicts.push({
      title: 'Conflict: who writes the content',
      detail: 'The request says the client will provide the content and also asks the builder to write it.',
      why: 'Two owners for the same deliverable cause duplicated work or a missing deliverable.',
      question: 'Who will write the final copy — your team or mine?',
      ...clientContent,
    })
  }

  // Only dates the sentence ties to a deadline or a delivery compete as
  // deadlines. A kickoff meeting and a review date are separate events, so they
  // must not be reported as “two different deadlines”.
  const deadlines = findDateMentions(text).filter(
    (mention) => !mention.needsConfirmation && (mention.kind === 'deadline' || mention.kind === 'delivery'),
  )
  if (deadlines.length > 1) {
    const labels = deadlines.map((mention) => mention.quote)
    conflicts.push({
      title: 'Conflict: two different deadlines',
      detail: `The request mentions more than one deadline: ${labels.join(' and ')}.`,
      why: 'Two deadlines may mean two different milestones, or one may be out of date.',
      question: `Which date is the final deadline: ${labels.join(' or ')}?`,
      ...spanAt(text, deadlines[0].quoteStart, labels[0]),
    })
  }

  const budgets = distinct(text, /(?:₹|rs\.?|inr|\$|usd|€|eur|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|thousand|lakh|lakhs|lac))?/gi)
  if (budgets.length > 1) {
    conflicts.push({
      title: 'Conflict: two different budgets',
      detail: `The request states more than one amount: ${budgets.join(' and ')}.`,
      why: 'A single agreed budget is needed before scope can be matched to money.',
      question: `Which budget is correct: ${budgets.join(' or ')}?`,
      ...(first(text, /(?:₹|rs\.?|inr|\$|usd|€|eur|£)\s?\d/i) ?? spanAt(text, 0)),
    })
  }

  const pageCounts = distinct(text, /\b\d{1,2}\s+pages?\b/gi)
  if (pageCounts.length > 1) {
    conflicts.push({
      title: 'Conflict: two different page counts',
      detail: `The request gives more than one page count: ${pageCounts.join(' and ')}.`,
      why: 'Page count changes the content, design and build estimate.',
      question: `How many pages should the first version have: ${pageCounts.join(' or ')}?`,
      ...(first(text, /\b\d{1,2}\s+pages?\b/i) ?? spanAt(text, 0)),
    })
  }

  return conflicts
}