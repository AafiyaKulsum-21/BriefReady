import { describe, expect, test } from 'bun:test'

import { toBase64Url, toUtf8Bytes } from './answerCodec'
import { buildEditUrl, buildReturnUrl, decodeEdit, decodeReturn, draftFingerprint, encodeEdit, encodeReturn } from './editCodec'
import type { EditLinkPayload, EditReturnPayload } from './editTypes'

function payload(overrides: Partial<EditLinkPayload> = {}): EditLinkPayload {
  return {
    v: 1,
    k: 'edit',
    t: 'Bakery website brief',
    g: 'Please review this brief and fill in anything marked below.',
    b: 'abc123',
    r: 'Hi, we need a website for our bakery. Budget is £3,000.',
    s: [
      {
        id: 'scope',
        title: 'Scope of work',
        body: 'A five page website with an order form.',
        settled: true,
        quote: 'we need a website for our bakery',
        gaps: [{ id: 'scope:b_3', label: 'Payment method', value: 'To be confirmed: online payment or enquiry form.' }],
      },
      { id: 'timeline', title: 'Timeline', body: 'Launch is To be confirmed.' },
    ],
    d: [{ id: 'd1', q: 'Who owns the domain?', why: 'Without access, launch can stall.', value: '' }],
    l: [
      { id: 'check_1', title: 'Five page website', date: '2027-03-01' },
      { id: 'check_2', title: 'Photo gallery', dependsOn: ['Five page website'] },
    ],
    e: ['decision', 'gap', 'section', 'date', 'note'],
    c: 1_800_000_000,
    ...overrides,
  }
}

function raw(json: unknown): string {
  return `1r.${toBase64Url(toUtf8Bytes(JSON.stringify(json)))}`
}

