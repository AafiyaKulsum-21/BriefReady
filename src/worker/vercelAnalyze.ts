// The analysis endpoint for the Vercel deployment, so the live site can reach
// the rules engine instead of logging a 404 and falling back. It keeps the
// Worker's contract: same limits, same status codes, no storage.
//
// This file is bundled into `api/analyze.js` by `bun run build:api`. Vercel
// runs that plain JavaScript file, which avoids transpiling the engine on the
// host. Edit this file, then run the build script.
import { analyzeRequest } from '../lib/analyze'
import { validateTemplates } from '../lib/customTemplates'
import { checkDraft } from '../lib/guard'
import { takeToken } from './rateLimit'

export type VercelRequest = {
  method?: string
  body?: unknown
  headers?: Record<string, string | string[] | undefined>
}

export type VercelResponse = {
  status(code: number): VercelResponse
  json(body: unknown): void
  setHeader(name: string, value: string | number): void
  end(): void
}

function header(request: VercelRequest, name: string): string {
  const value = request.headers?.[name]
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'POST') {
    response.status(405).json({ error: 'Method not allowed' })
    return
  }

  let payload: unknown = request.body
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload)
    } catch {
      response.status(400).json({ error: 'Send the request as JSON: { "request": "..." }' })
      return
    }
  }

  const record = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {}
  const text = typeof record.request === 'string' ? record.request : ''

  if (text.trim().length < 10) {
    response.status(422).json({ error: 'Please paste a slightly more detailed request.' })
    return
  }
  if (text.length > 20_000) {
    response.status(413).json({ error: 'This request is longer than 20,000 characters. Trim it and try again.' })
    return
  }

  // Vercel does not keep one process per user, so this bucket is best effort.
  // The Worker path uses the Cloudflare rate-limit binding instead.
  const caller = header(request, 'x-forwarded-for').split(',')[0]?.trim() || 'unknown'
  const limit = await takeToken(undefined, caller)
  if (!limit.allowed) {
    response.setHeader('Retry-After', limit.retryAfter)
    response.status(429).json({ error: 'Too many analysis requests. Please wait a moment and try again.' })
    return
  }

  const { valid, ignored } = record.customRules === undefined ? { valid: [], ignored: [] } : validateTemplates(record.customRules)

  try {
    const draft = analyzeRequest(text, valid)
    response.status(200).json({
      draft,
      guard: checkDraft(draft, text),
      ...(ignored.length > 0 ? { customIgnored: ignored } : {}),
    })
  } catch {
    response.status(500).json({ error: 'We couldn’t analyze this request. Please try again.' })
  }
}
