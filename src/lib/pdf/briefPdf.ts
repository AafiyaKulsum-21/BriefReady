/**
 * The brief PDF: a print-first layout built from the same Markdown text the
 * Markdown download uses. No data is added or removed.
 */
import {
  COLORS,
  CONTENT_WIDTH,
  MARGIN,
  PAGE_HEIGHT,
  PdfDoc,
  TOP_PAGE_1,
  toAscii,
  type Color,
} from './document'
import { measureText, wrapText } from './metrics'

type Status = 'confirmed' | 'unclear' | 'missing'

type Bullet = { text: string; status: Status }
type Section = { title: string; body: string; bullets: Bullet[] }
type ReqItem = { title: string; detail: string; evidence: string; stated: boolean }
type ReqGroup = { label: string; count: number; items: ReqItem[] }
type Question = { text: string; priority: string; area: string; answered: boolean; answer: string }

type Brief = {
  title: string
  subtitle: string
  readiness: { label: string; percent: number; confirmed: number; unclear: number; missing: number } | null
  sections: Section[]
  groups: ReqGroup[]
  questions: Question[]
  original: string
}

const STATUS_STYLE: Record<Status, { label: string; bg: Color; ink: Color }> = {
  confirmed: { label: 'Confirmed', bg: COLORS.greenBg, ink: COLORS.greenInk },
  unclear: { label: 'Unclear', bg: COLORS.redBg, ink: COLORS.redInk },
  missing: { label: 'To be confirmed', bg: COLORS.amberBg, ink: COLORS.amberInk },
}

const BODY_SIZE = 10
const BODY_LEADING = 14.5
const SMALL_SIZE = 9.5

function statusFromTag(tag: string): Status {
  const value = tag.toLowerCase()
  if (value === 'unclear') return 'unclear'
  if (value === 'confirmed') return 'confirmed'
  return 'missing'
}

