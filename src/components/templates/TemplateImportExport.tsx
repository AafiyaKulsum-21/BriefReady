import { useState } from 'react'

import { SelectBox } from '../answer/SelectBox'
import { exportTemplates, PROJECT_TYPE_LABEL, PROJECT_TYPES, parseTemplateImport, type ImportMode } from '../../lib/customTemplates'
import type { CustomDecisionTemplate, ProjectType } from '../../lib/types'

/**
 * Sharing checks as plain text. Export shows a read-only box the user copies by
 * hand; import takes a paste. No files, no downloads, no clipboard code.
 */
export function TemplateImportExport({
  mode: initialMode,
  templates,
  onImport,
  onClose,
}: {
  mode: 'import' | 'export'
  templates: readonly CustomDecisionTemplate[]
  onImport: (incoming: readonly CustomDecisionTemplate[], mode: ImportMode) => { added: number; skipped: number; replaced: number }
  onClose: () => void
}) {
  const [mode, setMode] = useState<'import' | 'export'>(initialMode)
  const [scope, setScope] = useState<'all' | ProjectType>('all')
  const [pasted, setPasted] = useState('')
  const [error, setError] = useState('')
  const [parsed, setParsed] = useState<ReturnType<typeof parseTemplateImport> | null>(null)
  const [mergeMode, setMergeMode] = useState<ImportMode>('skip')
  const [summary, setSummary] = useState('')

  const json = exportTemplates(templates, scope === 'all' ? undefined : scope)

  const read = (text: string) => {
    setPasted(text)
    setSummary('')
    if (!text.trim()) {
      setParsed(null)
      setError('')
      return
    }
    const result = parseTemplateImport(text)
    if (!result.ok) {
      setParsed(null)
      setError(result.reason)
      return
    }
    setError('')
    setParsed(result)
  }

  const confirm = () => {
    if (!parsed || !parsed.ok) return
    const result = onImport(parsed.templates, mergeMode)
    setSummary(
      `${result.added} added, ${result.skipped} skipped, ${result.replaced} replaced. These checks run on new requests.`,
    )
    setParsed(null)
    setPasted('')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-xl font-medium text-ink">{mode === 'export' ? 'Share my checks' : 'Add checks from text'}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {mode === 'export'
              ? 'Copy this text and send it to a teammate in any chat.'
              : 'Paste a checks list you were sent. Nothing is saved until you confirm.'}
          </p>
        </div>
        <div className="flex gap-1 rounded-md border border-line bg-white p-0.5">
          {(['import', 'export'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`inline-flex h-8 items-center rounded-sm px-3 text-xs font-semibold capitalize transition-colors ${
                mode === value ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {mode === 'export' ? (
        <div className="space-y-3 border-t border-line pt-4">
          <label className="block">
            <span className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">What to include</span>
            <select
              value={scope}
              onChange={(event) => setScope(event.target.value === 'all' ? 'all' : (event.target.value as ProjectType))}
              className="mt-1 h-10 w-full rounded-md border border-line bg-white px-2 text-sm text-ink outline-none focus-visible:border-clay"
            >
              <option value="all">All checks ({templates.length})</option>
              {PROJECT_TYPES.map((type) => {
                const count = templates.filter((template) => template.projectType === type).length
                return count > 0 ? (
                  <option key={type} value={type}>
                    {PROJECT_TYPE_LABEL[type]} ({count})
                  </option>
                ) : null
              })}
            </select>
          </label>

          {templates.length === 0 ? (
            <p className="border-l-2 border-line pl-3 text-xs leading-relaxed text-muted">
              There are no checks to share yet. Add one first.
            </p>
          ) : (
            <SelectBox label="Checks text" value={json} rows={12} code />
          )}

          <div className="flex justify-end border-t border-line pt-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-md px-3 text-sm font-semibold text-muted hover:bg-mist hover:text-ink"
            >
              Back to my checks
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 border-t border-line pt-4">
          <div>
            <label htmlFor="checks-paste" className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
              Paste the checks text
            </label>
            <textarea
              id="checks-paste"
              value={pasted}
              onChange={(event) => read(event.target.value)}
              rows={6}
              spellCheck={false}
              placeholder='Paste text that starts with {"format": "briefready-custom-templates"'
              className="mt-1 w-full resize-y rounded-md border border-line bg-white px-3 py-2 font-sans text-xs leading-relaxed text-ink outline-none focus-visible:border-clay"
            />
          </div>

          {error && (
            <p className="border-l-2 border-bad pl-3 text-xs leading-relaxed text-bad" role="alert">
              {error}
            </p>
          )}

          {parsed && parsed.ok && (
            <div className="rounded-md border border-line bg-white p-3">
              <p className="text-xs leading-relaxed text-ink">
                {parsed.templates.length} check{parsed.templates.length === 1 ? '' : 's'} ready to add
                {parsed.problems.length > 0 ? `, ${parsed.problems.length} cannot be added.` : '.'}
              </p>
              {parsed.templates.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                  {parsed.templates.map((template) => (
                    <li key={template.id}>
                      {template.title} · {PROJECT_TYPE_LABEL[template.projectType]}
                    </li>
                  ))}
                </ul>
              )}
              {parsed.problems.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-bad">
                  {parsed.problems.map((problem) => (
                    <li key={`${problem.label}-${problem.reason}`}>
                      {problem.label}: {problem.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {parsed && parsed.ok && parsed.templates.length > 0 && (
            <fieldset>
              <legend className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">
                If a check already exists
              </legend>
              <div className="mt-1 space-y-1">
                {(
                  [
                    ['skip', 'Skip duplicates', 'Safest: keep your own checks as they are.'],
                    ['both', 'Keep both', 'The imported copy is added with a new name.'],
                    ['replace', 'Replace mine', 'The imported check overwrites yours. You can undo for this session.'],
                  ] as [ImportMode, string, string][]
                ).map(([value, label, hint]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1">
                    <input
                      type="radio"
                      name="merge-mode"
                      checked={mergeMode === value}
                      onChange={() => setMergeMode(value)}
                      className="mt-1 size-4 accent-indigo"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">{label}</span>
                      <span className="block text-xs text-muted">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {summary && (
            <p className="border-l-2 border-ok pl-3 text-xs leading-relaxed text-ink" role="status">
              {summary}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={confirm}
              disabled={!parsed || !parsed.ok || parsed.templates.length === 0}
              className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-xs font-semibold text-paper hover:bg-indigo disabled:cursor-not-allowed disabled:opacity-40"
            >
              Add these checks
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-md px-3 text-xs font-semibold text-muted hover:bg-mist hover:text-ink"
            >
              Back to my checks
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
