import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'

import { copyText } from '../lib/clipboard'
import { cx } from '../lib/cx'
import type { Status } from '../lib/types'
import { useToast } from './Toast'

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto w-full max-w-6xl px-5 sm:px-7 lg:px-10', className)}>{children}</div>
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <span
        className={cx(
          'font-display text-[1.35rem] leading-none font-semibold tracking-[-0.04em] text-ink',
          compact && 'sr-only sm:not-sr-only',
        )}
      >
        BriefReady
      </span>
      <span aria-hidden className="mb-[2px] inline-block size-1.5 rounded-full bg-clay" />
    </span>
  )
}

const STATUS_STYLES: Record<Status, string> = {
  confirmed: 'text-ok',
  unclear: 'text-warn-ink',
  missing: 'text-bad',
}

const STATUS_DOT: Record<Status, string> = {
  confirmed: 'bg-ok',
  unclear: 'bg-warn',
  missing: 'bg-bad',
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const label = status === 'missing' ? 'Missing' : status === 'unclear' ? 'Unclear' : 'Confirmed'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 text-[0.625rem] font-semibold tracking-[0.13em] uppercase',
        STATUS_STYLES[status],
        className,
      )}
    >
      <span aria-hidden className={cx('size-1.5 rounded-sm', STATUS_DOT[status])} />
      {label}
    </span>
  )
}

const CHECK_STYLES: Record<string, string> = {
  confirmed: 'border-ok text-ok',
  tbc: 'border-line-strong text-muted',
  'not-requested': 'border-line text-muted',
  high: 'border-bad text-bad',
  medium: 'border-warn text-warn-ink',
  low: 'border-line-strong text-muted',
}

export function Pill({ children, tone = 'tbc', className }: { children: ReactNode; tone?: keyof typeof CHECK_STYLES; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 border-l-2 py-0.5 pl-2 text-[0.625rem] font-semibold tracking-[0.12em] uppercase',
        CHECK_STYLES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: 'high' | 'medium' | 'low' }) {
  return <Pill tone={priority}>{priority} priority</Pill>
}

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  tone = 'ghost',
  className,
  icon = true,
  toastText,
}: {
  text: string
  label?: string
  copiedLabel?: string
  tone?: 'ghost' | 'solid' | 'quiet'
  className?: string
  icon?: boolean
  /** Override the confirmation text when the label alone reads awkwardly. */
  toastText?: string
}) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    const ok = await copyText(text)
    if (!ok) {
      toast('Clipboard access was blocked by your browser. You can still select and copy the text manually.')
      return
    }
    setCopied(true)
    toast(toastText ?? `Copied ${label.toLowerCase()}`)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay',
        tone === 'solid' && 'h-8 bg-ink px-3 text-paper hover:bg-indigo',
        tone === 'ghost' && 'h-8 border border-line bg-transparent px-3 text-ink hover:border-line-strong hover:bg-mist',
        tone === 'quiet' && 'h-8 px-2 text-muted hover:bg-mist hover:text-ink',
        className,
      )}
    >
      {icon && (copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />)}
      {copied ? copiedLabel : label}
    </button>
  )
}

export function Meter({ value, tone = 'indigo' }: { value: number; tone?: 'indigo' | 'ok' | 'warn' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden bg-line" role="presentation">
      <div
        className={cx('h-full transition-[width] duration-500', tone === 'indigo' && 'bg-indigo', tone === 'ok' && 'bg-ok', tone === 'warn' && 'bg-warn')}
        style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
      />
    </div>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 text-[0.625rem] font-semibold tracking-[0.18em] text-clay uppercase">
      <span aria-hidden className="h-px w-6 bg-clay" />
      {children}
    </p>
  )
}

export function AutoTextarea({
  value,
  onChange,
  className,
  ...rest
}: {
  value: string
  onChange: (value: string) => void
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      {...rest}
      ref={ref}
      rows={1}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cx(
        'w-full resize-none rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-inherit outline-none transition-colors hover:border-line focus-visible:border-clay',
        className,
      )}
    />
  )
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="border-y border-line px-6 py-10 text-center">
      <p className="font-display text-lg text-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{body}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}
