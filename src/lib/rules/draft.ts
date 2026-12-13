/**
 * Building the fifteen-section brief and the deliverables checklist from the
 * items the analysis settled. Nothing here goes back to the request text; the
 * items already carry the quotes and the statuses.
 */
import type {
  Brief,
  BriefSection,
  Bullet,
  ChecklistItem,
  ClientQuestion,
  ExtractedItem,
  ProjectType,
  Stats,
  Status,
} from '../types'

const verbFor = (type: ProjectType) => {
  switch (type) {
    case 'branding':
      return 'Design'
    case 'social':
      return 'Create'
    case 'video':
      return 'Edit and deliver'
    case 'copywriting':
      return 'Write'
    case 'presentation':
      return 'Design'
    case 'marketing':
      return 'Plan and produce'
    default:
      return 'Design and develop'
  }
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a')
const lowerFirst = (value: string) => (value ? value.charAt(0).toLowerCase() + value.slice(1) : value)

export function buildBrief(input: {
  items: ExtractedItem[]
  type: ProjectType
  label: string
  sector: string
  stats: Stats
  questions: ClientQuestion[]
  text: string
}): Brief {
  const { items, type, label, sector, stats, questions } = input
  let counter = 0
  const bullet = (text: string, status: Status): Bullet => {
    const value = status !== 'confirmed' && !/to be confirmed/i.test(text) ? `To be confirmed: ${text}` : text
    return { id: `b_${++counter}`, text: value, status }
  }
  const provideArticle = (noun: string) => (/^logos?$/.test(noun) ? 'a' : /^photos?$/.test(noun) ? 'some' : 'the')

  const by = (category: string, status?: Status) =>
    items.filter((i) => i.category === category && (!status || i.status === status))

  const deliverables = by('Deliverables', 'confirmed')
  const features = by('Features', 'confirmed')
  const pages = by('Pages & sections', 'confirmed')
  const content = by('Content & assets', 'confirmed')
  const responsibilities = by('Responsibilities', 'confirmed')
  const constraints = by('Constraints', 'confirmed')
  const timeline = by('Timeline')
  const budget = items.filter((i) => i.category === 'Budget')
  const done = by('Definition of done', 'confirmed')
  const unclear = items.filter((i) => i.status === 'unclear')
  const missing = items.filter((i) => i.status === 'missing')
  const findMissing = (re: RegExp) => missing.find((i) => re.test(i.title))
  const verb = verbFor(type)

  const overviewParts = [
    `The client has requested ${deliverables.length ? deliverables.map((d) => d.title.toLowerCase()).join(' and ') : lowerFirst(label)}${sector ? ` for their ${sector}` : ''}.`,
    'This draft records only what the request confirms. Anything not yet agreed is marked To be confirmed rather than assumed.',
    stats.unclear + stats.missing > 0
      ? `${stats.unclear + stats.missing} points still need a client answer before the scope, timeline and price can be fixed.`
      : 'The request covers every essential decision, so the scope can be agreed immediately.',
  ]
  if (unclear.length) {
    overviewParts.push(`The open points include ${unclear.slice(0, 3).map((i) => lowerFirst(i.title)).join(', ')}.`)
  }

  const sections: BriefSection[] = []

  sections.push({
    id: 'overview',
    title: 'Project overview',
    body: overviewParts.join(' '),
    bullets: [],
  })

  sections.push({
    id: 'context',
    title: 'Client and project context',
    body: `This brief is based on a single client request, kept verbatim alongside it. ${sector ? `The client’s business is a ${sector}.` : 'The client’s business and audience are not described in the request.'}`,
    bullets: [
      bullet(`Project type: ${label}.`, 'confirmed'),
      sector ? bullet(`Client business: ${sector}.`, 'confirmed') : bullet('Client business and audience: To be confirmed.', 'missing'),
      bullet('Decision maker and request channel: To be confirmed.', 'missing'),
    ],
  })

  const objectiveBullets: Bullet[] = []
  const orderingItem = items.find((i) => i.title === 'Ordering process')
  if (orderingItem) {
    objectiveBullets.push(
      bullet('Make it possible for customers to order. To be confirmed: whether this means online payment or an enquiry form.', 'unclear'),
    )
  }
  if (type === 'branding') {
    objectiveBullets.push(bullet('Create a usable identity for the client’s business. Target audience and brand personality: To be confirmed.', 'missing'))
  } else if (type === 'social') {
    objectiveBullets.push(bullet('Publish consistent social content for the campaign period. Success measures: To be confirmed.', 'missing'))
  } else {
    objectiveBullets.push(bullet('Primary success measure: To be confirmed.', 'missing'))
  }

  sections.push({
    id: 'objective',
    title: 'Objective',
    body: 'The request states what to build but not the result it should produce. Confirm the objective before design starts so the work can be judged against it.',
    bullets: objectiveBullets,
  })

  const scopeBullets: Bullet[] = []
  for (const d of deliverables) {
    scopeBullets.push(bullet(`${verb} ${article(d.title)} ${d.title.toLowerCase()}.`, 'confirmed'))
  }
  for (const f of features) {
    if (f.title === 'Ordering process') continue
    scopeBullets.push(bullet(`${f.title}: included as requested.`, 'confirmed'))
  }
  for (const p of pages) {
    if (/^Page count:/i.test(p.title)) continue
    scopeBullets.push(bullet(`${p.title}: included as requested.`, 'confirmed'))
  }
  const pageCount = items.find((i) => /^Page count:/i.test(i.title) && i.status === 'confirmed')
  if (pageCount) scopeBullets.push(bullet(`${pageCount.title}.`, 'confirmed'))
  for (const stated of items.filter((i) => i.category === 'Scope' && i.status === 'confirmed')) {
    scopeBullets.push(bullet(`${stated.title}.`, 'confirmed'))
  }
  for (const i of unclear) {
    if (i.title === 'Ordering process') continue
    if (i.category === 'Features' || i.category === 'Scope' || i.category === 'Design direction') {
      scopeBullets.push(bullet(`${i.title}: ${lowerFirst(i.detail)} Needs a client decision before this can be fixed.`, 'unclear'))
    }
  }
  const pagesMissing = findMissing(/pages|sections|structure/i)
  if (pagesMissing) scopeBullets.push(bullet(`${pagesMissing.title}: To be confirmed.`, 'missing'))
  if (!scopeBullets.length) scopeBullets.push(bullet('Scope: To be confirmed — the request does not describe the work in enough detail.', 'missing'))

  sections.push({
    id: 'scope',
    title: 'Scope of work',
    body: '',
    bullets: scopeBullets,
  })

  const deliverableBullets: Bullet[] = deliverables.map((d) => bullet(`${d.title}.`, 'confirmed'))
  if (orderingItem) deliverableBullets.push(bullet('Ordering functionality: To be confirmed — the ordering process is not defined.', 'missing'))
  const copyMissing = findMissing(/content ownership/i)
  if (copyMissing) deliverableBullets.push(bullet('Website copy: To be confirmed.', 'missing'))
  if (findMissing(/photography/i)) deliverableBullets.push(bullet('Photography and image assets: To be confirmed.', 'missing'))
  if (pagesMissing) deliverableBullets.push(bullet('Page list and sitemap: To be confirmed.', 'missing'))
  if (!deliverableBullets.length) deliverableBullets.push(bullet('To be confirmed — no deliverables are explicitly confirmed.', 'missing'))

  sections.push({ id: 'deliverables', title: 'Deliverables', body: '', bullets: deliverableBullets })

  const featureBullets: Bullet[] = features
    .filter((f) => f.title !== 'Ordering process')
    .map((f) => bullet(`${f.title}.`, 'confirmed'))
  if (orderingItem) featureBullets.push(bullet('Ordering process: To be confirmed — online ordering or enquiries is not yet decided.', 'missing'))
  for (const i of items.filter((i) => i.category === 'Features' && i.status === 'unclear')) {
    if (i.title === 'Ordering process') continue
    featureBullets.push(bullet(`${i.title}: ${lowerFirst(i.detail)}`, 'unclear'))
  }
  if (!featureBullets.length) featureBullets.push(bullet('To be confirmed — no specific functionality was stated in the request.', 'missing'))

  sections.push({ id: 'features', title: 'Features and functionality', body: '', bullets: featureBullets })

  const contentBullets: Bullet[] = content.map((c) => {
    const noun = c.title.replace(/^Client provides /i, '').toLowerCase()
    return bullet(`Client to provide ${provideArticle(noun)} ${noun}.`, 'confirmed')
  })
  if (copyMissing) contentBullets.push(bullet('Website copy: To be confirmed — writer not assigned.', 'missing'))
  if (findMissing(/photography/i)) contentBullets.push(bullet('Photography and images: To be confirmed.', 'missing'))
  if (findMissing(/logo and brand/i)) contentBullets.push(bullet('Logo, colours and fonts: To be confirmed.', 'missing'))
  const deliveryTiming = items.find((i) => i.title === 'Content delivery timing')
  if (deliveryTiming) contentBullets.push(bullet(`Content delivery date: To be confirmed. The client said assets will be sent later.`, 'unclear'))
  if (!contentBullets.length) contentBullets.push(bullet('Content and assets: To be confirmed — the request does not say who supplies them.', 'missing'))

  sections.push({ id: 'content', title: 'Content and assets', body: '', bullets: contentBullets })

  const responsibilityBullets: Bullet[] = []
  if (deliverables.length) responsibilityBullets.push(bullet('Design and build: Builder.', 'confirmed'))
  for (const c of content) {
    const noun = c.title.replace(/^Client provides /i, '')
    responsibilityBullets.push(bullet(`${noun.charAt(0).toUpperCase()}${noun.slice(1)}: Client.`, 'confirmed'))
  }
  for (const r of responsibilities) responsibilityBullets.push(bullet(`${r.title}.`, 'confirmed'))
  if (copyMissing) responsibilityBullets.push(bullet('Copywriting: To be confirmed.', 'missing'))
  if (findMissing(/hosting/i)) responsibilityBullets.push(bullet('Hosting and domain: To be confirmed.', 'missing'))
  if (!items.some((i) => /approval/i.test(i.title))) responsibilityBullets.push(bullet('Final sign-off: To be confirmed.', 'missing'))
  if (!responsibilityBullets.length) responsibilityBullets.push(bullet('Responsibilities: To be confirmed.', 'missing'))

  sections.push({ id: 'responsibilities', title: 'Responsibilities', body: '', bullets: responsibilityBullets })

  const constraintBullets: Bullet[] = constraints.map((c) => bullet(`${c.title}.`, 'confirmed'))
  for (const b of budget.filter((x) => x.status === 'confirmed')) constraintBullets.push(bullet(`${b.title} — the scope must fit within it.`, 'confirmed'))
  for (const i of items.filter((x) => x.category === 'Constraints' && x.status === 'unclear')) {
    constraintBullets.push(bullet(`${i.title}: ${lowerFirst(i.detail)}`, 'unclear'))
  }
  if (!constraintBullets.length) constraintBullets.push(bullet('No platform, language or technical constraints were stated.', 'missing'))

  sections.push({ id: 'constraints', title: 'Constraints', body: '', bullets: constraintBullets })

  const timelineBullets: Bullet[] = []
  for (const t of timeline) {
    if (t.status === 'confirmed') timelineBullets.push(bullet(`${t.title}.`, 'confirmed'))
    else if (t.status === 'unclear') {
      timelineBullets.push(
        bullet(`Target completion: To be confirmed. The request says “${t.quote ?? 'ASAP'}” but gives no exact date.`, 'missing'),
      )
    }
  }
  if (!timelineBullets.length) timelineBullets.push(bullet('Deadline and milestones: To be confirmed — the request gives no date.', 'missing'))

  sections.push({ id: 'timeline', title: 'Timeline and milestones', body: '', bullets: timelineBullets })

  const budgetBullets: Bullet[] = []
  const confirmedBudget = budget.find((b) => b.status === 'confirmed')
  if (confirmedBudget) {
    budgetBullets.push(bullet(`${confirmedBudget.title}, stated by the client.`, 'confirmed'))
    budgetBullets.push(bullet('What the budget includes (hosting, domain, content, taxes): To be confirmed.', 'missing'))
  } else if (budget.some((b) => b.title === 'Budget range')) {
    budgetBullets.push(bullet('Budget range: To be confirmed. The client described the budget only in vague terms.', 'missing'))
  } else {
    budgetBullets.push(bullet('Budget: To be confirmed — no amount or range was given.', 'missing'))
  }

  sections.push({ id: 'budget', title: 'Budget', body: '', bullets: budgetBullets })

  const doneBullets: Bullet[] = done.map((d) => bullet(`${d.title}.`, 'confirmed'))
  if (!done.some((d) => /launch|go.?live|handover/i.test(d.title))) doneBullets.push(bullet('Launch and handover: To be confirmed.', 'missing'))
  if (!done.some((d) => /approval|sign/i.test(d.title))) doneBullets.push(bullet('Client sign-off: To be confirmed.', 'missing'))
  if (!done.some((d) => /support|maintenance/i.test(d.title))) doneBullets.push(bullet('Post-launch support: To be confirmed.', 'missing'))

  sections.push({ id: 'done', title: 'Definition of done', body: '', bullets: doneBullets })

  const excluded: string[] = []
  if (!items.some((i) => /logo/i.test(i.title))) excluded.push('logo design')
  if (!items.some((i) => /photograph|photos/i.test(i.title))) excluded.push('photography')
  if (!items.some((i) => /copy/i.test(i.title) && i.status === 'confirmed')) excluded.push('copywriting')
  if (!items.some((i) => /support|maintenance/i.test(i.title))) excluded.push('ongoing maintenance')

  const outBullets: Bullet[] = [
    bullet('Anything not listed in the scope above is excluded until agreed in writing.', 'confirmed'),
  ]
  if (excluded.length)
    outBullets.push(bullet(`Not mentioned in the request, so treated as excluded until the client confirms them — ${excluded.join(', ')}.`, 'missing'))
  outBullets.push(bullet('Usage rights, licensing and third-party costs: To be confirmed.', 'missing'))

  sections.push({ id: 'out-of-scope', title: 'Out of scope', body: '', bullets: outBullets })

  const openBullets: Bullet[] = questions.map((q) => bullet(`${q.question} ${q.reason} Answer to be confirmed.`, 'missing'))
  if (!openBullets.length) openBullets.push(bullet('No open questions — the request covers every essential decision.', 'confirmed'))

  sections.push({ id: 'questions', title: 'Open questions', body: 'These questions close the gaps above. Send them before starting work.', bullets: openBullets })

  sections.push({
    id: 'next-steps',
    title: 'Approval and next steps',
    body:
      'Send the open questions to the client. When the answers arrive, update every To be confirmed item in this brief, re-check the scope, timeline and price, and confirm the final version in writing before work begins.',
    bullets: [
      bullet('Client answers to the open questions: To be confirmed.', 'missing'),
      bullet('Kick-off date and milestones: To be confirmed.', 'missing'),
    ],
  })

  return { title: `${label} project brief`, sections }
}

/* ------------------------------------------------------------------ *
 * Checklist generation
 * ------------------------------------------------------------------ */

export function buildChecklist(input: {
  items: ExtractedItem[]
  type: ProjectType
  hasPhotos: boolean
  hasCopy: boolean
  orderingMentioned: boolean
}): ChecklistItem[] {
  const { items, type, hasPhotos, hasCopy, orderingMentioned } = input
  let counter = 0
  const rows: ChecklistItem[] = []
  const seen = new Set<string>()

  const addRow = (row: Omit<ChecklistItem, 'id' | 'done'>) => {
    const key = row.title.toLowerCase()
    if (seen.has(key) || rows.length >= 14) return
    seen.add(key)
    rows.push({ id: `check_${++counter}`, done: false, ...row })
  }

  const deadline =
    items.find((i) => i.category === 'Timeline' && i.status === 'confirmed' && /^Deadline:/.test(i.title)) ??
    items.find((i) => i.category === 'Timeline' && i.status === 'confirmed')
  const due = deadline ? deadline.title.replace(/^(?:Deadline|Meeting|Review):\s*/, '') : 'To be confirmed'

  // A user's own check always earns a row, before the built-in rows, so a full
  // checklist can never drop it. The loop is empty when there are no checks.
  for (const custom of items.filter((i) => i.origin === 'custom')) {
    addRow({
      title: custom.title,
      status: custom.status === 'confirmed' ? 'confirmed' : 'tbc',
      owner: 'To be confirmed',
      due: 'To be confirmed',
      source: custom.quote ?? 'Not specified',
    })
  }

  for (const d of items.filter((i) => i.category === 'Deliverables' && i.status === 'confirmed')) {
    addRow({ title: d.title, status: 'confirmed', owner: 'Builder', due, source: d.quote ?? 'Not specified' })
  }
  for (const f of items.filter((i) => i.category === 'Features' && i.status === 'confirmed')) {
    addRow({ title: f.title, status: 'confirmed', owner: 'Builder', due, source: f.quote ?? 'Not specified' })
  }
  for (const c of items.filter((i) => i.category === 'Content & assets' && i.status === 'confirmed')) {
    addRow({ title: c.title.replace(/^Client provides /i, ''), status: 'confirmed', owner: 'Client', due: 'To be confirmed', source: c.quote ?? 'Not specified' })
  }
  for (const p of items.filter((i) => i.category === 'Pages & sections' && i.status === 'confirmed')) {
    addRow({ title: `${p.title} content`, status: 'confirmed', owner: 'To be confirmed', due: 'To be confirmed', source: p.quote ?? 'Not specified' })
  }

  if (orderingMentioned) {
    const ordering = items.find((i) => i.title === 'Ordering process')
    addRow({ title: 'Ordering process (online payment or enquiry)', status: 'tbc', owner: 'To be confirmed', due: 'To be confirmed', source: ordering?.quote ?? 'Not specified' })
  }
  if (items.some((i) => i.title === 'Number of pages')) {
    addRow({ title: 'Page list and sitemap', status: 'tbc', owner: 'To be confirmed', due: 'To be confirmed', source: 'Not specified' })
  }
  if (!hasCopy) addRow({ title: 'Website copy', status: 'tbc', owner: 'To be confirmed', due: 'To be confirmed', source: 'Not specified' })
  if (!hasPhotos) addRow({ title: 'Photography and image assets', status: 'tbc', owner: 'To be confirmed', due: 'To be confirmed', source: 'Not specified' })
  if (
    !items.some((item) => /logo/i.test(item.title) && item.status === 'confirmed') &&
    (type === 'website' || type === 'landing-page' || type === 'portfolio' || type === 'ecommerce')
  ) {
    addRow({ title: 'Logo design', status: 'not-requested', owner: '—', due: '—', source: 'Not mentioned in the request' })
  }

  addRow({ title: 'Client review and sign-off', status: 'tbc', owner: 'Client', due: 'To be confirmed', source: 'Not specified' })
  addRow({ title: 'Launch and handover', status: 'tbc', owner: 'To be confirmed', due, source: 'Not specified' })

  return rows
}
