import { measureText, truncate } from './metrics'

/**
 * A small PDF writer for the brief export.
 *
 * It draws on A4 pages with Helvetica, and it stores the page content without
 * compression so the text stays readable in the file. All measurements use a
 * top-left origin; the writer converts them to PDF's bottom-left space.
 */

export const PAGE_WIDTH = 595.28
export const PAGE_HEIGHT = 841.89
export const MARGIN = 48
export const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
export const TOP_PAGE_1 = MARGIN
export const TOP_OTHER = MARGIN + 26
export const BOTTOM = MARGIN + 26

export type Color = readonly [number, number, number]

export function hex(value: string): Color {
  const clean = value.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ]
}

export const COLORS = {
  ink: hex('#1F2937'),
  slate: hex('#6B7280'),
  faint: hex('#E5E7EB'),
  hairline: hex('#EEF0F2'),
  panel: hex('#F8FAFC'),
  white: hex('#FFFFFF'),
  accent: hex('#2E4438'),
  greenBg: hex('#DCFCE7'),
  greenInk: hex('#166534'),
  amberBg: hex('#FEF3C7'),
  amberInk: hex('#92400E'),
  redBg: hex('#FEE2E2'),
  redInk: hex('#991B1B'),
  roseSoft: hex('#FDF2F4'),
}

const FONT_REGULAR = 'F1'
const FONT_BOLD = 'F2'
const FONT_ITALIC = 'F3'

type TextOptions = {
  size?: number
  bold?: boolean
  italic?: boolean
  color?: Color
}

const fixed = (value: number) => value.toFixed(2)

export class PdfDoc {
  readonly pages: string[] = ['']
  /** Distance from the top of the page to the next free baseline area. */
  y = TOP_PAGE_1

  get pageIndex(): number {
    return this.pages.length - 1
  }

  get pageCount(): number {
    return this.pages.length
  }

  private push(op: string) {
    this.pages[this.pageIndex] = `${this.pages[this.pageIndex]}${op}\n`
  }

  private color(value: Color, stroke = false) {
    this.push(`${fixed(value[0])} ${fixed(value[1])} ${fixed(value[2])} ${stroke ? 'RG' : 'rg'}`)
  }

  newPage() {
    this.pages.push('')
    this.y = TOP_OTHER
  }

  remaining(): number {
    return PAGE_HEIGHT - BOTTOM - this.y
  }

  /** Move to a new page when the block does not fit. */
  ensure(height: number) {
    if (this.y + height > PAGE_HEIGHT - BOTTOM) this.newPage()
  }

  space(amount: number) {
    this.y += amount
  }

  text(value: string, x: number, baseline: number, options: TextOptions = {}) {
    const size = options.size ?? 10
    const font = options.bold ? FONT_BOLD : options.italic ? FONT_ITALIC : FONT_REGULAR
    this.color(options.color ?? COLORS.ink)
    this.push(`BT /${font} ${fixed(size)} Tf 1 0 0 1 ${fixed(x)} ${fixed(PAGE_HEIGHT - baseline)} Tm (${escapePdf(value)}) Tj ET`)
  }

  fillRect(x: number, top: number, width: number, height: number, color: Color, radius = 0) {
    this.color(color)
    const y = PAGE_HEIGHT - top - height
    if (radius <= 0) {
      this.push(`${fixed(x)} ${fixed(y)} ${fixed(width)} ${fixed(height)} re f`)
      return
    }
    const r = Math.min(radius, width / 2, height / 2)
    const k = 0.5523 * r
    const x2 = x + width
    const y2 = y + height
    this.push(
      [
        `${fixed(x + r)} ${fixed(y)} m`,
        `${fixed(x2 - r)} ${fixed(y)} l`,
        `${fixed(x2 - r + k)} ${fixed(y)} ${fixed(x2)} ${fixed(y + r - k)} ${fixed(x2)} ${fixed(y + r)} c`,
        `${fixed(x2)} ${fixed(y2 - r)} l`,
        `${fixed(x2)} ${fixed(y2 - r + k)} ${fixed(x2 - r + k)} ${fixed(y2)} ${fixed(x2 - r)} ${fixed(y2)} c`,
        `${fixed(x + r)} ${fixed(y2)} l`,
        `${fixed(x + r - k)} ${fixed(y2)} ${fixed(x)} ${fixed(y2 - r + k)} ${fixed(x)} ${fixed(y2 - r)} c`,
        `${fixed(x)} ${fixed(y + r)} l`,
        `${fixed(x)} ${fixed(y + r - k)} ${fixed(x + r - k)} ${fixed(y)} ${fixed(x + r)} ${fixed(y)} c`,
        'f',
      ].join(' '),
    )
  }