function parseBrief(markdown: string): Brief {
  const brief: Brief = {
    title: 'Project brief',
    subtitle: '',
    readiness: null,
    sections: [],
    groups: [],
    questions: [],
    original: '',
  }

  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  let mode: 'intro' | 'section' | 'analysis' | 'questions' | 'original' = 'intro'
  let section: Section | null = null
  let group: ReqGroup | null = null
  let question: Question | null = null
  let lastSectionBody: string[] = []
  let original: string[] = []

  const commitSection = () => {
    if (!section) return
    section.body = lastSectionBody.join(' ').trim()
    brief.sections.push(section)
    section = null
    lastSectionBody = []
  }

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed === '---') continue

    if (trimmed.startsWith('# ')) {
      brief.title = trimmed.slice(2).trim()
      continue
    }

    if (!brief.subtitle && /^_.+_$/.test(trimmed)) {
      brief.subtitle = trimmed.replace(/^_|_$/g, '').trim()
      continue
    }

    const readiness = trimmed.match(
      /^Brief readiness:\s*(.+?)\s*\((\d+)% ready\)\.\s*(\d+) confirmed,\s*(\d+) unclear,\s*(\d+) missing\.$/,
    )
    if (readiness) {
      brief.readiness = {
        label: readiness[1].trim(),
        percent: Number(readiness[2]),
        confirmed: Number(readiness[3]),
        unclear: Number(readiness[4]),
        missing: Number(readiness[5]),
      }
      continue
    }

    if (trimmed.startsWith('## ')) {
      commitSection()
      const title = trimmed.slice(3).trim()
      if (title.toLowerCase() === 'requirement analysis') {
        mode = 'analysis'
      } else if (title.toLowerCase() === 'questions for the client') {
        mode = 'questions'
      } else if (title.toLowerCase().startsWith('original request')) {
        mode = 'original'
      } else {
        mode = 'section'
        section = { title, body: '', bullets: [] }
        lastSectionBody = []
      }
      continue
    }

    if (trimmed.startsWith('### ') && mode === 'analysis') {
      const match = trimmed.match(/^###\s+(.+?)\s*\((\d+)\)$/)
      group = {
        label: match ? match[1] : trimmed.slice(4),
        count: match ? Number(match[2]) : 0,
        items: [],
      }
      brief.groups.push(group)
      continue
    }

    if (mode === 'analysis') {
      if (trimmed.startsWith('- ') && group) {
        const body = trimmed.slice(2)
        const evidenceAt = body.lastIndexOf(' Evidence: ')
        const main = evidenceAt === -1 ? body : body.slice(0, evidenceAt)
        const evidenceRaw = evidenceAt === -1 ? '' : body.slice(evidenceAt + ' Evidence: '.length)
        const dash = main.indexOf(' — ')
        const title = dash === -1 ? main : main.slice(0, dash)
        const detail = dash === -1 ? '' : main.slice(dash + 3)
        const quoted = evidenceRaw.match(/^“([\s\S]*)”$/)
        group.items.push({
          title: title.trim(),
          detail: detail.trim(),
          evidence: quoted ? quoted[1].trim() : '',
          stated: Boolean(quoted) || !/not stated/i.test(evidenceRaw),
        })
      }
      continue
    }

    if (mode === 'questions') {
      const numbered = trimmed.match(/^(\d+)\.\s+(.+)$/)
      if (numbered) {
        question = { text: numbered[2], priority: '', area: '', answered: false, answer: '' }
        brief.questions.push(question)
        continue
      }
      if (question) {
        if (trimmed.startsWith('Priority:')) {
          const priority = trimmed.match(/Priority:\s*([^·]+)/)
          const area = trimmed.match(/Area:\s*([^·]+)/)
          question.priority = priority ? priority[1].trim() : ''
          question.area = area ? area[1].trim() : ''
          question.answered = /·\s*Answered\s*$/.test(trimmed)
        } else if (trimmed.startsWith('Client answer:')) {
          question.answer = trimmed.slice('Client answer:'.length).trim()
        }
      }
      continue
    }

    if (mode === 'original') {
      original.push(trimmed)
      continue
    }

    if (mode === 'section' && section) {
      if (trimmed.startsWith('- ')) {
        const body = trimmed.slice(2)
        const tag = body.match(/^(.*?)\s*\[([^\]]+)\]$/)
        if (tag) {
          section.bullets.push({ text: tag[1].trim(), status: statusFromTag(tag[2]) })
        } else {
          section.bullets.push({ text: body.trim(), status: 'missing' })
        }
      } else {
        lastSectionBody.push(trimmed)
      }
    }
  }

  commitSection()
  brief.original = original.join('\n').trim()
  return brief
}

/* ---------------------------------------------------------------- helpers */

function badgeWidth(label: string, size = 7.5) {
  return measureText(label, size, true) + 12
}

function drawBadge(
  doc: PdfDoc,
  x: number,
  centerY: number,
  label: string,
  ink: Color,
  bg: Color,
  options: { size?: number; outline?: boolean; right?: number } = {},
) {
  const size = options.size ?? 7.5
  const width = badgeWidth(label, size)
  const left = options.right !== undefined ? options.right - width : x
  const top = centerY - 6.5
  doc.fillRect(left, top, width, 13, bg, 6.5)
  if (options.outline) doc.strokeRect(left, top, width, 13, COLORS.faint, 6.5, 0.7)
  doc.text(label, left + 6, centerY + 2.5, { size, bold: true, color: ink })
  return width
}

function renderCover(doc: PdfDoc, brief: Brief) {
  doc.y = TOP_PAGE_1 + 6
  const titleLines = wrapText(brief.title, CONTENT_WIDTH, 22, true)
  for (const line of titleLines) {
    doc.text(line, MARGIN, doc.y + 22, { size: 22, bold: true, color: COLORS.ink })
    doc.space(27)
  }

  const subtitle =
    brief.subtitle || "Draft brief generated from the client's request. Items marked To be confirmed still need a client answer."
  const subtitleLines = wrapText(subtitle, CONTENT_WIDTH, 10.5)
  doc.space(4)
  for (const line of subtitleLines) {
    doc.text(line, MARGIN, doc.y + 10.5, { size: 10.5, color: COLORS.slate })
    doc.space(15)
  }

  doc.space(6)
  doc.line(MARGIN, doc.y, MARGIN + CONTENT_WIDTH, doc.y, COLORS.faint, 0.9)
  doc.space(18)

  if (!brief.readiness) return
  renderReadiness(doc, brief.readiness)
  doc.space(12)
}

