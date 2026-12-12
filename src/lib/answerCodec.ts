import {
  MAX_ANSWER_LENGTH,
  type AnswerLinkPayload,
  type AnswerQuestion,
  type AnswerReplyPayload,
  type DecodeFailure,
  type DecodeResult,
  type ReadOnlyBrief,
} from './answerTypes'

/**
 * The URL codec for client answer links.
 *
 * Everything is hand-written in plain TypeScript: UTF-8 conversion, a small
 * LZSS compressor and Base64URL. No browser compression API, no btoa/atob, no
 * package, no network call. The payload travels in the URL hash fragment.
 *
 * The integrity value `h` is an accident detector, not a signature. There is no
 * server and no secret, so it can never prove who made a link.
 */

const MAX_QUESTIONS = 40
const MAX_SECTIONS = 30
const MAX_DELIVERABLES = 40
const MAX_DECOMPRESSED_BYTES = 64 * 1024
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/* ------------------------------------------------------------------ *
 * UTF-8, written by hand so it behaves the same in every browser
 * ------------------------------------------------------------------ */

export function toUtf8Bytes(text: string): number[] {
  const bytes: number[] = []
  for (let index = 0; index < text.length; index++) {
    let code = text.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff) {
      const low = index + 1 < text.length ? text.charCodeAt(index + 1) : 0
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00)
        index++
      } else {
        code = 0xfffd
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd
    }

    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    else
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      )
  }
  return bytes
}

export function fromUtf8Bytes(bytes: number[]): string {
  let text = ''
  let index = 0
  while (index < bytes.length) {
    const first = bytes[index++]
    if (first < 0x80) {
      text += String.fromCharCode(first)
      continue
    }
    let extra = 0
    let code = 0
    if (first >= 0xf0) {
      extra = 3
      code = first & 0x07
    } else if (first >= 0xe0) {
      extra = 2
      code = first & 0x0f
    } else if (first >= 0xc0) {
      extra = 1
      code = first & 0x1f
    } else {
      return text
    }
    if (index + extra > bytes.length) return text
    for (let step = 0; step < extra; step++) {
      const next = bytes[index++]
      if ((next & 0xc0) !== 0x80) return text
      code = (code << 6) | (next & 0x3f)
    }
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return text
    text += String.fromCodePoint(code)
  }
  return text
}

/* ------------------------------------------------------------------ *
 * LZSS compression, 3 bytes minimum match, 1024 bytes window
 * ------------------------------------------------------------------ */

const MIN_MATCH = 3
const MAX_MATCH = 66
const MAX_OFFSET = 1024

function compressBytes(input: number[]): number[] {
  const output: number[] = []
  let index = 0

  while (index < input.length) {
    const flagIndex = output.length
    output.push(0)
    let flags = 0

    for (let bit = 0; bit < 8 && index < input.length; bit++) {
      let bestLength = 0
      let bestOffset = 0
      const limit = Math.min(MAX_OFFSET, index)

      for (let offset = 1; offset <= limit; offset++) {
        let length = 0
        while (
          length < MAX_MATCH &&
          index + length < input.length &&
          input[index + length] === input[index + length - offset]
        ) {
          length++
        }
        if (length > bestLength) {
          bestLength = length
          bestOffset = offset
          if (length === MAX_MATCH) break
        }
      }

      if (bestLength >= MIN_MATCH) {
        flags |= 1 << bit
        output.push(bestOffset & 0xff, (bestOffset >> 8) & 0xff, bestLength - MIN_MATCH)
        index += bestLength
      } else {
        output.push(input[index])
        index++
      }
    }

    output[flagIndex] = flags
  }

  return output
}

function decompressBytes(input: number[], limit: number): number[] | null {
  const output: number[] = []
  let index = 0

  while (index < input.length) {
    const flags = input[index++]
    for (let bit = 0; bit < 8 && index < input.length; bit++) {
      if ((flags & (1 << bit)) !== 0) {
        if (index + 3 > input.length) return null
        const offset = input[index] | (input[index + 1] << 8)
        const length = input[index + 2] + MIN_MATCH
        index += 3
        if (offset < 1 || offset > output.length) return null
        for (let step = 0; step < length; step++) {
          if (output.length >= limit) return null
          output.push(output[output.length - offset])
        }
      } else {
        if (output.length >= limit) return null
        output.push(input[index++])
      }
    }
  }

  return output
}

/* ------------------------------------------------------------------ *
 * Base64URL, written by hand, no padding
 * ------------------------------------------------------------------ */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const REVERSE = (() => {
  const table = new Map<string, number>()
  for (let index = 0; index < ALPHABET.length; index++) table.set(ALPHABET[index], index)
  return table
})()

export function toBase64Url(bytes: number[]): string {
  let text = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]
    const second = bytes[index + 1]
    const third = bytes[index + 2]

    text += ALPHABET[first >> 2]
    if (second === undefined) {
      text += ALPHABET[(first & 3) << 4]
      break
    }
    text += ALPHABET[((first & 3) << 4) | (second >> 4)]
    if (third === undefined) {
      text += ALPHABET[(second & 15) << 2]
      break
    }
    text += ALPHABET[((second & 15) << 2) | (third >> 6)]
    text += ALPHABET[third & 63]
  }
  return text
}

