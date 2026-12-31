import { Fragment, useMemo, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore, selectActiveExtensionStatuses } from '../store'
import { DEFAULT_AGENT_ENGINE_LABEL, agentEngineLabel } from '../../../shared/agent-engine-label'
import { pathGroupKey, pathsEqual } from '../../../shared/path-compare'
import { PI_DESKTOP_PRODUCT_NAME } from '../../../shared/product-name'
import { clsx } from 'clsx'
import {
  Home,
  MessageSquare,
  Settings,
  FolderOpen,
  Plus,
  PanelLeftClose,
  Activity,
  LayoutDashboard,
  Package,
  ChevronDown,
  StickyNote,
  Archive,
  Sparkles,
  Stethoscope,
  Workflow as WorkflowIcon,
  Zap,
  Search,
  X,
} from 'lucide-react'
import { CastIronLogo } from './castiron-logo'
import { StatusPopover } from './status-popover'
import { useContextMenu, buildOpenPathMenuItems, buildSessionContextMenu, useSessionOpenBeside, useSessionPinActions } from './context-menu'
import { SessionRowIcon, SessionUnreadDot } from './session-row-markers'
import { SessionNameInput } from './session-name-input'
import { orderSessionsPinnedFirst } from '../utils/session-pin-order'
import { groupSessionsByRecency, sessionMatchesQuery, type SessionBucket } from './sidebar-session-groups'
import { getSessionEngineLabel, getSessionRowLabels, hasMixedSessionEngines } from './sidebar-session-labels'
import { ResizeHandle } from './resize-handle'
import { formatRelativeTime } from '../utils/format-relative-time'
import { SessionRuntimeIndicator } from './session-runtime-indicator'
import { resolveRunSessionId } from '../utils/workflow-runs'
import { useGlobalWorkflowOpen } from '../hooks'
import { useTernStatus } from '../hooks/use-tern-status'
import { ternStatusLabel } from '../utils/tern-status'
import { OpenProjectButton } from './open-project-button'
import { clampSidebarWidth, resolveSidebarWidth } from '../../../shared/sidebar-width'
import { statusBarStatuses } from '../utils/extension-status-line'
import type { SessionListItem } from '../../../shared/ipc-contracts'
import { quickChatEntryTitle } from './sidebar-quick-chat'
import { DirectionalText } from './directional-text'

/** Views reachable from the sidebar's tool row. */
type ToolView = 'packages' | 'notes' | 'skills' | 'diagnostics' | 'settings'

/** Cap how many workspace groups appear when no project is open. */
const MAX_RECENT_GROUPS = 12
/** Cap sessions shown inside an expanded workspace group. */
const MAX_SESSIONS_PER_GROUP = 12
/** Cap the flat list a search shows. */
const MAX_SEARCH_RESULTS = 50

interface RecentSessionGroup {
  projectPath: string
  projectName: string
  sessions: SessionListItem[]
  latest: SessionListItem
}

// Group path of sessions whose project folder is not known.
const UNKNOWN_PROJECT_PATH = 'unknown'
const ARCHIVED_COLLAPSED_STORAGE_KEY = 'pi-desktop.sidebar.archived.collapsed'

function ArchivedSection({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(ARCHIVED_COLLAPSED_STORAGE_KEY) !== 'true'
    } catch { return true }
  })
  const toggle = (): void => {
    const nextOpen = !open
    setOpen(nextOpen)
    try { localStorage.setItem(ARCHIVED_COLLAPSED_STORAGE_KEY, String(!nextOpen)) } catch { /* Storage is optional. */ }
  }
  return (
    <section className="mt-2 border-t border-border pt-1">
      <button
        type="button"
        aria-expanded={open}
        title={open ? t('sidebar.archived.collapseTitle') : t('sidebar.archived.expandTitle')}
        onClick={toggle}
        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted hover:bg-surface-hover hover:text-primary focus-visible:ring-1 focus-visible:ring-focus"
      >
        <ChevronDown size={12} aria-hidden="true" className={clsx('shrink-0 transition-transform', !open && '-rotate-90')} />
        <Archive size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      {open && <div className="max-h-48 overflow-y-auto pb-1">{children}</div>}
    </section>
  )
}

