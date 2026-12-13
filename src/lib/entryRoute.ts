function navigationEntry(): PerformanceNavigationTiming | undefined {
  if (typeof performance === 'undefined') return undefined
  return performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
}

/**
 * The path the document was opened at. Read from the browser's navigation
 * timing, not from `location`, because a lazily loaded page reads this after
 * the route has already changed.
 */
export function entryPath(): string {
  const entry = navigationEntry()
  if (!entry?.name) return typeof window === 'undefined' ? '/' : window.location.pathname
  try {
    return new URL(entry.name).pathname
  } catch {
    return '/'
  }
}

/** True when the browser loaded this document directly, not on a back or forward move. */
export function openedByUrl(): boolean {
  const entry = navigationEntry()
  return entry ? entry.type === 'navigate' : true
}