function readinessFill(label: string): Color {
  const value = label.toLowerCase()
  if (value.startsWith('high')) return COLORS.greenInk
  if (value.startsWith('low')) return COLORS.redInk
  return COLORS.amberInk
}

function renderReadiness(doc: PdfDoc, readiness: NonNullable<Brief['readiness']>) {
  const height = 84
  doc.ensure(height + 8)
  const top = doc.y
  doc.fillRect(MARGIN, top, CONTENT_WIDTH, height, COLORS.panel, 8)
  doc.strokeRect(MARGIN, top, CONTENT_WIDTH, height, COLORS.faint, 8, 0.8)

  const left = MARGIN + 16
  doc.text('BRIEF READINESS', left, top + 20, { size: 7.5, bold: true, color: COLORS.slate })
  doc.text(`${readiness.percent}%`, left, top + 44, { size: 20, bold: true, color: COLORS.ink })
  doc.text('ready', left + measureText(`${readiness.percent}%`, 20, true) + 6, top + 44, {
    size: 9,
    color: COLORS.slate,
  })
  doc.text(readiness.label, left, top + 58, { size: 8.5, bold: true, color: readinessFill(readiness.label) })

  const barX = left
  const barY = top + 66
  const barWidth = 190
  const filled = Math.max(0, Math.min(100, readiness.percent))
  doc.fillRect(barX, barY, barWidth, 5, COLORS.faint, 2.5)
  if (filled > 0) doc.fillRect(barX, barY, (barWidth * filled) / 100, 5, readinessFill(readiness.label), 2.5)

  const stats: Array<[string, number]> = [
    ['Confirmed', readiness.confirmed],
    ['Unclear', readiness.unclear],
    ['Missing', readiness.missing],
  ]
  const startX = MARGIN + 236
  const column = (CONTENT_WIDTH - 236 - 16) / 3
  stats.forEach(([label, value], index) => {
    const x = startX + index * column
    doc.text(String(value), x, top + 40, { size: 17, bold: true, color: COLORS.ink })
    doc.text(label, x, top + 56, { size: 8, color: COLORS.slate })
  })

  doc.y = top + height
}

function renderSectionHeading(doc: PdfDoc, title: string) {
  doc.ensure(66)
  doc.space(20)
  const top = doc.y
  doc.accentBar(MARGIN, top, 14)
  doc.text(title, MARGIN + 10, top + 11.5, { size: 13, bold: true, color: COLORS.ink })
  doc.space(17)
  doc.line(MARGIN, doc.y, MARGIN + CONTENT_WIDTH, doc.y, COLORS.faint, 0.8)
  doc.space(8)
}

function renderParagraph(doc: PdfDoc, text: string, options: { size?: number; color?: Color; italic?: boolean } = {}) {
  const size = options.size ?? BODY_SIZE
  const lines = wrapText(text, CONTENT_WIDTH, size)
  for (const line of lines) {
    doc.ensure(14.5)
    doc.text(line, MARGIN, doc.y + size, { size, color: options.color ?? COLORS.ink, italic: options.italic })
    doc.space(14.5)
  }
  doc.space(4)
}

function renderBulletRows(doc: PdfDoc, bullets: Bullet[]) {
  const badgeSpace = 106
  for (const bullet of bullets) {
    const style = STATUS_STYLE[bullet.status]
    const textWidth = CONTENT_WIDTH - badgeSpace
    const lines = wrapText(bullet.text, textWidth, BODY_SIZE)
    const rowHeight = Math.max(22, lines.length * BODY_LEADING + 14)
    doc.ensure(rowHeight)
    const top = doc.y
    let baseline = top + 8
    for (const line of lines) {
      doc.text(line, MARGIN + 2, baseline + BODY_SIZE, { size: BODY_SIZE, color: COLORS.ink })
      baseline += BODY_LEADING
    }
    drawBadge(doc, 0, top + rowHeight / 2, style.label, style.ink, style.bg, {
      right: MARGIN + CONTENT_WIDTH - 2,
    })
    doc.y = top + rowHeight
    doc.line(MARGIN, doc.y, MARGIN + CONTENT_WIDTH, doc.y, COLORS.hairline, 0.7)
  }
  doc.space(6)
}

