import { scoreReadiness } from './readiness'
import type { Draft } from './types'

/** Recomputes counts, readiness and open decisions after any edit. */
export function recount(draft: Draft): Draft {
  const items = draft.analysis.items
  const confirmed = items.filter((item) => item.status === 'confirmed').length
  const unclear = items.filter((item) => item.status === 'unclear').length
  const missing = items.filter((item) => item.status === 'missing').length
  // The same documented weighting the initial analysis uses, so the percentage
  // never jumps when a single status is edited.
  const { readiness, readinessLabel } = scoreReadiness(items)

  return {
    ...draft,
    analysis: {
      ...draft.analysis,
      items,
      stats: {
        confirmed,
        unclear,
        missing,
        // Kept in step with the deliverables checklist, exactly as the first
        // analysis sets it.
        deliverables: draft.checklist.length,
        questions: draft.questions.length,
      },
      readiness,
      readinessLabel,
      openDecisions: draft.questions.filter((question) => question.priority === 'high').length,
    },
  }
}
