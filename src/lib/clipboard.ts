export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the manual path */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '0'
    area.style.left = '0'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function downloadText(filename: string, text: string, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadPdf(filename: string, text: string) {
  const pageWidth = 612
  const pageHeight = 792
  const margin = 72
  const contentWidth = pageWidth - margin * 2

  type PageLine = { text: string; fontSize: number; bold: boolean; x: number; y: number }
  const pages: PageLine[][] = []
  let current: PageLine[] = []
  let y = pageHeight - margin

  const wrapText = (value: string, maxChars: number) => {
    if (!value) return ['']
    const words = value.split(/\s+/)
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (next.length <= maxChars) {
        line = next
      } else {
        if (line) lines.push(line)
        line = word
      }
    }
    if (line) lines.push(line)
    return lines.length ? lines : ['']
  }

  const ensureSpace = (fontSize: number) => {
    if (y < margin + fontSize * 1.35) {
      pages.push(current)
      current = []
      y = pageHeight - margin
    }
  }

  const pushLine = (value: string, fontSize: number, bold: boolean, x: number) => {
    ensureSpace(fontSize)
    current.push({ text: value, fontSize, bold, x, y })
    y -= Math.round(fontSize * 1.35)
  }

  const addLine = (value: string, fontSize: number, bold: boolean, indent: number, spaceAfter: number) => {
    const maxChars = Math.max(20, Math.floor((contentWidth - indent) / (fontSize * 0.5)))
    for (const wrapped of wrapText(value, maxChars)) {
      pushLine(wrapped, fontSize, bold, margin + indent)
    }
    y -= spaceAfter
  }

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\s+$/, '')
    if (line.trim() === '') {
      y -= 6
      if (y < margin) {
        pages.push(current)
        current = []
        y = pageHeight - margin
      }
      continue
    }

    if (line.startsWith('# ')) {
      addLine(line.slice(2), 18, true, 0, 8)
    } else if (line.startsWith('## ')) {
      addLine(line.slice(3), 14, true, 0, 6)
    } else if (line.startsWith('### ')) {
      addLine(line.slice(4), 12, true, 0, 4)
    } else if (/^[-*]\s/.test(line)) {
      addLine(`• ${line.replace(/^[-*]\s+/, '')}`, 11, false, 14, 2)
    } else if (/^\d+\.\s/.test(line)) {
      addLine(line, 11, false, 14, 2)
    } else if (line.startsWith('|')) {
      if (/^\|[-\s|]+\|$/.test(line)) continue
      const cells = line.split('|').map((cell) => cell.trim()).filter(Boolean)
      if (/^[-: ]+$/.test(cells.join(''))) continue
      addLine(cells.join('   |   '), 10, false, 0, 1)
    } else {
      addLine(line, 11, false, 0, 2)
    }
  }

  if (current.length) pages.push(current)
  if (pages.length === 0) pages.push([])

  // The PDF uses the standard Helvetica fonts, which encode single bytes. Typed
  // punctuation and accents are therefore folded to ASCII: otherwise a curly
  // quote reaches the file as three UTF-8 bytes and prints as mojibake.
  const toAscii = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[‘’‚‛]/g, "'")
      .replace(/[“”„]/g, '"')
      .replace(/[–—―]/g, '-')
      .replace(/…/g, '...')
      .replace(/[•·]/g, '-')
      .replace(/€/g, 'EUR')
      .replace(/[\u00a0\u2007\u202f]/g, ' ')
      .replace(/[^\x20-\x7e]/g, '')

  const escapePdfText = (value: string) =>
    toAscii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

  const objects: string[] = []
  const pushObject = (body: string) => {
    objects.push(body)
    return objects.length
  }

  const catalogId = pushObject('')
  const pagesId = pushObject('')
  const fontRegularId = pushObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const fontBoldId = pushObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')
  const pageIds: number[] = []
  const contentIds: number[] = []
  const contentStreams: string[] = []

  for (const page of pages) {
    const streamLines = page.map((line) => {
      const font = line.bold ? '/F2' : '/F1'
      return `BT ${font} ${line.fontSize} Tf 1 0 0 1 ${line.x} ${line.y} Tm (${escapePdfText(line.text)}) Tj ET`
    })
    contentStreams.push(streamLines.join('\n'))
    pageIds.push(pushObject(''))
    contentIds.push(pushObject(''))
  }

  for (let i = 0; i < pages.length; i++) {
    const stream = contentStreams[i]
    objects[contentIds[i] - 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    objects[pageIds[i] - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentIds[i]} 0 R >>`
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

  const blob = new Blob([pdf], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}