function renderRequirementGroup(doc: PdfDoc, group: ReqGroup) {
  doc.ensure(150)
  doc.space(14)
  doc.text(group.label, MARGIN, doc.y + 11, { size: 11, bold: true, color: COLORS.ink })
  const count = `(${group.count})`
  doc.text(count, MARGIN + measureText(group.label, 11, true) + 7, doc.y + 11, { size: 8.5, color: COLORS.slate })
  doc.space(18)

  for (const item of group.items) {
    const titleLines = wrapText(item.title, CONTENT_WIDTH, BODY_SIZE, true)
    const detailLines = item.detail ? wrapText(item.detail, CONTENT_WIDTH, BODY_SIZE) : []
    const evidenceText = item.stated
      ? `Evidence: “${item.evidence}”`
      : 'Evidence: not stated in the request.'
    const quoteLines = wrapText(evidenceText, CONTENT_WIDTH - 24, SMALL_SIZE - 0.5, false)
    const height = titleLines.length * 14 + detailLines.length * BODY_LEADING + quoteLines.length * 13.5 + 26
    doc.ensure(Math.min(height, PAGE_HEIGHT / 2))

    for (const line of titleLines) {
      doc.ensure(14)
      doc.text(line, MARGIN, doc.y + BODY_SIZE, { size: BODY_SIZE, bold: true, color: COLORS.ink })
      doc.space(14)
    }
    for (const line of detailLines) {
      doc.ensure(BODY_LEADING)
      doc.text(line, MARGIN, doc.y + BODY_SIZE, { size: BODY_SIZE, color: COLORS.ink })
      doc.space(BODY_LEADING)
    }

    doc.space(3)
    const quoteTop = doc.y
    const quoteHeight = quoteLines.length * 13.5 + 10
    doc.ensure(quoteHeight)
    doc.fillRect(MARGIN + 4, quoteTop, 2, quoteHeight, COLORS.faint, 1)
    let quoteBaseline = quoteTop + 7
    for (const line of quoteLines) {
      doc.text(line, MARGIN + 14, quoteBaseline + 9, { size: SMALL_SIZE - 0.5, color: COLORS.slate })
      quoteBaseline += 13.5
    }
    doc.y = quoteTop + quoteHeight
    doc.space(12)
  }
}

