export type Status = 'confirmed' | 'unclear' | 'missing'
export type Priority = 'high' | 'medium' | 'low'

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
  priority: Priority
  confidence: 'high' | 'medium' | 'low'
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
