import { ArrowLeft, ChevronDown, Download, FileCode, FileDown, FileText, ListChecks, Printer, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { Container, CopyButton, Meter } from '../components/Bits'
import { HeaderSlot } from '../components/HeaderSlot'
import { ShareAnswerPanel } from '../components/answer/ShareAnswerPanel'
import { AnalysisPanel } from '../components/results/AnalysisPanel'
import { BriefEditor } from '../components/results/BriefEditor'
import { ChecklistPanel } from '../components/results/ChecklistPanel'
import { ClientMenu } from '../components/share/ClientMenu'
import { DeadlineBanner } from '../components/results/DeadlineBanner'
import { OriginalPanel, type Citation } from '../components/results/OriginalPanel'
import { QuestionsPanel } from '../components/results/QuestionsPanel'
import { CustomCheckNotices } from '../components/templates/CustomCheckNotices'
import { TemplateManager } from '../components/templates/TemplateManager'
import { useToast } from '../components/Toast'
import { analyzeRequest } from '../lib/analyze'
import { downloadPdf, downloadText } from '../lib/clipboard'
import { checkSignature, validateTemplates } from '../lib/customTemplates'
import { cx } from '../lib/cx'
import { findDeadline } from '../lib/deadline'
import { recount } from '../lib/draft'
import { entryPath, openedByUrl } from '../lib/entryRoute'
import { menuPositionFor, type MenuPosition } from '../lib/menuPosition'
import { EDIT_LIMITS } from '../lib/editTypes'
import { briefToMarkdown, formatTimestamp, safeFilename } from '../lib/format'
import { useStore } from '../lib/session'
import type { Brief as BriefModel, CustomDecisionTemplate, Draft, ExtractedItem } from '../lib/types'

const ANALYZE_TIMEOUT_MS = 20_000

/** One check per document load, shared by every mount of this page. */
let entryChecked = false

type IgnoredCheck = { id: string; reason: string }

type AnalysisOutcome = { draft: Draft; ignored: IgnoredCheck[] }

/**
 * Ask the Worker first, so the assumption guard runs server-side. Any network
 * error, timeout, non-2xx response or malformed payload falls back to the
 * bundled deterministic engine, which is always available offline.
 *
 * The freelancer's own checks travel as one optional field in the request the
 * page already makes. With none, the body is exactly what it was before.
 */
async function analyzeWithFallback(
  request: string,
  customRules: readonly CustomDecisionTemplate[],
): Promise<AnalysisOutcome> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS)
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request, ...(customRules.length > 0 ? { customRules } : {}) }),
      signal: controller.signal,
    })
    if (response.ok) {
      const payload = (await response.json()) as { draft?: Draft; customIgnored?: IgnoredCheck[] }
      if (payload?.draft?.analysis && payload.draft.brief) {
        return { draft: payload.draft, ignored: payload.customIgnored ?? [] }
      }
    }
  } catch {
    /* offline, aborted, or not JSON — the local engine answers below */
  } finally {
    window.clearTimeout(timer)
  }
  return { draft: analyzeRequest(request, validateTemplates(customRules).valid), ignored: [] }
}

const STEPS = [
  'Reading the original request',
  'Identifying explicit requirements',
  'Detecting unclear wording',
  'Finding missing decisions',
  'Building the deliverables checklist',
  'Preparing client questions',
  'Creating your editable brief',
]

type Tab = 'analysis' | 'brief' | 'checklist' | 'questions'

const TABS: Tab[] = ['analysis', 'brief', 'checklist', 'questions']

function initialTab(id: string | undefined): Tab {
  if (!id) return 'analysis'
  try {
    const saved = localStorage.getItem(`briefready:tab:${id}`)
    if (saved && TABS.includes(saved as Tab)) return saved as Tab
  } catch {
    /* storage blocked */
  }
  return 'analysis'
}

