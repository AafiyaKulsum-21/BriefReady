import { describe, expect, test } from 'bun:test'

import {
  decodeAsk,
  decodeReply,
  encodeAsk,
  encodeReply,
  questionSetHash,
  stableItemId,
  toBase64Url,
  toUtf8Bytes,
} from './answerCodec'
import type { AnswerLinkPayload, AnswerQuestion, AnswerReplyPayload } from './answerTypes'

function question(index: number, extra: Partial<AnswerQuestion> = {}): AnswerQuestion {
  return {
    id: `i${index}`,
    q: `Which pages should launch first in phase ${index}?`,
    why: 'It changes what is included in the work.',
    p: 'important',
    area: 'scope',
    ...extra,
  }
}

function ask(overrides: Partial<AnswerLinkPayload> = {}): AnswerLinkPayload {
  return {
    v: 1,
    k: 'ask',
    t: 'Bakery website brief',
    g: 'A few quick details will help prepare an accurate quote.',
    qs: [question(1), question(2)],
    c: 1700000000,
    h: 'abc123',
    ...overrides,
  }
}

function raw(json: unknown): string {
  return `1r.${toBase64Url(toUtf8Bytes(JSON.stringify(json)))}`
}

describe('answer codec', () => {
  test('round trips ten varied payloads, including scripts and emoji', () => {
    const payloads: AnswerLinkPayload[] = [
      ask(),
      ask({ g: undefined }),
      ask({ qs: [question(1, { q: 'बजट क्या है? 🎉', why: 'यह कीमत बदलता है।' })] }),
      ask({ qs: [question(1, { q: 'هل تحتاج إلى صور؟', why: 'يؤثر على النطاق.' })] }),
      ask({ qs: [question(1, { q: 'ಲೋಗೋ ಬೇಕೇ?', why: 'ಇದು ವ್ಯಾಪ್ತಿಯನ್ನು ಬದಲಿಸುತ್ತದೆ.' })] }),
      ask({ qs: [question(1, { q: 'Budget: £3,000 or €3,500?', why: 'It sets the price.' })] }),
      ask({
        qs: Array.from({ length: 40 }, (_, index) => question(index + 1)),
      }),
      ask({
        b: {
          sections: [
            { title: 'Scope of work', body: 'The client needs a bakery site.', bullets: ['Order cake online.', 'Show opening hours.'] },
            { title: 'Budget', body: '', bullets: [] },
          ],
          deliverables: ['Website', 'Photo gallery'],
        },
      }),
    ]

    for (const payload of payloads) {
      const decoded = decodeAsk(encodeAsk(payload))
      expect(decoded.ok).toBe(true)
      if (decoded.ok) expect(decoded.value).toEqual(payload)
    }
  })

  test('encoding the same payload twice gives the same string', () => {
    const payload = ask({ b: { sections: [{ title: 'Scope', body: 'Same words.', bullets: [] }], deliverables: [] } })
    expect(encodeAsk(payload)).toBe(encodeAsk(payload))
  })

  test('a repeatable payload is compressed and marked, a short one stays raw', () => {
    const long = ask({
      qs: Array.from({ length: 40 }, (_, index) => question(index + 1, { q: 'Which pages should launch first in this project?' })),
    })
    expect(encodeAsk(long).startsWith('1c.')).toBe(true)
    expect(decodeAsk(encodeAsk(long)).ok).toBe(true)

    const short = ask({ qs: [question(1, { q: 'Budget?', why: 'Price.' })] })
    expect(encodeAsk(short).startsWith('1r.')).toBe(true)
    expect(decodeAsk(encodeAsk(short)).ok).toBe(true)
  })

  test('a code without its prefix still opens', () => {
    const encoded = encodeAsk(ask({ qs: [question(1, { q: 'Budget?', why: 'Price.' })] }))
    expect(encoded.startsWith('1r.')).toBe(true)
    expect(decodeAsk(encoded.slice(3)).ok).toBe(true)
  })

  test('rejects truncated, random and empty strings without throwing', () => {
    const encoded = encodeAsk(ask())
    for (const bad of ['', 'hello', '1c.', '1r.???', encoded.slice(0, Math.max(4, encoded.length - 12))]) {
      const decoded = decodeAsk(bad)
      expect(decoded.ok).toBe(false)
    }
  })

  test('rejects a wrong version, a wrong kind, duplicate IDs and blocked keys', () => {
    const base = ask()
    expect(decodeAsk(raw({ ...base, v: 2 })).ok).toBe(false)
    expect(decodeAsk(raw({ ...base, k: 'reply' })).ok).toBe(false)
    expect(decodeAsk(raw({ ...base, qs: [question(1), question(1)] })).ok).toBe(false)
    expect(decodeAsk(`1r.${toBase64Url(toUtf8Bytes('{"v":1,"k":"ask","__proto__":{"polluted":true}'))}`).ok).toBe(false)
  })

  test('rejects a payload larger than the decompressed limit', () => {
    const decoded = decodeAsk(raw({ v: 1, k: 'ask', t: 'x'.repeat(70_000) }))
    expect(decoded.ok).toBe(false)
    if (!decoded.ok) expect(decoded.reason).toBe('too-large')
  })

  test('reply round trip keeps answers, unsure IDs and text exactly', () => {
    const reply: AnswerReplyPayload = {
      v: 1,
      k: 'reply',
      h: 'abc123',
      a: { i1: 'Launch with the home and order pages. 🎂', i2: '₹50,000' },
      u: ['i3'],
      c: 1700000100,
    }
    const decoded = decodeReply(encodeReply(reply))
    expect(decoded.ok).toBe(true)
    if (decoded.ok) expect(decoded.value).toEqual(reply)
  })

  test('a reply over the answer limit is rejected', () => {
    const reply: AnswerReplyPayload = { v: 1, k: 'reply', h: 'abc123', a: { i1: 'x'.repeat(1001) }, c: 1 }
    expect(decodeReply(encodeReply(reply)).ok).toBe(false)
  })

  test('stable item IDs survive a change of list position', () => {
    expect(stableItemId('Budget', 'Budget')).toBe(stableItemId('budget', 'Budget'))
    expect(stableItemId('Budget', 'Budget')).not.toBe(stableItemId('Deadline', 'Budget'))
  })

  test('a ten-question link stays inside the size budget', () => {
    const questions = Array.from({ length: 10 }, (_, index) =>
      question(index + 1, {
        q: `Question ${index + 1}: what exactly should the ${index % 2 === 0 ? 'bakery site' : 'cake order form'} include before the first launch?`,
        why: 'It changes what is included in the work and what the quote must cover.',
      }),
    )
    const payload = ask({ qs: questions, h: questionSetHash(questions) })
    expect(encodeAsk(payload).length).toBeLessThan(1500)
  })
})
