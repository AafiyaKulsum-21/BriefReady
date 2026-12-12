import { recount } from './draft'
import { parseDueDate } from './editBuild'
import { EDIT_LIMITS, type ClientNote, type EditLinkRecord, type EditReturnPayload } from './editTypes'
import type { Brief, ClientQuestion, Draft, ExtractedItem } from './types'

/**
 * The three-way diff-and-merge for client edits.
 *
 * Nothing is applied until the freelancer accepts a row. Matching uses the
 * shared stable ID only, never position or text similarity. The function never
 * mutates its inputs, and a conflict is never resolved silently: the freelancer
 * chooses, or the change stays out.
 */

export type MergeSituation = 'clean' | 'already' | 'conflict' | 'unchanged' | 'orphan' | 'add'

export type MergeTarget =
  | { kind: 'decision'; questionId: string }
  | { kind: 'gap'; sectionId: string; bulletId: string }
  | { kind: 'section'; sectionId: string }
  | { kind: 'date'; itemId: string }
  | { kind: 'note'; sectionId: string }

export type MergeRow = {
  /** `kind:id`, used as the review row key and the choice key. */
  key: string
  id: string
  kind: EditReturnPayload['ch'][number]['kind']
  /** Short line the freelancer reads, e.g. the section or question name. */
  label: string
  /** Group heading, e.g. "Open decisions" or "Checklist dates". */
  group: string
  /** The value the client was shown. */
  base: string
  /** The value the draft holds now. */
  master: string
  /** The value the client typed. */
  from: string
  to: string
  situation: MergeSituation
  /** One line: what accepting this does. */
  effect: string
  target: MergeTarget | null
}

export type MergePlan = {
  rows: MergeRow[]
  baseMatched: boolean
  counts: Record<MergeSituation, number>
}

export type MergeChoice = { action: 'accept' | 'decline'; text?: string }

function situationOf(base: string, master: string, to: string): MergeSituation {
  if (to.trim() === base.trim()) return 'unchanged'
  if (master.trim() === to.trim()) return 'already'
  if (master.trim() === base.trim()) return 'clean'
  return 'conflict'
}

function findBase(links: readonly EditLinkRecord[] | undefined, b: string): EditLinkRecord | null {
  if (!links) return null
  for (let index = links.length - 1; index >= 0; index--) {
    if (links[index].b === b) return links[index]
  }
  return null
}

function splitGapId(id: string): { sectionId: string; bulletId: string } | null {
  const mark = id.indexOf(':')
  if (mark <= 0 || mark === id.length - 1) return null
  return { sectionId: id.slice(0, mark), bulletId: id.slice(mark + 1) }
}

