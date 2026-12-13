/**
 * Text width for the PDF layout.
 *
 * The document uses the Base-14 Helvetica fonts. In the browser, the canvas
 * measures the same metric-compatible family (Helvetica/Arial), so line breaks
 * in the PDF match the widths the PDF viewer draws. Tests and other hosts
 * without a canvas fall back to a small per-character ratio table.
 */

const cache = new Map<string, number>()
let context: CanvasRenderingContext2D | null | undefined

function canvasContext(): CanvasRenderingContext2D | null {
  if (context !== undefined) return context
  context = null
  try {
    const canvas = document.createElement('canvas') as HTMLCanvasElement
    if (typeof canvas.getContext === 'function') context = canvas.getContext('2d')
  } catch {
    context = null
  }
  return context
}

const RATIO: Record<string, number> = {
  ' ': 0.28,
  i: 0.22,
  l: 0.22,
  j: 0.22,
  I: 0.28,
  f: 0.28,
  t: 0.28,
  r: 0.33,
  '.': 0.28,
  ',': 0.28,
  ':': 0.28,
  ';': 0.28,
  '!': 0.28,
  '|': 0.26,
  "'": 0.19,
  '"': 0.36,
  '(': 0.33,
  ')': 0.33,
  '-': 0.33,
  m: 0.83,
  w: 0.72,
  M: 0.83,
  W: 0.94,
}

function fallbackWidth(text: string, size: number, bold: boolean): number {
  let units = 0
  for (const character of text) {
    const ratio = RATIO[character] ?? (/[A-Z0-9]/.test(character) ? 0.63 : 0.5)
    units += ratio
  }
  return units * size * (bold ? 1.04 : 1)
}

export function measureText(text: string, size: number, bold = false): number {
  if (!text) return 0
  const key = `${bold ? 'b' : 'r'}|${size}|${text}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached

  let width = 0
  const ctx = canvasContext()
  if (ctx) {
    try {
      ctx.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`
      width = (ctx.measureText(text).width * size) / 100
    } catch {
      width = fallbackWidth(text, size, bold)
    }
  } else {
    width = fallbackWidth(text, size, bold)
  }
  cache.set(key, width)
  return width
}

/** Break a paragraph into lines that fit `maxWidth`. */
export function wrapText(text: string, maxWidth: number, size: number, bold = false): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let line = ''

  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (measureText(next, size, bold) <= maxWidth || !line) {
      line = next
      continue
    }
    lines.push(line)
    line = word
  }
  if (line) lines.push(line)
  return lines
}

/** Cut a single line to a width, with an ellipsis when it does not fit. */
export function truncate(text: string, maxWidth: number, size: number, bold = false): string {
  if (measureText(text, size, bold) <= maxWidth) return text
  let cut = text
  while (cut.length > 1 && measureText(`${cut}...`, size, bold) > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}...`
}
