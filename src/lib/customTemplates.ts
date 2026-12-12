import {
  AUDIT_CATEGORIES,
  type AuditCategory,
  type CustomDecisionTemplate,
  type CustomTemplateStore,
  type Priority,
  type ProjectType,
} from './types'

/**
 * Validation, identifiers, and JSON import/export for custom checks.
 *
 * This module is the single source of truth for what a valid custom check is.
 * The editor, the import flow, the Worker and the in-browser engine all use it,
 * so a template that passes here behaves the same in every path.
 *
 * Everything is pure: no React, no storage, no network, no randomness.
 */

export const TEMPLATE_FORMAT = 'briefready-custom-templates'
export const TEMPLATE_VERSION = 1
export const MAX_TEMPLATES = 200
export const MAX_IMPORT_CHARS = 200_000

export const TEMPLATE_LIMITS = {
  title: { min: 3, max: 80 },
  keyword: { min: 2, max: 60 },
  keywords: { min: 1, max: 20 },
  why: { min: 10, max: 300 },
  question: { min: 10, max: 240 },
} as const

export const PRIORITIES: readonly Priority[] = ['high', 'medium', 'low']

export const PROJECT_TYPES: readonly ProjectType[] = [
  'website',
  'landing-page',
  'ecommerce',
  'portfolio',
  'branding',
  'social',
  'video',
  'copywriting',
  'app',
  'presentation',
  'marketing',
  'other',
]

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  website: 'Website',
  'landing-page': 'Landing page',
  ecommerce: 'Online store',
  portfolio: 'Portfolio',
  branding: 'Brand identity',
  social: 'Social media content',
  video: 'Video editing',
  copywriting: 'Copywriting',
  app: 'Web app',
  presentation: 'Presentation',
  marketing: 'Marketing campaign',
  other: 'Other project',
}

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export type TemplateResult = { ok: true; value: CustomDecisionTemplate } | { ok: false; reason: string }

/** Collapses whitespace and trims. Used on every text field. */
export function tidyText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Case-insensitive form used for comparisons, never for display. */
export function compareKey(value: string): string {
  return tidyText(value).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff ]/g, '')
}

export function isProjectType(value: unknown): value is ProjectType {
  return typeof value === 'string' && (PROJECT_TYPES as readonly string[]).includes(value)
}

export function isAuditCategory(value: unknown): value is AuditCategory {
  return typeof value === 'string' && (AUDIT_CATEGORIES as readonly string[]).includes(value)
}