export function BriefPage() {
  const { session, savedAt, setDraft, updateDraft, templates } = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const [checksOpen, setChecksOpen] = useState(false)
  const [ignoredChecks, setIgnoredChecks] = useState<IgnoredCheck[]>([])
  const templatesRef = useRef<readonly CustomDecisionTemplate[]>(templates)
  templatesRef.current = templates
  const [phase, setPhase] = useState(session?.draft ? 7 : 0)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [tab, setTab] = useState<Tab>(() => initialTab(session?.id))
  const [active, setActive] = useState<Citation | null>(null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [downloadPos, setDownloadPos] = useState<MenuPosition>()
  const downloadRef = useRef<HTMLDivElement>(null)
  const downloadButtonRef = useRef<HTMLButtonElement>(null)

  const toggleDownload = () => {
    const next = !downloadOpen
    setDownloadOpen(next)
    if (next) setDownloadPos(menuPositionFor(downloadButtonRef.current, 176))
  }

  useEffect(() => {
    if (!downloadOpen) return
    const handler = (event: MouseEvent) => {
      if (downloadRef.current && !downloadRef.current.contains(event.target as Node)) {
        setDownloadOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [downloadOpen])

  const request = session?.request ?? ''
  const draft = session?.draft ?? null
  const deadline = findDeadline(request)
  const currentChecks = useMemo(
    () => (draft ? checkSignature(draft.analysis.projectType, templates) : ''),
    [draft, templates],
  )
  // The draft records which checks it ran with, so a new or edited check shows
  // a re-run prompt without guessing and without a stale in-memory value.
  const rerunRequired = Boolean(draft) && currentChecks !== '' && currentChecks !== (draft?.customSignature ?? '')

  useEffect(() => {
    if (!session?.id) return
    try {
      localStorage.setItem(`briefready:tab:${session.id}`, tab)
    } catch {
      /* storage blocked */
    }
  }, [tab, session?.id])

  useEffect(() => {
    if (!session) navigate('/', { replace: true })
  }, [session, navigate])

  // A bookmarked or shared /brief URL should still open the first page. A
  // refresh stays where it is, so nobody loses their place while working. The
  // check runs once per document, so the draft stays one click away.
  useEffect(() => {
    if (entryChecked) return
    entryChecked = true
    if (session && entryPath() === '/brief' && openedByUrl()) navigate('/', { replace: true })
  }, [session, navigate])

  useEffect(() => {
    if (!session) return
    if (session.draft) {
      setPhase(7)
      return
    }

    let cancelled = false
    let step = 0
    const started = Date.now()
    setError('')
    setPhase(0)

    const timer = window.setInterval(() => {
      step = Math.min(6, step + 1)
      setPhase(step)
    }, 240)

    const usedTemplates = templatesRef.current

    const run = async () => {
      let outcome: AnalysisOutcome | null = null
      try {
        outcome = await analyzeWithFallback(session.request, usedTemplates)
      } catch {
        outcome = null
      }

      const wait = Math.max(0, 1600 - (Date.now() - started))
      await new Promise((resolve) => window.setTimeout(resolve, wait))
      if (cancelled) return
      window.clearInterval(timer)
      if (!outcome) {
        setError('We couldn’t analyze this request. Please try again.')
        return
      }
      setPhase(7)
      setDraft(outcome.draft)
      setIgnoredChecks(outcome.ignored)
    }

    void run()

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // Runs once per request (and again on "Try again"); draft edits must not
    // re-run the analysis, which is why `session` itself is not a dependency.
  }, [request, Boolean(draft), attempt])

  if (!session) return null

  if (!draft) {
    if (error) {
      return (
        <Container className="py-20">
          <div className="mx-auto max-w-md rounded-lg border border-line bg-white p-8 shadow-sm">
            <p className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">Something went wrong</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{error}</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setAttempt((value) => value + 1)
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-paper hover:bg-indigo"
              >
                <RotateCcw className="size-4" aria-hidden /> Try again
              </button>
              <Link to="/" className="inline-flex h-10 items-center justify-center rounded-md border border-line px-5 text-sm font-semibold text-ink hover:bg-mist">
                Back to the request
              </Link>
            </div>
          </div>
        </Container>
      )
    }
    return <LoadingState phase={phase} />
  }

  const edit = (fn: (draft: Draft) => Draft) => updateDraft((current) => recount(fn(current)))

  /** Rebuilds the audit with the checks as they are now, after a change. */
  const rerunAudit = () => {
    const used = templates
    const result = analyzeRequest(request, validateTemplates(used).valid)
    setDraft(result)
    setIgnoredChecks([])
    setChecksOpen(false)
    toast('Audit re-run with your checks')
  }

  const updateItem = (id: string, patch: Partial<ExtractedItem>) => {
    const previous = draft.analysis.items.find((item) => item.id === id)
    if (patch.status === 'confirmed' && previous && previous.status !== 'confirmed') {
      toast('Marked as confirmed. Keep the client’s answer as the source before sending the brief.')
    }
    edit((current) => ({
      ...current,
      analysis: {
        ...current.analysis,
        items: current.analysis.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      },
    }))
  }

  const setBrief = (next: BriefModel) => edit((current) => ({ ...current, brief: next }))

  const cite = (citation: Citation) => {
    setActive(citation)
    if (window.innerWidth < 1024) {
      document.getElementById('original-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  /** Arrow keys move between tabs, as a tablist is expected to behave. */
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = TABS.indexOf(tab)
    let next = current
    if (event.key === 'ArrowRight') next = (current + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (current - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    else return
    event.preventDefault()
    setTab(TABS[next])
    document.getElementById(`tab-${TABS[next]}`)?.focus()
  }

  const markdown = briefToMarkdown(draft, request)

  const download = () => {
    downloadText(`${safeFilename(draft.brief.title)}.md`, markdown)
  }

  // These three live in the top header, next to the reminder bell.
  const headerActions = (
    <>
      <button
        type="button"
        onClick={() => setChecksOpen(true)}
        aria-label="My checks"
        title="My checks"
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
      >
        <ListChecks className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">My checks</span>
      </button>
      <div className="relative" ref={downloadRef}>
        <button
          ref={downloadButtonRef}
          type="button"
          onClick={toggleDownload}
          aria-label="Download"
          title="Download"
          aria-haspopup="menu"
          aria-expanded={downloadOpen}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
        >
          <Download className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Download</span>
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
        {downloadOpen && (
          <div
            role="menu"
            style={{ top: downloadPos?.top, left: downloadPos?.left }}
            className="fixed z-[60] w-44 overflow-hidden rounded-md border border-line bg-white py-1 shadow-md"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                downloadPdf(`${safeFilename(draft.brief.title)}.pdf`, markdown)
                setDownloadOpen(false)
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-mist"
            >
              <FileDown className="size-3.5" aria-hidden /> PDF
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                download()
                setDownloadOpen(false)
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-mist"
            >
              <FileCode className="size-3.5" aria-hidden /> Markdown
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          setTab('brief')
          window.setTimeout(() => window.print(), 250)
        }}
        aria-label="Print"
        title="Print"
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
      >
        <Printer className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Print</span>
      </button>
    </>
  )

  const tabCount: Record<Tab, number> = {
    analysis: draft.analysis.items.length,
    brief: draft.brief.sections.length,
    checklist: draft.checklist.length,
    questions: draft.questions.length,
  }

  const tabLabel: Record<Tab, string> = {
    analysis: 'Analysis',
    brief: 'Brief',
    checklist: 'Checklist',
    questions: 'Questions',
  }

  return (
    <>
      <HeaderSlot>{headerActions}</HeaderSlot>
      <Container className="pt-5 pb-1 sm:pt-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/"
            aria-label="Back to the request"
            title="Back to the request"
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-medium text-muted">
            <span className="inline-flex size-1.5 rounded-full bg-ok" aria-hidden />
            Auto-saved in this browser{savedAt ? ' · just now' : ''}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-y border-line py-2 print:hidden lg:justify-end">
          <ClientMenu
            draft={draft}
            request={request}
            onRecord={(record) =>
              edit((current) => ({
                ...current,
                editLinks: [...(current.editLinks ?? []), record].slice(-EDIT_LIMITS.linksKept),
              }))
            }
          />
          <span aria-hidden className="mx-1 hidden h-5 w-px bg-line sm:block" />
          <CopyButton text={markdown} label="Copy brief" tone="solid" />
        </div>

        <section className="py-5 sm:py-6 print:border-0 print:p-0">
          <div className="min-w-0">
              <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Draft brief</p>
              <h1 className="mt-1 font-display text-3xl font-medium tracking-[-0.035em] text-ink sm:text-4xl">
                {draft.analysis.projectLabel} brief
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted">
                <span>{draft.analysis.items.length} points extracted</span>
                <span aria-hidden>·</span>
                <span>{session.analyzedAt ? `Analyzed ${formatTimestamp(session.analyzedAt)}` : 'Analyzed just now'}</span>
                <span aria-hidden>·</span>
                <span
                  className="inline-flex items-center gap-1 text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase"
                  title="Every point comes from the deterministic rules engine. No model is called and no API key is used."
                >
                  Rules engine
                </span>
              </p>
          </div>

          {deadline && (
            <div className="mt-4">
              <DeadlineBanner deadline={deadline} onCite={cite} />
            </div>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <Readiness draft={draft} />
          </div>
        </section>
      </Container>

      <Container className="mt-4 pb-6">
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,300px)_minmax(0,1fr)] print:block">
          <OriginalPanel text={request} active={active} onClear={() => setActive(null)} analyzedAt={session.analyzedAt} />

          <div className="order-1 min-w-0 lg:order-2">
            <CustomCheckNotices
              projectType={draft.analysis.projectType}
              templates={templates}
              rerunRequired={rerunRequired}
              ignored={ignoredChecks}
              onOpenManager={() => setChecksOpen(true)}
              onRerun={rerunAudit}
            />
            <div
              role="tablist"
              aria-label="Brief views"
              onKeyDown={onTabKeyDown}
              className="no-scrollbar sticky top-[4.2rem] z-30 flex gap-5 overflow-x-auto border-b border-line bg-paper print:hidden sm:gap-6"
            >
              {TABS.map((value) => (
                <button
                  key={value}
                  id={`tab-${value}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  aria-controls={`panel-${value}`}
                  tabIndex={tab === value ? 0 : -1}
                  onClick={() => setTab(value)}
                  className={cx(
                    'inline-flex shrink-0 items-center gap-2 border-b-2 px-2 py-3 text-sm font-semibold whitespace-nowrap transition-colors',
                    tab === value ? 'border-clay bg-clay-soft/50 text-ink' : 'border-transparent text-muted hover:bg-mist/60 hover:text-ink',
                  )}
                >
                  {tabLabel[value]}
                  <span className={cx('hidden text-[0.6875rem] tabular-nums sm:inline', tab === value ? 'text-clay' : 'text-muted')}>
                    {tabCount[value]}
                  </span>
                </button>
              ))}
            </div>

            <div
              className="mt-4"
              id={`panel-${tab}`}
              role="tabpanel"
              aria-labelledby={`tab-${tab}`}
            >
              {tab === 'analysis' && <AnalysisPanel items={draft.analysis.items} onCite={cite} onUpdate={updateItem} />}
              {tab === 'brief' && <BriefEditor brief={draft.brief} onChange={setBrief} />}
              {tab === 'checklist' && <ChecklistPanel items={draft.checklist} onChange={(checklist) => edit((current) => ({ ...current, checklist }))} />}
              {tab === 'questions' && (
                <>
                  <div className="mb-4 flex flex-wrap justify-end gap-2 print:hidden">
                    <ShareAnswerPanel draft={draft} />
                  </div>
                  <QuestionsPanel questions={draft.questions} onChange={(questions) => edit((current) => ({ ...current, questions }))} />
                </>
              )}
            </div>

            <div className="mt-8 border-t border-line pt-5 print:hidden">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-lg font-medium text-ink">The reply changes the brief.</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Mark questions answered, record what the client said, then change “To be confirmed” items to Confirmed.
                  </p>
                </div>
                <Link
                  to="/"
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
                >
                  <FileText className="size-3.5" aria-hidden /> Start another request
                </Link>
              </div>
            </div>
          </div>
        </div>
      </Container>

      <TemplateManager
        open={checksOpen}
        onClose={() => setChecksOpen(false)}
        coreItems={draft.analysis.items
          .filter((item) => item.origin !== 'custom')
          .map((item) => ({ title: item.title, category: item.category }))}
      />
    </>
  )
}

function Readiness({ draft }: { draft: Draft }) {
  const { analysis } = draft
  const stats = [
    { label: 'Confirmed', value: analysis.stats.confirmed, tone: 'text-ok' },
    { label: 'Unclear', value: analysis.stats.unclear, tone: 'text-warn-ink' },
    { label: 'Missing', value: analysis.stats.missing, tone: 'text-bad' },
    { label: 'Deliverables', value: analysis.stats.deliverables, tone: 'text-ink' },
    { label: 'Questions', value: analysis.stats.questions, tone: 'text-ink' },
  ]

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 font-display text-lg font-medium text-ink">
          <span>
            Brief readiness: <span className={analysis.readiness >= 45 ? 'text-indigo' : 'text-bad'}>{analysis.readinessLabel}</span>
          </span>
          <span
            className="font-sans text-xs font-semibold tracking-[0.08em] text-muted uppercase tabular-nums"
            title="Weighted score: confirmed items count fully, unclear items one third, missing items zero. High-priority points weigh three, medium two, low one."
          >
            {analysis.readiness}% ready
          </span>
        </p>
        <p className="text-xs text-muted">
          {analysis.openDecisions > 0
            ? `${analysis.openDecisions} high-priority question${analysis.openDecisions === 1 ? ' needs' : 's need'} a client answer`
            : 'No high-priority questions outstanding'}
        </p>
      </div>
      <div className="mt-2.5">
        <Meter value={analysis.readiness} tone={analysis.readiness >= 75 ? 'ok' : analysis.readiness >= 45 ? 'indigo' : 'warn'} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden border-y border-line bg-line sm:grid-cols-5">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className={cx('bg-paper px-3 py-3', index === stats.length - 1 && 'col-span-2 sm:col-span-1')}
          >
            <dt className="text-[0.6875rem] font-medium text-muted">{stat.label}</dt>
            <dd className={cx('mt-0.5 font-display text-xl font-medium tabular-nums', stat.tone)}>{stat.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function LoadingState({ phase }: { phase: number }) {
  const progress = Math.min(100, Math.round((phase / 6) * 100))
  return (
    <Container className="py-14 sm:py-20">
      <div className="mx-auto max-w-lg" aria-live="polite" aria-busy="true">
        <div className="rounded-lg border border-line bg-white p-6 shadow-sm sm:p-8">
          <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Building the brief</p>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.03em] text-ink">Reading only what the client wrote.</h1>
          <div className="mt-6 h-1 overflow-hidden bg-line">
            <div
              className="h-full bg-indigo transition-[width] duration-200 ease-out motion-reduce:transition-none"
              style={{ width: `${Math.max(6, progress)}%` }}
            />
          </div>
          <ol className="mt-6 border-t border-line">
            {STEPS.map((step, index) => {
              const done = phase > index
              const current = phase === index
              return (
                <li key={step} className="flex items-baseline gap-4 border-b border-line py-2.5">
                  <span
                    className={cx(
                      'font-display text-xs tabular-nums',
                      done ? 'text-clay' : current ? 'text-ink' : 'text-muted/60',
                    )}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className={cx('text-sm', done ? 'text-ink' : current ? 'font-semibold text-ink' : 'text-muted/60')}>
                    {step}
                  </span>
                  {current && <span aria-hidden className="ml-auto h-px w-6 shrink-0 bg-clay" />}
                </li>
              )
            })}
          </ol>
        </div>
        <p className="mt-4 text-center text-xs leading-relaxed text-muted">
          This usually takes a couple of seconds. The analysis runs on this site’s own rules engine — in the Worker, or on this
          device if that request fails — and nothing is stored.
        </p>
      </div>
    </Container>
  )
}
