import { fromBase64Url, fromUtf8Bytes, shortHash, toBase64Url, toUtf8Bytes } from './answerCodec'
import type { DecodeFailure } from './answerTypes'
import {
  EDITABLE_KINDS,
  EDIT_LIMITS,
  type EditBaseSnapshot,
  type EditChange,
  type EditChecklistItem,
  type EditDecision,
  type EditDecodeResult,
  type EditGap,
  type EditLinkPayload,
  type EditReturnPayload,
  type EditSection,
  type EditableKind,
} from './editTypes'

/**
 * The URL codec for client-editable brief links.
 *
 * Everything is hand-written in plain TypeScript: the UTF-8 and Base64URL
 * helpers are shared with the answer-link codec, and the LZSS compressor and
 * decompressor below are local to this file because the shared ones are not
 * exported. No browser compression API, no package, no network call.
 *
 * The fingerprint `b` is an accident detector, not a signature. There is no
 * server and no secret, so it cannot prove who made a link.
 */

const COMPRESSED = '1c.'
const RAW = '1r.'
const MAX_EDIT_BYTES = 256 * 1024
const MAX_RETURN_BYTES = 64 * 1024
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/* ------------------------------------------------------------------ *
 * LZSS compression: 3 bytes minimum match, 1024 bytes window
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
 * Pack and unpack
 * ------------------------------------------------------------------ */

function pack(payload: unknown): string {
  const raw = toUtf8Bytes(JSON.stringify(payload))
  const compressed = compressBytes(raw)
  if (compressed.length < raw.length) return COMPRESSED + toBase64Url(compressed)
  return RAW + toBase64Url(raw)
}

function attempt(body: string, compressed: boolean, limit: number): unknown | 'too-large' | undefined {
  const bytes = fromBase64Url(body)
  if (!bytes || bytes.length === 0) return undefined
  if (!compressed && bytes.length > limit) return 'too-large'

  let plain = bytes
  if (compressed) {
    const expanded = decompressBytes(bytes, limit)
    if (!expanded) return undefined
    plain = expanded
  }
  if (plain.length > limit) return 'too-large'

  try {
    return JSON.parse(fromUtf8Bytes(plain)) as unknown
  } catch {
    return undefined
  }
}

function unpack(input: string, limit: number): EditDecodeResult<unknown> {
  const text = input.trim()
  if (!text) return { ok: false, reason: 'format' }

  const attempts: { body: string; compressed: boolean }[] = []
  if (text.startsWith(COMPRESSED)) attempts.push({ body: text.slice(COMPRESSED.length), compressed: true })
  else if (text.startsWith(RAW)) attempts.push({ body: text.slice(RAW.length), compressed: false })
  else {
    // A bare payload is accepted: a code pasted from a chat may lose its prefix.
    attempts.push({ body: text, compressed: false }, { body: text, compressed: true })
  }

  for (const entry of attempts) {
    const value = attempt(entry.body, entry.compressed, limit)
    if (value === 'too-large') return { ok: false, reason: 'too-large' }
    if (value !== undefined) return { ok: true, value }
  }
  return { ok: false, reason: 'format' }
}

