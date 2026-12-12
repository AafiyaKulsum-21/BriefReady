/**
 * A small, hand-written word comparison used to highlight what a client
 * changed. It is a longest-common-subsequence pass over words, so a short
 * value stays instant and identical on every run. No package, no library.
 */

export type DiffPart = { text: string; changed: boolean }

const LIMIT = 400

function words(value: string): string[] {
  // Keep the spacing in the words so the joined result reads exactly as before.
  return value.match(/\S+\s*|\s+/g) ?? []
}

/** Splits `before` and `after` into unchanged and changed runs. */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = words(before)
  const b = words(after)

  if (a.length === 0 && b.length === 0) return []
  if (a.length === 0) return [{ text: after, changed: true }]
  if (b.length === 0) return [{ text: before, changed: true }]
  // Very long values are shown whole: a word map of thousands of cells would
  // cost more than it explains.
  if (a.length > LIMIT || b.length > LIMIT) {
    return before === after ? [{ text: before, changed: false }] : [{ text: after, changed: true }]
  }

  const rows = a.length + 1
  const cols = b.length + 1
  const table = new Uint16Array(rows * cols)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        a[i] === b[j]
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1])
    }
  }

  const parts: DiffPart[] = []
  const push = (text: string, changed: boolean) => {
    if (!text) return
    const last = parts[parts.length - 1]
    if (last && last.changed === changed) last.text += text
    else parts.push({ text, changed })
  }

  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(b[j], false)
      i++
      j++
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      // A word that only exists in the old value is left out: the review shows
      // the client's new wording, with its changed runs highlighted.
      i++
    } else {
      push(b[j], true)
      j++
    }
  }
  while (j < b.length) push(b[j++], true)

  return parts
}

/** True when two values differ only in leading or trailing space. */
export function sameValue(a: string, b: string): boolean {
  return a.trim() === b.trim()
}
