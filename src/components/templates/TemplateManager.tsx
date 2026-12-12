import { Pencil, Plus, Search, Share2, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { TemplateEditor } from './TemplateEditor'
import { TemplateImportExport } from './TemplateImportExport'
import { Pill, PriorityBadge } from '../Bits'
import { cx } from '../../lib/cx'
import {
  coveredByBuiltIn,
  PROJECT_TYPE_LABEL,
  PROJECT_TYPES,
  STARTER_CHECKS,
  type StarterCheck,
} from '../../lib/customTemplates'
import { useStore, type TemplateDraft } from '../../lib/session'
import type { CustomDecisionTemplate, ProjectType } from '../../lib/types'

type View = { name: 'list' } | { name: 'editor'; template?: CustomDecisionTemplate; starter?: StarterCheck } | { name: 'io'; mode: 'import' | 'export' }

/**
 * The Template Manager. One modal, one column: the freelancer's own checks,
 * grouped by project type, with create, edit, toggle, delete and text sharing.
 */
export function TemplateManager({
  open,
  onClose,
  coreItems = [],
}: {
  open: boolean
  onClose: () => void
  coreItems?: readonly { title: string; category: string }[]
}) {
  const {
    templates,
    templatesNotice,
    saveTemplate,
    toggleTemplate,
    deleteTemplate,
    undoDeleteTemplate,
    canUndoTemplateDelete,
    importTemplates,
  } = useStore()

  const [view, setView] = useState<View>({ name: 'list' })
  const [projectFilter, setProjectFilter] = useState<'all' | ProjectType>('all')
  const [search, setSearch] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (view.name === 'list') onClose()
        else setView({ name: 'list' })
        return
      }
      if (event.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable || focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [open, view.name, onClose])

  useEffect(() => {
    if (!open) {
      setView({ name: 'list' })
      setConfirming(null)
      setSaved('')
    }
  }, [open])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return templates.filter((template) => {
      if (projectFilter !== 'all' && template.projectType !== projectFilter) return false
      if (!needle) return true
      return (
        template.title.toLowerCase().includes(needle) ||
        template.category.toLowerCase().includes(needle) ||
        template.keywords.some((keyword) => keyword.toLowerCase().includes(needle))
      )
    })
  }, [templates, projectFilter, search])

  const groups = PROJECT_TYPES.map((type) => ({
    type,
    items: filtered.filter((template) => template.projectType === type),
  })).filter((group) => group.items.length > 0)

  const enabledCount = templates.filter((template) => template.enabled).length

  if (!open) return null

  const onSave = (draft: TemplateDraft) => {
    saveTemplate(draft)
    setSaved('Check saved. It will run on every new request.')
    setView({ name: 'list' })
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/40 sm:items-center sm:p-6 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && view.name === 'list') onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checks-title"
        className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-xl bg-paper p-5 shadow-xl sm:rounded-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">Your workflow</p>
            <h2 id="checks-title" className="mt-1 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
              My checks
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Decisions you always check, applied to every new request. They live in this browser only.
            </p>
            <p className="mt-1 text-[0.6875rem] font-medium text-ink tabular-nums" aria-live="polite">
              {templates.length} check{templates.length === 1 ? '' : 's'}, {enabledCount} on
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-mist hover:text-ink"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </button>
        </div>

        {templatesNotice && (
          <p className="mt-3 border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink" role="status">
            {templatesNotice}
          </p>
        )}
        {saved && (
          <p className="mt-3 border-l-2 border-ok pl-3 text-xs leading-relaxed text-ink" role="status">
            {saved}
          </p>
        )}

        {view.name === 'editor' && (
          <div className="mt-5 border-t border-line pt-4">
            <TemplateEditor
              initial={
                view.template
                  ? {
                      id: view.template.id,
                      projectType: view.template.projectType,
                      title: view.template.title,
                      category: view.template.category,
                      priority: view.template.priority,
                      keywords: [...view.template.keywords],
                      whyItMatters: view.template.whyItMatters,
                      defaultQuestion: view.template.defaultQuestion,
                      enabled: view.template.enabled,
                    }
                  : undefined
              }
              defaults={
                view.starter
                  ? {
                      projectType: view.starter.projectType,
                      title: view.starter.title,
                      category: view.starter.category,
                      priority: view.starter.priority,
                      keywords: [...view.starter.keywords],
                      whyItMatters: view.starter.whyItMatters,
                      defaultQuestion: view.starter.defaultQuestion,
                    }
                  : { projectType: projectFilter === 'all' ? 'website' : projectFilter }
              }
              onSave={onSave}
              onCancel={() => setView({ name: 'list' })}
            />
          </div>
        )}

        {view.name === 'io' && (
          <div className="mt-5 border-t border-line pt-4">
            <TemplateImportExport
              mode={view.mode}
              templates={templates}
              onImport={importTemplates}
              onClose={() => setView({ name: 'list' })}
            />
          </div>
        )}

        {view.name === 'list' && (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-white px-2">
                <Search className="size-3.5 shrink-0 text-muted" aria-hidden />
                <span className="sr-only">Search checks</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search checks"
                  className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
                />
              </label>
              <label className="min-w-0">
                <span className="sr-only">Filter by project type</span>
                <select
                  value={projectFilter}
                  onChange={(event) => setProjectFilter(event.target.value === 'all' ? 'all' : (event.target.value as ProjectType))}
                  className="h-9 rounded-md border border-line bg-white px-2 text-xs font-medium text-ink outline-none focus-visible:border-clay"
                >
                  <option value="all">All project types</option>
                  {PROJECT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {PROJECT_TYPE_LABEL[type]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => setView({ name: 'io', mode: 'export' })}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
              >
                <Share2 className="size-3.5" aria-hidden /> Export
              </button>
              <button
                type="button"
                onClick={() => setView({ name: 'io', mode: 'import' })}
                className="inline-flex h-9 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink transition-colors hover:border-line-strong hover:bg-mist"
              >
                Import
              </button>
            </div>

            {canUndoTemplateDelete && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2">
                <p className="text-xs text-muted">A check was deleted.</p>
                <button
                  type="button"
                  onClick={() => {
                    undoDeleteTemplate()
                    setSaved('Check restored.')
                  }}
                  className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-semibold text-ink hover:bg-mist"
                >
                  Undo delete
                </button>
              </div>
            )}

            {templates.length === 0 ? (
              <div className="mt-5 border-y border-line py-8 text-center">
                <p className="font-display text-lg text-ink">No checks yet</p>
                <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
                  Add the decisions you always confirm before quoting, like domain ownership for websites.
                </p>
                <button
                  type="button"
                  onClick={() => setView({ name: 'editor' })}
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-semibold text-paper hover:bg-indigo"
                >
                  <Plus className="size-4" aria-hidden /> New check
                </button>
                <div className="mx-auto mt-6 max-w-md text-left">
                  <p className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">Examples you can start from</p>
                  <ul className="mt-1.5 divide-y divide-line border-y border-line">
                    {STARTER_CHECKS.slice(0, 5).map((starter) => (
                      <li key={`${starter.projectType}-${starter.title}`}>
                        <button
                          type="button"
                          onClick={() => setView({ name: 'editor', starter })}
                          className="flex w-full min-h-11 items-center justify-between gap-2 py-2 text-left"
                        >
                          <span className="min-w-0 text-sm text-ink">
                            {starter.title}
                            <span className="block text-xs text-muted">{PROJECT_TYPE_LABEL[starter.projectType]}</span>
                          </span>
                          <span className="shrink-0 text-[0.6875rem] font-semibold text-clay">Use this</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[0.6875rem] text-muted">Examples are never added automatically.</p>
                </div>
              </div>
            ) : groups.length === 0 ? (
              <p className="mt-5 border-y border-line py-6 text-center text-sm text-muted">No checks match that search.</p>
            ) : (
              <div className="mt-4 space-y-5">
                {groups.map((group) => (
                  <section key={group.type}>
                    <h3 className="text-[0.625rem] font-semibold tracking-[0.14em] text-clay uppercase">
                      {PROJECT_TYPE_LABEL[group.type]}
                    </h3>
                    <ul className="mt-1 divide-y divide-line border-y border-line">
                      {group.items.map((template) => {
                        const covered = coveredByBuiltIn(template, coreItems)
                        return (
                          <li key={template.id} className="py-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className={cx('text-sm font-medium text-ink', !template.enabled && 'text-muted line-through')}>
                                  {template.title}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <Pill tone="tbc">{template.category}</Pill>
                                  <PriorityBadge priority={template.priority} />
                                  <span className="text-[0.6875rem] text-muted">
                                    {template.keywords.length} word{template.keywords.length === 1 ? '' : 's'}
                                  </span>
                                  {covered && <span className="text-[0.6875rem] font-medium text-muted">Already covered by a built-in check</span>}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={template.enabled}
                                  onClick={() => toggleTemplate(template.id)}
                                  className={cx(
                                    'inline-flex h-8 min-w-14 items-center justify-center rounded-md border px-2 text-[0.6875rem] font-semibold',
                                    template.enabled ? 'border-ok text-ok' : 'border-line text-muted',
                                  )}
                                >
                                  <span aria-hidden>{template.enabled ? 'On' : 'Off'}</span>
                                  <span className="sr-only">
                                    {template.title}, {template.enabled ? 'on' : 'off'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setView({ name: 'editor', template })}
                                  className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-mist hover:text-ink"
                                >
                                  <Pencil className="size-3.5" aria-hidden />
                                  <span className="sr-only">Edit {template.title}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirming(template.id)}
                                  className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-bad-soft hover:text-bad"
                                >
                                  <Trash2 className="size-3.5" aria-hidden />
                                  <span className="sr-only">Delete {template.title}</span>
                                </button>
                              </div>
                            </div>

                            {confirming === template.id && (
                              <div className="mt-2 rounded-md border border-line bg-white p-3">
                                <p className="text-xs leading-relaxed text-ink">Delete this check? You can undo this for a few seconds.</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteTemplate(template.id)
                                      setConfirming(null)
                                      setSaved('')
                                    }}
                                    className="inline-flex h-8 items-center rounded-md bg-bad px-3 text-xs font-semibold text-paper hover:opacity-90"
                                  >
                                    Delete check
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirming(null)}
                                    className="inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold text-muted hover:bg-mist hover:text-ink"
                                  >
                                    Keep it
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setView({ name: 'editor' })}
                className="inline-flex h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-semibold text-paper hover:bg-indigo"
              >
                <Plus className="size-4" aria-hidden /> New check
              </button>
              <button type="button" onClick={onClose} className="inline-flex h-10 items-center rounded-md px-3 text-sm font-semibold text-muted hover:bg-mist hover:text-ink">
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