export function planMerge(draft: Draft, reply: EditReturnPayload, links?: readonly EditLinkRecord[]): MergePlan {
  const base = findBase(links, reply.b)
  const rows: MergeRow[] = []
  const counts: Record<MergeSituation, number> = { clean: 0, already: 0, conflict: 0, unchanged: 0, orphan: 0, add: 0 }

  for (const change of reply.ch) {
    const key = `${change.kind}:${change.id}`
    let row: MergeRow

    if (change.kind === 'decision') {
      const question = draft.questions.find((entry) => entry.id === change.id)
      if (!question) {
        row = orphanRow(key, change.id, change.kind, 'Open decisions', change, 'The question is no longer in your brief.')
      } else {
        const baseValue = base?.snapshot.decisions.find((entry) => entry.id === change.id)?.value ?? question.answer
        const situation = situationOf(baseValue, question.answer, change.to)
        row = {
          key,
          id: change.id,
          kind: change.kind,
          label: question.question,
          group: 'Open decisions',
          base: baseValue,
          master: question.answer,
          from: change.from,
          to: change.to,
          situation,
          effect: `This marks “${question.question}” as answered, written as the client wrote it.`,
          target: { kind: 'decision', questionId: question.id },
        }
      }
    } else if (change.kind === 'gap') {
      const ids = splitGapId(change.id)
      const section = ids ? draft.brief.sections.find((entry) => entry.id === ids.sectionId) : null
      const bullet = section && ids ? section.bullets.find((entry) => entry.id === ids.bulletId) : null
      if (!section || !bullet) {
        row = orphanRow(key, change.id, change.kind, 'Open points', change, 'The open point is no longer in your brief.')
      } else {
        const baseValue = base?.snapshot.gaps.find((entry) => entry.id === change.id)?.value ?? ''
        const situation = situationOf(baseValue, bullet.status === 'confirmed' ? bullet.text : '', change.to)
        row = {
          key,
          id: change.id,
          kind: change.kind,
          label: bullet.text,
          group: 'Open points',
          base: baseValue,
          master: bullet.status === 'confirmed' ? bullet.text : '',
          from: change.from,
          to: change.to,
          situation,
          effect: `This fills an open point in “${section.title}” and clears its marker.`,
          target: { kind: 'gap', sectionId: section.id, bulletId: bullet.id },
        }
      }
    } else if (change.kind === 'section') {
      const section = draft.brief.sections.find((entry) => entry.id === change.id)
      if (!section) {
        row = orphanRow(key, change.id, change.kind, 'Sections', change, 'The section is no longer in your brief.')
      } else {
        const baseValue = base?.snapshot.sections.find((entry) => entry.id === change.id)?.body ?? section.body
        const situation = situationOf(baseValue, section.body, change.to)
        row = {
          key,
          id: change.id,
          kind: change.kind,
          label: section.title,
          group: 'Sections',
          base: baseValue,
          master: section.body,
          from: change.from,
          to: change.to,
          situation,
          effect: `This replaces the wording of “${section.title}”.`,
          target: { kind: 'section', sectionId: section.id },
        }
      }
    } else if (change.kind === 'date') {
      const item = draft.checklist.find((entry) => entry.id === change.id)
      const valid = parseDueDate(change.to)
      if (!item || !valid) {
        row = orphanRow(key, change.id, change.kind, 'Checklist dates', change, item ? 'The date is not a real calendar date.' : 'The checklist row is no longer in your brief.')
      } else {
        const baseValue = base?.snapshot.dates.find((entry) => entry.id === change.id)?.date ?? ''
        // A row with no readable date was shown to the client as unknown, so an
        // unknown master is the same value, not a conflict.
        const master = parseDueDate(item.due) ?? ''
        const situation = situationOf(baseValue, master, valid)
        row = {
          key,
          id: change.id,
          kind: change.kind,
          label: item.title,
          group: 'Checklist dates',
          base: baseValue,
          master,
          from: change.from,
          to: valid,
          situation,
          effect: `This sets the due date of “${item.title}”.`,
          target: { kind: 'date', itemId: item.id },
        }
      }
    } else {
      const section = draft.brief.sections.find((entry) => entry.id === change.id)
      if (!section) {
        row = orphanRow(key, change.id, change.kind, 'Notes', change, 'The section is no longer in your brief.')
      } else {
        // One client note per section: importing the same return twice must not
        // stack copies, and a later return replaces the earlier wording.
        const existing = (draft.clientNotes ?? []).find((note) => note.sectionId === section.id && note.from === 'client')
        const same = existing !== undefined && existing.text.trim() === change.to.trim()
        row = {
          key,
          id: change.id,
          kind: change.kind,
          label: section.title,
          group: 'Notes',
          base: existing?.text ?? '',
          master: same ? change.to : '',
          from: change.from,
          to: change.to,
          situation: !change.to.trim() ? 'unchanged' : same ? 'already' : 'add',
          effect: existing
            ? `This replaces the client note beside “${section.title}”. It never changes the text.`
            : `This adds a client note beside “${section.title}”. It never changes the text.`,
          target: { kind: 'note', sectionId: section.id },
        }
      }
    }

    if (change.to.length > EDIT_LIMITS.changeValue) row.to = change.to.slice(0, EDIT_LIMITS.changeValue)
    counts[row.situation]++
    rows.push(row)
  }

  return { rows, baseMatched: base !== null, counts }
}

function orphanRow(
  key: string,
  id: string,
  kind: MergeRow['kind'],
  group: string,
  change: EditReturnPayload['ch'][number],
  effect: string,
): MergeRow {
  return {
    key,
    id,
    kind,
    label: change.from ? change.from.slice(0, 80) : id,
    group,
    base: change.from,
    master: '',
    from: change.from,
    to: change.to,
    situation: 'orphan',
    effect,
    target: null,
  }
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '').trim()
}

function startsWithText(text: string, prefix: string): boolean {
  const body = normalise(text)
  const head = normalise(prefix)
  return head.length > 2 && body.startsWith(head)
}

