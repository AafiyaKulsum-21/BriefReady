import { detectConflicts } from './conflicts'
import { runCustomRules } from './customRules'
import { checkSignature } from './customTemplates'
import { findDateMentions } from './deadline'
import { scoreReadiness } from './readiness'
import type {
  Analysis,
  CustomDecisionTemplate,
  Brief,
  BriefSection,
  Bullet,
  ChecklistItem,
  ClientQuestion,
  Draft,
  ExtractedItem,
  Priority,
  ProjectType,
  Stats,
  Status,
} from './types'

/**
 * BriefReady's analysis engine.
 *
 * It is deliberately conservative and deterministic: every Confirmed or
 * Unclear item carries the exact sentence it came from, and anything the
 * request does not settle becomes either an Unclear item or a Missing
 * decision. Nothing here infers a page count, a budget, a date or a feature
 * that the client did not state.
 *
 * The same module runs in the browser (as a fallback) and in the Worker.
 */

const LABELS: Record<ProjectType, string> = {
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
  other: 'Project',
}

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

const SECTOR_RE =
  /\b(bakery|caf[eé]|coffee shop|restaurant|clothing brand|fashion label|salon|gym|yoga studio|photography|photographer|law firm|dentist|agency|startup|saas|consultancy|bookstore|florist|jewellery|jewelry|interior design|real estate)\b/i

const SECTOR_NOUN: Record<string, string> = {
  photography: 'photography business',
  photographer: 'photography business',
  saas: 'SaaS product',
  'law firm': 'law firm',
  'interior design': 'interior design business',
}

const LOGO_INTENT = /\b(?:need|design|create|make|want|require)s?\b[^.!?\n]{0,24}\blogo\b|\blogo design\b|\bwordmark\b/i

const PAYMENT_RE =
  /\b(payment gateway|online payments?|checkout|accept payments?|stripe|razorpay|paypal|pay online|card payments?|upi)\b/i

const ORDERING_RE =
  /\b(order (?:cakes?|online|directly|through|from)|help (?:people|customers|clients) (?:to )?order|take orders|sell (?:products?|online)|buy (?:online|directly)|online ordering|e-?commerce)\b/i

const PROVIDE_RE = /\b(provide|send|supply|share|give|have|attach)\b/i

function splitSentences(text: string) {
  const out: { start: number; end: number; quote: string }[] = []
  const push = (from: number, to: number) => {
    const raw = text.slice(from, to)
    const trimmed = raw.trim()
    if (!trimmed) return
    const lead = raw.indexOf(trimmed)
    out.push({ start: from + lead, end: from + lead + trimmed.length, quote: trimmed })
  }
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '.' || text[i] === '!' || text[i] === '?' || text[i] === '\n') {
      let end = i + 1
      while (end < text.length && /\s/.test(text[end])) end++
      push(start, end)
      start = end
      i = end - 1
    }
  }
  if (start < text.length) push(start, text.length)
  return out
}

function sentenceAround(text: string, index: number) {
  const stop = (c: string) => c === '.' || c === '!' || c === '?' || c === '\n'
  let start = Math.max(0, Math.min(index, Math.max(0, text.length - 1)))
  while (start > 0 && !stop(text[start - 1])) start--
  let end = Math.max(0, Math.min(index, text.length - 1))
  while (end < text.length && !stop(text[end])) end++
  if (end < text.length && /[.!?]/.test(text[end])) end++
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end, quote: text.slice(start, end) }
}

type MentionKind = 'confirmed' | 'negated' | 'conditional'

const NEGATION_TAIL = /\b(?:no|without|not|never|don't|do not|doesn't|does not|no need for|exclude|excluding|skip)\b[^.!?\n]{0,24}$/i
const CONDITIONAL_RE =
  /\b(?:maybe|perhaps|possibly|might|if possible|if needed|optional|not sure|probably|we(?:'| wi)ll see|to be decided|let(?:'| u)s discuss|you decide|surprise me|as needed|if required)\b/i

/**
 * Reads the wording around a matched term. "No login needed" and "maybe add a
 * blog" must not become confirmed scope just because the noun is present.
 */
function classifyMention(text: string, index: number): MentionKind {
  const bounds = sentenceAround(text, index)
  const prefix = text.slice(bounds.start, index)
  if (NEGATION_TAIL.test(prefix)) return 'negated'
  const clause = text.slice(Math.max(bounds.start, index - 90), Math.min(bounds.end, index + 90))
  if (CONDITIONAL_RE.test(clause)) return 'conditional'
  return 'confirmed'
}

function detectType(text: string): ProjectType {
  const scores: Record<ProjectType, number> = {
    website: 0,
    'landing-page': 0,
    ecommerce: 0,
    portfolio: 0,
    branding: 0,
    social: 0,
    video: 0,
    copywriting: 0,
    app: 0,
    presentation: 0,
    marketing: 0,
    other: 0,
  }
  const bump = (t: ProjectType, w: number) => {
    scores[t] += w
  }
  if (/\b(website|web site|webpage|homepage|web page)\b/i.test(text)) bump('website', 6)
  if (/\blanding page\b/i.test(text)) bump('landing-page', 6)
  if (/\b(e-?commerce|online store|online shop|shopify store|storefront)\b/i.test(text)) bump('ecommerce', 6)
  if (/\bportfolio\b/i.test(text)) bump('portfolio', 6)
  if (LOGO_INTENT.test(text) || /\b(brand identity|brand guidelines|brand kit|rebrand|branding)\b/i.test(text)) bump('branding', 6)
  if (/\b(instagram|social media|social posts|tiktok|linkedin posts|content calendar)\b/i.test(text)) bump('social', 6)
  if (/\b(video edit|video editing|edit (?:a|the|our) video|reels?|footage)\b/i.test(text)) bump('video', 5)
  if (/\b(copywriting|content writing|write (?:the|our|my) (?:copy|content)|blog posts?)\b/i.test(text)) bump('copywriting', 4)
  if (/\b(mobile app|web app|saas app|application for)\b/i.test(text)) bump('app', 5)
  if (/\b(presentation|pitch deck|slide deck|slides)\b/i.test(text)) bump('presentation', 6)
  if (/\b(marketing campaign|ad campaign|email campaign|launch campaign)\b/i.test(text)) bump('marketing', 6)

  let best: ProjectType = 'other'
  let bestScore = 0
  for (const key of Object.keys(scores) as ProjectType[]) {
    if (scores[key] > bestScore) {
      best = key
      bestScore = scores[key]
    }
  }
  return best
}

type Rule = {
  title: string
  category: string
  re: RegExp
  detail: string
  skip?: () => boolean
}

