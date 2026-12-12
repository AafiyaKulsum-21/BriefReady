import { useRef } from 'react'

import { cx } from '../../lib/cx'

/**
 * A read-only box that selects its own text when it is clicked or focused.
 *
 * The panels next to it copy with a button; this box also lets the person copy
 * by hand with Ctrl+C or the long-press menu when the clipboard is blocked.
 */
export function SelectBox({
  value,
  label,
  rows = 3,
  className,
  code = false,
}: {
  value: string
  label: string
  rows?: number
  className?: string
  /** Keep long tokens on their own line, for machine-readable text such as JSON. */
  code?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const select = () => {
    const element = ref.current
    if (!element) return
    element.focus()
    element.select()
  }

  return (
    <div className={cx('min-w-0', className)}>
      <label className="text-[0.625rem] font-semibold tracking-[0.12em] text-muted uppercase">{label}</label>
      <textarea
        ref={ref}
        readOnly
        rows={rows}
        value={value}
        onFocus={select}
        onClick={select}
        spellCheck={false}
        aria-label={label}
        wrap={code ? 'off' : undefined}
        className={cx(
          'mt-1 w-full resize-y rounded-md border border-line bg-paper px-3 py-2 text-xs leading-relaxed text-ink outline-none focus-visible:border-clay',
          code ? 'overflow-x-auto font-mono whitespace-pre' : 'font-sans break-all',
        )}
      />
      <p className="mt-1 text-[0.6875rem] text-muted">
        Press Ctrl+C (or long-press and choose Copy). The box selects its text when you tap it.
      </p>
    </div>
  )
}
