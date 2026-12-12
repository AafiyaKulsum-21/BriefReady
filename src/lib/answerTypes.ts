/**
 * Types for the client answer link.
 *
 * These are the contract between the freelancer's browser and the client's
 * browser. Nothing here is sent to a server: the encoded payload lives in the
 * URL hash fragment, which browsers keep on the device.
 */

export type AnswerPriority = 'critical' | 'important' | 'nice'

export type AnswerArea = 'scope' | 'timeline' | 'price' | 'other'

export type AnswerQuestion = {
  /** Stable item ID derived from the item, never a position in a list. */
  id: string
  /** Plain-language question for the client. */
  q: string
  /** One line: why the answer affects scope, timeline or price. */
  why: string
  p: AnswerPriority
  area: AnswerArea
}

/** The read-only brief. Present in a link only when the freelancer enables it. */
export type ReadOnlyBrief = {
  sections: { title: string; body: string; bullets: string[] }[]
  deliverables: string[]
}

/** Freelancer to client. */
export type AnswerLinkPayload = {
  v: 1
  k: 'ask'
  /** Project title, as the client should read it. */
  t: string
  g?: string
  qs: AnswerQuestion[]
  b?: ReadOnlyBrief
  /** Created-at timestamp in seconds. */
  c: number
  /** Integrity value for the question set. An accident detector, not security. */
  h: string
}

/** Client to freelancer. Kept tiny: item IDs and answer text only. */
export type AnswerReplyPayload = {
  v: 1
  k: 'reply'
  h: string
  a: Record<string, string>
  u?: string[]
  n?: string
  c: number
}

export type DecodeFailure = 'empty' | 'format' | 'version' | 'kind' | 'invalid' | 'too-large'

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; reason: DecodeFailure }

/** The longest answer the client can type, in characters. */
export const MAX_ANSWER_LENGTH = 1000

/** Plain-language text for a failed decode. Never shown as a stack trace. */
export function describeDecodeFailure(reason: DecodeFailure): string {
  switch (reason) {
    case 'empty':
      return 'This link has no questions in it. Please ask for a fresh link.'
    case 'version':
      return 'This link was made by a newer version of BriefReady. Please ask for a fresh link.'
    case 'kind':
      return 'This link is not a client answer link. Please ask for a fresh one.'
    case 'too-large':
      return 'This link is too large to open. Please ask for a fresh link.'
    case 'format':
      return 'This link looks incomplete. Please ask for a fresh one.'
    default:
      return 'This link looks damaged. Please ask for a fresh one.'
  }
}