export function analyzeRequest(raw: string, customRules: readonly CustomDecisionTemplate[] = []): Draft {
  const text = raw.replace(/\r\n/g, '\n')
  const type = detectType(text)
  const label = LABELS[type]
  const sectorMatch = text.match(SECTOR_RE)
  const sector = sectorMatch ? sectorMatch[1].toLowerCase() : ''
  const sectorNoun = sector ? (SECTOR_NOUN[sector] ?? sector) : ''

  let counter = 0
  const id = (prefix: string) => `${prefix}_${++counter}`
  const items: ExtractedItem[] = []
  const seen = new Set<string>()

  const add = (item: Omit<ExtractedItem, 'id'>) => {
    const key = item.title.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    items.push({ id: id('item'), ...item })
  }

  const quoteAt = (index: number) => {
    const bounds = sentenceAround(text, index)
    return { quote: bounds.quote, quoteStart: bounds.start, quoteEnd: bounds.end }
  }

  const addExcluded = (label: string, quote: ReturnType<typeof quoteAt>) =>
    add({
      title: `${label} not required`,
      status: 'confirmed',
      category: 'Constraints',
      detail: `The client explicitly excluded ${label.toLowerCase()} from the request.`,
      ...quote,
      priority: 'medium',
      confidence: 'high',
    })

  const addConditional = (label: string, category: string, quote: ReturnType<typeof quoteAt>) =>
    add({
      title: `${label} (conditional)`,
      status: 'unclear',
      category,
      detail: `The client mentioned ${label.toLowerCase()} as optional or undecided.`,
      ...quote,
      why: 'A conditional request is not agreed scope until the client confirms whether it is included.',
      question: `Should ${label.toLowerCase()} be included in the first version, or left out?`,
      priority: 'medium',
      confidence: 'medium',
    })

  // Dates are read with their context, so a meeting or a review is not turned
  // into a submission deadline.
  const dateMentions = findDateMentions(text)
  const deadlineMentions = dateMentions.filter(
    (mention) => !mention.needsConfirmation && (mention.kind === 'deadline' || mention.kind === 'delivery'),
  )
  const scheduledMentions = dateMentions.filter(
    (mention) => !mention.needsConfirmation && (mention.kind === 'meeting' || mention.kind === 'review'),
  )
  const ambiguousMentions = dateMentions.filter((mention) => mention.needsConfirmation)
  const orderingMentioned = ORDERING_RE.test(text)
  const paymentConfirmed = PAYMENT_RE.test(text)

  /* ---------------------------------------------------------------- *
   * 1. Deliverables explicitly requested
   * ---------------------------------------------------------------- */
  const deliverableRules: Rule[] = [
    {
      title: 'Website',
      category: 'Deliverables',
      re: /\b(website|web site|webpage|homepage|web page|site)\b/i,
      detail: 'The client explicitly asked for a website.',
      skip: () => /\b(landing page|portfolio|online store|online shop|e-?commerce|web app|mobile app)\b/i.test(text),
    },
    {
      title: 'Landing page',
      category: 'Deliverables',
      re: /\blanding page\b/i,
      detail: 'The client explicitly asked for a landing page.',
    },
    {
      title: 'Online store',
      category: 'Deliverables',
      re: /\b(e-?commerce(?: (?:store|website|site))?|online store|online shop|shopify store|storefront)\b/i,
      detail: 'The client explicitly asked for an online store.',
    },
    {
      title: 'Portfolio',
      category: 'Deliverables',
      re: /\bportfolio\b/i,
      detail: 'The client explicitly asked for a portfolio.',
    },
    {
      title: 'Logo design',
      category: 'Deliverables',
      re: LOGO_INTENT,
      detail: 'The client explicitly asked for logo design.',
    },
    {
      title: 'Brand identity',
      category: 'Deliverables',
      re: /\b(brand identity|brand guidelines|brand kit|rebrand|branding)\b/i,
      detail: 'The client explicitly asked for brand identity work.',
    },
    {
      title: 'Social media posts',
      category: 'Deliverables',
      re: /\b(instagram posts?|social media (?:posts?|content|graphics)|posts for (?:my|our))\b/i,
      detail: 'The client explicitly asked for social media content.',
    },
    {
      title: 'Video',
      category: 'Deliverables',
      re: /\b(video edit|video editing|edit (?:a|the|our) video|reels?|footage)\b/i,
      detail: 'The client explicitly asked for video work.',
    },
    {
      title: 'Copywriting',
      category: 'Deliverables',
      re: /\b(copywriting|content writing|write (?:the|our|my) (?:copy|content))\b/i,
      detail: 'The client explicitly asked for written content.',
    },
    {
      title: 'Web app',
      category: 'Deliverables',
      re: /\b(mobile app|web app|saas app)\b/i,
      detail: 'The client explicitly asked for an app.',
    },
    {
      title: 'Presentation',
      category: 'Deliverables',
      re: /\b(presentation|pitch deck|slide deck|slides)\b/i,
      detail: 'The client explicitly asked for a presentation.',
    },
  ]

  for (const rule of deliverableRules) {
    if (rule.skip?.()) continue
    const match = rule.re.exec(text)
    if (!match) continue
    const quote = quoteAt(match.index ?? 0)
    const mention = classifyMention(text, match.index ?? 0)
    if (mention === 'negated') {
      addExcluded(rule.title, quote)
      continue
    }
    if (mention === 'conditional') {
      addConditional(rule.title, rule.category, quote)
      continue
    }
    add({
      title: rule.title,
      status: 'confirmed',
      category: rule.category,
      detail: rule.detail,
      ...quote,
      priority: 'high',
      confidence: 'high',
    })
  }

  /* ---------------------------------------------------------------- *
   * 2. Features explicitly requested
   * ---------------------------------------------------------------- */
  const featureRules: Rule[] = [
    { title: 'Contact form', category: 'Features', re: /\bcontact form\b/i, detail: 'The client explicitly requested a contact form.' },
    {
      title: 'Booking or appointments',
      category: 'Features',
      re: /\b(booking|book (?:a|an|your) (?:call|appointment|table|slot)|appointments?|reservations?)\b/i,
      detail: 'The client explicitly requested booking functionality.',
    },
    {
      title: 'Online payments',
      category: 'Features',
      re: /\b(payment gateway|online payments?|checkout|accept payments?|stripe|razorpay|paypal|pay online|card payments?|upi)\b/i,
      detail: 'The client explicitly requested online payments.',
    },
    {
      title: 'Login and accounts',
      category: 'Features',
      re: /\b(login|log in|sign ?in|user accounts?|accounts? for (?:users|customers))\b/i,
      detail: 'The client explicitly requested login or user accounts.',
    },
    { title: 'Site search', category: 'Features', re: /\b(search (?:bar|box|functionality)|site search)\b/i, detail: 'The client explicitly requested search.' },
    { title: 'Live chat', category: 'Features', re: /\b(live chat|chat ?bot|chat widget)\b/i, detail: 'The client explicitly requested chat.' },
    { title: 'Newsletter signup', category: 'Features', re: /\bnewsletter\b/i, detail: 'The client explicitly requested a newsletter signup.' },
    { title: 'Analytics', category: 'Features', re: /\b(analytics|tracking|google analytics|meta pixel)\b/i, detail: 'The client explicitly requested analytics.' },
    { title: 'CMS or admin panel', category: 'Features', re: /\b(admin (?:panel|dashboard)|cms|manage (?:the )?content)\b/i, detail: 'The client explicitly requested an admin or CMS.' },
    {
      title: 'Multi-language support',
      category: 'Features',
      re: /\b(multi-?language|bilingual|two languages|hindi and english)\b/i,
      detail: 'The client explicitly requested more than one language.',
    },
    { title: 'Demo request form', category: 'Features', re: /\b(demo request form|book a demo|request a demo|demo form)\b/i, detail: 'The client explicitly requested a demo request form.' },
  ]

  for (const rule of featureRules) {
    const match = rule.re.exec(text)
    if (!match) continue
    const quote = quoteAt(match.index ?? 0)
    const mention = classifyMention(text, match.index ?? 0)
    if (mention === 'negated') {
      addExcluded(rule.title, quote)
      continue
    }
    if (mention === 'conditional') {
      addConditional(rule.title, rule.category, quote)
      continue
    }
    add({
      title: rule.title,
      status: 'confirmed',
      category: rule.category,
      detail: rule.detail,
      ...quote,
      priority: 'high',
      confidence: 'high',
    })
  }

  /* ---------------------------------------------------------------- *
   * 3. Pages and sections named in the request
   * ---------------------------------------------------------------- */
  const pageRules: Rule[] = [
    { title: 'Home page', category: 'Pages & sections', re: /\bhome ?page\b/i, detail: 'The client named a home page.' },
    { title: 'About page', category: 'Pages & sections', re: /\babout (?:us|page|section)\b/i, detail: 'The client named an about page.' },
    { title: 'Services section', category: 'Pages & sections', re: /\bservices? (?:page|section)\b/i, detail: 'The client named a services section.' },
    { title: 'Products section', category: 'Pages & sections', re: /\bproducts? (?:page|section|catalogue)\b/i, detail: 'The client named a products section.' },
    { title: 'Pricing section', category: 'Pages & sections', re: /\bpricing\b/i, detail: 'The client named pricing content.' },
    { title: 'Testimonials section', category: 'Pages & sections', re: /\btestimonials?\b/i, detail: 'The client named a testimonials section.' },
    { title: 'FAQ section', category: 'Pages & sections', re: /\b(faqs?|frequently asked questions)\b/i, detail: 'The client named an FAQ section.' },
    { title: 'Contact page', category: 'Pages & sections', re: /\bcontact (?:page|section)\b/i, detail: 'The client named a contact page.' },
    { title: 'Blog', category: 'Pages & sections', re: /\bblog\b/i, detail: 'The client named a blog.' },
    { title: 'Gallery', category: 'Pages & sections', re: /\bgallery\b/i, detail: 'The client named a gallery.' },
    { title: 'Terms and privacy pages', category: 'Pages & sections', re: /\b(terms (?:and conditions|of service)|privacy policy)\b/i, detail: 'The client named legal pages.' },
  ]

  for (const rule of pageRules) {
    const match = rule.re.exec(text)
    if (!match) continue
    const quote = quoteAt(match.index ?? 0)
    const mention = classifyMention(text, match.index ?? 0)
    if (mention === 'negated') {
      addExcluded(rule.title, quote)
      continue
    }
    if (mention === 'conditional') {
      addConditional(rule.title, rule.category, quote)
      continue
    }
    add({
      title: rule.title,
      status: 'confirmed',
      category: rule.category,
      detail: rule.detail,
      ...quote,
      priority: 'medium',
      confidence: 'high',
    })
  }

  const pageCountMatch = text.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|single)\s*(?:-|\s)?pages?\b/i)
  if (pageCountMatch) {
    const quote = quoteAt(pageCountMatch.index ?? 0)
    const mention = classifyMention(text, pageCountMatch.index ?? 0)
    if (mention === 'negated') {
      // An excluded page count is not a confirmed count.
    } else if (mention === 'conditional') {
      addConditional('Page count', 'Pages & sections', quote)
    } else {
      const rawCount = pageCountMatch[1].toLowerCase()
      const count = /^\d+$/.test(rawCount)
        ? Number(rawCount)
        : ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 } as Record<string, number>)[rawCount] ?? 1
      add({
        title: `Page count: ${count} ${count === 1 ? 'page' : 'pages'}`,
        status: 'confirmed',
        category: 'Pages & sections',
        detail: 'The client stated how many pages are needed.',
        ...quote,
        priority: 'high',
        confidence: 'high',
      })
    }
  }

  const postCount = text.match(
    /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\s+(?:[A-Za-z][\w-]*\s+){0,2}posts?\b/i,
  )
  if (postCount) {
    const quote = quoteAt(postCount.index ?? 0)
    const mention = classifyMention(text, postCount.index ?? 0)
    if (mention === 'negated') {
      // "no posts" is an exclusion, not a quantity.
    } else if (mention === 'conditional') {
      addConditional('Number of posts', 'Scope', quote)
    } else {
      const raw = postCount[1].toLowerCase()
      const count = /^\d+$/.test(raw)
        ? Number(raw)
        : ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 } as Record<string, number>)[raw] ?? 0
      if (count > 0) {
        const approximate = /\b(around|about|approx(?:imately)?|roughly|circa|maybe|probably)\b/i.test(
          text.slice(Math.max(0, (postCount.index ?? 0) - 24), (postCount.index ?? 0) + postCount[0].length),
        )
        add({
          title: `Quantity: ${approximate ? 'approximately ' : ''}${count} ${count === 1 ? 'post' : 'posts'}`,
          status: 'confirmed',
          category: 'Scope',
          detail: approximate
            ? 'The client gave an approximate quantity. Confirm the exact number before fixing the workload.'
            : 'The client stated the quantity.',
          ...quote,
          priority: 'high',
          confidence: approximate ? 'medium' : 'high',
        })
      }
    }
  }

  const platformRules: { re: RegExp; label: string }[] = [
    { re: /\binstagram\b/i, label: 'Instagram' },
    { re: /\bfacebook\b/i, label: 'Facebook' },
    { re: /\blinkedin\b/i, label: 'LinkedIn' },
    { re: /\btiktok\b/i, label: 'TikTok' },
    { re: /\byoutube\b/i, label: 'YouTube' },
    { re: /\bpinterest\b/i, label: 'Pinterest' },
    { re: /\bthreads\b/i, label: 'Threads' },
  ]
  for (const platform of platformRules) {
    const match = platform.re.exec(text)
    if (!match) continue
    const quote = quoteAt(match.index ?? 0)
    const mention = classifyMention(text, match.index ?? 0)
    if (mention === 'negated') {
      addExcluded(`Content for ${platform.label}`, quote)
      continue
    }
    if (mention === 'conditional') {
      addConditional(`Content for ${platform.label}`, 'Scope', quote)
      continue
    }
    add({
      title: `Platform: ${platform.label}`,
      status: 'confirmed',
      category: 'Scope',
      detail: `The client named ${platform.label} as the platform for this work.`,
      ...quote,
      priority: 'high',
      confidence: 'high',
    })
  }

  if (sectorMatch) {
    add({
      title: `Business type: ${sector}`,
      status: 'confirmed',
      category: 'Client context',
      detail: `The client described the business as ${/^[aeiou]/i.test(sector) ? 'an' : 'a'} ${sectorNoun}.`,
      ...quoteAt(sectorMatch.index ?? 0),
      priority: 'medium',
      confidence: 'high',
    })
  }

  /* ---------------------------------------------------------------- *
   * 4. Content and assets the client will provide
   * ---------------------------------------------------------------- */
  const assetNouns: { re: RegExp; title: string; noun: string }[] = [
    { re: /\blogos?\b/i, title: 'Client provides logo', noun: 'logo' },
    { re: /\b(photos?|pictures?|images?|photography)\b/i, title: 'Client provides photos', noun: 'photos' },
    { re: /\b(copy|content|text|wording)\b/i, title: 'Client provides website copy', noun: 'copy' },
    { re: /\b(brand (?:guidelines|colours|colors)|style guide)\b/i, title: 'Client provides brand guidelines', noun: 'brand guidelines' },
    {
      re: /\b(product (?:photos|details|information|descriptions)|catalogue|catalog)\b/i,
      title: 'Client provides product information',
      noun: 'product information',
    },
    { re: /\b(footage|videos?)\b/i, title: 'Client provides video footage', noun: 'video footage' },
  ]

  for (const sentence of splitSentences(text)) {
    if (!PROVIDE_RE.test(sentence.quote)) continue
    let provided = false
    for (const asset of assetNouns) {
      if (!asset.re.test(sentence.quote)) continue
      provided = true
      add({
        title: asset.title,
        status: 'confirmed',
        category: 'Content & assets',
        detail: `The client said they will provide the ${asset.noun}.`,
        quote: sentence.quote,
        quoteStart: sentence.start,
        quoteEnd: sentence.end,
        priority: 'high',
        confidence: 'high',
      })
    }
    if (provided && /\b(later|soon|next week|tomorrow)\b/i.test(sentence.quote)) {
      add({
        title: 'Content delivery timing',
        status: 'unclear',
        category: 'Content & assets',
        detail: 'The client will send assets, but the delivery date is vague.',
        quote: sentence.quote,
        quoteStart: sentence.start,
        quoteEnd: sentence.end,
        why: 'The timeline cannot be planned until the content and images arrive.',
        question: 'When can you send the content and images so the design and build can be scheduled?',
        priority: 'medium',
        confidence: 'medium',
      })
    }
  }

  /* ---------------------------------------------------------------- *
   * 5. Responsibilities and constraints stated outright
   * ---------------------------------------------------------------- */
  const responsibilityRules: Rule[] = [
    {
      title: 'Client approval step',
      category: 'Responsibilities',
      re: /\b(approve|approval|sign ?off|sign-off)\b/i,
      detail: 'The client mentioned an approval step.',
    },
    {
      title: 'Builder handles hosting',
      category: 'Responsibilities',
      re: /\b(?:include|handle|arrange|manage|sort out) (?:the )?hosting\b/i,
      detail: 'The client asked the builder to handle hosting.',
    },
    {
      title: 'Client owns the domain',
      category: 'Responsibilities',
      re: /\b(?:i|we) (?:own|have|will handle) (?:the )?domain\b/i,
      detail: 'The client said they own or will handle the domain.',
    },
    {
      title: 'Post-launch support',
      category: 'Definition of done',
      re: /\b(maintenance|support (?:plan|contract)|retainer|ongoing support)\b/i,
      detail: 'The client mentioned ongoing support or maintenance.',
    },
  ]

  for (const rule of responsibilityRules) {
    const match = rule.re.exec(text)
    if (!match) continue
    add({
      title: rule.title,
      status: 'confirmed',
      category: rule.category,
      detail: rule.detail,
      ...quoteAt(match.index),
      priority: 'medium',
      confidence: 'high',
    })
  }

  const revisionMatch = text.match(/\b(\d+|one|two|three)\s+(?:rounds? of\s+)?(?:revisions?|changes)\b/i)
  if (revisionMatch) {
    add({
      title: `Revision limit: ${revisionMatch[0]}`,
      status: 'confirmed',
      category: 'Definition of done',
      detail: 'The client stated how many revision rounds are included.',
      ...quoteAt(revisionMatch.index ?? 0),
      priority: 'high',
      confidence: 'high',
    })
  }

  const constraintRules: Rule[] = [
    {
      title: 'Platform requirement',
      category: 'Constraints',
      re: /\b(wordpress|shopify|webflow|wix|squarespace|framer|react|next\.?js|figma|canva)\b/i,
      detail: 'The client named a platform or tool that constrains the build.',
    },
    {
      title: 'Language requirement',
      category: 'Constraints',
      re: /\b(english|hindi|spanish|french|german|arabic|portuguese|bilingual)\b/i,
      detail: 'The client named a language requirement.',
    },
    {
      title: 'Redesign of an existing site',
      category: 'Constraints',
      re: /\b(redesign|existing (?:site|website)|current (?:site|website))\b/i,
      detail: 'The work is a redesign of something that already exists.',
    },
  ]

  for (const rule of constraintRules) {
    const match = rule.re.exec(text)
    if (!match) continue
    add({
      title: rule.title,
      status: 'confirmed',
      category: rule.category,
      detail: rule.detail,
      ...quoteAt(match.index),
      priority: 'medium',
      confidence: 'high',
    })
  }

  /* ---------------------------------------------------------------- *
   * 6. Timeline and budget
   * ---------------------------------------------------------------- */
  for (const mention of deadlineMentions) {
    add({
      title: `Deadline: ${mention.quote}`,
      status: 'confirmed',
      category: 'Timeline',
      detail:
        mention.kind === 'delivery'
          ? 'The client linked this date to delivery or launch.'
          : 'The client linked this date to the deadline.',
      quote: mention.evidence,
      quoteStart: mention.evidenceStart,
      quoteEnd: mention.evidenceEnd,
      priority: 'high',
      confidence: 'high',
    })
  }

  for (const mention of scheduledMentions) {
    const meeting = mention.kind === 'meeting'
    add({
      title: `${meeting ? 'Meeting' : 'Review'}: ${mention.quote}`,
      status: 'confirmed',
      category: 'Timeline',
      detail: meeting
        ? 'The client named this date for a meeting, call or kickoff. It is not the project deadline.'
        : 'The client named this date for a review or approval. It is not the project deadline.',
      quote: mention.evidence,
      quoteStart: mention.evidenceStart,
      quoteEnd: mention.evidenceEnd,
      priority: 'medium',
      confidence: 'high',
    })
  }

  for (const mention of ambiguousMentions) {
    add({
      title: `Date needs confirmation: ${mention.quote}`,
      status: 'unclear',
      category: 'Timeline',
      detail: 'A date is mentioned, but the sentence does not say what it is for.',
      quote: mention.evidence,
      quoteStart: mention.evidenceStart,
      quoteEnd: mention.evidenceEnd,
      why: 'It could be a deadline, a meeting or a milestone. Treating it as a deadline would invent an agreement.',
      question: `Is ${mention.quote} the project deadline, a meeting, a review, or another milestone?`,
      priority: 'medium',
      confidence: 'medium',
    })
  }

  const money =
    text.match(/(?:₹|rs\.?|inr|\$|usd|€|eur|£)\s?([\d][\d,]*(?:\.\d+)?)\s?(k|thousand|lakh|lakhs|lac)?/i) ??
    text.match(/\b([\d][\d,]*(?:\.\d+)?)\s?(k|thousand|lakh|lakhs|lac)?\s?(?:rupees|dollars|euros|inr|usd)\b/i)

  if (money) {
    const approximate = /\b(around|about|approx(?:imately)?|roughly|budget of)\b/i.test(text.slice(Math.max(0, money.index! - 40), money.index! + money[0].length + 10))
    const amount = money[0].replace(/\s+/g, ' ').trim()
    add({
      title: `Budget: ${amount}`,
      status: 'confirmed',
      category: 'Budget',
      detail: approximate ? 'The client gave an approximate budget. Scope must fit within it.' : 'The client stated a budget. Scope must fit within it.',
      ...quoteAt(money.index ?? 0),
      priority: 'high',
      confidence: 'high',
    })
  }

  /* ---------------------------------------------------------------- *
   * 7. Vague wording: unclear, never silently resolved
   * ---------------------------------------------------------------- */
  const vague: {
    title: string
    re: RegExp
    text: (term: string) => string
    why: string
    question: string
    category: string
    priority: Priority
    skip?: () => boolean
  }[] = [
    {
      title: 'Visual direction',
      re: /\b(modern|sleek|stylish|elegant|clean|minimal|simple|creative|unique|eye-catching|attractive|cool|nice|beautiful|polished|fresh|trendy|stunning|fancy|make it pop|make it look good|looks? good)\b/i,
      text: (term) => `The client asked for a “${term}” look without defining the visual style.`,
      why: 'Words like this can mean minimal, bold, dark, playful, corporate or luxury. Without references, any direction is a guess.',
      question: 'Could you share 2–3 websites whose look and feel you like, and describe what that look means to you?',
      category: 'Design direction',
      priority: 'high',
    },
    {
      title: 'Quality expectations',
      re: /\b(premium|luxury|high[- ]end|high quality|professional|good|great|best|robust|reliable|high[- ]performance|fast[- ]loading)\b/i,
      text: (term) => `The client asked for a “${term}” result without defining the standard.`,
      why: '“Premium” affects imagery, copy, motion and budget. The request does not say which of these matters.',
      question: 'What does premium mean for this project — for example bespoke photography, custom illustration, or a higher level of polish?',
      category: 'Design direction',
      priority: 'medium',
    },
    {
      title: 'Visual references',
      re: /\b(something like|similar to|inspired by)\b/i,
      text: (term) => `The client referred to “${term}” without naming or linking the reference.`,
      why: 'A reference that cannot be seen cannot guide design or be used to agree on direction.',
      question: 'Could you send links to the sites or accounts you are referring to?',
      category: 'Design direction',
      priority: 'medium',
    },
    {
      title: 'Timeline',
      re: /\b(asap|as soon as possible|urgent|right away|immediately|quickly|fast|soon|no rush|whenever|when you can|at the earliest|short time|this week|next (?:week|month|friday|monday|tuesday|wednesday|thursday|saturday|sunday)|by (?:next )?(?:week|month|friday|monday|tuesday|wednesday|thursday)|in \d+ (?:days?|weeks?|months?)|in (?:one|two|three|four|five|six) (?:days?|weeks?|months?)|end of (?:the )?(?:week|month)|within (?:a|one|two|three) (?:days?|weeks?))\b/i,
      text: (term) => `The client asked for the work “${term}”, which is not a date.`,
      why: 'A relative or urgent timeline cannot be scheduled, quoted or checked against availability.',
      question: 'What is the exact launch date or deadline? For example, “live by Friday 19 December”.',
      category: 'Timeline',
      priority: 'high',
      skip: () => items.some((i) => i.category === 'Timeline'),
    },
    {
      title: 'Budget range',
      re: /\b(not too expensive|cheap|affordable|low[- ]budget|tight budget|small budget|flexible|reasonable|competitive|modest)\b/i,
      text: (term) => `The client said “${term}” but did not give an amount or range.`,
      why: 'Without a figure, scope cannot be matched to budget and the quote is guesswork.',
      question: 'What budget range are you working with, and does it need to include hosting, domain, content and taxes?',
      category: 'Budget',
      priority: 'high',
      skip: () => items.some((i) => i.category === 'Budget'),
    },
    {
      title: 'Responsive behaviour',
      re: /\bresponsive\b/i,
      text: () => 'The client asked for a responsive site but did not define the devices or browsers.',
      why: '“Responsive” can mean anything from phone-friendly to a fully tested matrix of devices and browsers.',
      question: 'Which devices and browsers matter most to your customers — for example phone-first, or desktop-first?',
      category: 'Technical',
      priority: 'medium',
    },
    {
      title: 'SEO scope',
      re: /\bseo[- ]friendly\b|\bseo\b/i,
      text: () => 'The client asked for “SEO-friendly” work without defining the scope.',
      why: 'It could mean basic technical setup, keyword research and copy, or an ongoing retainer.',
      question: 'Should SEO cover the technical setup only, or also keyword research, page copy and ongoing work?',
      category: 'Technical',
      priority: 'medium',
    },
    {
      title: 'Security expectations',
      re: /\bsecure\b/i,
      text: () => 'The client asked for a “secure” result without defining the requirement.',
      why: 'Security can mean HTTPS, safe forms, user data rules or a formal audit. Each changes the work.',
      question: 'What needs to be protected, and are there any compliance or data rules the site must meet?',
      category: 'Technical',
      priority: 'low',
    },
    {
      title: 'Scalability expectations',
      re: /\bscalable\b/i,
      text: () => 'The client asked for something “scalable” without saying what growth to plan for.',
      why: 'Scalability can affect hosting, data model and budget by an order of magnitude.',
      question: 'How many users, products or pages do you expect in the first year?',
      category: 'Technical',
      priority: 'low',
    },
    {
      title: 'Usability expectations',
      re: /\buser[- ]friendly\b|\beasy to use\b|\bintuitive\b|\bstraightforward\b|\blightweight\b/i,
      text: () => 'The client asked for an “easy to use” result without defining the audience or tasks.',
      why: 'Usability is measured against specific people doing specific tasks.',
      question: 'Who will use the site most often, and what are the two or three things they must be able to do easily?',
      category: 'Design direction',
      priority: 'medium',
    },
    {
      title: 'Page count',
      re: /\b(?:a few|several|some) pages\b|\bbasic (?:website|site)\b|\bfull (?:website|site)\b/i,
      text: (term) => `The client described the scope as “${term}” without naming the pages.`,
      why: 'Page count drives content, design, timeline and price.',
      question: 'Which pages should the first version include, and what should each one contain?',
      category: 'Scope',
      priority: 'high',
      skip: () => /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|single)\s*(?:-|\s)?pages?\b/i.test(text),
    },
    {
      title: 'Deferred decision',
      re: /\b(you decide|surprise me|let(?:'| u)s discuss|to be decided|we(?:'| wi)ll see|i guess|as needed|if required)\b/i,
      text: (term) => `The client left a decision open with “${term}”.`,
      why: 'An open decision cannot be planned or priced as if both sides had agreed it.',
      question: 'Which decision should I make, and which parts need your sign-off before work starts?',
      category: 'Scope',
      priority: 'medium',
    },
    {
      title: 'Scope wording',
      re: /\b(etc\.?|and so on|and more|things like|stuff|whatever|standard features|usual features|all features|complete solution|end to end)\b/i,
      text: (term) => `The request describes the scope with “${term}”, which does not name the work.`,
      why: 'Wording like this hides features that each side may assume are included.',
      question: 'Which specific pages and features should be included, and which are out of scope?',
      category: 'Scope',
      priority: 'high',
    },
    {
      title: 'Quantity not specified',
      re: /\b(?:a few|some|several|many|a lot of|multiple)\s+(?:pages|posts|products|sections|slides|videos|designs|options|versions)\b/i,
      text: (term) => `The client gave a quantity (“${term}”) without an exact number.`,
      why: 'An exact number decides the workload and the price.',
      question: 'Could you give the exact number you have in mind?',
      category: 'Scope',
      priority: 'medium',
    },
  ]

  if (orderingMentioned && !paymentConfirmed) {
    const match = ORDERING_RE.exec(text)
    if (match) {
      add({
        title: 'Ordering process',
        status: 'unclear',
        category: 'Features',
        detail: 'The client mentioned orders, but the process is not defined.',
        ...quoteAt(match.index),
        why: 'It could mean an enquiry form, online ordering with payment, or a phone-order process. Each is a different build.',
        question: 'Should customers be able to order and pay directly on the website, or should the site mainly collect enquiries?',
        priority: 'high',
        confidence: 'medium',
      })
    }
  }

  for (const rule of vague) {
    if (rule.skip?.()) continue
    const match = rule.re.exec(text)
    if (!match) continue
    add({
      title: rule.title,
      status: 'unclear',
      category: rule.category,
      detail: rule.text(match[0]),
      ...quoteAt(match.index),
      why: rule.why,
      question: rule.question,
      priority: rule.priority,
      confidence: 'medium',
    })
  }

  /* ---------------------------------------------------------------- *
   * 8. Missing decisions, chosen for the detected project type
   * ---------------------------------------------------------------- */
  type MissingSpec = {
    title: string
    category: string
    detail: string
    why: string
    question: string
    priority: Priority
    when: boolean
  }

  const deliverables = items.filter((i) => i.category === 'Deliverables')
  const pages = items.filter((i) => i.category === 'Pages & sections')
  const features = items.filter((i) => i.category === 'Features')
  const content = items.filter((i) => i.category === 'Content & assets')
  const contentText = content.map((i) => `${i.title} ${i.detail} ${i.quote ?? ''}`).join(' ').toLowerCase()
  const hasCopy = content.some((i) => /copy/i.test(i.title)) || /(?:copy|content|text|wording)/.test(contentText)
  const hasPhotos = content.some((i) => /photo/i.test(i.title)) || /photo|image|picture/.test(contentText)
  const hasLogo = content.some((i) => /logo/i.test(i.title)) || /logo/.test(contentText)
  const hasBrand = content.some((i) => /brand/i.test(i.title)) || /brand/.test(contentText)
  const hasHosting = /\b(hosting|domain|server)\b/i.test(text)
  const hasRevision = items.some((i) => /revision/i.test(i.title))
  const hasApproval = items.some((i) => /approval/i.test(i.title))
  const hasDone = items.some((i) => i.category === 'Definition of done')
  const hasSupport = items.some((i) => /support/i.test(i.title))
  const pageCountStated = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|single|multiple)\s*(?:-|\s)?pages?\b/i.test(text)
  const confirmedPageCount = pages.filter((page) => page.status === 'confirmed' && !/^Page count:/i.test(page.title)).length
  const hasConfirmedPageCount = items.some((item) => /^Page count:/i.test(item.title) && item.status === 'confirmed')
  const hasBudget = items.some((i) => i.category === 'Budget')
  const hasFirmDeadline = items.some((i) => i.category === 'Timeline' && i.status === 'confirmed' && /^Deadline:/.test(i.title))
  const postCountStated = Boolean(postCount)
  const hasCalendar = /\b(?:calendar|schedule|per week|a week|weekly|fortnightly|over \d+ (?:days|weeks|months)|for (?:a|one|two|three) (?:weeks?|months?)|in \d+ (?:weeks?|months?)|\d+\s*(?:weeks?|months?))\b/i.test(text)

  const deadline: MissingSpec = {
    title: 'Deadline',
    category: 'Timeline',
    detail: 'The request does not give a specific launch date or deadline.',
    why: 'Without a date, the timeline, milestones and availability cannot be confirmed.',
    question: 'What is the exact launch date or deadline you need to hit?',
    priority: 'high',
    when: !hasFirmDeadline,
  }
  const budget: MissingSpec = {
    title: 'Budget',
    category: 'Budget',
    detail: 'The request does not state a budget or range.',
    why: 'Scope, quality level and timeline all depend on the budget available.',
    question: 'What budget range have you set for this project?',
    priority: 'high',
    when: !hasBudget,
  }

  const missing: MissingSpec[] = []

  if (type === 'website' || type === 'portfolio' || type === 'ecommerce' || type === 'landing-page' || type === 'app') {
    missing.push(
      deadline,
      {
        title: type === 'landing-page' ? 'Sections and content order' : 'Number of pages',
        category: 'Scope',
        detail:
          type === 'landing-page'
            ? 'The request does not say which sections the landing page should include.'
            : 'The request does not specify how many pages the first version should include.',
        why:
          type === 'landing-page'
            ? 'Section order determines the story, the content needed and the build time.'
            : 'Page count affects scope, content, design time and price.',
        question:
          type === 'landing-page'
            ? 'Which sections should the landing page include, and in what order — for example hero, benefits, pricing and a sign-up form?'
            : 'How many pages should the first version include, and what should each page contain?',
        priority: 'high',
        when: type === 'landing-page' ? false : confirmedPageCount === 0 && !pageCountStated,
      },
      {
        title: 'Page names and content',
        category: 'Scope',
        detail: 'The request gives a page count but does not name the pages.',
        why: 'The count fixes the workload but not what each page needs to contain.',
        question: 'Which pages should the first version include, and what should each one contain?',
        priority: 'high',
        when: type !== 'landing-page' && hasConfirmedPageCount && confirmedPageCount === 0,
      },
      {
        title: 'Site structure',
        category: 'Scope',
        detail: 'Some sections are named, but the full page list and navigation are not defined.',
        why: 'Named sections still need a home in the navigation and a defined route.',
        question: 'Could you confirm the full page list and which links should appear in the main navigation?',
        priority: 'medium',
        when: type !== 'landing-page' && confirmedPageCount > 0 && confirmedPageCount < 4,
      },
      {
        title: 'Required functionality',
        category: 'Features',
        detail: 'Apart from what is named above, the request does not list the functionality the site must have.',
        why: 'Features such as forms, bookings, accounts or payments change the build and the estimate.',
        question: 'Beyond what we discussed, what should visitors be able to do on the site?',
        priority: 'medium',
        when: features.length === 0,
      },
      {
        title: 'Content ownership',
        category: 'Content & assets',
        detail: 'The request does not say who writes the website copy.',
        why: 'Copywriting is often the longest dependency and can delay launch if unassigned.',
        question: 'Will you provide the website copy, or would you like me to write it?',
        priority: 'high',
        when: !hasCopy && !deliverables.some((d) => /copy/i.test(d.title)),
      },
      {
        title: 'Photography and image assets',
        category: 'Content & assets',
        detail: 'The request does not confirm which photos and images will be used, or who supplies them.',
        why: 'Image sourcing and licensing affect cost, quality and timeline.',
        question: 'Will you provide the photos, or should I use licensed stock imagery?',
        priority: 'medium',
        when: !hasPhotos,
      },
      {
        title: 'Logo and brand assets',
        category: 'Content & assets',
        detail: 'The request does not confirm whether a logo, colours and fonts exist.',
        why: 'Without brand assets the design cannot be consistent, and creating them adds scope.',
        question: 'Do you already have a logo, brand colours and fonts I should use?',
        priority: 'medium',
        when: !hasLogo && !hasBrand,
      },
      {
        title: 'Hosting and domain',
        category: 'Technical',
        detail: 'The request does not say where the site will be hosted or who owns the domain.',
        why: 'Hosting and domain ownership decide who can launch the site and who pays for it.',
        question: 'Do you already have a domain and hosting, or should I set those up?',
        priority: 'medium',
        when: !hasHosting,
      },
      budget,
      {
        title: 'Definition of done',
        category: 'Definition of done',
        detail: 'The request does not define what “finished” means for this project.',
        why: 'Without an agreed finish line, launch and payment can be disputed.',
        question: 'What does “done” look like for you — for example the site is live, or the site is live and you have signed off the content?',
        priority: 'high',
        when: !hasDone,
      },
      {
        title: 'Revisions and approval',
        category: 'Definition of done',
        detail: 'The number of revision rounds and the approval process are not stated.',
        why: 'Unlimited revisions create scope creep; a named approver keeps the project moving.',
        question: 'Who signs off the work, and how many rounds of revisions should we plan for?',
        priority: 'medium',
        when: !hasRevision || !hasApproval,
      },
      {
        title: 'Post-launch support',
        category: 'Definition of done',
        detail: 'The request does not say what happens after launch.',
        why: 'Ongoing updates, backups and support need an owner and a budget.',
        question: 'After launch, would you like a maintenance plan, or will you handle updates yourself?',
        priority: 'low',
        when: !hasSupport,
      },
    )

    if (type === 'ecommerce') {
      missing.push({
        title: 'Payment and delivery details',
        category: 'Scope',
        detail: 'The request does not define payment methods, delivery areas or delivery charges.',
        why: 'Payment and fulfilment rules are part of the store build, not a detail to add later.',
        question: 'Which payment methods should the store accept, and where do you deliver?',
        priority: 'high',
        when: !paymentConfirmed,
      })
      missing.push({
        title: 'Product information',
        category: 'Content & assets',
        detail: 'The request does not confirm that product names, prices, photos and stock details are ready.',
        why: 'A store cannot launch without complete, accurate product data.',
        question: 'Do you have product names, prices, descriptions and photos ready, and in what format?',
        priority: 'high',
        when: !content.some((c) => /product/i.test(c.title)),
      })
    }
  } else if (type === 'branding') {
    missing.push(
      deadline,
      {
        title: 'Deliverable formats',
        category: 'Deliverables',
        detail: 'The request does not list the file formats needed, such as SVG, PNG, PDF or print-ready artwork.',
        why: 'Formats decide whether the logo works for a sign, a website or a social profile.',
        question: 'Where will the logo be used first, and which file formats do you need?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Number of concepts',
        category: 'Scope',
        detail: 'The request does not say how many initial concepts to present.',
        why: 'Concept count changes the scope and the price of the work.',
        question: 'Would you like one strong concept or a few directions to choose between?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Revisions and approval',
        category: 'Definition of done',
        detail: 'The revision rounds and the person who signs off are not stated.',
        why: 'Unlimited revision rounds are the most common source of scope creep in brand work.',
        question: 'Who signs off the final logo, and how many revision rounds should we plan for?',
        priority: 'medium',
        when: !hasRevision || !hasApproval,
      },
      {
        title: 'Brand direction',
        category: 'Design direction',
        detail: 'The request does not describe the personality, audience or references for the brand.',
        why: 'Without direction, the concepts may be attractive but wrong for the business.',
        question: 'How should the brand feel — for example calm, bold, playful or premium — and who is it for?',
        priority: 'high',
        when: !items.some((i) => i.category === 'Design direction'),
      },
      {
        title: 'Usage rights',
        category: 'Definition of done',
        detail: 'The request does not state how the artwork may be used or who owns it.',
        why: 'Usage rights decide whether the client can use the logo on merchandise, signage or resale.',
        question: 'What will the logo be used for, and do you need full commercial usage rights?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Existing brand assets',
        category: 'Content & assets',
        detail: 'The request does not confirm whether existing colours, fonts or a previous logo must be kept.',
        why: 'Existing assets can either anchor the new identity or need to be replaced.',
        question: 'Do you have existing brand materials I should keep or avoid?',
        priority: 'medium',
        when: !hasLogo && !hasBrand,
      },
      budget,
    )
  } else if (type === 'social') {
    missing.push(
      deadline,
      {
        title: 'Platforms',
        category: 'Scope',
        detail: 'The request does not confirm which social platforms the content is for.',
        why: 'Each platform needs different formats, dimensions and copy.',
        question: 'Which platforms are these for — Instagram, Facebook, LinkedIn, TikTok or something else?',
        priority: 'high',
        when: !/\b(instagram|facebook|linkedin|tiktok|youtube|twitter|x)\b/i.test(text),
      },
      {
        title: 'Number of posts',
        category: 'Scope',
        detail: 'The request does not say how many posts are needed.',
        why: 'Post count decides the workload, the content calendar and the price.',
        question: 'How many posts do you need, and over what period should they be published?',
        priority: 'high',
        when: !postCountStated,
      },
      {
        title: 'Content calendar',
        category: 'Scope',
        detail: 'The request does not describe the posting schedule or campaign period.',
        why: 'A schedule is needed to plan shooting, writing and approvals.',
        question: 'Should the posts follow a calendar (for example three per week for a month), or is this a one-off set?',
        priority: 'high',
        when: !hasCalendar,
      },
      {
        title: 'Assets and source material',
        category: 'Content & assets',
        detail: 'The request does not confirm who supplies product photos, footage or brand files.',
        why: 'The content can only be designed once the source material exists.',
        question: 'Do you have product photos and brand files ready, or should I plan a shoot or use stock?',
        priority: 'high',
        when: !hasPhotos && !hasLogo,
      },
      {
        title: 'Approval process',
        category: 'Responsibilities',
        detail: 'The request does not say who reviews and approves the posts.',
        why: 'Approvals decide how close to publishing the content can be finalised.',
        question: 'Who will review and approve each post, and how far in advance?',
        priority: 'medium',
        when: !hasApproval,
      },
      {
        title: 'Posting responsibility',
        category: 'Responsibilities',
        detail: 'The request does not say whether you publish the posts or the client does.',
        why: 'Publishing access, scheduling and captions need a clear owner.',
        question: 'Would you like me to schedule and publish, or will your team post the finished files?',
        priority: 'medium',
        when: true,
      },
      {
        title: 'Reporting',
        category: 'Definition of done',
        detail: 'The request does not say whether performance reporting is expected.',
        why: 'Reporting is extra work and needs access to the accounts.',
        question: 'Do you expect a performance report, and if so how often?',
        priority: 'low',
        when: true,
      },
      budget,
    )
  } else if (type === 'video') {
    missing.push(
      deadline,
      {
        title: 'Video length and aspect ratio',
        category: 'Scope',
        detail: 'The request does not state how long the video should be or where it will be shown.',
        why: 'Length and aspect ratio drive the edit, the shoot and the delivery time.',
        question: 'How long should the final video be, and where will it be published?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Footage ownership',
        category: 'Content & assets',
        detail: 'The request does not confirm who supplies the footage.',
        why: 'Editing cannot start without the source files and permission to use them.',
        question: 'Will you send the raw footage, or do you need me to shoot it as well?',
        priority: 'high',
        when: !/\b(i have|i'll send|we have|we'll send|footage)\b/i.test(text),
      },
      {
        title: 'Revisions and approval',
        category: 'Definition of done',
        detail: 'The request does not state how many edit rounds are included.',
        why: 'Edit rounds are time-consuming and need to be agreed up front.',
        question: 'How many rounds of changes should be included before final delivery?',
        priority: 'medium',
        when: !hasRevision,
      },
      {
        title: 'Output formats',
        category: 'Deliverables',
        detail: 'The request does not list the formats or versions needed.',
        why: 'Different platforms need different cuts, captions and aspect ratios.',
        question: 'Which formats do you need — for example a landscape master, a vertical cut and captioned versions?',
        priority: 'medium',
        when: true,
      },
      budget,
    )
  } else if (type === 'copywriting') {
    missing.push(
      deadline,
      {
        title: 'Word count or page count',
        category: 'Scope',
        detail: 'The request does not state the length of the copy.',
        why: 'Length decides the research and writing time.',
        question: 'How many pages or words do you need written?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Tone and audience',
        category: 'Design direction',
        detail: 'The request does not describe the voice or the reader.',
        why: 'Tone changes every sentence and cannot be guessed.',
        question: 'Who is the copy for, and how should it sound — for example warm, direct or formal?',
        priority: 'high',
        when: !items.some((i) => i.category === 'Design direction'),
      },
      {
        title: 'Source material',
        category: 'Content & assets',
        detail: 'The request does not confirm what information or interviews are available.',
        why: 'Accurate copy needs source material, not invention.',
        question: 'What information can I use — a product brief, a call, existing pages or notes?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Revisions and approval',
        category: 'Definition of done',
        detail: 'The request does not state how many revision rounds are included.',
        why: 'A clear revision limit keeps the work predictable.',
        question: 'How many rounds of edits should be included?',
        priority: 'medium',
        when: !hasRevision,
      },
      budget,
    )
  } else if (type === 'presentation') {
    missing.push(
      deadline,
      {
        title: 'Slide count',
        category: 'Scope',
        detail: 'The request does not state how many slides are needed.',
        why: 'Slide count determines the amount of content and design work.',
        question: 'How many slides do you need, and how long is the presentation?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Content and data',
        category: 'Content & assets',
        detail: 'The request does not confirm whether the content and numbers are ready.',
        why: 'The design cannot start without the substance of the deck.',
        question: 'Do you have the content and data ready, or should I help structure it?',
        priority: 'high',
        when: !hasCopy,
      },
      {
        title: 'Template and brand',
        category: 'Design direction',
        detail: 'The request does not say whether a template or brand guidelines must be followed.',
        why: 'Brand rules and existing templates shape every slide.',
        question: 'Should the deck follow an existing template or brand, or start from a new design?',
        priority: 'medium',
        when: !hasBrand,
      },
      budget,
    )
  } else if (type === 'marketing') {
    missing.push(
      deadline,
      {
        title: 'Channels',
        category: 'Scope',
        detail: 'The request does not confirm which channels the campaign will use.',
        why: 'Each channel needs different assets, copy and budget.',
        question: 'Which channels should the campaign cover, and which is the priority?',
        priority: 'high',
        when: true,
      },
      {
        title: 'Success measures',
        category: 'Definition of done',
        detail: 'The request does not define what the campaign should achieve.',
        why: 'Without a target, the campaign cannot be judged successful.',
        question: 'What result would make this campaign a success — for example sign-ups, sales or reach?',
        priority: 'high',
        when: !hasDone,
      },
      {
        title: 'Assets and budget split',
        category: 'Content & assets',
        detail: 'The request does not confirm which creative assets exist or how budget is split.',
        why: 'Media spend and production budget are separate decisions.',
        question: 'What assets already exist, and how much of the budget is for media versus production?',
        priority: 'medium',
        when: true,
      },
      budget,
    )
  } else {
    missing.push(
      deadline,
      {
        title: 'Deliverables detail',
        category: 'Scope',
        detail: 'The request does not describe the specific outputs expected.',
        why: 'A clear deliverable list is the basis of the scope and the quote.',
        question: 'What exactly should be delivered at the end of the project?',
        priority: 'high',
        when: deliverables.length === 0,
      },
      {
        title: 'Definition of done',
        category: 'Definition of done',
        detail: 'The request does not define what “finished” means.',
        why: 'An agreed finish line protects both sides.',
        question: 'What does “done” look like for you?',
        priority: 'high',
        when: !hasDone,
      },
      {
        title: 'Approval process',
        category: 'Responsibilities',
        detail: 'The request does not say who signs off the work.',
        why: 'A named approver keeps decisions moving.',
        question: 'Who will review and sign off the final work?',
        priority: 'medium',
        when: !hasApproval,
      },
      budget,
    )
  }

  const hasPurpose =
    /\b(?:to (?:sell|showcase|promote|generate|attract|book|take|accept|increase|grow|launch|inform|share|display)|so (?:that )?(?:customers|clients|people) can|help (?:people|customers|clients)|goal|objective|aim)\b/i.test(
      text,
    )
  const hasAudience =
    /\b(?:audience|target (?:market|customer|user)|for (?:my|our) (?:customers|clients|students|users|members|patients|guests)|customers|clients|visitors)\b/i.test(
      text,
    )
  const hasOwnership = /\b(?:own|ownership|usage rights|source files|licen[cs]e|handover|hand over)\b/i.test(text)
  const hasPaymentTerms = /\b(?:deposit|advance payment|milestone|invoice|payment terms|50%|half upfront)\b/i.test(text)
  const hasBudgetCoverage = /\b(?:includes?|including|excludes?|excluding)\b[^.!?\n]{0,40}\b(?:hosting|domain|content|taxes|maintenance)\b/i.test(text)

  missing.push(
    {
      title: 'Project goal',
      category: 'Scope',
      detail: 'The request does not state the result the project should achieve.',
      why: 'Without a goal, scope choices and success cannot be judged.',
      question: 'What should this project achieve — for example more orders, enquiries, sign-ups or sales?',
      priority: 'high',
      when: !hasPurpose,
    },
    {
      title: 'Audience',
      category: 'Scope',
      detail: 'The request does not describe who the work is for.',
      why: 'Design, tone and features depend on who will use the result.',
      question: 'Who is the main audience, and what do they need to do?',
      priority: 'medium',
      when: !hasAudience,
    },
    {
      title: 'Ownership and usage rights',
      category: 'Definition of done',
      detail: 'The request does not say who owns the final files, code and accounts.',
      why: 'Ownership decides what the client can reuse or change after handover.',
      question: 'After handover, who should own the files, code and accounts, and how may the work be used?',
      priority: 'low',
      when:
        !hasOwnership &&
        !items.some((item) => /usage rights|ownership/i.test(item.title)) &&
        !missing.some((item) => /usage rights|ownership/i.test(item.title)),
    },
    {
      title: 'Payment terms',
      category: 'Budget',
      detail: 'The request states a budget but not when or how it is paid.',
      why: 'A deposit or milestone schedule sets when work can start and protects both sides.',
      question: 'What payment schedule works for you — for example a deposit and a final payment on launch?',
      priority: 'medium',
      when: hasBudget && !hasPaymentTerms,
    },
    {
      title: 'Budget coverage',
      category: 'Budget',
      detail: 'The request does not say what the budget includes.',
      why: 'Design, build, hosting, content and taxes all change the total cost.',
      question: 'Does the budget include design, development, hosting, domain, content and taxes?',
      priority: 'high',
      when: hasBudget && !hasBudgetCoverage,
    },
  )

  for (const spec of missing) {
    if (!spec.when) continue
    add({
      title: spec.title,
      status: 'missing',
      category: spec.category,
      detail: spec.detail,
      quote: null,
      why: spec.why,
      question: spec.question,
      priority: spec.priority,
      confidence: 'high',
    })
  }

  // Contradictions are surfaced as high-priority Unclear points. The existing
  // cards already have a quote, a reason and a client question, so no UI change
  // is needed to make them visible.
  for (const conflict of detectConflicts(text, items)) {
    add({
      title: conflict.title,
      status: 'unclear',
      category: 'Scope',
      detail: conflict.detail,
      quote: conflict.quote,
      quoteStart: conflict.quoteStart,
      quoteEnd: conflict.quoteEnd,
      why: conflict.why,
      question: conflict.question,
      priority: 'high',
      confidence: 'medium',
    })
  }

  /* ---------------------------------------------------------------- *
   * 8b. The user's own checks, run after core extraction.
   *
   * With no templates this block does nothing, so the audit is unchanged.
   * Missing custom items come first; Verified ones keep the core order and
   * follow it. The pass is deterministic and never adds a quote of its own.
   * ---------------------------------------------------------------- */
  if (customRules.length > 0) {
    const customItems = runCustomRules({
      text,
      projectType: type,
      templates: customRules,
      coreItems: items.map((item) => ({ title: item.title, category: item.category })),
    })
    const customMissing = customItems.filter((item) => item.status === 'missing')
    const customVerified = customItems.filter((item) => item.status !== 'missing')
    if (customMissing.length > 0) items.unshift(...customMissing)
    if (customVerified.length > 0) items.push(...customVerified)
  }

  /* ---------------------------------------------------------------- *
   * 9. Questions, prioritized by impact
   * ---------------------------------------------------------------- */
  const qCategory = (category: string) => {
    if (category === 'Design direction') return 'Design'
    if (category === 'Content & assets') return 'Content'
    if (category === 'Timeline') return 'Timeline'
    if (category === 'Budget') return 'Budget'
    if (category === 'Definition of done' || category === 'Responsibilities') return 'Approval'
    if (category === 'Technical') return 'Technical'
    return 'Scope'
  }

  const questions: ClientQuestion[] = []
  const questionSeen = new Set<string>()
  const questionTokens: Set<string>[] = []
  const STOP_WORDS = new Set(['that', 'this', 'with', 'will', 'what', 'have', 'should', 'would', 'there', 'your', 'from', 'they', 'them', 'been', 'when', 'which', 'does', 'need', 'want', 'into', 'also', 'must', 'each', 'first', 'version', 'about', 'after', 'before'])
  const keywords = (value: string) =>
    new Set(
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word)),
    )
  /**
   * Two questions that only reword each other waste the client's attention, so
   * a question is dropped when it shares at least 80% of its keywords with one
   * already asked. Exact duplicates are dropped first.
   */
  const isDuplicateQuestion = (value: string) => {
    const tokens = keywords(value)
    if (tokens.size === 0) return true
    return questionTokens.some((existing) => {
      let shared = 0
      for (const token of tokens) if (existing.has(token)) shared++
      return shared / Math.min(tokens.size, existing.size) >= 0.8
    })
  }
  const pushQuestion = (q: Omit<ClientQuestion, 'id' | 'answered' | 'answer'>) => {
    const key = q.question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (!key || questionSeen.has(key) || isDuplicateQuestion(q.question)) return
    questionSeen.add(key)
    questionTokens.push(keywords(q.question))
    questions.push({ id: id('q'), answered: false, answer: '', ...q })
  }

  for (const item of items) {
    if (!item.question) continue
    pushQuestion({
      question: item.question,
      reason: item.why ?? item.detail,
      priority: item.priority,
      category: qCategory(item.category),
      related: item.title,
    })
  }

  questions.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])

  /* ---------------------------------------------------------------- *
   * 10. Stats and brief
   * ---------------------------------------------------------------- */
  // The Deliverables count matches the deliverables checklist the brief ships
  // with, so the two never disagree about how many deliverables were identified.
  const checklist = buildChecklist({ items, type, hasPhotos, hasCopy, orderingMentioned: orderingMentioned && !paymentConfirmed })
  const stats: Stats = {
    confirmed: items.filter((i) => i.status === 'confirmed').length,
    unclear: items.filter((i) => i.status === 'unclear').length,
    missing: items.filter((i) => i.status === 'missing').length,
    deliverables: checklist.length,
    questions: questions.length,
  }
  // Documented weighted score: see scoreReadiness in src/lib/readiness.ts.
  const { readiness, readinessLabel } = scoreReadiness(items)
  const openDecisions = questions.filter((q) => q.priority === 'high').length

  const subject = deliverables.length
    ? deliverables.map((d) => d.title.toLowerCase()).join(' and ')
    : label.toLowerCase()

  const analysis: Analysis = {
    projectType: type,
    projectLabel: label,
    summary: `${subject.charAt(0).toUpperCase()}${subject.slice(1)} request${sectorNoun ? ` for a ${sectorNoun}` : ''}. ${stats.confirmed} details are confirmed, ${stats.unclear} ${stats.unclear === 1 ? 'needs' : 'need'} clarification and ${stats.missing} important ${stats.missing === 1 ? 'decision is' : 'decisions are'} missing from the request.`,
    items,
    stats,
    readiness,
    readinessLabel,
    openDecisions,
  }

  const brief = buildBrief({ items, type, label, sector: sectorNoun, stats, questions, text })

  // The fingerprint lets the app tell the freelancer when their checks have
  // changed since this audit ran. It is absent when no checks were supplied.
  const draft: Draft = { analysis, brief, checklist, questions }
  if (customRules.length > 0) draft.customSignature = checkSignature(type, customRules)
  return draft
}

/* ------------------------------------------------------------------ *
 * Brief generation
 * ------------------------------------------------------------------ */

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

function buildBrief(input: {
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

function buildChecklist(input: {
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
