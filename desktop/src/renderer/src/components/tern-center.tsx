import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store'
import { TERN_PARTITION, type TernStatus } from '../../../shared/tern'
import { TernNotice } from './terminal'
import { Webview, type WebviewElement } from './webview-tag'

// Present (empty) means on: links in the client open in the system browser.
const ALLOW_POPUPS = ''
// Last status seen, so remounting the center (back from another view or a
// minimized window) paints the webview at once instead of a "starting" notice.
let lastStatus: TernStatus | null = null

/**
 * The center view: Tern's web client drawing the omp/CastIron agent natively.
 * Tern's own tabs are the center view's tabs — a tab is a terminal (shell) or
 * an agent session; the workspace's CastIron agent tab is opened and focused
 * when the workspace changes. The structured chat view is gone permanently.
 */
export function TernCenter(): React.JSX.Element {
  const workspaceId = useAppStore((state) => state.activeWorkspace?.id)
  const currentView = useAppStore((state) => state.currentView)
  const terminalOpen = useAppStore((state) => state.terminalOpen)
  const [status, setStatus] = useState<TernStatus | null>(() => lastStatus)
  const [paneFailed, setPaneFailed] = useState(false)
  const webviewRef = useRef<WebviewElement>(null)

  useEffect(() => {
    let active = true
    const update = (next: TernStatus): void => {
      lastStatus = next
      setStatus(next)
    }
    void window.piDesktop.tern.status().then((next) => {
      if (active) update(next)
    })
    const offStatus = window.piDesktop.tern.onStatus(update)
    const offToggle = window.piDesktop.tern.onToggle(() => useAppStore.getState().toggleTerminal())
    return () => {
      active = false
      offStatus()
      offToggle()
    }
  }, [])

  // Keep the workspace's CastIron agent tab open and shown in the center view.
  // Closing the docked terminal panel returns to it as well.
  useEffect(() => {
    if (!workspaceId || status?.state !== 'ready' || terminalOpen || currentView !== 'chat') return
    let active = true
    setPaneFailed(false)
    void window.piDesktop.tern.showWorkspaceAgent(workspaceId).catch(() => {
      if (active) setPaneFailed(true)
    })
    return () => {
      active = false
    }
  }, [workspaceId, status?.state, terminalOpen, currentView])

  useEffect(() => {
    if (currentView === 'chat') webviewRef.current?.focus()
  }, [currentView, workspaceId])

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app">
      {paneFailed && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3 py-1 text-center text-[10px] text-error">
          {useAppStore.getState().activeWorkspace ? 'Could not open the CastIron agent tab' : ''}
        </div>
      )}
      {status?.state === 'ready' ? (
        <Webview
          key={status.url}
          ref={webviewRef}
          src={status.url}
          partition={TERN_PARTITION}
          allowpopups={ALLOW_POPUPS}
          className="h-full w-full"
        />
      ) : (
        <TernNotice status={status} onRetry={() => void window.piDesktop.tern.restart().then(setStatus)} />
      )}
    </div>
  )
}
