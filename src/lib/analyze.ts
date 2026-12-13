import { detectConflicts } from './conflicts'
import { runCustomRules } from './customRules'
import { checkSignature } from './customTemplates'
import { findDateMentions } from './deadline'
import { scoreReadiness } from './readiness'
import { ambiguityRules } from './rules/ambiguity'
import { LABELS, LOGO_INTENT, ORDERING_RE, PAYMENT_RE, PRIORITY_ORDER, PROVIDE_RE, SECTOR_NOUN, SECTOR_RE, classifyMention, detectType, sentenceAround, splitSentences, type Rule } from './rules/detection'
import { buildBrief, buildChecklist } from './rules/draft'
import { missingDecisions } from './rules/missingDecisions'
import type { Analysis, ClientQuestion, CustomDecisionTemplate, Draft, ExtractedItem, Stats } from './types'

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

  for (const rule of ambiguityRules(text, items)) {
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

  const missing = missingDecisions({
    text,
    type,
    items,
    deliverables,
    features,
    content,
    hasPhotos,
    hasCopy,
    hasLogo,
    hasBrand,
    hasHosting,
    hasRevision,
    hasApproval,
    hasDone,
    hasSupport,
    hasBudget,
    hasFirmDeadline,
    hasConfirmedPageCount,
    confirmedPageCount,
    pageCountStated,
    postCountStated,
    hasCalendar,
    paymentConfirmed,
  })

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