export function fromBase64Url(text: string): number[] | null {
  const bytes: number[] = []
  let buffer = 0
  let bits = 0

  for (const character of text) {
    if (character === '=') continue
    const value = REVERSE.get(character)
    if (value === undefined) return null
    buffer = (buffer << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }

  return bytes
}

/* ------------------------------------------------------------------ *
 * Hash and stable IDs
 * ------------------------------------------------------------------ */

/** FNV-1a over UTF-8 bytes, in base 36. Short, deterministic, not a signature. */
export function shortHash(value: string): string {
  let hash = 0x811c9dc5
  for (const byte of toUtf8Bytes(value)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '').trim()
}

/**
 * The item ID used in links. The analysis numbers items by position, which
 * changes when the rules change, so this ID is derived from the item's own
 * wording instead. The same item gives the same ID before and after a reload.
 */
export function stableItemId(title: string, category: string): string {
  return `i${shortHash(`${normalise(title)}|${normalise(category)}`)}`
}

/** Integrity value for a question set: the same questions give the same value. */
export function questionSetHash(questions: AnswerQuestion[]): string {
  return shortHash(questions.map((question) => `${question.id}:${question.q}`).join('\n'))
}

/* ------------------------------------------------------------------ *
 * Validation helpers. Decoded text is untrusted.
 * ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function keysAreSafe(value: Record<string, unknown>): boolean {
  return Object.keys(value).every((key) => !BLOCKED_KEYS.has(key))
}

function isText(value: unknown, max: number, allowEmpty = false): value is string {
  return typeof value === 'string' && value.length <= max && (allowEmpty || value.trim().length > 0)
}

function isPriority(value: unknown): value is AnswerQuestion['p'] {
  return value === 'critical' || value === 'important' || value === 'nice'
}

function isArea(value: unknown): value is AnswerQuestion['area'] {
  return value === 'scope' || value === 'timeline' || value === 'price' || value === 'other'
}

function parseQuestion(raw: unknown): AnswerQuestion | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 60) || !isText(raw.q, 500) || !isText(raw.why, 300, true) || !isPriority(raw.p)) return null
  const area: AnswerQuestion['area'] = isArea(raw.area) ? raw.area : 'other'
  return { id: raw.id, q: raw.q, why: raw.why, p: raw.p, area }
}

function parseBrief(raw: unknown): ReadOnlyBrief | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!Array.isArray(raw.sections) || raw.sections.length > MAX_SECTIONS) return null
  if (!Array.isArray(raw.deliverables) || raw.deliverables.length > MAX_DELIVERABLES) return null

  const sections: ReadOnlyBrief['sections'] = []
  for (const entry of raw.sections) {
    if (!isRecord(entry) || !keysAreSafe(entry)) return null
    if (!isText(entry.title, 200) || !isText(entry.body, 4000, true)) return null
    const bullets = Array.isArray(entry.bullets) ? entry.bullets : []
    if (bullets.length > 60) return null
    const clean: string[] = []
    for (const bullet of bullets) {
      if (!isText(bullet, 1000)) return null
      clean.push(bullet)
    }
    sections.push({ title: entry.title, body: entry.body, bullets: clean })
  }

  const deliverables: string[] = []
  for (const entry of raw.deliverables) {
    if (!isText(entry, 300)) return null
    deliverables.push(entry)
  }

  return { sections, deliverables }
}

function parseAsk(value: unknown): AnswerLinkPayload | DecodeFailure {
  if (!isRecord(value) || !keysAreSafe(value)) return 'invalid'
  if (value.v !== 1) return 'version'
  if (value.k !== 'ask') return 'kind'
  if (!isText(value.t, 200) || !isText(value.g ?? '', 400, true)) return 'invalid'
  if (typeof value.c !== 'number' || !isText(value.h, 40)) return 'invalid'
  if (!Array.isArray(value.qs) || value.qs.length === 0) return 'empty'
  if (value.qs.length > MAX_QUESTIONS) return 'invalid'

  const questions: AnswerQuestion[] = []
  const seen = new Set<string>()
  for (const raw of value.qs) {
    const question = parseQuestion(raw)
    if (!question) return 'invalid'
    if (seen.has(question.id)) return 'invalid'
    seen.add(question.id)
    questions.push(question)
  }

  let brief: ReadOnlyBrief | undefined
  if (value.b !== undefined) {
    const parsed = parseBrief(value.b)
    if (!parsed) return 'invalid'
    brief = parsed
  }

  return {
    v: 1,
    k: 'ask',
    t: value.t,
    g: value.g as string | undefined,
    qs: questions,
    b: brief,
    c: value.c,
    h: value.h,
  }
}

function parseReply(value: unknown): AnswerReplyPayload | DecodeFailure {
  if (!isRecord(value) || !keysAreSafe(value)) return 'invalid'
  if (value.v !== 1) return 'version'
  if (value.k !== 'reply') return 'kind'
  if (!isText(value.h, 40)) return 'invalid'
  if (typeof value.c !== 'number') return 'invalid'
  if (value.n !== undefined && !isText(value.n, 60, true)) return 'invalid'
  if (!isRecord(value.a) || !keysAreSafe(value.a)) return 'invalid'

  const keys = Object.keys(value.a)
  if (keys.length > MAX_QUESTIONS) return 'invalid'
  const answers: Record<string, string> = {}
  for (const key of keys) {
    const answer = value.a[key]
    if (key.length > 60 || typeof answer !== 'string' || answer.length > MAX_ANSWER_LENGTH) return 'invalid'
    answers[key] = answer
  }

  let unsure: string[] | undefined
  if (value.u !== undefined) {
    if (!Array.isArray(value.u) || value.u.length > MAX_QUESTIONS) return 'invalid'
    unsure = []
    for (const entry of value.u) {
      if (!isText(entry, 60)) return 'invalid'
      unsure.push(entry)
    }
  }

  return { v: 1, k: 'reply', h: value.h, a: answers, u: unsure, n: value.n as string | undefined, c: value.c }
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

const COMPRESSED = '1c.'
const RAW = '1r.'

function pack(payload: unknown): string {
  const raw = toUtf8Bytes(JSON.stringify(payload))
  const compressed = compressBytes(raw)
  if (compressed.length < raw.length) return COMPRESSED + toBase64Url(compressed)
  return RAW + toBase64Url(raw)
}

/** One decode attempt. `undefined` means it failed; `'too-large'` is its own failure. */
function attempt(body: string, compressed: boolean): unknown | 'too-large' | undefined {
  const bytes = fromBase64Url(body)
  if (!bytes || bytes.length === 0) return undefined
  if (!compressed && bytes.length > MAX_DECOMPRESSED_BYTES) return 'too-large'

  let plain = bytes
  if (compressed) {
    const expanded = decompressBytes(bytes, MAX_DECOMPRESSED_BYTES)
    if (!expanded) return undefined
    plain = expanded
  }
  if (plain.length > MAX_DECOMPRESSED_BYTES) return 'too-large'

  try {
    return JSON.parse(fromUtf8Bytes(plain)) as unknown
  } catch {
    return undefined
  }
}

function unpack(input: string): DecodeResult<unknown> {
  const text = input.trim()
  if (!text) return { ok: false, reason: 'format' }

  if (text.startsWith(COMPRESSED)) {
    const value = attempt(text.slice(COMPRESSED.length), true)
    if (value === undefined) return { ok: false, reason: 'format' }
    if (value === 'too-large') return { ok: false, reason: 'too-large' }
    return { ok: true, value }
  }

  if (text.startsWith(RAW)) {
    const value = attempt(text.slice(RAW.length), false)
    if (value === undefined) return { ok: false, reason: 'format' }
    if (value === 'too-large') return { ok: false, reason: 'too-large' }
    return { ok: true, value }
  }

  // A bare payload is accepted: a code pasted from a messenger may lose its
  // prefix when it is copied in parts. Both formats are tried.
  const plain = attempt(text, false)
  if (plain === 'too-large') return { ok: false, reason: 'too-large' }
  if (plain !== undefined) return { ok: true, value: plain }

  const packed = attempt(text, true)
  if (packed === 'too-large') return { ok: false, reason: 'too-large' }
  if (packed !== undefined) return { ok: true, value: packed }

  return { ok: false, reason: 'format' }
}

export function encodeAsk(payload: AnswerLinkPayload): string {
  return pack(payload)
}

export function decodeAsk(encoded: string): DecodeResult<AnswerLinkPayload> {
  const unpacked = unpack(encoded)
  if (!unpacked.ok) return unpacked
  const parsed = parseAsk(unpacked.value)
  if (typeof parsed === 'string') return { ok: false, reason: parsed }
  return { ok: true, value: parsed }
}

export function encodeReply(payload: AnswerReplyPayload): string {
  return pack(payload)
}

export function decodeReply(encoded: string): DecodeResult<AnswerReplyPayload> {
  const unpacked = unpack(encoded)
  if (!unpacked.ok) return unpacked
  const parsed = parseReply(unpacked.value)
  if (typeof parsed === 'string') return { ok: false, reason: parsed }
  return { ok: true, value: parsed }
}

/** Pulls the payload out of `#d=…` or `#r=…` without touching the query string. */
export function readHashPayload(hash: string, key: 'd' | 'r'): string | null {
  const text = hash.startsWith('#') ? hash.slice(1) : hash
  if (!text) return null
  const params = new URLSearchParams(text)
  const value = params.get(key)
  return value && value.trim() ? value.trim() : null
}

export function buildAnswerUrl(origin: string, payload: string, withView = false): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/brief/answer#d=${payload}${withView ? '&view=1' : ''}`
}

export function buildViewUrl(origin: string, payload: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/brief/view#d=${payload}`
}

export function buildReplyUrl(origin: string, payload: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/brief#r=${payload}`
}
