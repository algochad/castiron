import { useTranslation } from 'react-i18next'
import { clsx } from 'clsx'
import {
  DollarSign,
  FolderTree,
  GitCompare,
  Globe,
  Layers,
  ListChecks,
  Loader2,
  Minimize2,
  PanelLeft,
  Settings,
  ShieldCheck,
  Terminal,
  Workflow as WorkflowIcon,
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
import { LayoutControls } from './focus-mode-controls'
import { ProjectBranchSelector } from './project-branch-selector'
import { ProjectSwitcher } from './project-switcher'

/**
 * The one row of chrome above the workspace: the project, its branch and the
 * toggles of the right-hand tools. The center view's tabs belong to Tern (the
 * omp view), so there is no second tab row and no bottom status bar.
 */
export function TopBar(): React.JSX.Element {
  const { t } = useTranslation()
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)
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