export function isPriority(value: unknown): value is Priority {
  return typeof value === 'string' && (PRIORITIES as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function keysAreSafe(value: Record<string, unknown>): boolean {
  return Object.keys(value).every((key) => !BLOCKED_KEYS.has(key))
}

function lengthOf(value: string): number {
  return [...value].length
}

type TidyField = { ok: true; value: string } | { ok: false; reason: string }

function tidyField(value: unknown, field: 'title' | 'why' | 'question'): TidyField {
  const limits = field === 'title' ? TEMPLATE_LIMITS.title : field === 'why' ? TEMPLATE_LIMITS.why : TEMPLATE_LIMITS.question
  const label = field === 'why' ? 'why it matters' : field
  if (typeof value !== 'string') return { ok: false, reason: `The ${label} text is missing.` }
  const trimmed = tidyText(value)
  const length = lengthOf(trimmed)
  if (length < limits.min) {
    return { ok: false, reason: `The ${label} text is too short. Use at least ${limits.min} characters.` }
  }
  if (length > limits.max) {
    return { ok: false, reason: `The ${label} text is too long. Keep it under ${limits.max} characters.` }
  }
  return { ok: true, value: trimmed }
}

function cleanKeywords(value: unknown): { keywords: string[] } | { problem: string } {
  if (!Array.isArray(value)) return { problem: 'Add at least one word or phrase to look for.' }
  const keywords: string[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (typeof raw !== 'string') return { problem: 'Every keyword must be text.' }
    const keyword = tidyText(raw)
    if (!keyword) continue
    if (lengthOf(keyword) < TEMPLATE_LIMITS.keyword.min) {
      return { problem: `“${keyword}” is too short. Each keyword needs at least ${TEMPLATE_LIMITS.keyword.min} characters.` }
    }
    if (lengthOf(keyword) > TEMPLATE_LIMITS.keyword.max) {
      return { problem: `“${keyword.slice(0, 20)}…” is too long. Keep each keyword under ${TEMPLATE_LIMITS.keyword.max} characters.` }
    }
    if (/^[^\p{L}\p{N}]+$/u.test(keyword)) {
      return { problem: `“${keyword}” has no letters or numbers, so it cannot be matched.` }
    }
    const key = keyword.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    keywords.push(keyword)
  }
  if (keywords.length < TEMPLATE_LIMITS.keywords.min) return { problem: 'Add at least one word or phrase to look for.' }
  if (keywords.length > TEMPLATE_LIMITS.keywords.max) {
    return { problem: `Use at most ${TEMPLATE_LIMITS.keywords.max} keywords.` }
  }
  return { keywords }
}

/**
 * Checks one template. `createdOrder` may be absent on imported templates and
 * is filled in by the caller.
 */
export function validateTemplate(raw: unknown, fallbackOrder = 1): TemplateResult {
  if (!isRecord(raw) || !keysAreSafe(raw)) {
    return { ok: false, reason: 'This entry is not readable.' }
  }
  if (!isProjectType(raw.projectType)) {
    return { ok: false, reason: 'Choose one of the project types BriefReady supports.' }
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 80) {
    return { ok: false, reason: 'This entry has no usable identifier.' }
  }
  const title = tidyField(raw.title, 'title')
  if (!title.ok) return { ok: false, reason: title.reason }
  if (!isAuditCategory(raw.category)) return { ok: false, reason: 'Choose one of the audit categories.' }
  if (!isPriority(raw.priority)) return { ok: false, reason: 'Choose a priority: high, medium or low.' }

  const keywords = cleanKeywords(raw.keywords)
  if ('problem' in keywords) return { ok: false, reason: keywords.problem }

  const why = tidyField(raw.whyItMatters, 'why')
  if (!why.ok) return { ok: false, reason: why.reason }
  const question = tidyField(raw.defaultQuestion, 'question')
  if (!question.ok) return { ok: false, reason: question.reason }

  const order = typeof raw.createdOrder === 'number' && Number.isFinite(raw.createdOrder) ? Math.floor(raw.createdOrder) : fallbackOrder

  return {
    ok: true,
    value: {
      id: tidyText(raw.id),
      projectType: raw.projectType,
      title: title.value,
      category: raw.category,
      priority: raw.priority,
      keywords: keywords.keywords,
      whyItMatters: why.value,
      defaultQuestion: question.value,
      enabled: raw.enabled !== false,
      createdOrder: order > 0 ? order : fallbackOrder,
    },
  }
}

/** Validates a request's custom rules. Invalid entries are dropped one by one. */
export function validateTemplates(
  raw: unknown,
  fallbackOrder = 1,
): { valid: CustomDecisionTemplate[]; ignored: { id: string; reason: string }[] } {
  if (!Array.isArray(raw)) return { valid: [], ignored: [] }
  const valid: CustomDecisionTemplate[] = []
  const ignored: { id: string; reason: string }[] = []
  const seen = new Set<string>()

  for (const entry of raw.slice(0, MAX_TEMPLATES)) {
    const result = validateTemplate(entry, fallbackOrder)
    if (!result.ok) {
      const id = isRecord(entry) && typeof entry.id === 'string' ? entry.id : 'unknown'
      ignored.push({ id, reason: result.reason })
      continue
    }
    if (seen.has(result.value.id)) continue
    seen.add(result.value.id)
    valid.push(result.value)
  }
  return { valid, ignored }
}

/** A new check's stable identifier: no randomness and no date. */
export function templateId(projectType: ProjectType, order: number): string {
  return `custom-${projectType}-${order}`
}

export function emptyTemplateStore(): CustomTemplateStore {
  return { version: TEMPLATE_VERSION, nextOrder: 1, templates: [] }
}

/**
 * Migration hook. Version 1 is the only version today; a future version can be
 * converted here without touching the read path. Unknown versions are refused,
 * and their stored text is left untouched.
 */
export function migrateTemplateStore(value: unknown): CustomTemplateStore | null {
  if (!isRecord(value) || !keysAreSafe(value)) return null
  if (value.version !== TEMPLATE_VERSION) return null
  if (!Array.isArray(value.templates)) return null

  const fallbackNext = value.templates.length + 1
  const { valid } = validateTemplates(value.templates, fallbackNext)
  const highest = valid.reduce((max, template) => Math.max(max, template.createdOrder), 0)
  const nextOrder =
    typeof value.nextOrder === 'number' && Number.isFinite(value.nextOrder) && value.nextOrder > highest
      ? Math.floor(value.nextOrder)
      : highest + 1

  return { version: TEMPLATE_VERSION, nextOrder, templates: valid }
}

export type TemplateStoreRead = {
  store: CustomTemplateStore
  /** Plain-language note when stored data could not be used. */
  notice: string
}

/** Reads the stored checks defensively. Bad data is never deleted. */
export function readTemplateStore(raw: string | null): TemplateStoreRead {
  if (!raw) return { store: emptyTemplateStore(), notice: '' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { store: emptyTemplateStore(), notice: 'Your saved checks could not be read. Nothing was deleted; new checks will save normally.' }
  }
  const store = migrateTemplateStore(parsed)
  if (!store) {
    return {
      store: emptyTemplateStore(),
      notice: 'Your saved checks are from an unknown version, so they were left alone and not loaded.',
    }
  }
  return { store, notice: '' }
}

/* ------------------------------------------------------------------ *
 * JSON export and import, through text only
 * ------------------------------------------------------------------ */

type ExportTemplate = {
  id: string
  projectType: ProjectType
  title: string
  category: AuditCategory
  priority: Priority
  keywords: string[]
  whyItMatters: string
  defaultQuestion: string
  enabled: boolean
}

/** Stable key order and two-space indentation: same input, same text. */
export function exportTemplates(
  templates: readonly CustomDecisionTemplate[],
  projectType?: ProjectType,
): string {
  const chosen = projectType ? templates.filter((template) => template.projectType === projectType) : templates
  const sorted = [...chosen].sort(
    (a, b) => PROJECT_TYPES.indexOf(a.projectType) - PROJECT_TYPES.indexOf(b.projectType) || a.createdOrder - b.createdOrder || a.id.localeCompare(b.id),
  )
  const entries: ExportTemplate[] = sorted.map((template) => ({
    id: template.id,
    projectType: template.projectType,
    title: template.title,
    category: template.category,
    priority: template.priority,
    keywords: [...template.keywords],
    whyItMatters: template.whyItMatters,
    defaultQuestion: template.defaultQuestion,
    enabled: template.enabled,
  }))

  return JSON.stringify({ format: TEMPLATE_FORMAT, version: TEMPLATE_VERSION, templates: entries }, null, 2)
}

export type ImportProblem = { label: string; reason: string }

export type ImportParse =
  | { ok: false; reason: string }
  | { ok: true; templates: CustomDecisionTemplate[]; problems: ImportProblem[] }

/** Parses a pasted checks list. Never throws to the caller. */
export function parseTemplateImport(text: string): ImportParse {
  const trimmed = text.trim()
  if (!trimmed) return { ok: false, reason: 'Paste the checks text you were sent.' }
  if (trimmed.length > MAX_IMPORT_CHARS) {
    return { ok: false, reason: 'That text is too large. Paste only the checks list, under 200,000 characters.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, reason: 'That text does not look like a BriefReady checks list. Please paste the full text you were sent.' }
  }

  if (!isRecord(parsed) || !keysAreSafe(parsed)) {
    return { ok: false, reason: 'That text does not look like a BriefReady checks list. Please paste the full text you were sent.' }
  }
  if (parsed.format !== TEMPLATE_FORMAT) {
    return { ok: false, reason: 'That text does not look like a BriefReady checks list. Please paste the full text you were sent.' }
  }
  if (parsed.version !== TEMPLATE_VERSION) {
    return { ok: false, reason: 'This list was made by a different version of BriefReady, so it cannot be read here.' }
  }
  if (!Array.isArray(parsed.templates)) {
    return { ok: false, reason: 'That list has no checks in it.' }
  }
  if (parsed.templates.length > MAX_TEMPLATES) {
    return { ok: false, reason: `That list has more than ${MAX_TEMPLATES} checks. Split it and try again.` }
  }

  const templates: CustomDecisionTemplate[] = []
  const problems: ImportProblem[] = []
  const seenIds = new Set<string>()

  parsed.templates.forEach((entry, index) => {
    const label =
      isRecord(entry) && typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : `Entry ${index + 1}`
    const result = validateTemplate(entry, index + 1)
    if (!result.ok) {
      problems.push({ label, reason: result.reason })
      return
    }
    if (seenIds.has(result.value.id)) {
      problems.push({ label, reason: 'The same identifier appears twice in this list.' })
      return
    }
    seenIds.add(result.value.id)
    templates.push(result.value)
  })

  if (templates.length === 0 && problems.length === 0) {
    return { ok: false, reason: 'That list has no checks in it.' }
  }

  return { ok: true, templates, problems }
}

export type ImportMode = 'skip' | 'both' | 'replace'

export type TemplateMerge = {
  templates: CustomDecisionTemplate[]
  nextOrder: number
  added: number
  skipped: number
  replaced: number
}

/**
 * Applies an import to the current list. Exactly three outcomes, chosen by the
 * user; nothing merges silently and nothing is overwritten without a choice.
 */
export function mergeTemplateImport(
  existing: readonly CustomDecisionTemplate[],
  incoming: readonly CustomDecisionTemplate[],
  mode: ImportMode,
  startOrder: number,
): TemplateMerge {
  const templates = [...existing]
  let nextOrder = Math.max(1, startOrder)
  let added = 0
  let skipped = 0
  let replaced = 0

  for (const template of incoming) {
    const matchIndex = templates.findIndex(
      (current) =>
        current.id === template.id ||
        (current.projectType === template.projectType && compareKey(current.title) === compareKey(template.title)),
    )

    if (matchIndex === -1) {
      templates.push({ ...template, createdOrder: nextOrder })
      nextOrder += 1
      added += 1
      continue
    }

    if (mode === 'skip') {
      skipped += 1
      continue
    }

    if (mode === 'replace') {
      const kept = templates[matchIndex]
      templates[matchIndex] = { ...template, createdOrder: kept.createdOrder }
      replaced += 1
      continue
    }

    // keep both: the imported copy gets a fresh identifier and a new order.
    const freshId = templateId(template.projectType, nextOrder)
    templates.push({ ...template, id: freshId, createdOrder: nextOrder })
    nextOrder += 1
    added += 1
  }

  return { templates, nextOrder, added, skipped, replaced }
}

/** A short fingerprint of the checks that apply to one project type. */
export function checkSignature(projectType: ProjectType, templates: readonly CustomDecisionTemplate[]): string {
  return templates
    .filter((template) => template.projectType === projectType)
    .map((template) => `${template.id}:${template.enabled ? '1' : '0'}:${template.title}:${template.keywords.join('|')}:${template.priority}:${template.category}`)
    .sort()
    .join(';')
}

/** True when the title and category already exist among built-in items. */
export function coveredByBuiltIn(
  template: CustomDecisionTemplate,
  items: readonly { title: string; category: string }[],
): boolean {
  const title = compareKey(template.title)
  return items.some((item) => compareKey(item.title) === title && item.category === template.category)
}

/** A starter check the empty state may offer. Never saved automatically. */
export type StarterCheck = {
  projectType: ProjectType
  title: string
  category: AuditCategory
  priority: Priority
  keywords: string[]
  whyItMatters: string
  defaultQuestion: string
}

export const STARTER_CHECKS: readonly StarterCheck[] = [
  {
    projectType: 'website',
    title: 'Domain ownership',
    category: 'Technical',
    priority: 'high',
    keywords: ['domain', 'registrar', 'DNS'],
    whyItMatters: 'Without access, launch can stall for days.',
    defaultQuestion: 'Who owns the domain, and can you share registrar access?',
  },
  {
    projectType: 'website',
    title: 'Accessibility standard',
    category: 'Definition of done',
    priority: 'medium',
    keywords: ['accessibility', 'WCAG', 'screen reader'],
    whyItMatters: 'The standard decides how much build and test work the quote must cover.',
    defaultQuestion: 'Do you need a specific accessibility standard, such as WCAG 2.2 AA?',
  },
  {
    projectType: 'website',
    title: 'Analytics setup',
    category: 'Technical',
    priority: 'medium',
    keywords: ['analytics', 'Google Analytics', 'tracking'],
    whyItMatters: 'Tracking changes the build work and needs account access.',
    defaultQuestion: 'Which analytics tool should be installed, and who owns the account?',
  },
  {
    projectType: 'video',
    title: 'Target aspect ratios',
    category: 'Deliverables',
    priority: 'high',
    keywords: ['aspect ratio', 'vertical', '16:9', '9:16'],
    whyItMatters: 'Each format is a separate edit and export, which changes the price.',
    defaultQuestion: 'Which formats and aspect ratios do you need, for example 16:9 and 9:16?',
  },
  {
    projectType: 'video',
    title: 'Music licensing terms',
    category: 'Content & assets',
    priority: 'high',
    keywords: ['music', 'licence', 'license', 'soundtrack'],
    whyItMatters: 'Licensed tracks can cost extra and limit where the video may run.',
    defaultQuestion: 'Where will the video be published, and do you already have music rights?',
  },
  {
    projectType: 'branding',
    title: 'Usage rights',
    category: 'Definition of done',
    priority: 'high',
    keywords: ['usage rights', 'exclusive', 'licence', 'license'],
    whyItMatters: 'Exclusive rights cost more than shared use, so this changes the price.',
    defaultQuestion: 'How will the brand be used, and do you need exclusive rights?',
  },
  {
    projectType: 'branding',
    title: 'Print bleed specifications',
    category: 'Deliverables',
    priority: 'medium',
    keywords: ['bleed', 'print', 'CMYK', 'specification'],
    whyItMatters: 'Print-ready files need extra setup work and a printer specification.',
    defaultQuestion: 'Which printer will you use, and what bleed and colour settings do they require?',
  },
]
