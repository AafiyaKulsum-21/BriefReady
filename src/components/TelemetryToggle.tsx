import { useEffect, useState } from 'react'

import { setTelemetry, telemetryAllowed, telemetryBlockedByBrowser } from '../lib/telemetry'

/**
 * The visible switch for the usage counts. It starts from the real state, so a
 * Do Not Track browser shows "off" and the button cannot turn it back on.
 */
export function TelemetryToggle() {
  const [on, setOn] = useState(false)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    setBlocked(telemetryBlockedByBrowser())
    setOn(telemetryAllowed())
  }, [])

  if (blocked) {
    return (
      <p className="text-xs text-muted">
        Usage counts: off — your browser asks not to track, so the switch is disabled.
      </p>
    )
  }

  const toggle = () => {
    const next = !on
    setTelemetry(next)
    setOn(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      className="text-left text-xs text-muted underline decoration-line underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
    >
      Usage counts: {on ? 'on — turn off' : 'off — turn on'}
    </button>
  )
}
