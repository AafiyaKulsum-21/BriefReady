/**
 * Reading the request: type detection and the wording around a match.
 *
 * Kept pure and free of React, storage or network, so the browser and the
 * Worker run exactly the same code.
 */
import type { Priority, ProjectType } from '../types'

export const LABELS: Record<ProjectType, string> = {
  website: 'Website',
  'landing-page': 'Landing page',
  ecommerce: 'Online store',
  portfolio: 'Portfolio',
  branding: 'Brand identity',
  social: 'Social media content',
  video: 'Video editing',
  copywriting: 'Copywriting',
  app: 'Web app',
  presentation: 'Presentation',
  marketing: 'Marketing campaign',
  other: 'Project',
}

export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

export const SECTOR_RE =
  /\b(bakery|caf[eé]|coffee shop|restaurant|clothing brand|fashion label|salon|gym|yoga studio|photography|photographer|law firm|dentist|agency|startup|saas|consultancy|bookstore|florist|jewellery|jewelry|interior design|real estate)\b/i

export const SECTOR_NOUN: Record<string, string> = {
  photography: 'photography business',
  photographer: 'photography business',
  saas: 'SaaS product',
  'law firm': 'law firm',
  'interior design': 'interior design business',
}

export const LOGO_INTENT = /\b(?:need|design|create|make|want|require)s?\b[^.!?\n]{0,24}\blogo\b|\blogo design\b|\bwordmark\b/i

export const PAYMENT_RE =
  /\b(payment gateway|online payments?|checkout|accept payments?|stripe|razorpay|paypal|pay online|card payments?|upi)\b/i

export const ORDERING_RE =
  /\b(order (?:cakes?|online|directly|through|from)|help (?:people|customers|clients) (?:to )?order|take orders|sell (?:products?|online)|buy (?:online|directly)|online ordering|e-?commerce)\b/i

export const PROVIDE_RE = /\b(provide|send|supply|share|give|have|attach)\b/i

export function splitSentences(text: string) {
  const out: { start: number; end: number; quote: string }[] = []
  const push = (from: number, to: number) => {
    const raw = text.slice(from, to)
    const trimmed = raw.trim()
    if (!trimmed) return
    const lead = raw.indexOf(trimmed)
    out.push({ start: from + lead, end: from + lead + trimmed.length, quote: trimmed })
  }
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '.' || text[i] === '!' || text[i] === '?' || text[i] === '\n') {
      let end = i + 1
      while (end < text.length && /\s/.test(text[end])) end++
      push(start, end)
      start = end
      i = end - 1
    }
  }
  if (start < text.length) push(start, text.length)
  return out
}

export function sentenceAround(text: string, index: number) {
  const stop = (c: string) => c === '.' || c === '!' || c === '?' || c === '\n'
  let start = Math.max(0, Math.min(index, Math.max(0, text.length - 1)))
  while (start > 0 && !stop(text[start - 1])) start--
  let end = Math.max(0, Math.min(index, text.length - 1))
  while (end < text.length && !stop(text[end])) end++
  if (end < text.length && /[.!?]/.test(text[end])) end++
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end, quote: text.slice(start, end) }
}

export type MentionKind = 'confirmed' | 'negated' | 'conditional'

export const NEGATION_TAIL = /\b(?:no|without|not|never|don't|do not|doesn't|does not|no need for|exclude|excluding|skip)\b[^.!?\n]{0,24}$/i
export const CONDITIONAL_RE =
  /\b(?:maybe|perhaps|possibly|might|if possible|if needed|optional|not sure|probably|we(?:'| wi)ll see|to be decided|let(?:'| u)s discuss|you decide|surprise me|as needed|if required)\b/i

/**
 * Reads the wording around a matched term. "No login needed" and "maybe add a
 * blog" must not become confirmed scope just because the noun is present.
 */
export function classifyMention(text: string, index: number): MentionKind {
  const bounds = sentenceAround(text, index)
  const prefix = text.slice(bounds.start, index)
  if (NEGATION_TAIL.test(prefix)) return 'negated'
  const clause = text.slice(Math.max(bounds.start, index - 90), Math.min(bounds.end, index + 90))
  if (CONDITIONAL_RE.test(clause)) return 'conditional'
  return 'confirmed'
}

export function detectType(text: string): ProjectType {
  const scores: Record<ProjectType, number> = {
    website: 0,
    'landing-page': 0,
    ecommerce: 0,
    portfolio: 0,
    branding: 0,
    social: 0,
    video: 0,
    copywriting: 0,
    app: 0,
    presentation: 0,
    marketing: 0,
    other: 0,
  }
  const bump = (t: ProjectType, w: number) => {
    scores[t] += w
  }
  if (/\b(website|web site|webpage|homepage|web page)\b/i.test(text)) bump('website', 6)
  if (/\blanding page\b/i.test(text)) bump('landing-page', 6)
  if (/\b(e-?commerce|online store|online shop|shopify store|storefront)\b/i.test(text)) bump('ecommerce', 6)
  if (/\bportfolio\b/i.test(text)) bump('portfolio', 6)
  if (LOGO_INTENT.test(text) || /\b(brand identity|brand guidelines|brand kit|rebrand|branding)\b/i.test(text)) bump('branding', 6)
  if (/\b(instagram|social media|social posts|tiktok|linkedin posts|content calendar)\b/i.test(text)) bump('social', 6)
  if (/\b(video edit|video editing|edit (?:a|the|our) video|reels?|footage)\b/i.test(text)) bump('video', 5)
  if (/\b(copywriting|content writing|write (?:the|our|my) (?:copy|content)|blog posts?)\b/i.test(text)) bump('copywriting', 4)
  if (/\b(mobile app|web app|saas app|application for)\b/i.test(text)) bump('app', 5)
  if (/\b(presentation|pitch deck|slide deck|slides)\b/i.test(text)) bump('presentation', 6)
  if (/\b(marketing campaign|ad campaign|email campaign|launch campaign)\b/i.test(text)) bump('marketing', 6)

  let best: ProjectType = 'other'
  let bestScore = 0
  for (const key of Object.keys(scores) as ProjectType[]) {
    if (scores[key] > bestScore) {
      best = key
      bestScore = scores[key]
    }
  }
  return best
}

export type Rule = {
  title: string
  category: string
  re: RegExp
  detail: string
  skip?: () => boolean
}
