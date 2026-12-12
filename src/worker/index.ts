import { Hono } from 'hono'

import { analyzeRequest } from '../lib/analyze'
import { validateTemplates } from '../lib/customTemplates'
import { checkDraft } from '../lib/guard'

// The Worker in front of the static app. /api/analyze runs the same
// deterministic engine the browser bundles, so the assumption guard runs
// server-side as well. Request text is never stored or logged, and no
// third-party service is called: there is no API key anywhere in this app.
type Env = {
  ASSETS: Fetcher
}

const WINDOW_MS = 60_000
const LIMIT = 40
const buckets = new Map<string, { count: number; resetAt: number }>()

/** Best-effort per-isolate rate limit. Cloudflare also enforces platform limits. */
function takeToken(key: string) {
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

const app = new Hono<{ Bindings: Env }>()

app.use('/api/*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})

app.get('/api/health', (c) => c.json({ ok: true, engine: 'rules' }))

app.post('/api/analyze', async (c) => {
  // Behind Cloudflare every request carries the caller's address. Local
  // development and `wrangler dev` do not, and sharing one bucket there would
  // rate-limit the single developer out of their own preview, so the limiter
  // only applies when a caller address exists.
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? c.req.header('x-real-ip')
  const limit = ip ? takeToken(ip) : { allowed: true, retryAfter: 0 }
  if (!limit.allowed) {
    c.header('Retry-After', String(limit.retryAfter))
    return c.json({ error: 'Too many analysis requests. Please wait a moment and try again.' }, 429)
  }

  let payload: unknown
  try {
    payload = await c.req.json()
  } catch {
    return c.json({ error: 'Send the request as JSON: { "request": "..." }' }, 400)
  }

  const request =
    payload && typeof payload === 'object' && !Array.isArray(payload) && typeof (payload as { request?: unknown }).request === 'string'
      ? (payload as { request: string }).request
      : ''

  if (request.trim().length < 10) {
    return c.json({ error: 'Please paste a slightly more detailed request.' }, 422)
  }
  if (request.length > 20000) {
    return c.json({ error: 'This request is longer than 20,000 characters. Trim it and try again.' }, 413)
  }

  // Custom checks are optional. A request without them, and an older client
  // that never sends them, behave exactly as before. Invalid entries are
  // dropped one by one and reported, never allowed to fail the analysis.
  const rawRules =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as { customRules?: unknown }).customRules
      : undefined
  const { valid, ignored } = rawRules === undefined ? { valid: [], ignored: [] } : validateTemplates(rawRules)

  try {
    const draft = analyzeRequest(request, valid)
    return c.json({
      draft,
      guard: checkDraft(draft, request),
      ...(ignored.length > 0 ? { customIgnored: ignored } : {}),
    })
  } catch {
    return c.json({ error: 'We couldn’t analyze this request. Please try again.' }, 500)
  }
})

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
