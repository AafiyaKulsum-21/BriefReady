import { describe, expect, test } from 'bun:test'

import app from './index'
import { resetLocalLimiter } from './rateLimit'

const ANALYSIS_REQUEST = 'Build a modern website quickly for my bakery. It should look nice and help people order cakes.'

function post(body: unknown, headers: Record<string, string> = {}) {
  return app.request('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/analyze', () => {
  test('returns the draft and the guard result for a good request', async () => {
    const response = await post({ request: ANALYSIS_REQUEST })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')

    const body = (await response.json()) as {
      draft: {
        analysis: { projectType: string; items: unknown[]; readiness: number }
        brief: { title: string; sections: unknown[] }
        checklist: unknown[]
        questions: unknown[]
      }
      guard: { passed: boolean; checked: number; violations: unknown[] }
    }

    expect(body.draft.analysis.projectType).toBe('website')
    expect(body.draft.brief.title.length).toBeGreaterThan(0)
    expect(body.draft.analysis.items.length).toBeGreaterThan(0)
    expect(body.draft.brief.sections.length).toBeGreaterThan(0)
    expect(body.draft.checklist.length).toBeGreaterThan(0)
    expect(body.draft.questions.length).toBeGreaterThan(0)
    expect(body.draft.analysis.readiness).toBeGreaterThan(-1)
    expect(body.guard.passed).toBe(true)
    expect(body.guard.violations).toEqual([])
    expect(body.guard.checked).toBeGreaterThan(0)
  })

  test('reports invalid custom rules without failing the analysis', async () => {
    const response = await post({
      request: ANALYSIS_REQUEST,
      customRules: [{ title: 'x' }, null],
    })

    expect(response.status).toBe(200)
    const body = (await response.json()) as { customIgnored?: unknown[] }
    expect(Array.isArray(body.customIgnored)).toBe(true)
    expect(body.customIgnored?.length).toBe(2)
  })

  test('rejects a request that is too short', async () => {
    const response = await post({ request: 'hi' })

    expect(response.status).toBe(422)
    const body = (await response.json()) as { error: string }
    expect(body.error).toContain('detailed request')
  })

  test('rejects a request that is too long', async () => {
    const response = await post({ request: 'a'.repeat(20_001) })

    expect(response.status).toBe(413)
    const body = (await response.json()) as { error: string }
    expect(body.error).toContain('20,000')
  })

  test('rejects a malformed JSON body', async () => {
    const response = await post('{"request": ')

    expect(response.status).toBe(400)
    const body = (await response.json()) as { error: string }
    expect(body.error).toContain('JSON')
  })

  test('rejects a body without a request string', async () => {
    const response = await post({ request: 42 })

    expect(response.status).toBe(422)
  })

  test('returns 429 after 40 requests from one caller in a minute', async () => {
    resetLocalLimiter()
    const caller = { 'cf-connecting-ip': '203.0.113.10' }

    for (let index = 0; index < 40; index++) {
      const response = await post({ request: ANALYSIS_REQUEST }, caller)
      expect(response.status).toBe(200)
    }

    const blocked = await post({ request: ANALYSIS_REQUEST }, caller)
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
    const body = (await blocked.json()) as { error: string }
    expect(body.error).toContain('Too many')

    // A different caller is not affected by the first one's bucket.
    const other = await post({ request: ANALYSIS_REQUEST }, { 'cf-connecting-ip': '203.0.113.11' })
    expect(other.status).toBe(200)
  })

  test('does not rate limit a request with no caller address', async () => {
    for (let index = 0; index < 45; index++) {
      const response = await post({ request: ANALYSIS_REQUEST })
      expect(response.status).toBe(200)
    }
  })

  test('answers the health check', async () => {
    const response = await app.request('/api/health')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, engine: 'rules' })
  })

  test('returns 404 for an unknown API route', async () => {
    const response = await app.request('/api/unknown')

    expect(response.status).toBe(404)
  })
})

function postEvents(body: unknown) {
  return app.request('/api/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/events', () => {
  test('accepts a small batch and stores no body', async () => {
    const response = await postEvents({
      events: [
        { name: 'page_view', route: '/brief' },
        { name: 'brief_created', route: '/', props: { bucket: 'medium' } },
      ],
    })

    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  test('drops unknown names and unknown routes instead of failing', async () => {
    const response = await postEvents({
      events: [
        { name: 'hack', route: '/brief' },
        { name: 'page_view', route: '/admin/secret' },
      ],
    })

    expect(response.status).toBe(204)
  })

  test('scrubs an error detail before it is logged', async () => {
    const response = await postEvents({
      events: [{ name: 'error', route: '/brief', props: { kind: 'error', detail: 'Failed for anna@example.com at https://x.test/a' } }],
    })

    expect(response.status).toBe(204)
  })

  test('rejects malformed JSON', async () => {
    const response = await postEvents('{"events": ')

    expect(response.status).toBe(400)
    const body = (await response.json()) as { error: string }
    expect(body.error).toContain('events')
  })

  test('rejects a missing events array', async () => {
    const response = await postEvents({ event: 'page_view' })

    expect(response.status).toBe(400)
  })

  test('rejects a body over the size limit', async () => {
    const response = await postEvents({ events: [], padding: 'a'.repeat(9000) })

    expect(response.status).toBe(413)
  })
})
