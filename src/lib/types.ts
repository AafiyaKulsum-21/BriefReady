import type { ClientNote, EditLinkRecord } from './editTypes'

export type Status = 'confirmed' | 'unclear' | 'missing'
export type Priority = 'high' | 'medium' | 'low'

/** The audit categories the engine already uses, in the order the audit shows them. */
export const AUDIT_CATEGORIES = [
  'Deliverables',
  'Client context',
  'Features',
  'Pages & sections',
  'Content & assets',
  'Responsibilities',
  'Design direction',
  'Technical',
  'Timeline',
  'Budget',
  'Definition of done',
  'Scope',
  'Constraints',
] as const

export type AuditCategory = (typeof AUDIT_CATEGORIES)[number]

export type ProjectType =
  | 'website'
  | 'landing-page'
  | 'ecommerce'
  | 'portfolio'
  | 'branding'
  | 'social'
  | 'video'
  | 'copywriting'
  | 'app'
  | 'presentation'
  | 'marketing'
  | 'other'

export type ExtractedItem = {
  id: string
  title: string
  status: Status
  category: string
  detail: string
  quote: string | null
  quoteStart?: number
  quoteEnd?: number
  /** Why the open point matters, for unclear and missing items. */
  why?: string
  /** A client-ready question that closes the gap. */
  question?: string
  /** The client's recorded decision for this item, kept separate from the analysis. */
  clientDecision?: string
  /** The client's own wording, imported from a client answer link. */
  clientAnswer?: string
  /** Where a confirmed fact came from. Absent on older drafts. */
  answerSource?: 'client-answer' | 'client-edit'
  /**
   * True when the client changed settled wording, so the original quote no
   * longer supports the new text. The quote stays as "the request said".
   */
  quoteSuperseded?: boolean
  /** When the client answer was imported, as an ISO timestamp. */
  clientAnsweredAt?: string
  /** True when the client was asked and answered "not sure yet". */
  clientUnsure?: boolean
  priority: Priority
  confidence: 'high' | 'medium' | 'low'
  /** Where the item came from. Absent means a built-in rule. */
  origin?: 'core' | 'custom'
  /** The user's keyword that matched, for a custom check. */
  matchedKeyword?: string
}

export type Bullet = { id: string; text: string; status: Status }

export type BriefSection = { id: string; title: string; body: string; bullets: Bullet[] }

export type ChecklistItem = {
  id: string
  title: string
  status: 'confirmed' | 'tbc' | 'not-requested'
  owner: string
  due: string
  source: string
  done: boolean
}

export type ClientQuestion = {
  id: string
  question: string
  reason: string
  priority: Priority
  category: string
  related: string
  answered: boolean
  answer: string
}

export type Stats = {
  confirmed: number
  unclear: number
  missing: number
  deliverables: number
  questions: number
}

export type Analysis = {
  projectType: ProjectType
  projectLabel: string
  summary: string
  items: ExtractedItem[]
  stats: Stats
  readiness: number
  readinessLabel: 'Low' | 'Medium' | 'High'
  openDecisions: number
}

export type Brief = { title: string; sections: BriefSection[] }

export type Draft = {
  analysis: Analysis
  brief: Brief
  checklist: ChecklistItem[]
  questions: ClientQuestion[]
  /** Fingerprint of the custom checks this audit ran with. Absent when none. */
  customSignature?: string
  /** Links shared for client edits, newest last. Capped by the share panel. */
  editLinks?: EditLinkRecord[]
  /** Notes the client added beside sections. Optional, absent on old drafts. */
  clientNotes?: ClientNote[]
}

/** A reusable decision the freelancer always checks, written by the user. */
export interface CustomDecisionTemplate {
  readonly id: string
  readonly projectType: ProjectType
  readonly title: string
  readonly category: AuditCategory
  readonly priority: Priority
  readonly keywords: readonly string[]
  readonly whyItMatters: string
  readonly defaultQuestion: string
  readonly enabled: boolean
  /** Monotonically increasing integer, not a date. Keeps order reproducible. */
  readonly createdOrder: number
}

/** The versioned store for custom checks, kept beside the saved briefs. */
export interface CustomTemplateStore {
  readonly version: 1
  readonly nextOrder: number
  readonly templates: readonly CustomDecisionTemplate[]
}

export type Session = {
  /** Stable id shared with the saved-briefs list. Older sessions omit it. */
  id: string
  request: string
  analyzedAt: string
  draft: Draft | null
}

/** A completed brief kept in this browser so it can be reopened later. */
export type SavedBrief = {
  id: string
  request: string
  analyzedAt: string
  savedAt: string
  draft: Draft
}