/* ------------------------------------------------------------------ *
 * Validation. Decoded text is untrusted.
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

function optionalText(value: unknown, max: number): string | undefined | null {
  if (value === undefined) return undefined
  if (!isText(value, max, true)) return null
  return value
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const at = new Date(Date.UTC(year, month - 1, day))
  return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day
}

function isKind(value: unknown): value is EditableKind {
  return typeof value === 'string' && (EDITABLE_KINDS as readonly string[]).includes(value)
}

function parseGap(raw: unknown): EditGap | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 120) || !isText(raw.label, EDIT_LIMITS.sectionTitle)) return null
  if (!isText(raw.value, EDIT_LIMITS.gapValue, true)) return null
  const why = optionalText(raw.why, 300)
  if (why === null) return null
  return why === undefined ? { id: raw.id, label: raw.label, value: raw.value } : { id: raw.id, label: raw.label, value: raw.value, why }
}

function parseSection(raw: unknown): EditSection | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 80) || !isText(raw.title, EDIT_LIMITS.sectionTitle)) return null
  if (!isText(raw.body, EDIT_LIMITS.sectionBody, true)) return null
  if (raw.settled !== undefined && typeof raw.settled !== 'boolean') return null
  const quote = optionalText(raw.quote, 1000)
  if (quote === null) return null

  let gaps: EditGap[] | undefined
  if (raw.gaps !== undefined) {
    if (!Array.isArray(raw.gaps) || raw.gaps.length > EDIT_LIMITS.gapsPerSection) return null
    gaps = []
    const seen = new Set<string>()
    for (const entry of raw.gaps) {
      const gap = parseGap(entry)
      if (!gap || seen.has(gap.id)) return null
      seen.add(gap.id)
      gaps.push(gap)
    }
  }

  const section: EditSection = { id: raw.id, title: raw.title, body: raw.body }
  if (raw.settled === true) section.settled = true
  if (quote !== undefined) section.quote = quote
  if (gaps) section.gaps = gaps
  return section
}

function parseDecision(raw: unknown): EditDecision | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 120) || !isText(raw.q, EDIT_LIMITS.decisionQuestion)) return null
  const why = optionalText(raw.why, 300)
  if (why === null) return null
  const value = optionalText(raw.value, EDIT_LIMITS.decisionValue)
  if (value === null) return null
  const decision: EditDecision = { id: raw.id, q: raw.q }
  if (why !== undefined) decision.why = why
  if (value !== undefined) decision.value = value
  return decision
}

function parseChecklistItem(raw: unknown): EditChecklistItem | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 80) || !isText(raw.title, EDIT_LIMITS.checklistTitle)) return null
  if (raw.date !== undefined && !isDate(raw.date)) return null

  let dependsOn: string[] | undefined
  if (raw.dependsOn !== undefined) {
    if (!Array.isArray(raw.dependsOn) || raw.dependsOn.length > EDIT_LIMITS.dependsOn) return null
    dependsOn = []
    for (const entry of raw.dependsOn) {
      if (!isText(entry, EDIT_LIMITS.checklistTitle)) return null
      dependsOn.push(entry)
    }
  }

  const item: EditChecklistItem = { id: raw.id, title: raw.title }
  if (raw.date !== undefined) item.date = raw.date as string
  if (dependsOn) item.dependsOn = dependsOn
  return item
}

function parseEditableKinds(raw: unknown): EditableKind[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > EDITABLE_KINDS.length) return null
  const kinds: EditableKind[] = []
  for (const entry of raw) {
    if (!isKind(entry) || kinds.includes(entry)) return null
    kinds.push(entry)
  }
  return kinds
}

function parseEdit(value: unknown): EditLinkPayload | DecodeFailure {
  if (!isRecord(value) || !keysAreSafe(value)) return 'invalid'
  if (value.v !== 1) return 'version'
  if (value.k !== 'edit') return 'kind'
  if (!isText(value.t, EDIT_LIMITS.title)) return 'invalid'
  if (typeof value.c !== 'number' || !Number.isFinite(value.c)) return 'invalid'
  if (!isText(value.b, 40)) return 'invalid'

  const greeting = optionalText(value.g, EDIT_LIMITS.greeting)
  if (greeting === null) return 'invalid'
  const request = optionalText(value.r, EDIT_LIMITS.request)
  if (request === null) return 'invalid'

  const kinds = parseEditableKinds(value.e)
  if (!kinds) return 'invalid'

  if (!Array.isArray(value.s) || value.s.length > EDIT_LIMITS.sections) return 'invalid'
  if (!Array.isArray(value.d) || value.d.length > EDIT_LIMITS.decisions) return 'invalid'
  if (!Array.isArray(value.l) || value.l.length > EDIT_LIMITS.checklist) return 'invalid'

  const sections: EditSection[] = []
  const decisions: EditDecision[] = []
  const checklist: EditChecklistItem[] = []
  const ids = new Set<string>()

  for (const entry of value.s) {
    const section = parseSection(entry)
    if (!section || ids.has(section.id)) return 'invalid'
    ids.add(section.id)
    sections.push(section)
  }
  for (const entry of value.d) {
    const decision = parseDecision(entry)
    if (!decision || ids.has(decision.id)) return 'invalid'
    ids.add(decision.id)
    decisions.push(decision)
  }
  for (const entry of value.l) {
    const item = parseChecklistItem(entry)
    if (!item || ids.has(item.id)) return 'invalid'
    ids.add(item.id)
    checklist.push(item)
  }

  const payload: EditLinkPayload = { v: 1, k: 'edit', t: value.t, b: value.b, s: sections, d: decisions, l: checklist, e: kinds, c: value.c }
  if (greeting !== undefined) payload.g = greeting
  if (request !== undefined) payload.r = request
  // Keep the documented key order: the same payload always encodes the same way.
  const ordered: EditLinkPayload = {
    v: payload.v,
    k: payload.k,
    t: payload.t,
    ...(payload.g !== undefined ? { g: payload.g } : {}),
    b: payload.b,
    ...(payload.r !== undefined ? { r: payload.r } : {}),
    s: payload.s,
    d: payload.d,
    l: payload.l,
    e: payload.e,
    c: payload.c,
  }
  return ordered
}

function parseChange(raw: unknown): EditChange | null {
  if (!isRecord(raw) || !keysAreSafe(raw)) return null
  if (!isText(raw.id, 120) || !isKind(raw.kind)) return null
  if (!isText(raw.from, EDIT_LIMITS.changeValue, true)) return null
  if (!isText(raw.to, EDIT_LIMITS.changeValue, true)) return null
  return { id: raw.id, kind: raw.kind, from: raw.from, to: raw.to }
}

function parseReturn(value: unknown): EditReturnPayload | DecodeFailure {
  if (!isRecord(value) || !keysAreSafe(value)) return 'invalid'
  if (value.v !== 1) return 'version'
  if (value.k !== 'return') return 'kind'
  if (!isText(value.b, 40)) return 'invalid'
  if (typeof value.c !== 'number' || !Number.isFinite(value.c)) return 'invalid'
  const name = optionalText(value.n, EDIT_LIMITS.name)
  if (name === null) return 'invalid'
  if (!Array.isArray(value.ch) || value.ch.length > EDIT_LIMITS.changes) return 'invalid'

  const changes: EditChange[] = []
  const seen = new Set<string>()
  for (const entry of value.ch) {
    const change = parseChange(entry)
    if (!change) return 'invalid'
    const key = `${change.kind}:${change.id}`
    if (seen.has(key)) return 'invalid'
    seen.add(key)
    changes.push(change)
  }

  const payload: EditReturnPayload = { v: 1, k: 'return', b: value.b, ch: changes, c: value.c }
  if (name !== undefined) payload.n = name
  return name === undefined
    ? { v: 1, k: 'return', b: payload.b, ch: payload.ch, c: payload.c }
    : { v: 1, k: 'return', b: payload.b, ch: payload.ch, n: name, c: payload.c }
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export function encodeEdit(payload: EditLinkPayload): string {
  return pack(payload)
}

export function decodeEdit(encoded: string): EditDecodeResult<EditLinkPayload> {
  const unpacked = unpack(encoded, MAX_EDIT_BYTES)
  if (!unpacked.ok) return unpacked
  const parsed = parseEdit(unpacked.value)
  if (typeof parsed === 'string') return { ok: false, reason: parsed }
  return { ok: true, value: parsed }
}

export function encodeReturn(payload: EditReturnPayload): string {
  return pack(payload)
}

export function decodeReturn(encoded: string): EditDecodeResult<EditReturnPayload> {
  const unpacked = unpack(encoded, MAX_RETURN_BYTES)
  if (!unpacked.ok) return unpacked
  const parsed = parseReturn(unpacked.value)
  if (typeof parsed === 'string') return { ok: false, reason: parsed }
  return { ok: true, value: parsed }
}

/**
 * The fingerprint of the shared content. It tells the app whether the master
 * draft still matches what the client was shown. It is an accident detector,
 * not a security signature: there is no secret and no server.
 */
