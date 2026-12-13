import { useEffect } from 'react'
import { useLocation } from 'react-router'

import { flush, installTelemetry, track } from '../lib/telemetry'

/**
 * One page view per route change, plus the global error listeners. The router
 * owns navigation, so this is the only place that counts a view.
 */
export function Telemetry() {
  const { pathname } = useLocation()

  useEffect(() => {
    installTelemetry()
  }, [])

  useEffect(() => {
    track('page_view')
    return () => {
      void flush()
    }
  }, [pathname])

  return null
}
