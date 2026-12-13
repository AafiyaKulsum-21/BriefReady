/**
 * Request throttling for POST /api/analyze.
 *
 * On Cloudflare the `ANALYZE_LIMITER` binding does the counting inside the
 * platform, so a limit is not lost when the Worker instance is recycled and a
 * cold start is not a clean slate. Locally, on Vercel and in tests there is no
 * binding, so a small in-memory bucket keeps the same behaviour for one
 * process. The limits match in both paths.
 */

export type RateLimitBinding = {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export type LimitResult = { allowed: boolean; retryAfter: number }

const WINDOW_MS = 60_000
const LIMIT = 40

const buckets = new Map<string, { count: number; resetAt: number }>()

/** Only for tests and local tools: drop the in-memory counters. */
export function resetLocalLimiter() {
  buckets.clear()
}

export async function takeToken(limiter: RateLimitBinding | undefined, key: string): Promise<LimitResult> {
  if (limiter) {
    const { success } = await limiter.limit({ key })
    return { allowed: success, retryAfter: success ? 0 : 60 }
  }

  const now = Date.now()
  if (buckets.size > 5000) buckets.clear()
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return { allowed: true, retryAfter: 0 }
  }
  bucket.count += 1
  if (bucket.count > LIMIT) {
    return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) }
  }
  return { allowed: true, retryAfter: 0 }
}
