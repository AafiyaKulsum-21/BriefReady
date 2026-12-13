import { cleanEvent, MAX_EVENTS_PER_BATCH, type EventProps, type TrackedEvent, type TrackedEventName } from './telemetrySchema'

/**
 * Light usage counts for BriefReady.
 *
 * - Five event names only, no cookies, no user id, no fingerprint.
 * - The client never sends its text, an email or an IP. The server logs one
 *   JSON line and stores nothing.
 * - Do Not Track and Global Privacy Control turn it off. The footer switch does
 *   the same, and `?no-track` keeps it off for that browser.
 *
 * If the endpoint is missing (the Vercel static build today), the queue is
 * dropped in silence and the app is unaffected.
 */

const PREF_KEY = 'briefready:telemetry'
const ENDPOINT = '/api/events'
const FLUSH_AFTER_MS = 5000

let queue: TrackedEvent[] = []
let timer: number | null = null
let installed = false
const seenErrors = new Set<string>()

function readOff(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has('no-track')) {
      localStorage.setItem(PREF_KEY, 'off')
      return true
    }
    return localStorage.getItem(PREF_KEY) === 'off'
  } catch {
    return false
  }
}

/** The browser itself asks not to be tracked. The switch cannot override this. */
export function telemetryBlockedByBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  return navigator.doNotTrack === '1' || Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl)
}

export function telemetryAllowed(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  if (telemetryBlockedByBrowser()) {
    return false
  }
  // Playwright and other automated browsers are not real users.
  if (navigator.webdriver) return false
  return !readOff()
}

export function setTelemetry(on: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off')
  } catch {
    /* a private window can refuse storage; the switch still shows the choice */
  }
  if (!on) {
    queue = []
    if (timer !== null) window.clearTimeout(timer)
    timer = null
  }
}

export function currentRoute(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname
}

export function track(name: TrackedEventName, props?: EventProps): void {
  if (!telemetryAllowed()) return
  const event = cleanEvent({ name, route: currentRoute(), props })
  if (!event) return
  queue.push(event)
  if (queue.length >= MAX_EVENTS_PER_BATCH) {
    void flush()
    return
  }
  if (timer === null) timer = window.setTimeout(() => void flush(), FLUSH_AFTER_MS)
}

export async function flush(): Promise<void> {
  if (timer !== null) {
    window.clearTimeout(timer)
    timer = null
  }
  if (queue.length === 0) return
  const batch = queue.slice(0, MAX_EVENTS_PER_BATCH)
  queue = queue.slice(batch.length)
  try {
    await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: batch }),
      keepalive: true,
      // A missing endpoint is not an app error.
      cache: 'no-store',
    })
  } catch {
    /* offline or blocked: the counts are not important enough to retry */
  }
}

function label(event: ErrorEvent | PromiseRejectionEvent): { kind: 'error' | 'rejection'; detail: string } {
  if ('reason' in event) {
    const reason = event.reason as { name?: unknown; message?: unknown } | undefined
    const name = typeof reason?.name === 'string' ? reason.name : 'Error'
    const message = typeof reason?.message === 'string' ? reason.message : String(reason ?? '')
    return { kind: 'rejection', detail: `${name}: ${message}` }
  }
  return { kind: 'error', detail: `${event.error?.name ?? 'Error'}: ${event.message}` }
}

/**
 * Report uncaught errors once. The same message from the same page in the same
 * session is not sent twice, so a broken render loop cannot flood the logs.
 */
export function installTelemetry(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  if (!telemetryAllowed()) return

  const report = (event: ErrorEvent | PromiseRejectionEvent) => {
    // Resource errors (a missing image, a blocked script) are not app errors.
    if ('target' in event && event.target && event.target !== window) return
    const { kind, detail } = label(event)
    if (/ResizeObserver|Script error/i.test(detail)) return
    const key = `${kind}:${detail}`
    if (seenErrors.has(key) || seenErrors.size > 20) return
    seenErrors.add(key)
    track('error', { kind, detail })
  }

  window.addEventListener('error', report)
  window.addEventListener('unhandledrejection', report)

  // Send what is queued before the tab goes away.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush()
  })
}
