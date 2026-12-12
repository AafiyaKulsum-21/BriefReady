import type { DecodeFailure, DecodeResult } from './answerTypes'

/**
 * Types for shareable client-editable brief links.
 *
 * The brief, and everything the client changes, travels inside the URL hash
 * fragment. Browsers keep that part of a URL on the device, so no server ever
 * sees client text. There is no account, no database and no network request.
 */

export type EditableKind = 'decision' | 'gap' | 'section' | 'date' | 'note'

export const EDITABLE_KINDS: readonly EditableKind[] = ['decision', 'gap', 'section', 'date', 'note']

/** One open point inside a brief section, with the text it carries today. */
export type EditGap = {
  /** Stable inside one draft: derived from the section and bullet ids. */
  id: string
  label: string
  value: string
  why?: string
}

export type EditSection = {
  id: string
  title: string
  body: string
  /** True when the original request supports this section's content. */
  settled?: boolean
  quote?: string
  /** Open points in this section. Absent when there are none. */
  gaps?: EditGap[]
}

export type EditDecision = {
  id: string
  q: string
  why?: string
  value?: string
}

export type EditChecklistItem = {
  id: string
  title: string
  /** ISO date (YYYY-MM-DD), if the row has a readable date. */
  date?: string
  /** Item titles this row waits for. Shown to the client, never editable. */
  dependsOn?: string[]
}

/** Freelancer to client. Never carries internal notes, pricing or identity. */
export type EditLinkPayload = {
  v: 1
  k: 'edit'
  /** Project title as the client should read it. */
  t: string
  /** Optional greeting line from the freelancer. */
  g?: string
  /** Fingerprint of the content that was shared. An accident detector only. */
  b: string
  /** The original client request, locked. Absent when left out. */
  r?: string
  s: EditSection[]
  d: EditDecision[]
  l: EditChecklistItem[]
  /** Which kinds the freelancer allowed the client to edit. */
  e: EditableKind[]
  /** Created-at time, in seconds. */
  c: number
}

/** One client change. Only changed items travel back. */
export type EditChange = {
  id: string
  kind: EditableKind
  /** The value as the client was shown it. */
  from: string
  /** The client's new value, verbatim. */
  to: string
}

/** Client to freelancer. */
export type EditReturnPayload = {
  v: 1
  k: 'return'
  b: string
  ch: EditChange[]
  /** Optional first name the client chose to give. */
  n?: string
  c: number
}

/** The values that were shared, kept for the three-way comparison. */
export type EditBaseSnapshot = {
  decisions: { id: string; value: string }[]
  gaps: { id: string; sectionId: string; value: string }[]
  sections: { id: string; body: string }[]
  dates: { id: string; date: string }[]
}

/** One issued link, stored in the draft so a return can be compared with it. */
export type EditLinkRecord = {
  b: string
  createdAt: number
  snapshot: EditBaseSnapshot
}

/** A note the client added beside a section. Never replaces section text. */
export type ClientNote = {
  sectionId: string
  text: string
  from: 'client' | 'freelancer'
  /** ISO timestamp. */
  at: string
}

export const EDIT_LIMITS = {
  title: 200,
  greeting: 400,
  request: 20_000,
  sections: 30,
  sectionTitle: 200,
  sectionBody: 8_000,
  gapsPerSection: 40,
  gapValue: 2_000,
  decisions: 60,
  decisionQuestion: 500,
  decisionValue: 2_000,
  checklist: 60,
  checklistTitle: 300,
  dependsOn: 20,
  changes: 100,
  changeValue: 2_000,
  name: 60,
  linksKept: 5,
} as const

export type EditDecodeResult<T> = DecodeResult<T>

/** Plain-language text for a failed decode. Never shows a stack trace. */
export function describeEditFailure(reason: DecodeFailure): string {
  switch (reason) {
    case 'empty':
      return 'This link is empty. Please ask your freelancer for a fresh one.'
    case 'version':
      return 'This link was made by a newer version of BriefReady. Please ask for a fresh link.'
    case 'kind':
      return 'This link is not a client edit link. Please ask your freelancer for a fresh one.'
    case 'too-large':
      return 'This link is too large to open. Please ask for a fresh link.'
    case 'format':
      return 'This link looks incomplete. Please ask your freelancer to send it again.'
    default:
      return 'This link looks damaged. Please ask your freelancer to send it again.'
  }
}
