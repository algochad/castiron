import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clsx } from 'clsx'
import {
  Columns2,
  DollarSign,
  FolderTree,
  GitCompare,
  Globe,
  Layers,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  Minimize2,
  PanelLeft,
  Pencil,
  Settings,
  ShieldCheck,
  Terminal,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react'
import {
  useAppStore,
  countPromptsWaitingElsewhere,
  formatPromptsWaiting,
} from '../store'
import { useGlobalWorkflowOpen } from '../hooks'
import { agentEngineLabel } from '../../../shared/agent-engine-label'
import { activeShortcuts } from '../utils/app-shortcuts'
import { formatShortcut } from '../../../shared/keyboard-shortcuts'
import { countRunningSubagentTasks } from '../../../shared/subagent-task'
import { SPLIT_PANE_SLOTS } from '../../../shared/split-pane'
import { sessionTabs as getSessionTabs } from '../utils/tab-navigation'
import { getSessionTitle } from '../utils/session-title'
import { pathsEqual } from '../../../shared/path-compare'
import { endSplitDrag, sessionTabDragSource, startSplitDrag } from './split-drag'
import { useContextMenu } from './context-menu'
import { DirectionalText } from './directional-text'
import { LayoutControls } from './focus-mode-controls'
import { ProjectBranchSelector } from './project-branch-selector'
import { ProjectSwitcher } from './project-switcher'
import { SessionNameInput } from './session-name-input'
import { SessionRuntimeIndicator } from './session-runtime-indicator'

/**
 * The one row of chrome above the workspace: the project, the open sessions of
 * that project, and the toggles of the right-hand tools. There is no second tab
 * row and no bottom status bar.
 */
export function TopBar(): React.JSX.Element {
  const { t } = useTranslation()
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)
  const sessionTabsVisible = useAppStore((state) => state.sessionTabsVisible)
  const activeWorkspace = useAppStore((state) => state.activeWorkspace)
  const setCurrentView = useAppStore((state) => state.setCurrentView)

  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b border-border bg-app px-2">
      {/* While the sidebar is open its own header carries the close button. */}
      {!sidebarOpen && (
        <button
          type="button"
          onClick={toggleSidebar}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
          title={t('common.showSidebar')}
          aria-label={t('common.showSidebar')}
        >
          <PanelLeft size={16} />
        </button>
      )}

      <ProjectSwitcher />
      {activeWorkspace && <ProjectBranchSelector key={activeWorkspace.id} workspaceId={activeWorkspace.id} />}

      {sessionTabsVisible && <SessionStrip />}

      <div className="ms-auto flex shrink-0 items-center gap-1.5">
        <StatusCluster />
        <DockToggles />
        <LayoutControls />
        <button
          type="button"
          onClick={() => setCurrentView('settings')}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
          title={t('common.settings')}
          aria-label={t('common.settings')}
        >
          <Settings size={15} />
        </button>
      </div>
    </header>
  )
}