  strokeRect(x: number, top: number, width: number, height: number, color: Color, radius = 0, lineWidth = 1) {
    this.color(color, true)
    this.push(`${fixed(lineWidth)} w`)
    const y = PAGE_HEIGHT - top - height
    if (radius <= 0) {
      this.push(`${fixed(x)} ${fixed(y)} ${fixed(width)} ${fixed(height)} re S`)
      return
    }
    const r = Math.min(radius, width / 2, height / 2)
    const k = 0.5523 * r
    const x2 = x + width
    const y2 = y + height
    this.push(
      [
        `${fixed(x + r)} ${fixed(y)} m`,
        `${fixed(x2 - r)} ${fixed(y)} l`,
        `${fixed(x2 - r + k)} ${fixed(y)} ${fixed(x2)} ${fixed(y + r - k)} ${fixed(x2)} ${fixed(y + r)} c`,
        `${fixed(x2)} ${fixed(y2 - r)} l`,
        `${fixed(x2)} ${fixed(y2 - r + k)} ${fixed(x2 - r + k)} ${fixed(y2)} ${fixed(x2 - r)} ${fixed(y2)} c`,
        `${fixed(x + r)} ${fixed(y2)} l`,
        `${fixed(x + r - k)} ${fixed(y2)} ${fixed(x)} ${fixed(y2 - r + k)} ${fixed(x)} ${fixed(y2 - r)} c`,
        `${fixed(x)} ${fixed(y + r)} l`,
        `${fixed(x)} ${fixed(y + r - k)} ${fixed(x + r - k)} ${fixed(y)} ${fixed(x + r)} ${fixed(y)} c`,
        'S',
      ].join(' '),
    )
  }

  /** A filled block with a coloured bar on its left edge. */
  accentBar(x: number, top: number, height: number, color: Color = COLORS.accent, width = 2.5) {
    this.fillRect(x, top, width, height, color, width / 2)
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Color = COLORS.faint, lineWidth = 0.8) {
    this.color(color, true)
    this.push(
      `${fixed(lineWidth)} w ${fixed(x1)} ${fixed(PAGE_HEIGHT - y1)} m ${fixed(x2)} ${fixed(PAGE_HEIGHT - y2)} l S`,
    )
  }

  /** Add the running header and footer to every page after the first. */
  finish(runningTitle: string, generated: string) {
    const total = this.pageCount
    const title = truncate(toAscii(runningTitle), CONTENT_WIDTH * 0.55, 8)
    const right = 'Client Project Brief'
    const pageLabel = (index: number) => `Page ${index + 1} of ${total}`
    const headerBaseline = MARGIN - 46 + 50
    const footerBaseline = PAGE_HEIGHT - 50

    for (let index = 1; index < total; index++) {
      const label = truncate(pageLabel(index), CONTENT_WIDTH / 2, 8)
      const header = [
        `BT /${FONT_REGULAR} 8 Tf 1 0 0 1 ${fixed(MARGIN)} ${fixed(PAGE_HEIGHT - headerBaseline)} Tm (${escapePdf(title)}) Tj ET`,
        `BT /${FONT_REGULAR} 8 Tf 1 0 0 1 ${fixed(PAGE_WIDTH - MARGIN - measureText(right, 8))} ${fixed(PAGE_HEIGHT - headerBaseline)} Tm (${escapePdf(right)}) Tj ET`,
        `BT /${FONT_REGULAR} 8 Tf 1 0 0 1 ${fixed(MARGIN)} ${fixed(PAGE_HEIGHT - footerBaseline)} Tm (${escapePdf(generated)}) Tj ET`,
        `BT /${FONT_REGULAR} 8 Tf 1 0 0 1 ${fixed(PAGE_WIDTH - MARGIN - measureText(label, 8))} ${fixed(PAGE_HEIGHT - footerBaseline)} Tm (${escapePdf(label)}) Tj ET`,
        '0.79 0.80 0.83 RG 0.7 w',
        `${fixed(MARGIN)} ${fixed(PAGE_HEIGHT - 62)} m ${fixed(PAGE_WIDTH - MARGIN)} ${fixed(PAGE_HEIGHT - 62)} l S`,
        `${fixed(MARGIN)} 62 m ${fixed(PAGE_WIDTH - MARGIN)} 62 l S`,
      ].join('\n')
      this.pages[index] = `${header}\n${this.pages[index]}`
    }
  }

  build(): string {
    const objects: string[] = []
    const add = (body: string) => {
      objects.push(body)
      return objects.length
    }

    const catalogId = add('')
    const pagesId = add('')
    const fontRegular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const fontItalic = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>')

    const pageIds: number[] = []
    const contentIds: number[] = []
    const streams: string[] = []
    for (const page of this.pages) {
      streams.push(page)
      pageIds.push(add(''))
      contentIds.push(add(''))
    }

    for (let index = 0; index < streams.length; index++) {
      const stream = streams[index]
      const content = `${stream}\n`
      objects[contentIds[index] - 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
      objects[pageIds[index] - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontItalic} 0 R >> >> /Contents ${contentIds[index]} 0 R >>`
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

    let pdf = '%PDF-1.4\n'
    const offsets: number[] = [0]
    for (let id = 1; id <= objects.length; id++) {
      offsets[id] = pdf.length
      pdf += `${id} 0 obj\n${objects[id - 1]}\nendobj\n`
    }
    const xrefOffset = pdf.length
    pdf += `xref\n0 ${objects.length + 1}\n`
    pdf += '0000000000 65535 f \n'
    for (let id = 1; id <= objects.length; id++) {
      pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\n`
    pdf += `startxref\n${xrefOffset}\n%%EOF\n`
    return pdf
  }
}

/** Base-14 Helvetica uses single-byte WinAnsi, so fold typographic characters. */
export function toAscii(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u00b7]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\u00a3/g, 'GBP ')
    .replace(/\u20ac/g, 'EUR ')
    .replace(/[^\x20-\x7e]/g, '')
}

export function escapePdf(value: string): string {
  return toAscii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r?\n/g, ' ')
}
