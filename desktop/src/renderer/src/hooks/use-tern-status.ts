import { useEffect, useState } from 'react'
import type { TernStatus } from '../../../shared/tern'

/**
 * Tern's live state for the window; the first call starts it, like the center
 * view does. Subscribe once at the surface that shows it (the sidebar footer),
 * not in every component that needs a piece of it.
 */
export function useTernStatus(): TernStatus | null {
  const [status, setStatus] = useState<TernStatus | null>(null)
  useEffect(() => {
    let active = true
    void window.piDesktop.tern.status()
      .then((next) => { if (active) setStatus(next) })
      .catch(() => undefined)
    const off = window.piDesktop.tern.onStatus(setStatus)
    return () => {
      active = false
      off()
    }
  }, [])
  return status
}
