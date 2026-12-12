import { X } from 'lucide-react'
import { useId, useState } from 'react'

import { TEMPLATE_LIMITS } from '../../lib/customTemplates'

/** Words and phrases to look for. Type, then press Enter or comma. */
export function KeywordChips({
  value,
  onChange,
  invalid = false,
}: {
  value: readonly string[]
  onChange: (next: string[]) => void
  invalid?: boolean
}) {
  const [entry, setEntry] = useState('')
  const [note, setNote] = useState('')
  const inputId = useId()

  const add = () => {
    const text = entry.replace(/\s+/g, ' ').trim()
    if (!text) return
    if (value.length >= TEMPLATE_LIMITS.keywords.max) {
      setNote(`You can use up to ${TEMPLATE_LIMITS.keywords.max} words or phrases.`)
      return
    }
    if (value.some((item) => item.toLowerCase() === text.toLowerCase())) {
      setEntry('')
      return
    }
    onChange([...value, text])
    setEntry('')
    setNote('')
  }

  const remove = (index: number) => onChange(value.filter((_, position) => position !== index))

  return (
    <div>
      <div
        className={`flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border bg-white px-2 py-1.5 ${
          invalid ? 'border-bad' : 'border-line'
        }`}
      >
        {value.map((keyword, index) => (
          <span
            key={`${keyword}-${index}`}
            className="inline-flex min-h-7 items-center gap-1 rounded-sm border border-line bg-mist px-2 text-xs font-medium text-ink"
          >
            {keyword}
            <button
              type="button"
              onClick={() => remove(index)}
              className="inline-flex size-5 items-center justify-center rounded-sm text-muted hover:bg-white hover:text-bad"
            >
              <X className="size-3" aria-hidden />
              <span className="sr-only">Remove {keyword}</span>
            </button>
          </span>
        ))}
        <label htmlFor={inputId} className="sr-only">
          Add a word or phrase to look for
        </label>
        <input
          id={inputId}
          value={entry}
          onChange={(event) => setEntry(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              add()
              return
            }
            if (event.key === 'Backspace' && !entry && value.length > 0) {
              event.preventDefault()
              remove(value.length - 1)
            }
          }}
          onBlur={add}
          placeholder={value.length === 0 ? 'e.g. domain, registrar, DNS' : 'Add another'}
          className="h-8 min-w-40 flex-1 rounded-sm border-0 bg-transparent px-1 text-sm text-ink outline-none"
        />
      </div>
      <p className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-muted" aria-live="polite">
        <span>
          {value.length} of {TEMPLATE_LIMITS.keywords.max}. Press Enter or comma after each one.
        </span>
        {note && <span className="text-warn-ink">{note}</span>}
      </p>
    </div>
  )
}
