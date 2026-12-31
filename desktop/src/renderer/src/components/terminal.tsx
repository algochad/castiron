import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clsx } from 'clsx'
import { useAppStore } from '../store'
import { ResizeHandle } from './resize-handle'
import { clampTerminalHeight, DEFAULT_TERMINAL_HEIGHT, MAX_TERMINAL_HEIGHT_RATIO } from '../../../shared/terminal-height'
import { TERN_PARTITION, type TernStatus } from '../../../shared/tern'
import { buildContextMentionAttachment } from '../utils/context-mentions'
import { Webview, type WebviewElement } from './webview-tag'
import {
  Terminal as TerminalIcon,
  X,
  Maximize2,
  Minimize2,
  Send,
} from 'lucide-react'

// Tern's own installer, shown when the command is not on this machine.
const TERN_INSTALL_COMMAND = 'curl -fsSL https://stencil.so/tern.sh | sh'
// Present (empty) means on: a link the user clicks in the client reaches main,
// which opens it in the system browser (main/tern-guest-session.ts).
const ALLOW_POPUPS = ''

/**
 * The terminal panel: Tern's web client in a <webview>. Tern's daemon keeps the
 * panes, so the panel shows the same sessions as a Tern window, and the
 * CastIron CLI run in a pane draws its own interface natively.
 */
export function TerminalPanel(): React.JSX.Element | null {
  const { t } = useTranslation()
  const open = useAppStore((state) => state.terminalOpen)
  const workspaceId = useAppStore((state) => state.activeWorkspace?.id)
  const workspaceName = useAppStore((state) => state.activeWorkspace?.name)
  const toggleTerminal = useAppStore((state) => state.toggleTerminal)

  // Once opened the panel stays mounted, so the client keeps its connection
  // and its scrollback while the panel is hidden.
  const [opened, setOpened] = useState(open)
  const [status, setStatus] = useState<TernStatus | null>(null)
  const [paneFailed, setPaneFailed] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [height, setHeight] = useState(DEFAULT_TERMINAL_HEIGHT)
  const panelRef = useRef<HTMLDivElement>(null)
  const webviewRef = useRef<WebviewElement>(null)

  useEffect(() => {
    if (open) setOpened(true)
  }, [open])

  // Start Tern when the panel first opens, and follow its state from then on.
  // The shortcut pressed inside the client comes back through main.
  useEffect(() => {
    if (!opened) return
    let active = true
    void window.piDesktop.tern.status().then((next) => {
      if (active) setStatus(next)
    })
    const offStatus = window.piDesktop.tern.onStatus(setStatus)
    const offToggle = window.piDesktop.tern.onToggle(() => useAppStore.getState().toggleTerminal())
    return () => {
      active = false
      offStatus()
      offToggle()
    }
  }, [opened])

  // The pane shown follows the active workspace while the panel is open.
  useEffect(() => {
    if (!open || !workspaceId || status?.state !== 'ready') return
    let active = true
    setPaneFailed(false)
    void window.piDesktop.tern.showWorkspace(workspaceId).catch(() => {
      if (active) setPaneFailed(true)
    })
    return () => {
      active = false
    }
  }, [open, workspaceId, status?.state])

  useEffect(() => {
    if (open) webviewRef.current?.focus()
  }, [open])

  const sendToChat = useCallback(async (): Promise<void> => {
    const workspace = useAppStore.getState().activeWorkspace
    if (!workspace) return
    const text = await window.piDesktop.tern.capture(workspace.id, true)
    const attachment = buildContextMentionAttachment('terminal', text, Date.now())
    if (!attachment) return
    if (useAppStore.getState().stagePickedAttachments(workspace.id, [attachment])) {
      // A maximized terminal leaves the composer no height: restore it so the
      // attachment and the focused composer are on screen.
      setMaximized(false)
      useAppStore.setState({ composerFocusRequested: true })
    }
  }, [])

  if (!opened && !open) return null

  return (
    <div
      ref={panelRef}
      // Maximized takes the chat pane's full height, so the chat above it keeps
      // no height but stays mounted. Restore returns to the dragged height.
      style={{
        display: open ? undefined : 'none',
        ...(maximized ? {} : { height, maxHeight: `${MAX_TERMINAL_HEIGHT_RATIO * 100}%` }),
      }}
      className={clsx(
        'flex min-h-0 shrink-0 flex-col border-t border-border bg-app',
        maximized && 'basis-full'
      )}
    >
      <ResizeHandle axis="y" onResize={(delta) => {
        const panel = panelRef.current
        if (!panel?.parentElement) return
        setHeight(clampTerminalHeight(panel.getBoundingClientRect().height - delta, panel.parentElement.clientHeight))
        setMaximized(false)
      }} />
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5">
        <div className="flex items-center gap-2">
          <TerminalIcon size={14} className="text-dim" />
          <span className="text-xs text-muted">{t('terminal.title')}</span>
          {workspaceName && <span className="text-[10px] text-faint">{workspaceName}</span>}
          {paneFailed && <span className="text-[10px] text-error">{t('terminal.workspaceFailed')}</span>}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void sendToChat()}
            className="rounded p-1 text-faint hover:text-muted transition-colors"
            title={t('terminal.sendToChatTitle')}
            aria-label={t('common.sendToChat')}
          >
            <Send size={12} />
          </button>
          <button
            onClick={() => setMaximized(!maximized)}
            className="rounded p-1 text-faint hover:text-muted transition-colors"
            title={maximized ? t('terminal.restoreLabel') : t('terminal.maximizeLabel')}
            aria-label={maximized ? t('terminal.restoreLabel') : t('terminal.maximizeLabel')}
          >
            {maximized ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
          <button
            onClick={toggleTerminal}
            className="rounded p-1 text-faint hover:text-muted transition-colors"
            title={t('terminal.hideTitle')}
            aria-label={t('terminal.hideTitle')}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {status?.state === 'ready' ? (
          <Webview
            // A restarted server listens on another port: a new client, not a stale one.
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
    </div>
  )
}

/** What the panel shows until the client is there: Tern starting, missing or failed. */
export function TernNotice({ status, onRetry }: { status: TernStatus | null; onRetry: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const failed = status?.state === 'failed'
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-xs text-muted">
        {failed
          ? status.message
          : status?.state === 'missing'
            ? t('terminal.notInstalled')
            : status?.state === 'unavailable' ? t('terminal.unavailable') : t('terminal.starting')}
      </p>
      {status?.state === 'missing' && (
        <code className="rounded bg-surface px-2 py-1 text-[11px] text-secondary">{TERN_INSTALL_COMMAND}</code>
      )}
      {(failed || status?.state === 'missing') && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-border px-2 py-1 text-xs text-secondary hover:bg-surface-hover transition-colors"
        >
          {t('terminal.retry')}
        </button>
      )}
    </div>
  )
}
