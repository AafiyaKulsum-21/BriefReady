import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

type ToastContextValue = { toast: (message: string) => void }

const ToastContext = createContext<ToastContextValue | null>(null)

const VISIBLE_MS = 2800
const EXIT_MS = 180

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const hideTimer = useRef<number | null>(null)
  const removeTimer = useRef<number | null>(null)

  const clearTimers = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    if (removeTimer.current) window.clearTimeout(removeTimer.current)
    hideTimer.current = null
    removeTimer.current = null
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const toast = useCallback(
    (next: string) => {
      clearTimers()
      setMessage(next)
      setLeaving(false)
      // The old look fades out first, so the box stays in the page for a moment
      // after the message is gone. The animation itself is CSS now.
      hideTimer.current = window.setTimeout(() => {
        setLeaving(true)
        removeTimer.current = window.setTimeout(() => {
          setMessage(null)
          setLeaving(false)
        }, EXIT_MS)
      }, VISIBLE_MS)
    },
    [clearTimers],
  )

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4 print:hidden">
        {message && (
          <div
            className={`max-w-md border-l-2 border-clay bg-ink px-5 py-3 text-sm font-medium text-paper shadow-[0_18px_40px_-24px_rgb(30_33_28/0.6)] ${
              leaving ? 'toast-out' : 'toast-in'
            }`}
          >
            {message}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside ToastProvider')
  return value.toast
}
