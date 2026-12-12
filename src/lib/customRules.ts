import { coveredByBuiltIn } from './customTemplates'
import { AUDIT_CATEGORIES, type CustomDecisionTemplate, type ExtractedItem, type Priority, type ProjectType } from './types'

/**
 * The custom-check detection pass.
 *
 * Pure, deterministic and explainable: a check is Verified only when one of the
 * user's keywords appears in the client's text at a word boundary. The quote is
 * the client's own sentence, unchanged. A check whose words are absent becomes
 * a Missing item with the user's question and impact line.
 *
 * No randomness, no dates, no fuzzy matching, no user-supplied regular
 * expressions. The same text and templates always give the same items.
 */

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

const WORD_CHAR = /[\p{L}\p{N}_]/u

/**
 * Sentence bounds around an index. This mirrors the engine's own helper so a
 * custom quote looks and behaves exactly like a built-in one; it is copied
 * rather than imported to keep the engine free of an import cycle.
 */
function sentenceBounds(text: string, index: number) {
  const stop = (character: string) => character === '.' || character === '!' || character === '?' || character === '\n'
  let start = Math.max(0, Math.min(index, Math.max(0, text.length - 1)))
  while (start > 0 && !stop(text[start - 1])) start--
  let end = Math.max(0, Math.min(index, text.length - 1))
  while (end < text.length && !stop(text[end])) end++
  if (end < text.length && /[.!?]/.test(text[end])) end++
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end, quote: text.slice(start, end) }
}

/** Lower-cases and treats hyphens and slashes as spaces, keeping every index. */
function searchable(value: string): string {
  return value.toLowerCase().replace(/[-_/]/g, ' ')
}

function tidyPhrase(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

type Match = { index: number; keyword: string }

/**
 * The earliest match wins; a tie goes to the longer keyword, then to the
 * alphabetically first one, so the choice is reproducible.
 */
export function findKeywordMatch(text: string, keywords: readonly string[]): Match | null {
  const haystack = searchable(text)
  let best: Match | null = null

  for (const keyword of keywords) {
    const needle = tidyPhrase(searchable(keyword))
    if (!needle) continue

    let from = 0
    while (from <= haystack.length - needle.length) {
      const index = haystack.indexOf(needle, from)
      if (index === -1) break
      const before = index > 0 ? haystack[index - 1] : ''
      const after = index + needle.length < haystack.length ? haystack[index + needle.length] : ''
      const startsClean = !before || !WORD_CHAR.test(before)
      const endsClean = !after || !WORD_CHAR.test(after)

      if (startsClean && endsClean) {
        if (
          best === null ||
          index < best.index ||
          (index === best.index && (needle.length > best.keyword.length || (needle.length === best.keyword.length && keyword < best.keyword)))
        ) {
          best = { index, keyword }
        }
        break
      }
      from = index + 1
    }
  }

  return best
}

function categoryRank(category: string): number {
  const index = (AUDIT_CATEGORIES as readonly string[]).indexOf(category)
  return index === -1 ? AUDIT_CATEGORIES.length : index
}

/** Ordering of custom items: Missing first, then priority, category, order, id. */
function orderOf(item: ExtractedItem, createdOrder: number): [number, number, number, number, string] {
  return [item.status === 'missing' ? 0 : 1, PRIORITY_RANK[item.priority], categoryRank(item.category), createdOrder, item.id]
}

function compareItems(a: { item: ExtractedItem; order: number }, b: { item: ExtractedItem; order: number }): number {
  const left = orderOf(a.item, a.order)
  const right = orderOf(b.item, b.order)
  for (let index = 0; index < left.length - 1; index++) {
    const difference = (left[index] as number) - (right[index] as number)
    if (difference !== 0) return difference
  }
  return (left[4] as string).localeCompare(right[4] as string)
}

export type CustomRuleInput = {
  /** The request text exactly as the core engine received it. */
  text: string
  projectType: ProjectType
  templates: readonly CustomDecisionTemplate[]
  /** The core items, used only to detect a check that repeats a built-in one. */
  coreItems: readonly { title: string; category: string }[]
}

/**
 * Runs every enabled check for the project type. Returns items in the same
 * shape as built-in ones, already sorted for a reproducible audit.
 */
export function runCustomRules(input: CustomRuleInput): ExtractedItem[] {
  const { text, projectType, templates, coreItems } = input
  const chosen = templates
    .filter((template) => template.enabled && template.projectType === projectType)
    .filter((template) => !coveredByBuiltIn(template, coreItems))
    .sort((a, b) => a.createdOrder - b.createdOrder || a.id.localeCompare(b.id))

  const found: { item: ExtractedItem; order: number }[] = []

  for (const template of chosen) {
    const match = findKeywordMatch(text, template.keywords)

    if (match) {
      const bounds = sentenceBounds(text, match.index)
      found.push({
        order: template.createdOrder,
        item: {
          id: template.id,
          title: template.title,
          status: 'confirmed',
          category: template.category,
          detail: `The client mentioned this in the request. The exact words are quoted below.`,
          quote: bounds.quote,
          quoteStart: bounds.start,
          quoteEnd: bounds.end,
          priority: template.priority,
          confidence: 'high',
          origin: 'custom',
          matchedKeyword: match.keyword,
        },
      })
      continue
    }

    found.push({
      order: template.createdOrder,
      item: {
        id: template.id,
        title: template.title,
        status: 'missing',
        category: template.category,
        detail: 'The request does not mention this. Your own check asks for it before work starts.',
        quote: null,
        why: template.whyItMatters,
        question: template.defaultQuestion,
        priority: template.priority,
        confidence: 'high',
        origin: 'custom',
      },
    })
  }

  return found.sort(compareItems).map((entry) => entry.item)
}