/** The open sessions of the active project, as pills; drag one to split the chat. */
function SessionStrip(): React.JSX.Element | null {
  const { t } = useTranslation()
  const activeWorkspace = useAppStore((state) => state.activeWorkspace)
  const sessionList = useAppStore((state) => state.sessionList)
  const sessionRuntimes = useAppStore((state) => state.sessionRuntimes)
  const activeSessionRuntimeId = useAppStore((state) => state.activeSessionRuntimeId)
  const setWorkflowPanelOpen = useAppStore((state) => state.setWorkflowPanelOpen)
  const switchSession = useAppStore((state) => state.switchSession)
  const closeSessionTab = useAppStore((state) => state.closeSessionTab)
  const createNewSession = useAppStore((state) => state.createNewSession)
  const newSessionShortcut = useAppStore((state) => activeShortcuts(state).newSession)
  const setCurrentView = useAppStore((state) => state.setCurrentView)
  const sessionState = useAppStore((state) => state.sessionState)
  const setSessionName = useAppStore((state) => state.setSessionName)
  const sessionLoading = useAppStore((state) => state.sessionLoading)
  const openSplitPane = useAppStore((state) => state.openSplitPane)
  const splitPanes = useAppStore((state) => state.splitPanes)
  const splitPanesFull = splitPanes.length >= SPLIT_PANE_SLOTS.length
  const { show: showMenu, ContextMenuComponent } = useContextMenu()
  // The rename RPC reaches the runtime main has active, so only that tab
  // renames. A rename left open when another tab becomes active ends unsaved.
  const [renamingRuntimeId, setRenamingRuntimeId] = useState<string | null>(null)
  if (renamingRuntimeId !== null && !sessionRuntimes[renamingRuntimeId]?.active) setRenamingRuntimeId(null)

  const sessionTabs = useMemo(
    () => getSessionTabs(sessionRuntimes, activeWorkspace?.id),
    [activeWorkspace?.id, sessionRuntimes]
  )

  // An open project gets a new-session button even before its first session.
  if (!activeWorkspace) return null

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      {sessionTabs.map((runtime) => {
        const session = sessionList.find((item) => runtime.sessionPath && pathsEqual(item.path, runtime.sessionPath))
        const active = runtime.runtimeId === activeSessionRuntimeId || runtime.active
        // A session shown in a split pane: its tab focuses the pane instead of the main chat.
        const paneSlot = active ? undefined : splitPanes.find((pane) => pane.runtimeId === runtime.runtimeId)?.slot
        const dragSource = sessionTabDragSource(runtime.runtimeId, active, splitPanes)
        // The chat already shows this tab's session.
        const shown = Boolean(sessionState?.sessionFile && runtime.sessionPath && pathsEqual(sessionState.sessionFile, runtime.sessionPath))
        // A session gets its list row only once its file has content; until
        // then its name comes from the chat state (the shown session) or
        // from the runtime (a rename made while it was shown).
        const liveName = shown ? sessionState?.sessionName?.trim() || null : null
        const name = liveName || session?.name?.trim() || runtime.sessionName || null
        const title = session
          ? getSessionTitle(name, session.sessionId, session.preview)
          : name || t('workspaceTabs.newSessionFallback')
        if (renamingRuntimeId === runtime.runtimeId) {
          return (
            <div
              key={runtime.runtimeId}
              className="flex min-w-0 max-w-[240px] shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs text-primary"
            >
              <SessionRuntimeIndicator runtime={runtime} />
              <SessionNameInput
                initialName={name ?? ''}
                onDone={(newName) => {
                  setRenamingRuntimeId(null)
                  if (newName) void setSessionName(newName)
                }}
                className="w-40 px-1.5 py-0.5"
              />
            </div>
          )
        }
        return (
          <div
            key={runtime.runtimeId}
            onAuxClick={(event) => {
              if (event.button !== 1) return
              event.preventDefault()
              void closeSessionTab(runtime.runtimeId)
            }}
            onContextMenu={(event) => {
              // The document-level handler would show the default menu on top.
              event.nativeEvent.stopPropagation()
              showMenu(event, [
                ...(runtime.active
                  ? [{
                      id: 'session-tab-rename',
                      label: t('contextMenu.rename'),
                      icon: <Pencil size={14} />,
                      action: () => setRenamingRuntimeId(runtime.runtimeId),
                    }]
                  : []),
                // The main chat already shows the active tab; a pane already shows its own.
                ...(!active && paneSlot === undefined
                  ? [{
                      id: 'session-tab-split',
                      label: t('splitPane.openBeside'),
                      icon: <Columns2 size={14} />,
                      disabled: splitPanesFull,
                      action: () => { openSplitPane({ runtimeId: runtime.runtimeId }) },
                    }]
                  : []),
                {
                  id: 'session-tab-close',
                  label: t('workspaceTabs.closeSessionTab'),
                  icon: <X size={14} />,
                  action: () => void closeSessionTab(runtime.runtimeId),
                },
              ])
            }}
            className={clsx(
              'group relative flex min-w-0 max-w-[240px] shrink-0 items-stretch rounded-md border border-transparent text-xs transition-colors',
              active
                ? 'border-border bg-surface text-primary'
                : paneSlot !== undefined
                  ? 'bg-surface/50 text-secondary hover:bg-surface'
                  : 'text-muted hover:bg-surface/60 hover:text-secondary'
            )}
          >
            <button
              type="button"
              draggable={dragSource !== null}
              onDragStart={(event) => { if (dragSource !== null) startSplitDrag(event, dragSource) }}
              onDragEnd={endSplitDrag}
              onClick={() => {
                if (paneSlot !== undefined) {
                  setCurrentView('chat')
                  document.querySelector<HTMLTextAreaElement>(`[data-split-slot="${paneSlot}"] textarea`)?.focus()
                  return
                }
                if (!runtime.sessionPath) return
                setCurrentView('chat')
                // switchSession reloads a session with no messages yet, and
                // the reload then focuses the composer, which would end a
                // rename the second click of a double-click just opened.
                if (shown && !sessionLoading) return
                void switchSession(runtime.sessionPath, activeWorkspace.path)
              }}
              onDoubleClick={() => {
                if (runtime.active) setRenamingRuntimeId(runtime.runtimeId)
              }}
              // The select button fills the whole tab; the close button sits on top of it.
              className="flex h-7 min-w-0 flex-1 items-center gap-1.5 pl-2 pr-6 text-left"
              title={paneSlot !== undefined
                ? t('splitPane.shownBeside')
                : runtime.active ? t('workspaceTabs.sessionTabTitleRenamable', { path: runtime.sessionPath ?? '' }) : runtime.sessionPath ?? undefined}
              aria-current={active ? 'page' : undefined}
            >
              <SessionRuntimeIndicator runtime={runtime} />
              {paneSlot !== undefined && <Columns2 size={11} className="shrink-0 text-accent" aria-label={t('splitPane.shownBeside')} />}
              <DirectionalText text={title} className="truncate" />
            </button>
            <button
              type="button"
              onClick={() => void closeSessionTab(runtime.runtimeId)}
              className="absolute right-1 top-1/2 shrink-0 -translate-y-1/2 rounded p-0.5 text-faint opacity-0 transition-all hover:bg-highlight-strong hover:text-primary group-hover:opacity-100"
              title={t('workspaceTabs.closeSessionTab')}
              aria-label={t('workspaceTabs.closeSessionTab')}
            >
              <X size={11} />
            </button>
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => {
          setWorkflowPanelOpen(false)
          setCurrentView('chat')
          void createNewSession()
        }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-highlight hover:text-primary"
        title={newSessionShortcut
          ? t('settings.shortcuts.actionWithShortcut', { action: t('workspaceTabs.newSessionAriaLabel'), shortcut: formatShortcut(newSessionShortcut, window.piDesktop.system.platform) })
          : t('workspaceTabs.newSessionAriaLabel')}
        aria-label={t('workspaceTabs.newSessionAriaLabel')}
      >
        <MessageSquarePlus size={14} />
      </button>
      <button
        type="button"
        onClick={() => { openSplitPane() }}
        disabled={splitPanesFull}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-highlight hover:text-primary disabled:opacity-40 disabled:hover:bg-transparent"
        title={splitPanesFull ? t('splitPane.full') : t('splitPane.add')}
        aria-label={t('splitPane.add')}
      >
        <Columns2 size={14} />
      </button>
      {ContextMenuComponent}
    </div>
  )
}

/**
 * The session's running state in a few glyphs: streaming, queued prompts,
 * context use, cost, and the workflow runs of this project.
 */
function StatusCluster(): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const sessionStats = useAppStore((state) => state.sessionStats)
  const isStreaming = useAppStore((state) => state.isStreaming)
  const pendingSteering = useAppStore((state) => state.pendingSteering)
  const pendingFollowUp = useAppStore((state) => state.pendingFollowUp)
  const compactContext = useAppStore((state) => state.compactContext)
  const isCompacting = useAppStore((state) => state.sessionState?.isCompacting ?? false)
  const activeWorkspace = useAppStore((state) => state.activeWorkspace)
  const pendingPromptCounts = useAppStore((state) => state.pendingPromptCounts)
  const workflowPanelOpen = useAppStore((state) => state.workflowPanelOpen)
  const workflowRuns = useAppStore((state) => state.workflowRuns)
  const engineLabel = useAppStore((state) => agentEngineLabel(state.piEngine) ?? 'Pi')
  const activeWorkflowCount = workflowRuns.filter(
    (run) =>
      (!activeWorkspace || run.workspaceId === activeWorkspace.id) &&
      (run.status === 'running' || run.status === 'paused')
  ).length

  // Blocking prompts held for OTHER workspaces (any extension's select/
  // confirm/input/editor) — the active workspace's prompt is already on screen.
  const promptsWaitingElsewhere = countPromptsWaitingElsewhere(
    pendingPromptCounts,
    activeWorkspace?.id ?? null
  )

  return (
    <div className="flex shrink-0 items-center gap-2.5 text-[11px]">
      {isStreaming && (
        <span className="flex items-center gap-1 text-accent-fg" title={t('statusBar.streaming')}>
          <Loader2 size={11} className="animate-spin" />
          <span className="hidden xl:inline">{t('statusBar.streaming')}</span>
        </span>
      )}
      {pendingSteering.length > 0 && (
        <span className="text-warning">{t('statusBar.steerQueued', { count: pendingSteering.length })}</span>
      )}
      {pendingFollowUp.length > 0 && (
        <span className="text-warning">{t('statusBar.followUpQueued', { count: pendingFollowUp.length })}</span>
      )}
      {promptsWaitingElsewhere > 0 && (
        <span
          className="text-warning"
          title={t('statusBar.waitingOnPromptElsewhere', { agent: engineLabel })}
        >
          {formatPromptsWaiting(promptsWaitingElsewhere)}
        </span>
      )}

      {/* Dedicated workflow navigator */}
      <button
        data-workflow-toggle="true"
        onClick={() => {
          // Session-surface button: opens the active session's runs (scoped by
          // Pi's header UUID, the exact identifier persisted runs carry). The
          // global list is only a fallback for the no-session state; closing
          // preserves the scope so a close/reopen stays in-session.
          const state = useAppStore.getState()
          if (state.workflowPanelOpen) state.setWorkflowPanelOpen(false)
          else if (state.sessionState?.sessionId) state.openWorkflowRunsForSession(state.sessionState.sessionId)
          else state.setWorkflowPanelOpen(true)
        }}
        className={clsx(
          'flex items-center gap-1 rounded px-1 py-0.5 transition-colors',
          workflowPanelOpen || activeWorkflowCount > 0 ? 'text-accent-fg' : 'text-dim hover:text-secondary'
        )}
        title={t('statusBar.openWorkflowRuns')}
        aria-label={t('statusBar.openWorkflowRuns')}
      >
        <WorkflowIcon size={12} />
        {activeWorkflowCount > 0 && <span className="tabular-nums">{activeWorkflowCount}</span>}
      </button>

      {sessionStats?.contextUsage && (
        <div
          className="flex items-center gap-1 text-dim"
          title={t('statusBar.contextUsage', {
            tokens: sessionStats.contextUsage.tokens?.toLocaleString(i18n.language) ?? '?',
            contextWindow: sessionStats.contextUsage.contextWindow.toLocaleString(i18n.language),
          })}
        >
          <Layers size={11} />
          <span className="tabular-nums">
            {Number.isFinite(sessionStats.contextUsage.percent)
              ? `${Math.round(sessionStats.contextUsage.percent as number)}%`
              : '0%'}
          </span>
        </div>
      )}

      {sessionStats?.contextUsage && (
        <button
          onClick={() => compactContext()}
          disabled={isCompacting}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-dim transition-colors hover:text-secondary disabled:cursor-not-allowed disabled:opacity-50"
          title={t('statusBar.compactContextTitle')}
          aria-label={t('statusBar.compactContextTitle')}
        >
          {isCompacting ? (
            <Loader2 size={11} className="animate-spin" />
          ) : (
            <Minimize2 size={11} />
          )}
        </button>
      )}

      {sessionStats?.cost !== undefined && sessionStats.cost > 0 && (
        <div className="flex items-center gap-0.5 text-dim" title={t('statusBar.costTitle')}>
          <DollarSign size={11} />
          <span className="tabular-nums">{sessionStats.cost.toFixed(2)}</span>
        </div>
      )}
    </div>
  )
}

/** The right-hand tools of the chat view, as one segmented control. */
function DockToggles(): React.JSX.Element | null {
  const { t } = useTranslation()
  const currentView = useAppStore((state) => state.currentView)
  const globalWorkflowOpen = useGlobalWorkflowOpen()
  const reviewOpen = useAppStore((state) => state.reviewOpen)
  const terminalOpen = useAppStore((state) => state.terminalOpen)
  const sidePanel = useAppStore((state) => state.chatSidePanel)
  const diffShortcut = useAppStore((state) => activeShortcuts(state).diff)
  const setSidePanel = useAppStore((state) => state.setChatSidePanel)
  const runningSubagents = useAppStore((state) => countRunningSubagentTasks(state.subagentTasks))

  if (currentView !== 'chat' || globalWorkflowOpen) return null

  return (
    <div role="group" aria-label={t('topBar.dockAriaLabel')} className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface/60 p-0.5">
      <DockButton
        icon={<ShieldCheck size={15} />}
        active={reviewOpen}
        onClick={() => useAppStore.getState().toggleReview()}
        title={t('chat.toolbar.reviewPanel')}
      />
      <DockButton
        icon={<FolderTree size={15} />}
        active={sidePanel === 'files'}
        onClick={() => void setSidePanel(sidePanel === 'files' ? null : 'files')}
        title={t('chat.toolbar.fileTree')}
      />
      <DockButton
        icon={<GitCompare size={15} />}
        active={sidePanel === 'diff'}
        onClick={() => void setSidePanel(sidePanel === 'diff' ? null : 'diff')}
        title={diffShortcut
          ? t('settings.shortcuts.actionWithShortcut', { action: t('chat.toolbar.diffViewer'), shortcut: formatShortcut(diffShortcut, window.piDesktop.system.platform) })
          : t('chat.toolbar.diffViewer')}
      />
      <DockButton
        icon={<ListChecks size={15} />}
        active={sidePanel === 'tasks'}
        onClick={() => void setSidePanel(sidePanel === 'tasks' ? null : 'tasks')}
        title={t('chat.toolbar.subagents')}
        badge={runningSubagents}
        badgeLabel={t('chat.toolbar.subagentsRunning', { count: runningSubagents })}
      />
      <DockButton
        icon={<Globe size={15} />}
        active={sidePanel === 'browser'}
        onClick={() => void setSidePanel(sidePanel === 'browser' ? null : 'browser')}
        title={t('chat.toolbar.browser')}
      />
      <DockButton
        icon={<Terminal size={15} />}
        active={terminalOpen}
        onClick={() => useAppStore.getState().toggleTerminal()}
        title={terminalOpen ? t('statusBar.hideTerminal') : t('statusBar.showTerminal')}
      />
    </div>
  )
}

function DockButton({
  icon,
  active,
  onClick,
  title,
  badge,
  badgeLabel,
}: {
  icon: React.ReactNode
  active: boolean
  onClick: () => void
  title: string
  badge?: number
  /** Spoken instead of `title` while the badge shows, so the count is not visual only. */
  badgeLabel?: string
}): React.JSX.Element {
  const showBadge = badge !== undefined && badge > 0
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={showBadge && badgeLabel ? badgeLabel : title}
      className={clsx(
        'relative flex h-6 w-6 items-center justify-center rounded-md transition-colors',
        active
          ? 'bg-card text-primary'
          : 'text-dim hover:bg-highlight hover:text-secondary'
      )}
      title={title}
    >
      {icon}
      {showBadge && (
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent-bg px-0.5 text-[9px] font-semibold leading-none text-accent-fg tabular-nums">
          {badge}
        </span>
      )}
    </button>
  )
}