/**
 * The statuses the session's extensions set (`ctx.ui.setStatus`), on one line
 * like Pi's footer. It cuts off with an ellipsis; the tooltip has every status
 * in full.
 */
function ExtensionStatusLine(): React.JSX.Element | null {
  const extensionStatuses = useAppStore(selectActiveExtensionStatuses)
  const statuses = useMemo(() => statusBarStatuses(extensionStatuses), [extensionStatuses])
  if (statuses.length === 0) return null
  return (
    <div
      className="mt-1 truncate px-1 text-[11px] text-dim"
      title={statuses.map((status) => status.text).join('\n')}
    >
      {statuses.map((status, index) => (
        <Fragment key={status.key}>
          {index > 0 && <span className="text-faint" aria-hidden="true"> · </span>}
          <span>{status.text}</span>
        </Fragment>
      ))}
    </div>
  )
}

export function Sidebar(): React.JSX.Element {
  const { t } = useTranslation()
  const activeEngineLabel = useAppStore((state) => agentEngineLabel(state.piEngine) ?? DEFAULT_AGENT_ENGINE_LABEL)
  const currentView = useAppStore((state) => state.currentView)
  const setCurrentView = useAppStore((state) => state.setCurrentView)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)
  const sessionState = useAppStore((state) => state.sessionState)
  const sessionList = useAppStore((state) => state.sessionList)
  const sessionRuntimes = useAppStore((state) => state.sessionRuntimes)
  const activeSessionRuntimeId = useAppStore((state) => state.activeSessionRuntimeId)
  const createNewSession = useAppStore((state) => state.createNewSession)
  const setTaskLauncherOpen = useAppStore((state) => state.setTaskLauncherOpen)
  const openWorkflowRunsForSession = useAppStore((state) => state.openWorkflowRunsForSession)
  const openWorkflowRunsForWorkspace = useAppStore((state) => state.openWorkflowRunsForWorkspace)
  const setWorkflowPanelOpen = useAppStore((state) => state.setWorkflowPanelOpen)
  const workflowPanelOpen = useAppStore((state) => state.workflowPanelOpen)
  const workflowPanelWorkspaceId = useAppStore((state) => state.workflowPanelWorkspaceId)
  const workflowPanelFilter = useAppStore((state) => state.workflowPanelFilter)
  const globalWorkflowOpen = useGlobalWorkflowOpen()
  const setSessionsScope = useAppStore((state) => state.setSessionsScope)
  const activeWorkspace = useAppStore((state) => state.activeWorkspace)
  const archivedSessions = useAppStore((state) => state.archivedSessions)
  const pinnedSessions = useAppStore((state) => state.pinnedSessions)
  const unreadSessions = useAppStore((state) => state.unreadSessions)
  const sessionPinActions = useSessionPinActions()
  const sessionOpenBeside = useSessionOpenBeside()
  const archiveSession = useAppStore((state) => state.archiveSession)
  const unarchiveSession = useAppStore((state) => state.unarchiveSession)
  const deleteSession = useAppStore((state) => state.deleteSession)
  const setSessionName = useAppStore((state) => state.setSessionName)
  const persistedWidth = useAppStore((state) => state.settings?.sidebarWidth)
  const quickChatShortcut = useAppStore((state) => state.settings?.shortcuts.quickChat ?? null)
  const saveSidebarWidth = useAppStore((state) => state.saveSidebarWidth)
  const piStatus = useAppStore((state) => state.piStatus)
  const piPid = useAppStore((state) => state.piPid)
  const ternStatus = useTernStatus()

  const { show: showMenu, ContextMenuComponent: SessionMenu } = useContextMenu()

  // The live width during a drag. Kept local so dragging never writes
  // settings.json; the draft outlives the drag so the row does not jump while the
  // save round-trips, and a remount falls back to the saved value.
  const [widthDraft, setWidthDraft] = useState<number | null>(null)
  const sidebarWidth = resolveSidebarWidth(widthDraft, persistedWidth)
  const savedWidth = resolveSidebarWidth(null, persistedWidth)
  // The handle registers its mousemove listener once per drag, so its callback
  // closes over a single render. Deltas must therefore accumulate through the
  // state updater — reading the width off a render-scoped value (or a ref written
  // during render) drops every event that lands before React re-renders.
  const widthRef = useRef(sidebarWidth)

  const applyResizeDelta = (delta: number): void => {
    setWidthDraft((current) => {
      const next = clampSidebarWidth((current ?? savedWidth) + delta)
      // Mirrored for onResizeEnd, which has no access to the updated state.
      widthRef.current = next
      return next
    })
  }

  // Pi's rename targets the active session, exposed through its list row.
  const [renaming, setRenaming] = useState(false)

  const finishSessionRename = (name: string | null): void => {
    setRenaming(false)
    if (name) void setSessionName(name)
  }

  // Archived sessions live in their own collapsible section; the list excludes them.
  const activeSessions = useMemo(
    () => sessionList.filter((s) => !(s.sessionId in archivedSessions)),
    [sessionList, archivedSessions]
  )
  const archivedList = useMemo(
    () => sessionList.filter((s) => s.sessionId in archivedSessions),
    [sessionList, archivedSessions]
  )

  const [query, setQuery] = useState('')
  const searching = query.trim().length > 0

  // The sessions this sidebar lists: the open project's, newest first, or every
  // project's when none is open (cross-project history stays in Sessions).
  const listedSessions = useMemo(() => {
    const scoped = activeWorkspace?.path
      ? activeSessions.filter((session) => pathsEqual(session.projectPath, activeWorkspace.path))
      : activeSessions
    return [...scoped].sort((a, b) => b.lastModified - a.lastModified)
  }, [activeSessions, activeWorkspace?.path])

  const searchResults = useMemo(
    () => (searching ? listedSessions.filter((session) => sessionMatchesQuery(session, query)) : []),
    [listedSessions, searching, query]
  )

  const recencyGroups = useMemo(
    () => (activeWorkspace && !searching ? groupSessionsByRecency(listedSessions, pinnedSessions, Date.now()) : []),
    [activeWorkspace, searching, listedSessions, pinnedSessions]
  )

  // Group by project folder (path). Display name = folder basename.
  const recentGroups = useMemo((): RecentSessionGroup[] => {
    if (activeWorkspace || searching) return []
    // Group key is case-fold only on win32 (shared path-compare helper).
    const byProject = new Map<string, { displayPath: string; sessions: SessionListItem[] }>()
    for (const session of activeSessions) {
      const displayPath = session.projectPath || UNKNOWN_PROJECT_PATH
      const key = pathGroupKey(displayPath)
      const existing = byProject.get(key)
      if (existing) existing.sessions.push(session)
      else byProject.set(key, { displayPath, sessions: [session] })
    }

    const groups: RecentSessionGroup[] = []
    for (const { displayPath, sessions } of byProject.values()) {
      // The newest session names the folder and orders the groups; pins only
      // order the rows inside the group.
      const sorted = [...sessions].sort((a, b) => b.lastModified - a.lastModified)
      const latest = sorted[0]
      if (!latest) continue
      const folderName =
        latest.projectName?.trim() ||
        displayPath.split(/[\\/]/).filter(Boolean).pop() ||
        displayPath
      groups.push({
        projectPath: displayPath,
        projectName: folderName,
        sessions: orderSessionsPinnedFirst(sorted, pinnedSessions).slice(0, MAX_SESSIONS_PER_GROUP),
        latest,
      })
    }

    groups.sort((a, b) => b.latest.lastModified - a.latest.lastModified)
    return groups.slice(0, MAX_RECENT_GROUPS)
  }, [activeSessions, activeWorkspace, searching, pinnedSessions])

  // Explicit expand/collapse overrides. Folders default to collapsed except the
  // one that contains the active session (until the user toggles).
  const [expandOverride, setExpandOverride] = useState<Record<string, boolean>>({})

  const activeProjectKey = useMemo(() => {
    if (!sessionState?.sessionFile) return null
    const active = activeSessions.find((s) => s.path === sessionState.sessionFile)
    return active ? pathGroupKey(active.projectPath || UNKNOWN_PROJECT_PATH) : null
  }, [activeSessions, sessionState?.sessionFile])

  const isGroupExpanded = (projectPath: string): boolean => {
    const key = pathGroupKey(projectPath)
    if (Object.prototype.hasOwnProperty.call(expandOverride, key)) {
      return expandOverride[key]
    }
    return activeProjectKey === key
  }

  const toggleGroup = (projectPath: string): void => {
    const key = pathGroupKey(projectPath)
    setExpandOverride((prev) => ({
      ...prev,
      [key]: !isGroupExpanded(projectPath),
    }))
  }

  // Gated on every known session, not on one section's slice, so the same chat
  // carries the same tag in the list and under Archived.
  const showEngineTags = useMemo(() => hasMixedSessionEngines(sessionList), [sessionList])

  const startNewSession = async (): Promise<void> => {
    if (!activeWorkspace) {
      setCurrentView('home')
      return
    }
    setCurrentView('chat')
    await createNewSession()
  }

  // A tool view is only "showing" when nothing covers it — the global workflow
  // surface replaces the main pane while currentView stays put behind it.
  const toolViewShowing = (view: ToolView): boolean => currentView === view && !globalWorkflowOpen

  // Tool entries are toggles, like every other tab-like control here: clicking
  // the one already on screen returns to Chat, while a covered one is revealed
  // rather than dismissed.
  const openToolView = (view: ToolView): void => {
    const showing = toolViewShowing(view)
    setWorkflowPanelOpen(false)
    setCurrentView(showing ? 'chat' : view)
  }

  // Workspace auto-switch/create + session switch + show Chat, shared with the
  // session panel and the quick switcher.
  const openSession = useAppStore((state) => state.openSessionItem)

  const handleSessionRightClick = (e: React.MouseEvent, session: SessionListItem): void => {
    // Prevent the app-level document-level contextmenu handler from also
    // firing (which would build & show a *default* menu on top of ours).
    // React's synthetic stopPropagation isn't enough — that handler is
    // attached to `document` and fires on native bubbling.
    e.nativeEvent.stopPropagation()
    const isActive = sessionState?.sessionFile === session.path
    showMenu(
      e,
      buildSessionContextMenu(session, session.sessionId in archivedSessions, {
        onOpen: (s) => { openSession(s) },
        onArchive: (id) => archiveSession(id),
        onUnarchive: (id) => unarchiveSession(id),
        onDelete: (s) => { deleteSession(s) },
        // Rename only offered for the active session (Pi renames the active one).
        onRename: isActive ? () => setRenaming(true) : undefined,
        onRuns: (s) => openWorkflowRunsForSession(resolveRunSessionId(s.piSessionId, s.sessionId) ?? s.sessionId),
        pin: sessionPinActions(session.sessionId),
        // The main chat already shows the active session.
        openBeside: isActive ? undefined : sessionOpenBeside(session),
      })
    )
  }

  const renderSessionRow = (
    session: SessionListItem,
    options?: { nested?: boolean; showProject?: boolean }
  ): React.JSX.Element => {
    const labels = getSessionRowLabels(session)
    // Runs are keyed by Pi's header UUID, never the filename stem (the
    // tags/archive registry key). The stem suffix IS the UUID, so it is a
    // safe fallback when a row's header is unreadable.
    const workflowSessionId = resolveRunSessionId(session.piSessionId, session.sessionId) ?? session.sessionId
    const runtime = Object.values(sessionRuntimes).find((item) => item.sessionPath && pathsEqual(item.sessionPath, session.path))
    const isActive = sessionState?.sessionFile === session.path || runtime?.runtimeId === activeSessionRuntimeId
    const nested = options?.nested ?? false
    const engineLabel = showEngineTags ? getSessionEngineLabel(session) : null
    const pinned = session.sessionId in pinnedSessions

    // Inline rename for the active row.
    if (isActive && renaming) {
      return (
        <div
          key={session.path}
          className={clsx(
            'flex w-full items-center gap-2 rounded-md bg-card px-2 py-1.5',
            nested && 'ps-2'
          )}
        >
          <SessionRowIcon pinned={pinned} className="text-muted" />
          <SessionNameInput
            initialName={sessionState?.sessionName ?? ''}
            onDone={finishSessionRename}
            className="flex-1 px-2 py-0.5 text-sm"
          />
        </div>
      )
    }

    return (
      <div key={session.path} className="group relative">
        <button
          onClick={() => openSession(session)}
          onDoubleClick={() => { if (isActive) setRenaming(true) }}
          onContextMenu={(e) => handleSessionRightClick(e, session)}
          // The full title leads, so a preview too long for the current width is
          // still readable on hover.
          title={
            isActive
              ? t('sidebar.sessionRow.tooltipActive', { title: labels.title })
              : t('sidebar.sessionRow.tooltipInactive', { title: labels.title })
          }
          className={clsx(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 pe-7 text-start text-[13px] transition-colors',
            nested && 'ps-2',
            isActive
              ? 'bg-card text-primary'
              : 'text-secondary hover:bg-highlight'
          )}
        >
          <SessionRowIcon pinned={pinned} />
          <div className="min-w-0 flex-1">
            <DirectionalText as="div" text={labels.title} className="truncate" />
            <div className="truncate text-[11px] text-dim">
              {engineLabel && `${engineLabel} · `}
              {options?.showProject && `${labels.subtitle ?? session.projectPath} · `}
              {formatRelativeTime(session.lastModified, Date.now())}
            </div>
          </div>
          {session.sessionId in unreadSessions && <SessionUnreadDot />}
          {runtime && <SessionRuntimeIndicator runtime={runtime} />}
        </button>
        {/* Sibling (not child) of the row button, so no nested interactive
            elements: the row's click/double-click/context-menu never fire for
            this icon. Shows an empty filtered state when the session has no runs. */}
        <button
          type="button"
          onClick={() => openWorkflowRunsForSession(workflowSessionId)}
          className="absolute end-1 top-1/2 -translate-y-1/2 rounded p-1 text-faint opacity-0 transition-opacity hover:bg-highlight hover:text-accent-fg focus-visible:opacity-100 group-hover:opacity-100"
          title={t('sidebar.workflowRunsForSession')}
          aria-label={t('sidebar.workflowRunsForSession')}
        >
          <WorkflowIcon size={12} />
        </button>
      </div>
    )
  }

  const renderRecentGroup = (group: RecentSessionGroup): React.JSX.Element => {
    const expanded = isGroupExpanded(group.projectPath)
    const isCurrentFolder =
      !!activeWorkspace?.path && pathsEqual(activeWorkspace.path, group.projectPath)
    const count = group.sessions.length

    return (
      <div key={pathGroupKey(group.projectPath)} className="mb-1">
        {/* Folder header — primary grouping unit */}
        <button
          type="button"
          onClick={() => toggleGroup(group.projectPath)}
          onContextMenu={group.projectPath === UNKNOWN_PROJECT_PATH ? undefined : (e) => {
            showMenu(e, buildOpenPathMenuItems(async () => group.projectPath))
          }}
          title={group.projectPath}
          aria-expanded={expanded}
          className={clsx(
            'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start transition-colors',
            isCurrentFolder
              ? 'bg-accent-bg/40 text-primary'
              : 'text-secondary hover:bg-highlight hover:text-primary'
          )}
        >
          <ChevronDown
            size={12}
            className={clsx(
              'shrink-0 text-dim transition-transform',
              !expanded && '-rotate-90'
            )}
          />
          <FolderOpen
            size={12}
            className={clsx('shrink-0', isCurrentFolder ? 'text-accent-fg' : 'text-dim')}
          />
          <span className="min-w-0 flex-1 truncate text-xs font-medium">
            {group.projectName}
          </span>
          <span className="shrink-0 text-[10px] text-dim">
            {count}
          </span>
        </button>

        {expanded && (
          <div className="mt-0.5 space-y-0.5 border-s border-border/70 ms-3 ps-1">
            {group.sessions.map((session) =>
              renderSessionRow(session, { nested: true })
            )}
          </div>
        )}
      </div>
    )
  }

  const renderSessionList = (): React.ReactNode => {
    if (searching) {
      if (searchResults.length === 0) {
        return (
          <div className="mx-2 mt-2 rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-dim">
            {t('sidebar.search.noResults')}
          </div>
        )
      }
      return (
        <div className="space-y-0.5">
          {searchResults.slice(0, MAX_SEARCH_RESULTS).map((session) =>
            renderSessionRow(session, { showProject: !activeWorkspace })
          )}
        </div>
      )
    }

    if (activeWorkspace) {
      if (recencyGroups.length === 0) {
        return (
          <div className="mx-2 mt-2 rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-dim">
            {t('sidebar.recentSessions.emptyInProject')}
            <button
              type="button"
              onClick={() => void startNewSession()}
              className="mt-1 block w-full text-accent-fg transition-colors hover:text-accent"
            >
              {t('sidebar.recentSessions.startOneNow')}
            </button>
          </div>
        )
      }
      return recencyGroups.map((group) => (
        <div key={group.bucket} className="mb-2">
          <div className="px-2 py-1 text-[11px] font-medium text-dim">
            {bucketLabels[group.bucket]}
          </div>
          <div className="space-y-0.5">
            {group.sessions.map((session) => renderSessionRow(session))}
          </div>
        </div>
      ))
    }

    if (recentGroups.length === 0) {
      return (
          <div className="mx-2 mt-2 rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-dim">
            {t('sidebar.recentSessions.emptyNoProject')}
        </div>
      )
    }
    return recentGroups.map(renderRecentGroup)
  }

  const bucketLabels: Record<SessionBucket, string> = {
    pinned: t('sidebar.groups.pinned'),
    today: t('sidebar.groups.today'),
    yesterday: t('sidebar.groups.yesterday'),
    week: t('sidebar.groups.week'),
    older: t('sidebar.groups.older'),
  }

  // The center view runs the agent in Tern now, so Tern's state leads; the Pi
  // engine's status is the fallback while Tern has not answered yet.
  const engineStatus =
    ternStatus !== null
      ? ternStatusLabel(ternStatus, activeEngineLabel, t)
      : piStatus === 'running'
        ? t('statusBar.piRunning', { agent: activeEngineLabel, pid: piPid })
        : piStatus === 'starting'
          ? t('statusBar.piStarting', { agent: activeEngineLabel })
          : piStatus === 'error'
            ? t('statusBar.piError', { agent: activeEngineLabel })
            : t('statusBar.piStopped', { agent: activeEngineLabel })

  return (
    <>
    <aside
      className="flex shrink-0 flex-col border-e border-border bg-app"
      style={{ width: sidebarWidth }}
    >
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <CastIronLogo className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight text-primary">
          {PI_DESKTOP_PRODUCT_NAME}
        </span>
        <button
          type="button"
          onClick={() => setCurrentView('home')}
          className={clsx(
            'rounded-md p-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus',
            currentView === 'home'
              ? 'bg-card text-accent-fg'
              : 'text-muted hover:bg-surface-hover hover:text-primary'
          )}
          title={t('sidebar.header.homeTitle')}
          aria-label={t('sidebar.header.homeAriaLabel')}
        >
          <Home size={15} />
        </button>
        <button
          onClick={toggleSidebar}
          className="rounded-md p-1 text-muted hover:bg-surface-hover hover:text-primary"
          title={t('sidebar.header.closeSidebar')}
          aria-label={t('sidebar.header.closeSidebar')}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      {/* Primary actions */}
      <div className="flex shrink-0 flex-col gap-1.5 px-3 pb-2.5">
        <button
          type="button"
          onClick={() => void startNewSession()}
          disabled={!activeWorkspace}
          className="group flex w-full items-center gap-2 rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-[13px] font-medium text-primary transition-colors hover:border-accent hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
          title={
            activeWorkspace
              ? t('sidebar.newSessionButton.titleWithShortcut')
              : t('sidebar.newSessionButton.titleNoProject')
          }
        >
          <Plus size={14} className="shrink-0 text-accent-fg transition-transform group-hover:rotate-90" />
          <span className="flex-1 text-start">{t('sidebar.newSessionButton.label')}</span>
          <kbd className="border border-border bg-app px-1.5 py-0.5 text-[10px] font-medium text-muted">{t('sidebar.newSessionButton.shortcutKbd')}</kbd>
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTaskLauncherOpen(true)}
            className="flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-transparent px-2 text-xs text-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-primary"
            title={t('sidebar.nav.newTaskTitle', { agent: activeEngineLabel })}
          >
            <Zap size={13} className="shrink-0 text-accent-fg" />
            <span className="truncate">{t('missionControl.newTask')}</span>
          </button>
          <OpenProjectButton />
        </div>
      </div>

      {/* Search */}
      <div className="shrink-0 px-3 pb-2">
        <div className="relative flex items-center">
          <Search size={13} className="pointer-events-none absolute start-2.5 text-faint" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('sidebar.search.placeholder')}
            aria-label={t('sidebar.search.placeholder')}
            className="h-7 w-full rounded-md border border-border bg-app ps-7 pe-7 text-xs text-primary placeholder:text-faint focus:border-focus focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute end-1.5 rounded p-0.5 text-faint hover:text-primary"
              title={t('sidebar.search.clearAriaLabel')}
              aria-label={t('sidebar.search.clearAriaLabel')}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="shrink-0 space-y-0.5 px-2 pb-2">
        <SidebarItem
          icon={<MessageSquare size={14} />}
          label={t('sidebar.nav.chat')}
          active={currentView === 'chat'}
          onClick={() => setCurrentView('chat')}
        />
        <SidebarItem
          icon={<FolderOpen size={14} />}
          label={t('sidebar.nav.sessions')}
          active={currentView === 'sessions'}
          onClick={() => {
            setSessionsScope('current')
            setCurrentView('sessions')
          }}
          title={t('sidebar.nav.sessionsTitle')}
        />
        <SidebarItem
          icon={<LayoutDashboard size={14} />}
          label={t('sidebar.nav.missionControl')}
          active={currentView === 'mission-control'}
          onClick={() => {
            setWorkflowPanelOpen(false)
            setCurrentView('mission-control')
          }}
          title={t('sidebar.nav.missionControlTitle')}
        />
        <SidebarItem
          icon={<WorkflowIcon size={14} />}
          label={t('sidebar.nav.workflows')}
          // Only highlighted when THIS project's scope is open, so it never
          // fights the tool row's global "All Workflows" entry. With no project
          // open the entry falls back to the global list (same as the old
          // behavior) but stays unhighlighted.
          active={
            !!activeWorkspace &&
            workflowPanelOpen &&
            !workflowPanelFilter &&
            workflowPanelWorkspaceId === activeWorkspace.id
          }
          onClick={() => openWorkflowRunsForWorkspace(activeWorkspace?.id ?? null)}
          title={
            activeWorkspace
              ? t('sidebar.nav.workflowsTitleWithProject', { project: activeWorkspace.name })
              : t('sidebar.nav.workflowsTitleNoProject')
          }
        />
        <SidebarItem
          icon={<Activity size={14} />}
          label={t('sidebar.nav.timeline')}
          active={currentView === 'timeline'}
          onClick={() => setCurrentView('timeline')}
          title={
            activeWorkspace
              ? t('sidebar.nav.timelineTitleWithProject', { project: activeWorkspace.name })
              : t('sidebar.nav.timeline')
          }
        />
      </nav>

      {/* Sessions */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-border pt-2">
        <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-1">
          <span className="tern-label min-w-0 truncate">
            {activeWorkspace
              ? t('sidebar.recentSessions.headingWithProject', { project: activeWorkspace.name })
              : t('sidebar.recentSessions.headingNoProject')}
          </span>
          <button
            type="button"
            onClick={() => {
              setSessionsScope('all')
              setCurrentView('sessions')
            }}
            className="shrink-0 text-[11px] text-muted transition-colors hover:text-accent-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
          >
            {t('sidebar.recentSessions.viewAll')}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {renderSessionList()}
          {!searching && archivedList.length > 0 && (
            <ArchivedSection label={t('sidebar.archived.heading', { count: archivedList.length })}>
              {archivedList.map((session) => renderSessionRow(session))}
            </ArchivedSection>
          )}
        </div>
      </div>

      {/* Footer: engine status and the tools that are not project work */}
      <div className="shrink-0 border-t border-border px-2 py-2">
        <div className="flex items-center gap-1.5 px-1">
          <StatusPopover />
          <span className="min-w-0 flex-1 truncate text-[11px] text-dim" title={engineStatus}>
            {engineStatus}
          </span>
        </div>
        <ExtensionStatusLine />
        <div role="group" aria-label={t('sidebar.tools.sectionLabel')} className="mt-1.5 flex items-center justify-between px-1">
          <ToolButton
            icon={<Package size={15} />}
            label={t('sidebar.tools.packages')}
            active={toolViewShowing('packages')}
            onClick={() => openToolView('packages')}
          />
          <ToolButton
            icon={<StickyNote size={15} />}
            label={t('sidebar.tools.notes')}
            active={toolViewShowing('notes')}
            onClick={() => openToolView('notes')}
          />
          <ToolButton
            icon={<Sparkles size={15} />}
            label={t('common.skills')}
            active={toolViewShowing('skills')}
            onClick={() => openToolView('skills')}
          />
          <ToolButton
            icon={<Stethoscope size={15} />}
            label={t('sidebar.tools.diagnostics')}
            active={toolViewShowing('diagnostics')}
            onClick={() => openToolView('diagnostics')}
          />
          {/* Global workflow list lives here — "browse everything" territory —
              so the nav entry stays scoped to the current project. */}
          <ToolButton
            icon={<WorkflowIcon size={15} />}
            label={t('sidebar.tools.allWorkflows')}
            // Highlighted only when the global scope is open (never alongside
            // the nav entry, whose active state requires a workspace id).
            active={globalWorkflowOpen}
            onClick={() => openWorkflowRunsForWorkspace(null)}
            title={t('sidebar.tools.allWorkflowsTitle')}
          />
          <ToolButton
            icon={<Zap size={15} />}
            label={t('quickChat.title')}
            active={false}
            onClick={() => { void window.piDesktop.settings.openQuickChat() }}
            title={quickChatEntryTitle(quickChatShortcut, window.piDesktop.system.platform)}
          />
          <ToolButton
            icon={<Settings size={15} />}
            label={t('common.settings')}
            active={toolViewShowing('settings')}
            onClick={() => openToolView('settings')}
          />
        </div>
      </div>
      {SessionMenu}
    </aside>
    <ResizeHandle
      onResize={applyResizeDelta}
      onResizeEnd={() => void saveSidebarWidth(widthRef.current)}
    />
    </>
  )
}

// ─── Sidebar Item ────────────────────────────────────────────────────────────

function SidebarItem({
  icon,
  label,
  active,
  onClick,
  title,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
  title?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={clsx(
        'flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus',
        active
          ? 'border-border bg-surface text-primary shadow-[inset_2px_0_0_0_var(--color-accent)]'
          : 'text-muted hover:bg-surface/60 hover:text-secondary'
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  )
}

function ToolButton({
  icon,
  label,
  active,
  onClick,
  title,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
  title?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      aria-label={label}
      aria-pressed={active}
      className={clsx(
        'flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus',
        active
          ? 'bg-card text-accent-fg'
          : 'text-dim hover:bg-highlight hover:text-secondary'
      )}
    >
      {icon}
    </button>
  )
}
