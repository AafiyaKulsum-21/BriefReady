import type { ExtractedItem, Priority } from './types'

/**
 * The readiness score.
 *
 * The number is deliberately simple and explainable, because it is shown to
 * freelancers next to the Low / Medium / High label:
 *
 * 1. Every extracted requirement carries a weight from its priority:
 *    high = 3, medium = 2, low = 1. High-priority points are budget, deadline,
 *    deliverables and the decisions that shape scope and cost.
 * 2. A Confirmed item earns its full weight: the client stated it.
 *    An Unclear item earns one third of its weight: the client raised it, but
 *    the decision is still open, so it cannot count as settled.
 *    A Missing item earns nothing: nobody has decided it.
 * 3. readiness = round(earned / possible × 100).
 *
 * Consequences that are intentional:
 * - One missing budget or deadline lowers the score more than one missing
 *   low-priority nicety, so the percentage follows the decisions that actually
 *   block a quote.
 * - A request full of vague adjectives cannot reach 100%, because vague items
 *   only earn a third.
 * - The score describes how completely the brief is settled. It is not a
 *   prediction of project success, quality or profitability.
 */

export const READINESS_WEIGHT: Record<Priority, number> = { high: 3, medium: 2, low: 1 }

/** An Unclear item is worth a third of its weight: raised, but not settled. */
export const UNCLEAR_CREDIT = 1 / 3

export type ReadinessScore = {
  readiness: number
  readinessLabel: 'Low' | 'Medium' | 'High'
  /** Weighted points earned so far, rounded to one decimal. */
  earned: number
  /** Total weighted points the current items could earn. */
  possible: number
}

export function readinessLabelFor(readiness: number): ReadinessScore['readinessLabel'] {
  if (readiness >= 75) return 'High'
  if (readiness >= 45) return 'Medium'
  return 'Low'
}

export function scoreReadiness(items: ExtractedItem[]): ReadinessScore {
  let earned = 0
  let possible = 0

  for (const item of items) {
    const weight = READINESS_WEIGHT[item.priority] ?? 1
    possible += weight
    if (item.status === 'confirmed') earned += weight
    else if (item.status === 'unclear') earned += weight * UNCLEAR_CREDIT
  }

  const readiness = possible > 0 ? Math.max(0, Math.min(100, Math.round((earned / possible) * 100))) : 0

  return {
    readiness,
    readinessLabel: readinessLabelFor(readiness),
    earned: Math.round(earned * 10) / 10,
    possible,
  }
}
