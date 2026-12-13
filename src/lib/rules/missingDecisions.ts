/**
 * The decisions the request never makes: deadline, budget, page count, content
 * ownership, approval and so on. The list changes with the project type, so a
 * logo brief is not asked for a page count.
 *
 * Pure: it reads the request, the extracted items and the flags the caller has
 * already computed, and returns the missing decisions in display order.
 */
import type { ExtractedItem, Priority, ProjectType } from '../types'

type MissingSpec = {
  title: string
  category: string
  detail: string
  why: string
  question: string
  priority: Priority
  when: boolean
}

type MissingContext = {
  text: string
  type: ProjectType
  items: ExtractedItem[]
  deliverables: ExtractedItem[]
  features: ExtractedItem[]
  content: ExtractedItem[]
  hasPhotos: boolean
  hasCopy: boolean
  hasLogo: boolean
  hasBrand: boolean
  hasHosting: boolean
  hasRevision: boolean
  hasApproval: boolean
  hasDone: boolean
  hasSupport: boolean
  hasBudget: boolean
  hasFirmDeadline: boolean
  hasConfirmedPageCount: boolean
  confirmedPageCount: number
  pageCountStated: boolean
  postCountStated: boolean
  hasCalendar: boolean
  paymentConfirmed: boolean
}

export function missingDecisions(ctx: MissingContext): MissingSpec[] {
  const { text, type, items, deliverables, features, content, hasPhotos, hasCopy, hasLogo, hasBrand, hasHosting, hasRevision, hasApproval, hasDone, hasSupport, hasBudget, hasFirmDeadline, hasConfirmedPageCount, confirmedPageCount, pageCountStated, postCountStated, hasCalendar, paymentConfirmed } = ctx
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

  return missing
}
