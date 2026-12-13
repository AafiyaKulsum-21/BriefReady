/**
 * The allowlist and the cleaning rules for the five counts BriefReady keeps.
 *
 * The same module runs in the browser, in the Cloudflare Worker and in the
 * Vercel function. Nothing here may include the client's text: an event carries
 * a name, a known route name and at most one short detail string for an error.
 */

export const TRACKED_EVENTS = ['page_view', 'brief_created', 'share_link_created', 'client_answer_saved', 'error'] as const

export type TrackedEventName = (typeof TRACKED_EVENTS)[number]

/** Only the pages of this app. Anything else becomes `other`. */
export const TRACKED_ROUTES = ['/', '/brief', '/brief/answer', '/brief/edit', '/brief/view', '/privacy'] as const

export type EventProps = {
  /** Coarse size of the request. Never the text itself. */
  bucket?: 'short' | 'medium' | 'long'
  /** Where an error came from. */
  kind?: 'error' | 'rejection'
  /** Error name and message, trimmed and scrubbed. Never client text. */
  detail?: string
}

export type TrackedEvent = {
  name: TrackedEventName
  route: string
  props?: EventProps
}

export const MAX_EVENTS_PER_BATCH = 20
export const MAX_EVENT_BODY_BYTES = 8192
const DETAIL_LIMIT = 140

export function isTrackedEventName(value: unknown): value is TrackedEventName {
  return typeof value === 'string' && (TRACKED_EVENTS as readonly string[]).includes(value)
}

export function cleanRoute(value: unknown): string {
  return typeof value === 'string' && (TRACKED_ROUTES as readonly string[]).includes(value) ? value : 'other'
}

/**
 * Trim an error string and remove the shapes that can carry personal data:
 * email addresses, URLs, long digit runs and newlines.
 */
export function scrubDetail(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .slice(0, DETAIL_LIMIT)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]')
    .replace(/[/\\][^\s]*/g, '[path]')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanBucket(value: unknown): EventProps['bucket'] | undefined {
  return value === 'short' || value === 'medium' || value === 'long' ? value : undefined
}

function cleanProps(name: TrackedEventName, raw: unknown): EventProps | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const input = raw as Record<string, unknown>
  if (name === 'brief_created') {
    const bucket = cleanBucket(input.bucket)
    return bucket ? { bucket } : undefined
  }
  if (name === 'error') {
    const kind = input.kind === 'rejection' ? 'rejection' : 'error'
    return { kind, detail: scrubDetail(input.detail) }
  }
  return undefined
}

/** Returns null when the value is not an event at all. */
export function cleanEvent(value: unknown): TrackedEvent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const name = input.name ?? input.n
  if (!isTrackedEventName(name)) return null
  const props = cleanProps(name, input.props ?? input.p)
  return { name, route: cleanRoute(input.route ?? input.r), ...(props ? { props } : {}) }
}

/**
 * Parse a request body. Returns null for unusable JSON, otherwise the valid
 * events only. Unknown event names are dropped, not rejected.
 */
export function cleanEventBatch(body: string): TrackedEvent[] | null {
  if (!body) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }
  const list =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as { events?: unknown }).events
      : undefined
  if (!Array.isArray(list)) return null
  return list
    .slice(0, MAX_EVENTS_PER_BATCH)
    .map(cleanEvent)
    .filter((event): event is TrackedEvent => event !== null)
}
