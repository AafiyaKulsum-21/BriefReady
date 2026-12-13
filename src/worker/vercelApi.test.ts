import { describe, expect, test } from 'bun:test'

import handler from '../../api/analyze'

type Result = { code: number; body: unknown; headers: Record<string, string> }

function call(method: string, body: unknown): Promise<Result> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {}
    let code = 0
    const response = {
      status(value: number) {
        code = value
        return response
      },
      json(value: unknown) {
        resolve({ code, body: value, headers })
      },
      setHeader(name: string, value: string | number) {
        headers[name.toLowerCase()] = String(value)
      },
      end() {
        resolve({ code, body: null, headers })
      },
    }
    void handler({ method, body, headers: { 'x-forwarded-for': '203.0.113.20' } }, response)
  })
}

const REQUEST = 'Build a modern website quickly for my bakery. It should look nice and help people order cakes.'

describe('Vercel /api/analyze handler', () => {
  test('returns the same draft shape as the Worker', async () => {
    const result = await call('POST', { request: REQUEST })

    expect(result.code).toBe(200)
    expect(result.headers['cache-control']).toBe('no-store')
    const body = result.body as { draft: { analysis: { projectType: string } }; guard: { passed: boolean } }
    expect(body.draft.analysis.projectType).toBe('website')
    expect(body.guard.passed).toBe(true)
  })

  test('accepts a raw JSON string body', async () => {
    const result = await call('POST', JSON.stringify({ request: REQUEST }))

    expect(result.code).toBe(200)
  })

  test('rejects a short request and malformed JSON', async () => {
    expect((await call('POST', { request: 'hi' })).code).toBe(422)
    expect((await call('POST', '{"request": ')).code).toBe(400)
  })

  test('rejects a long request and the wrong method', async () => {
    expect((await call('POST', { request: 'a'.repeat(20_001) })).code).toBe(413)
    expect((await call('GET', undefined)).code).toBe(405)
  })
})
