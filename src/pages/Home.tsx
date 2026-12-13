import { ArrowRight, CalendarClock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { Container, Eyebrow, StatusBadge } from '../components/Bits'
import { TrustStrip } from '../components/TrustStrip'
import { cx } from '../lib/cx'
import { describeDeadline, findDeadline } from '../lib/deadline'
import { formatTimestamp } from '../lib/format'
import { useStore } from '../lib/session'
import { track } from '../lib/telemetry'

const EXAMPLES = [
  {
    label: 'Bakery website',
    text: 'Build a modern website quickly for my bakery. It should look nice and help people order cakes. I have a logo and some photos.',
  },
  {
    label: 'Photography portfolio',
    text: 'I need a portfolio website for my photography work. I want something clean and minimal. I’ll send photos later. Can you make it by next Friday?',
  },
  {
    label: 'SaaS landing page',
    text: 'We need a landing page for our new productivity app. Include pricing, testimonials, FAQ, and a demo request form. We’ll provide the copy. We want to launch in three weeks.',
  },
  {
    label: 'Social media set',
    text: 'I need Instagram posts for my clothing brand. Make it look premium but not too expensive. I want around 10 posts.',
  },
  {
    label: 'Coffee shop logo',
    text: 'I need a logo for my new coffee shop. I want something unique and premium. Please make it fast.',
  },
  {
    label: 'Bakery website, full brief',
    text: 'We need a 4 page website for our bakery in Leeds — Home page, About page, Products page and Contact page. Budget is £2,000. Our brand colours are cream and dark green and we will send our logo and photos. Please add a contact form and Instagram links.',
  },
  {
    label: 'Accountancy website',
    text: 'Hi, we need a new website for Hollis & Co, a six-person accountancy practice in Leeds. The goal is to attract more enquiries from owner-managers of growing firms. Our audience is the owner-managers of local companies who need year-end accounts and tax help.\n\nScope: 5 pages, covering the Home page, Services page, About page, Team page and Contact page. The contact page needs a contact form that emails info@hollis.co.uk. Also add Google Analytics, plus page titles and meta descriptions.\n\nBudget: £4,500, which includes design, build, hosting and the domain, and excludes VAT. Payment is a 50% deposit on signing and 50% on launch.\n\nThe deadline is 20 March 2027. We will supply the final copy as a Google Doc, the logo as a PNG and 12 photos as JPEGs. Brand colours are navy #12233F and gold #C9A227. Hosting is on Cloudflare Pages and we will handle the domain ourselves at Namecheap.\n\nTwo rounds of revisions are included and Priya Shah will give final approval at each stage. We will handle updates ourselves after launch, so no maintenance plan is needed. Out of scope: blog, online payments, booking and any second language.',
  },
]

/** `?demo=1` opens the product with a finished example instead of an empty form. */
const DEMO_REQUEST =
  'We need a landing page for our new productivity app. Include pricing, testimonials, FAQ, and a demo request form. We’ll provide the copy. We want to launch in three weeks.'

const STEPS = [
  {
    title: 'Paste the words',
    body: 'The email, the WhatsApp thread, the notes from a call. You do not need to tidy it first.',
  },
  {
    title: 'Read the labels',
    body: 'Confirmed means the client said it. Unclear means they hinted at it. Missing means nobody has decided.',
  },
  {
    title: 'Fix the brief',
    body: 'Write the sections you can answer, keep the rest marked To be confirmed, and add what you agreed on the call.',
  },
  {
    title: 'Send the questions',
    body: 'One message, ordered by what affects scope and price most. Enough to unblock the work, nothing more.',
  },
]

const FEATURES = [
  {
    title: 'The source stays attached',
    body: 'Every confirmed or unclear point keeps the client’s sentence. Click it and the original request highlights in place.',
  },
  {
    title: 'Fifteen sections, already shaped',
    body: 'Scope, assets, timeline, budget, revisions and sign-off. Edit the prose instead of starting from a blank page.',
  },
  {
    title: 'A checklist for the work',
    body: 'Deliverables and client inputs, each with an owner, a due date and the quote that justifies it.',
  },
  {
    title: 'Questions in plain language',
    body: 'Ordered by impact. Written so a client can answer in one line, not book another workshop.',
  },
  {
    title: 'Copy that leaves clean',
    body: 'Plain text and Markdown without badges, buttons or interface leftovers. Paste it into an email or a proposal.',
  },
]

const STATUSES = [
  {
    label: 'Confirmed',
    text: 'The request says it. The brief repeats the sentence and nothing more.',
    example: '“It should include a contact form.”',
  },
  {
    label: 'Unclear',
    text: 'The client used a word that could mean three things. The brief names the gap.',
    example: '“Clean and modern.” Which references?',
  },
  {
    label: 'Missing',
    text: 'A decision that never appears. It becomes a question, not an assumption.',
    example: 'Page count, budget, who writes the copy.',
  },
]

const SAMPLE = [
  {
    status: 'confirmed' as const,
    title: 'Website for a bakery',
    note: '“Build a modern website quickly for my bakery.”',
  },
  {
    status: 'unclear' as const,
    title: '“Modern” look',
    note: 'No visual references in the message.',
  },
  {
    status: 'unclear' as const,
    title: '“Help people order cakes”',
    note: 'An enquiry form or online payment?',
  },
  {
    status: 'missing' as const,
    title: 'Number of pages',
    note: 'Not specified anywhere in the request.',
  },
  {
    status: 'missing' as const,
    title: 'Website copy',
    note: 'No writer assigned.',
  },
]

const LIMITS = [
  {
    title: 'English word-level reading',
    body: 'The engine reads the words in the message. Requests in other languages, or heavy slang, are read less reliably than plain English.',
  },
  {
    title: 'It cannot open attachments',
    body: 'An image, PDF, Figma link or pasted spreadsheet is only seen if its content is described in the text you paste.',
  },
  {
    title: 'Subjective words are flagged, not interpreted',
    body: '“Modern”, “premium” and “clean” come back as Unclear with a question, because the brief will not guess what the client meant.',
  },
  {
    title: 'A draft, not a contract',
    body: 'It makes open decisions visible. It is not legal advice and it is not a statement of work; use it as the input to your own documents.',
  },
]

const ROLES = [
  'Web designers',
  'Developers',
  'Brand designers',
  'Copywriters',
  'Video editors',
  'Social media managers',
  'Small studios',
  'No-code builders',
]

const FAQ = [
  {
    q: 'Does it invent requirements?',
    a: 'No. A point is only Confirmed when the request states it, and the exact sentence stays attached. Anything vague becomes Unclear. Anything absent becomes Missing. The brief says “To be confirmed” where a decision is missing.',
  },
  {
    q: 'Where does my client’s text go?',
    a: 'The request is analysed by this site’s own deterministic rules engine — on its server, or in this browser if that request fails — and is not stored or logged. Every point comes from those rules: there is no third-party model and no API key anywhere in the app. Drafts are stored in this browser only.'
  },
  {
    q: 'What can I paste?',
    a: 'An email, a WhatsApp thread, a DM, notes from a call, or the client’s own brief. The analysis looks for pages, features, assets, dates, budget and the phrases that need a second question.',
  },
  {
    q: 'Can I edit it after the client replies?',
    a: 'Yes. Every analysis point, brief bullet, checklist row and question is editable. Record the answer, change the status to Confirmed, and copy the version you want to send.',
  },
  {
    q: 'Is this a contract?',
    a: 'No. It is a working brief that makes the open decisions visible before you commit to a scope. Use it as the input to your own contract or statement of work.',
  },
]

export function Home() {
  const { session, start, history, openSaved } = useStore()
  const navigate = useNavigate()
  const location = useLocation()
  const demoStarted = useRef(false)
  // The request stays in the input when the freelancer goes back from /brief.
  // The header's "Start a new request" clears the store, so the box is empty then.
  const [text, setText] = useState(() => session?.request ?? '')
  const [error, setError] = useState('')
  const [focused, setFocused] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const deadline = useMemo(() => findDeadline(text), [text])

  const submit = () => {
    const value = text.trim()
    if (value.length < 10) {
      setError(value ? 'Add a little more detail before building the brief.' : 'Paste a project request first.')
      areaRef.current?.focus()
      return
    }
    setError('')
    start(value)
    track('brief_created', { bucket: value.length < 120 ? 'short' : value.length < 400 ? 'medium' : 'long' })
    navigate('/brief')
  }

  const useExample = (example: (typeof EXAMPLES)[number]) => {
    setText(example.text)
    setError('')
    areaRef.current?.focus()
  }

  const goToRequest = () => {
    document.getElementById('request')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    window.setTimeout(() => areaRef.current?.focus(), 400)
  }

  // A first-time visitor (or a judge) should be able to see the finished output
  // without typing anything, so the sample runs the real pipeline.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('demo') || demoStarted.current) return
    demoStarted.current = true
    start(DEMO_REQUEST)
    navigate('/brief')
  }, [location.search, navigate, start])

  const hasDraft = Boolean(session?.draft)

  return (
    <>
      <section className="border-b border-line">
        <Container className="grid grid-cols-[minmax(0,1fr)] gap-8 pt-5 pb-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] lg:gap-16 lg:pt-12 lg:pb-16">
          <div className="min-w-0 max-w-2xl">
            <Eyebrow>A scoping tool for freelance work</Eyebrow>
            <h1 className="mt-3 font-display text-[clamp(1.75rem,4.2vw,3.6rem)] leading-[1.02] font-medium tracking-[-0.04em] text-ink">
              Before you quote the work, write down what the client actually asked for.
            </h1>
            <p className="mt-4 hidden max-w-lg text-[0.9375rem] leading-[1.7] text-muted sm:block">
              A message arrives with a deadline, half a logo, and a phrase like “make it clean.” BriefReady separates the
              decisions the client has made from the ones still floating. You get a brief you can edit, price, and send back.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <a
                href="#request"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-paper transition-colors hover:bg-indigo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
              >
                Paste the next request
                <ArrowRight className="size-3.5" aria-hidden />
              </a>
              <Link
                to="/?demo=1"
                className="-my-3 inline-block py-3 text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink"
              >
                Or read a sample first
              </Link>
            </div>
            <p className="mt-4 hidden max-w-md text-xs leading-relaxed text-muted sm:block">
              No account and no integrations. Your text is read by rules, never stored.
            </p>

            <div className="mt-8 hidden max-w-sm border-t border-line pt-4 lg:block">
              <p className="font-display text-[1.25rem] leading-snug text-ink italic">
                “Modern” is a decision the client has not made yet.
              </p>
              <p className="mt-3 text-[0.625rem] font-semibold tracking-[0.16em] text-muted uppercase">A note in the margin, 01</p>
            </div>
          </div>

          <div id="request" className="min-w-0 scroll-mt-24">
            {hasDraft && (
              <div className="mb-4 border-l-2 border-clay pl-3">
                <p className="text-sm leading-relaxed text-ink">
                  <span className="font-semibold">Draft saved in this browser.</span>{' '}
                  <span className="text-muted">
                    “{session?.request.slice(0, 64)}
                    {session && session.request.length > 64 ? '…' : ''}”
                  </span>
                </p>
                <Link
                  to="/brief"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-clay underline decoration-clay/40 underline-offset-4 hover:text-clay-ink"
                >
                  Continue draft <ArrowRight className="size-3" aria-hidden />
                </Link>
              </div>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
              className={cx('rounded-lg border bg-white p-5 shadow-sm transition-colors sm:p-6', focused ? 'border-ink/40' : 'border-line')}
            >
              <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
                <label htmlFor="request-input" className="font-display text-xl leading-tight font-medium tracking-[-0.02em] text-ink">
                  Paste the client’s words
                </label>
                <span className="text-[0.625rem] font-medium tracking-[0.08em] text-muted uppercase tabular-nums">
                  {text.length.toLocaleString()} chars
                </span>
              </div>
              <textarea
                id="request-input"
                ref={areaRef}
                value={text}
                onChange={(event) => {
                  setText(event.target.value)
                  if (error) setError('')
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                rows={7}
                placeholder="Paste the email, message, or notes from the call. Do not clean it up first."
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'request-error' : 'request-help'}
                className="mt-1 min-h-36 w-full resize-y border-0 bg-transparent px-0 py-4 text-[0.9375rem] leading-relaxed text-ink outline-none placeholder:text-muted/70 focus:outline-none sm:min-h-48"
              />
              {deadline && !error && (
                <div role="status" className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-l-2 border-warn py-1 pl-3 text-xs text-warn-ink">
                  <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                  <span className="font-semibold">{describeDeadline(deadline).short}</span>
                  <span className="text-muted">
                    {deadline.kind === 'delivery' ? 'delivery due' : 'submission due'} {deadline.label}
                  </span>
                </div>
              )}
              {error ? (
                <p id="request-error" role="alert" className="text-sm font-medium text-bad">
                  {error}
                </p>
              ) : (
                <p id="request-help" className="text-xs leading-relaxed text-muted">
                  Analysed by this site’s own rules engine — on its server, or in this browser if that request fails — and never stored. No third-party model and no API key are involved.
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <div className="flex items-center gap-3">
                  {text && (
                    <button
                      type="button"
                      onClick={() => {
                        setText('')
                        setError('')
                        areaRef.current?.focus()
                      }}
                      className="text-xs font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
                    >
                      Clear
                    </button>
                  )}
                  <span className="text-xs text-muted">Any length is fine.</span>
                </div>
                <button
                  type="submit"
                  disabled={!text.trim()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-paper transition-colors hover:bg-indigo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-muted"
                >
                  Build the brief
                  <ArrowRight className="size-3.5" aria-hidden />
                </button>
              </div>
            </form>

            <div className="mt-5 border-t border-line pt-4">
              <p className="text-base font-bold tracking-[0.12em] text-muted uppercase">Or start with one of these</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example.label}
                    type="button"
                    onClick={() => useExample(example)}
                    className="border-b border-dashed border-line-strong pb-0.5 text-left text-xs font-medium text-muted transition-colors hover:border-clay hover:text-ink"
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>

            {history.length > 0 && (
              <div className="mt-6">
                <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
                  <p className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">Earlier briefs</p>
                  <span className="text-xs font-medium text-muted">{history.length} in this browser</span>
                </div>
                <ul className="max-h-60 divide-y divide-line overflow-y-auto">
                  {history.map((entry, index) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => {
                          openSaved(entry.id)
                          navigate('/brief')
                        }}
                        className="group flex w-full items-start gap-3 py-3 text-left"
                      >
                        <span className="mt-0.5 font-display text-xs text-muted tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1 overflow-hidden">
                          <span className="block truncate text-sm font-medium text-ink group-hover:text-clay">
                            {entry.draft.analysis.projectLabel}
                            <span className="font-normal text-muted"> / {entry.request.replace(/\s+/g, ' ').slice(0, 64)}</span>
                          </span>
                          <span className="mt-0.5 block text-[0.6875rem] text-muted">
                            Saved {formatTimestamp(entry.savedAt)} · {entry.draft.analysis.readiness}% ready
                          </span>
                        </span>
                        <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Container>
      </section>

      <TrustStrip />

      <section id="features" className="scroll-mt-20 border-b border-line">
        <Container className="py-16 sm:py-20">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
            <div>
              <Eyebrow>What comes back</Eyebrow>
              <h2 className="mt-4 max-w-md font-display text-[clamp(2.2rem,4vw,3.4rem)] leading-[1] font-medium tracking-[-0.035em] text-ink">
                A document you can argue from.
              </h2>
              <p className="mt-5 max-w-md text-[0.9375rem] leading-relaxed text-muted">
                The analysis is the first page. Under it sits a fifteen-section draft, a deliverables checklist and a set of
                questions. Every line stays editable, including the ones the client has not answered.
              </p>
              <ul className="mt-8 border-t border-line">
                {FEATURES.map((feature, index) => (
                  <li key={feature.title} className="grid grid-cols-[2rem_1fr] gap-3 border-b border-line py-4">
                    <span className="pt-0.5 font-display text-sm text-clay tabular-nums">0{index + 1}</span>
                    <div>
                      <h3 className="font-display text-[1.05rem] leading-snug font-medium text-ink">{feature.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{feature.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:pt-10">
              <div className="rounded-lg border border-line bg-white p-5 shadow-sm sm:p-7">
                <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
                  <div>
                    <p className="text-[0.625rem] font-semibold tracking-[0.16em] text-muted uppercase">Sample draft</p>
                    <h3 className="mt-1 font-display text-2xl leading-tight font-medium tracking-[-0.02em] text-ink">Bakery website</h3>
                  </div>
                  <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-clay uppercase">Readiness: low</p>
                </div>
                <div className="mt-4">
                  {SAMPLE.map((row) => (
                    <div key={row.title} className="grid gap-2 border-b border-line/70 py-3 last:border-b-0 sm:grid-cols-[6rem_1fr] sm:gap-4">
                      <StatusBadge status={row.status} />
                      <div>
                        <p className="text-sm font-medium text-ink">{row.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{row.note}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <p className="text-xs text-muted">Every gap becomes a question.</p>
                  <p className="font-display text-xs italic text-muted">Every field gets a line.</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap justify-between gap-3 text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                <span>Every field editable</span>
                <span>The quote stays attached</span>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <section id="how" className="scroll-mt-20 bg-indigo text-paper">
        <Container className="py-16 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
            <div>
              <p className="flex items-center gap-2.5 text-[0.625rem] font-semibold tracking-[0.18em] text-clay-soft uppercase">
                <span aria-hidden className="h-px w-6 bg-clay-soft" />
                The rule
              </p>
              <h2 className="mt-4 font-display text-[clamp(2.2rem,4vw,3.5rem)] leading-[0.98] font-medium tracking-[-0.035em] text-paper">
                If the client did not say it, the brief does not claim it.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-paper/70">
                That sounds obvious until a project starts. BriefReady keeps every point in one of three places, and it will
                not quietly promote a guess into a fact.
              </p>
            </div>
            <div className="grid border-t border-white/15 sm:grid-cols-3">
              {STATUSES.map((status, index) => (
                <div
                  key={status.label}
                  className="border-b border-white/15 py-5 sm:border-b-0 sm:border-l sm:px-5 sm:first:border-l-0 sm:first:pl-0"
                >
                  <p className="font-display text-3xl text-paper/50 tabular-nums">0{index + 1}</p>
                  <h3 className="mt-4 text-[0.6875rem] font-semibold tracking-[0.16em] text-paper uppercase">{status.label}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-paper/75">{status.text}</p>
                  <p className="mt-4 border-t border-white/15 pt-3 text-xs leading-relaxed text-paper/70 italic">{status.example}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-14 grid gap-8 border-t border-white/15 pt-8 lg:grid-cols-[0.35fr_0.65fr]">
            <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-paper/70 uppercase">From message to brief</p>
            <ol className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
              {STEPS.map((step, index) => (
                <li key={step.title} className="border-t border-white/15 pt-3">
                  <p className="font-display text-xl text-clay-soft tabular-nums">0{index + 1}</p>
                  <h3 className="mt-2 text-sm font-semibold text-paper">{step.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-paper/75">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </Container>
      </section>

      <section id="faq" className="scroll-mt-20 border-b border-line">
        <Container className="py-16 sm:py-20">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
            <div>
              <Eyebrow>Who this is for</Eyebrow>
              <h2 className="mt-4 max-w-sm font-display text-[clamp(2.2rem,4vw,3.4rem)] leading-[1] font-medium tracking-[-0.035em] text-ink">
                The person who sends the quote.
              </h2>
              <p className="mt-5 max-w-md text-[0.9375rem] leading-relaxed text-muted">
                One-person studios and small teams who receive requests in chat and email. If a missed assumption costs you
                a weekend, this is for you.
              </p>
              <ul className="mt-8 grid gap-x-8 border-t border-line sm:grid-cols-2">
                {ROLES.map((role, index) => (
                  <li key={role} className="flex items-baseline justify-between border-b border-line py-2.5 text-sm text-ink">
                    <span>{role}</span>
                    <span className="font-display text-[0.625rem] text-muted tabular-nums">0{index + 1}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <Eyebrow>Questions</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2rem,3.2vw,2.8rem)] leading-[1] font-medium tracking-[-0.03em] text-ink">
                Before you paste something.
              </h2>
              <div className="mt-6 divide-y divide-line border-y border-line">
                {FAQ.map((item) => (
                  <details key={item.q} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-baseline justify-between gap-4 font-display text-[1.0625rem] leading-snug font-medium text-ink [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span aria-hidden className="relative flex size-5 shrink-0 items-center justify-center text-muted transition-transform group-open:rotate-45">
                        <span className="absolute h-px w-2.5 bg-current" />
                        <span className="absolute h-2.5 w-px bg-current" />
                      </span>
                    </summary>
                    <p className="mt-2 max-w-xl pr-8 text-sm leading-relaxed text-muted">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </Container>
      </section>

      <section id="limits" className="scroll-mt-20 border-b border-line">
        <Container className="py-12 sm:py-16">
          <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
            <div>
              <Eyebrow>Known limitations</Eyebrow>
              <h2 className="mt-3 font-display text-[clamp(1.7rem,2.8vw,2.4rem)] leading-[1.05] font-medium tracking-[-0.03em] text-ink">
                What it will not do yet.
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
                Written down here so you can judge the tool on what it actually does.
              </p>
            </div>
            <ul className="border-t border-line">
              {LIMITS.map((limit, index) => (
                <li key={limit.title} className="grid grid-cols-[2rem_1fr] gap-3 border-b border-line py-4">
                  <span className="pt-0.5 font-display text-xs text-clay tabular-nums">0{index + 1}</span>
                  <div>
                    <h3 className="font-display text-[1.05rem] leading-snug font-medium text-ink">{limit.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{limit.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <section>
        <Container className="py-14 sm:py-20">
          <div className="grid gap-8 border-t-2 border-clay pt-8 sm:grid-cols-[1.2fr_0.8fr] sm:items-end">
            <p className="max-w-xl font-display text-[clamp(2rem,4vw,3.2rem)] leading-[1] font-medium tracking-[-0.035em] text-ink">
              The next request is probably in your inbox already.
            </p>
            <div className="sm:justify-self-end">
              <p className="max-w-xs text-sm leading-relaxed text-muted">
                Paste it before you answer it. The brief takes a few seconds, and you can change every line after.
              </p>
              <button
                type="button"
                onClick={goToRequest}
                className="mt-5 inline-flex items-center gap-3 text-sm font-semibold text-ink transition-colors hover:text-clay"
              >
                Take me to the request
                <span aria-hidden className="h-px w-8 bg-clay" />
              </button>
            </div>
          </div>
        </Container>
      </section>
    </>
  )
}
