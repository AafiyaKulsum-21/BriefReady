import { useEffect, useState } from 'react'

import { setTelemetry, telemetryAllowed } from '../lib/telemetry'

/**
 * The visible switch for the usage counts. It starts from the real state, so a
 * Do Not Track browser shows "Off" and the button does nothing surprising.
 */
export function TelemetryToggle() {
  const [on, setOn] = useState(false)

  useEffect(() => {
    setOn(telemetryAllowed())
  }, [])

  const toggle = () => {
    const next = !on
    setTelemetry(next)
    setOn(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="text-left text-xs text-muted underline decoration-line underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay"
    >
      Usage counts: {on ? 'on — turn off' : 'off — turn on'}
    </button>
  )
}