describe('edit codec', () => {
  test('round trips varied payloads, including emoji and non-English scripts', () => {
    const payloads: EditLinkPayload[] = [
      payload(),
      payload({ g: undefined, r: undefined }),
      payload({ s: [{ id: 's1', title: 'स्कोप', body: 'ಬ bakery 🎂 — £3,000', gaps: [] }] }),
      payload({ d: [{ id: 'd1', q: 'هل تحتاج إلى صور؟', why: 'يؤثر على النطاق.' }] }),
      payload({ s: [{ id: 's1', title: 'Timeline', body: 'ಲೋಗೋ ಬೇಕೇ? ಲಾಂಚ್ 1 ಮಾರ್ಚ್.' }] }),
      payload({
        s: Array.from({ length: 30 }, (_, index) => ({ id: `s${index}`, title: `Section ${index}`, body: 'Body text.' })),
        d: Array.from({ length: 60 }, (_, index) => ({ id: `d${index}`, q: `Question number ${index}?` })),
        l: Array.from({ length: 60 }, (_, index) => ({ id: `c${index}`, title: `Deliverable ${index}` })),
      }),
    ]

    for (const entry of payloads) {
      const decoded = decodeEdit(encodeEdit(entry))
      expect(decoded.ok).toBe(true)
      if (decoded.ok) expect(decoded.value).toEqual(entry)
    }
  })

  test('encoding the same payload twice gives the same string', () => {
    expect(encodeEdit(payload())).toBe(encodeEdit(payload()))
  })

  test('compressed and raw forms both decode, and a short payload stays raw', () => {
    const long = payload({
      s: Array.from({ length: 12 }, (_, index) => ({
        id: `s${index}`,
        title: 'Scope of work',
        body: 'A five page website with an order form and a photo gallery.',
      })),
    })
    const encodedLong = encodeEdit(long)
    expect(encodedLong.startsWith('1c.')).toBe(true)
    expect(decodeEdit(encodedLong).ok).toBe(true)

    const short = payload({ s: [{ id: 's1', title: 'Scope', body: 'Small.' }], d: [], l: [], r: undefined, g: undefined })
    expect(encodeEdit(short).startsWith('1r.')).toBe(true)
    expect(decodeEdit(encodeEdit(short)).ok).toBe(true)
  })

  test('a code without its prefix still opens', () => {
    const encoded = encodeEdit(payload())
    expect(decodeEdit(encoded.slice(3)).ok).toBe(true)
  })

  test('rejects truncated, random and empty strings without throwing', () => {
    const encoded = encodeEdit(payload())
    for (const bad of ['', 'hello', '1c.', '1r.???', encoded.slice(0, Math.max(4, encoded.length - 14))]) {
      expect(decodeEdit(bad).ok).toBe(false)
    }
  })

  test('rejects a wrong version, a wrong kind and duplicate IDs', () => {
    const base = payload()
    expect(decodeEdit(raw({ ...base, v: 2 })).ok).toBe(false)
    expect(decodeEdit(raw({ ...base, k: 'return' })).ok).toBe(false)
    expect(decodeEdit(raw({ ...base, s: [base.s[0], base.s[0]] })).ok).toBe(false)
    expect(decodeEdit(raw({ ...base, l: [base.l[0], { ...base.l[1], id: 'check_1' }] })).ok).toBe(false)
  })

  test('rejects prototype keys, invalid dates and oversized payloads', () => {
    expect(decodeEdit(raw({ v: 1, k: 'edit', __proto__: { polluted: true } })).ok).toBe(false)
    expect(decodeEdit(raw({ ...payload(), l: [{ id: 'x', title: 'Row', date: '2027-02-30' }] })).ok).toBe(false)
    const decoded = decodeEdit(raw({ v: 1, k: 'edit', t: 'x'.repeat(300_000) }))
    expect(decoded.ok).toBe(false)
    if (!decoded.ok) expect(decoded.reason).toBe('too-large')
  })

  test('rejects a change over the value limit', () => {
    const reply: EditReturnPayload = {
      v: 1,
      k: 'return',
      b: 'abc123',
      ch: [{ id: 'd1', kind: 'decision', from: '', to: 'x'.repeat(2001) }],
      c: 1,
    }
    expect(decodeReturn(encodeReturn(reply)).ok).toBe(false)
  })

  test('return payloads round trip with a name and many changes', () => {
    const reply: EditReturnPayload = {
      v: 1,
      k: 'return',
      b: 'abc123',
      n: 'Aisha',
      ch: [
        { id: 'd1', kind: 'decision', from: '', to: 'My husband owns it, registrar access is ready. 🎂' },
        { id: 'timeline', kind: 'section', from: 'Launch is To be confirmed.', to: 'Launch on 1 March.' },
        { id: 'check_1', kind: 'date', from: '', to: '2027-03-01' },
      ],
      c: 1_800_000_100,
    }
    const decoded = decodeReturn(encodeReturn(reply))
    expect(decoded.ok).toBe(true)
    if (decoded.ok) expect(decoded.value).toEqual(reply)
  })

  test('the fingerprint follows the shared values and nothing else', () => {
    const a = payload()
    const b = payload({ g: 'Different greeting', c: 1 })
    const c = payload({ s: [{ id: 'scope', title: 'Scope of work', body: 'A ten page website.' }], d: [], l: [] })
    const print = (value: EditLinkPayload) => draftFingerprint({ s: value.s, d: value.d, l: value.l })
    expect(print(a)).toBe(print(b))
    expect(print(a)).not.toBe(print(c))
  })

  test('links put the payload in the hash fragment, never the query string', () => {
    expect(buildEditUrl('https://example.com/', '1r.abc')).toBe('https://example.com/brief/edit#d=1r.abc')
    expect(buildReturnUrl('https://example.com/', '1r.abc')).toBe('https://example.com/brief#e=1r.abc')
  })

  test('a typical draft stays inside the size budget', () => {
    const typical = payload({
      s: Array.from({ length: 7 }, (_, index) => ({
        id: `s${index}`,
        title: `Section ${index + 1}`,
        body: 'The client needs a five page website with an online order form, a gallery of their cakes and a contact page.',
        gaps: [{ id: `s${index}:b_${index}`, label: 'Open point', value: 'To be confirmed: delivery area.' }],
      })),
      d: Array.from({ length: 5 }, (_, index) => ({ id: `d${index}`, q: `Which detail matters most for point ${index}?` })),
      l: Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, title: `Deliverable ${index}`, date: '2027-03-01' })),
    })
    expect(encodeEdit(typical).length).toBeLessThan(4000)
  })
})