/** The open bullet that belongs to a decision is replaced by the client's words. */
function applyDecisionWording(brief: Brief, item: ExtractedItem, text: string): Brief {
  return {
    ...brief,
    sections: brief.sections.map((section) => {
      const bullets = section.bullets.map((bullet) => {
        if (bullet.status === 'confirmed') return bullet
        const plain = bullet.text.replace(/^To be confirmed:\s*/i, '')
        if (startsWithText(plain, item.title)) return { ...bullet, text: `${item.title}: ${text}`, status: 'confirmed' as const }
        return bullet
      })
      return { ...section, bullets }
    }),
  }
}

function decisionsWithAnswer(questions: ClientQuestion[], related: string, text: string): ClientQuestion[] {
  return questions.map((question) =>
    question.related === related ? { ...question, answered: true, answer: text } : question,
  )
}

function itemsWithAnswer(items: ExtractedItem[], question: ClientQuestion | undefined, text: string, at: string): ExtractedItem[] {
  if (!question) return items
  return items.map((item) => {
    if (item.title !== question.related) return item
    return {
      ...item,
      status: 'confirmed' as const,
      clientAnswer: text,
      clientDecision: text,
      answerSource: 'client-edit' as const,
      clientAnsweredAt: at,
      clientUnsure: false,
      // A settled fact whose wording the client replaced is client-stated now:
      // the original quote stays as history and no longer supports the text.
      ...(item.status === 'confirmed' && item.quote ? { quoteSuperseded: true } : {}),
    }
  })
}

/**
 * Applies the chosen rows. `choices` holds one entry per row key; a row with no
 * entry is treated as declined, so nothing is accepted by accident. Conflicts
 * use the resolved text from the freelancer's small editor when given.
 */
export function applyMerge(
  draft: Draft,
  reply: EditReturnPayload,
  plan: MergePlan,
  choices: Record<string, MergeChoice>,
  now: Date = new Date(),
): { draft: Draft; applied: number; declined: number } {
  const at = reply.c > 0 ? new Date(reply.c * 1000).toISOString() : now.toISOString()

  let brief = draft.brief
  let checklist = draft.checklist
  let questions = draft.questions
  let items = draft.analysis.items
  const notes: ClientNote[] = [...(draft.clientNotes ?? [])]
  let applied = 0
  let declined = 0

  for (const row of plan.rows) {
    const target = row.target
    const choice = choices[row.key]
    if (!target || !choice || choice.action !== 'accept') {
      declined++
      continue
    }
    const text = (choice.text ?? row.to).trim()
    if (!text) {
      declined++
      continue
    }

    if (target.kind === 'decision') {
      const question = questions.find((entry) => entry.id === target.questionId)
      if (!question) {
        declined++
        continue
      }
      questions = decisionsWithAnswer(questions, question.related, text)
      const item = items.find((entry) => entry.title === question.related)
      if (item) brief = applyDecisionWording(brief, item, text)
      items = itemsWithAnswer(items, question, text, at)
    } else if (target.kind === 'gap') {
      brief = {
        ...brief,
        sections: brief.sections.map((section) =>
          section.id === target.sectionId
            ? {
                ...section,
                bullets: section.bullets.map((bullet) =>
                  bullet.id === target.bulletId ? { ...bullet, text, status: 'confirmed' as const } : bullet,
                ),
              }
            : section,
        ),
      }
    } else if (target.kind === 'section') {
      brief = {
        ...brief,
        sections: brief.sections.map((section) =>
          section.id === target.sectionId ? { ...section, body: text } : section,
        ),
      }
    } else if (target.kind === 'date') {
      const valid = parseDueDate(text) ?? text
      checklist = checklist.map((item) => (item.id === target.itemId ? { ...item, due: valid } : item))
    } else {
      const withoutOld = notes.filter((note) => !(note.sectionId === target.sectionId && note.from === 'client'))
      notes.length = 0
      notes.push(...withoutOld, { sectionId: target.sectionId, text, from: 'client', at })
    }
    applied++
  }

  const merged = recount({
    ...draft,
    brief,
    checklist,
    questions,
    analysis: { ...draft.analysis, items },
    ...(notes.length > 0 ? { clientNotes: notes } : {}),
  })
  return { draft: merged, applied, declined }
}

/** The readiness the draft would have with the currently accepted rows. */
export function previewReadiness(draft: Draft, reply: EditReturnPayload, plan: MergePlan, choices: Record<string, MergeChoice>): { from: number; to: number } {
  const result = applyMerge(draft, reply, plan, choices)
  return { from: draft.analysis.readiness, to: result.draft.analysis.readiness }
}
