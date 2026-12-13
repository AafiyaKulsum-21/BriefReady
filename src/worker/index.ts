import { Hono } from 'hono'

import { analyzeRequest } from '../lib/analyze'
import { validateTemplates } from '../lib/customTemplates'
import { checkDraft } from '../lib/guard'
import { cleanEventBatch, MAX_EVENT_BODY_BYTES } from '../lib/telemetrySchema'
import { takeToken, type RateLimitBinding } from './rateLimit'

// The Worker in front of the static app. /api/analyze runs the same
// deterministic engine the browser bundles, so the assumption guard runs
// server-side as well. Request text is never stored or logged, and no
// third-party service is called: there is no API key anywhere in this app.
type Env = {
  ASSETS: Fetcher
  // Set by the `ratelimits` block in wrangler.jsonc on Cloudflare. Absent
  // locally, on Vercel and in tests, where the in-memory fallback runs.
  ANALYZE_LIMITER?: RateLimitBinding
}

const app = new Hono<{ Bindings: Env }>()

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

// The document loads only its own files. Inline style attributes are allowed
// because the app sets a few widths at runtime; `blob:` is allowed because the
// downloads are built in the browser. Keep this list in step with any new
// origin, or the browser will block it.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self' blob:",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

function isLocalHost(url: string): boolean {
  const { hostname } = new URL(url)
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')
}

// Security headers on every response. The CSP is skipped on a local preview
// because Vite's dev server injects an inline module script.
app.use('*', async (c, next) => {
  await next()
  const response = new Response(c.res.body, c.res)
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value)
  const isDocument = (response.headers.get('content-type') ?? '').includes('text/html')
  if (isDocument && !isLocalHost(c.req.url)) {
    response.headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY)
  }
  c.res = response
})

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
  const limit = ip ? await takeToken(c.env?.ANALYZE_LIMITER, ip) : { allowed: true, retryAfter: 0 }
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

// Usage counts. The Worker logs one line per event and stores nothing, so the
// five counts survive without a database or a third-party service.
app.post('/api/events', async (c) => {
  const body = await c.req.text().catch(() => '')
  if (body.length > MAX_EVENT_BODY_BYTES) {
    return c.json({ error: 'Payload too large' }, 413)
  }
  const events = cleanEventBatch(body)
  if (!events) {
    return c.json({ error: 'Send JSON: { "events": [] }' }, 400)
  }
  for (const event of events) console.log(`briefready.event ${JSON.stringify(event)}`)
  return c.body(null, 204)
})

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
