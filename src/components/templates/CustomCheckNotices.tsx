import { Plus } from 'lucide-react'

import type { CustomDecisionTemplate, ProjectType } from '../../lib/types'

/**
 * Quiet notices on the audit screen: the entry point for the manager, the
 * re-run prompt after a check changes, and the list of ignored checks.
 */
export function CustomCheckNotices({
  projectType,
  templates,
  rerunRequired,
  ignored,
  onOpenManager,
  onRerun,
}: {
  projectType: ProjectType
  templates: readonly CustomDecisionTemplate[]
  rerunRequired: boolean
  ignored: readonly { id: string; reason: string }[]
  onOpenManager: () => void
  onRerun: () => void
}) {
  const forType = templates.filter((template) => template.projectType === projectType)
  const ignoredTitles = ignored.map((entry) => {
    const match = templates.find((template) => template.id === entry.id)
    return match ? match.title : entry.id
  })

  return (
    <div className="mb-4 space-y-2 print:hidden">
      {rerunRequired && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-mist px-3 py-2">
          <p className="min-w-0 text-xs leading-relaxed text-ink">
            You have new checks for this project type. Re-run this audit to apply them.
          </p>
          <button
            type="button"
            onClick={onRerun}
            className="inline-flex h-8 shrink-0 items-center rounded-md border border-line bg-white px-3 text-xs font-semibold text-ink hover:border-line-strong"
          >
            Re-run audit
          </button>
        </div>
      )}

      {ignored.length > 0 && (
        <p className="border-l-2 border-warn pl-3 text-xs leading-relaxed text-warn-ink" role="status">
          {ignored.length} check{ignored.length === 1 ? ' was' : 's were'} skipped because {ignored.length === 1 ? 'it needs' : 'they need'} a
          fix: {ignoredTitles.slice(0, 4).join(', ')}
          {ignoredTitles.length > 4 ? '…' : ''}. Open My checks to edit {ignored.length === 1 ? 'it' : 'them'}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={onOpenManager}
          className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-clay hover:text-clay-ink"
        >
          <Plus className="size-3.5" aria-hidden /> Add a check I always ask
        </button>
        <span className="text-[0.6875rem] text-muted">
          {forType.length === 0
            ? 'No checks for this project type yet.'
            : `${forType.filter((template) => template.enabled).length} of ${forType.length} checks run on this audit.`}
        </span>
      </div>
    </div>
  )
}