export function draftFingerprint(parts: {
  s: EditSection[]
  d: EditDecision[]
  l: EditChecklistItem[]
}): string {
  const lines = [
    ...parts.s.map(
      (section) =>
        `s|${section.id}|${section.title}|${section.body}|${(section.gaps ?? [])
          .map((gap) => `${gap.id}=${gap.value}`)
          .join(',')}`,
    ),
    ...parts.d.map((decision) => `d|${decision.id}|${decision.q}|${decision.value ?? ''}`),
    ...parts.l.map((item) => `l|${item.id}|${item.title}|${item.date ?? ''}`),
  ]
  return shortHash(lines.join('\n'))
}

/** The values kept for the three-way comparison, taken from the shared payload. */
export function snapshotOf(payload: EditLinkPayload): EditBaseSnapshot {
  const gaps: EditBaseSnapshot['gaps'] = []
  for (const section of payload.s) {
    for (const gap of section.gaps ?? []) gaps.push({ id: gap.id, sectionId: section.id, value: gap.value })
  }
  return {
    decisions: payload.d.map((decision) => ({ id: decision.id, value: decision.value ?? '' })),
    gaps,
    sections: payload.s.map((section) => ({ id: section.id, body: section.body })),
    dates: payload.l.filter((item) => item.date !== undefined).map((item) => ({ id: item.id, date: item.date ?? '' })),
  }
}

export function buildEditUrl(origin: string, payload: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/brief/edit#d=${payload}`
}

/**
 * A return link uses the `e` hash key, not `r`: the answer-link feature already
 * reads `#r=` on this page for its own replies, and two payloads must never
 * claim the same key. It still lives in the hash fragment, so no server sees it.
 */
export function buildReturnUrl(origin: string, payload: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/brief#e=${payload}`
}