function renderQuestions(doc: PdfDoc, questions: Question[]) {
  questions.forEach((question, index) => {
    const padding = 12
    const innerWidth = CONTENT_WIDTH - padding * 2 - 24
    const questionLines = wrapText(question.text, innerWidth, 10.5, true)
    const answerLines = question.answer ? wrapText(question.answer, innerWidth, SMALL_SIZE) : []
    // Height follows the real content, so a one-line question keeps a tight card.
    const questionEnd = padding + 9 + questionLines.length * 15
    const answerEnd = answerLines.length ? questionEnd + 16 + answerLines.length * 13 : questionEnd
    const height = answerEnd + (question.priority || question.area ? 20 : 0) + 8

    doc.ensure(height)
    const top = doc.y
    doc.fillRect(MARGIN, top, CONTENT_WIDTH, height, COLORS.white, 6)
    doc.strokeRect(MARGIN, top, CONTENT_WIDTH, height, COLORS.faint, 6, 0.8)

    doc.text(String(index + 1).padStart(2, '0'), MARGIN + padding, top + padding + 9, {
      size: 8.5,
      bold: true,
      color: COLORS.slate,
    })
    let baseline = top + padding + 9
    for (const line of questionLines) {
      doc.text(line, MARGIN + padding + 24, baseline, { size: 10.5, bold: true, color: COLORS.ink })
      baseline += 15
    }

    let cursor = baseline + 2
    if (answerLines.length) {
      doc.text('CLIENT ANSWER', MARGIN + padding + 24, cursor + 7, { size: 7, bold: true, color: COLORS.slate })
      cursor += 12
      for (const line of answerLines) {
        doc.text(line, MARGIN + padding + 24, cursor + 9, { size: SMALL_SIZE, color: COLORS.ink })
        cursor += 13
      }
      cursor += 4
    }

    if (question.priority || question.area) {
      const badgeY = cursor + 7
      let x = MARGIN + padding + 24
      if (question.priority) {
        const label = question.priority.toUpperCase()
        const width = badgeWidth(label, 7)
        doc.fillRect(x, badgeY - 6, width, 12, COLORS.white, 6)
        doc.strokeRect(x, badgeY - 6, width, 12, COLORS.faint, 6, 0.7)
        doc.text(label, x + 6, badgeY + 2, { size: 7, bold: true, color: COLORS.slate })
        x += width + 6
      }
      if (question.area) {
        const label = question.area
        const width = badgeWidth(label, 7.5)
        doc.fillRect(x, badgeY - 6.5, width, 13, COLORS.panel, 6.5)
        doc.text(label, x + 6, badgeY + 2.5, { size: 7.5, bold: true, color: COLORS.slate })
      }
    }

    if (question.answered) {
      drawBadge(doc, 0, top + padding + 10, 'Answered', COLORS.greenInk, COLORS.greenBg, {
        right: MARGIN + CONTENT_WIDTH - padding,
      })
    }

    doc.y = top + height
    doc.space(10)
  })
}

function renderOriginal(doc: PdfDoc, original: string) {
  renderSectionHeading(doc, 'Original request (verbatim)')
  const padding = 12
  const innerWidth = CONTENT_WIDTH - padding * 2 - 6
  const paragraphs = original.split('\n')
  const lines: string[] = []
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    lines.push(...wrapText(paragraph, innerWidth, 9.5))
  }

  let index = 0
  while (index < lines.length) {
    const available = doc.remaining() - 24
    if (available < 60) {
      doc.newPage()
      continue
    }
    const capacity = Math.max(1, Math.floor(available / 13.5))
    const chunk = lines.slice(index, index + capacity)
    const height = chunk.length * 13.5 + padding * 2
    const top = doc.y
    doc.fillRect(MARGIN, top, CONTENT_WIDTH, height, COLORS.panel, 6)
    doc.fillRect(MARGIN, top, 3, height, COLORS.accent, 1.5)
    let baseline = top + padding
    for (const line of chunk) {
      if (line) doc.text(line, MARGIN + padding + 2, baseline + 9.5, { size: 9.5, color: COLORS.ink })
      baseline += 13.5
    }
    doc.y = top + height
    index += chunk.length
    if (index < lines.length) doc.newPage()
  }
}

/* ------------------------------------------------------------------ build */

export function buildBriefPdf(markdown: string): string {
  const brief = parseBrief(markdown)
  const doc = new PdfDoc()

  renderCover(doc, brief)

  for (const section of brief.sections) {
    if (!section.body && section.bullets.length === 0) continue
    renderSectionHeading(doc, section.title)
    if (section.body) renderParagraph(doc, section.body)
    if (section.bullets.length) renderBulletRows(doc, section.bullets)
  }

  if (brief.groups.length > 0) {
    // Keep the heading, its intro and the first group on one page.
    doc.ensure(170)
    renderSectionHeading(doc, 'Requirement analysis')
    renderParagraph(
      doc,
      "Each Confirmed or Unclear point quotes the client's own words. Missing points have no sentence because the request never addresses them.",
      { size: 9.5, color: COLORS.slate },
    )
    for (const group of brief.groups) renderRequirementGroup(doc, group)
  }

  if (brief.questions.length > 0) {
    renderSectionHeading(doc, 'Questions for the client')
    renderQuestions(doc, brief.questions)
  }

  if (brief.original) {
    renderOriginal(doc, brief.original)
  }

  const generated = `Generated ${toAscii(
    new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()),
  )}`
  doc.finish(brief.title, generated)
  return doc.build()
}

export type { Brief }
