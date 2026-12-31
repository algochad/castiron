import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clsx } from 'clsx'
import {
  Boxes,
  ChevronDown,
  FolderOpen,
  GitBranch,
  GitBranchPlus,
  Layers,
  Pencil,
  X,
} from 'lucide-react'
import { useAppStore, formatPromptsWaiting } from '../store'
import { useEscapeToClose } from '../hooks'
import { workspaceActivityIndicator } from './sidebar-activity'
import { projectTabs } from '../utils/tab-navigation'
import { isImeComposing } from '../utils/ime-composing'
import { claimEscape } from '../utils/escape-key'
import { useContextMenu, isFocusMovingIntoMenu, buildOpenPathMenuItems } from './context-menu'
import { OpenProjectButton } from './open-project-button'
import { SshConnect } from './ssh-connect'
import type { Workspace } from '../../../shared/ipc-contracts'

const PROJECT_DRAG_TYPE = 'application/x-pi-desktop-project-tab'

function projectLabel(workspace: Workspace): string {
  return workspace.name || workspace.path.split(/[\\/]/).filter(Boolean).pop() || workspace.path
}

function ProjectIcon({ workspace, size = 14 }: { workspace: Workspace; size?: number }): React.JSX.Element {
  if (workspace.kind === 'repoSet') return <Boxes size={size} className="shrink-0 text-special" />
  if (workspace.kind === 'worktree') return <GitBranch size={size} className="shrink-0 text-special" />
  return <Layers size={size} className="shrink-0" style={{ color: workspace.color }} />
}

/**
 * The project on screen, and every other open project behind one button. The
 * list is the former sidebar switcher: click switches, double-click renames,
 * drag reorders, right-click opens the project menu, and closing a project
 * keeps it listed (dimmed) until it is removed.
 */
export function ProjectSwitcher(): React.JSX.Element {
  const { t } = useTranslation()
  const workspaces = useAppStore((state) => state.workspaces)
  const activeWorkspace = useAppStore((state) => state.activeWorkspace)
  const projectTabOrder = useAppStore((state) => state.projectTabOrder)
  const hiddenProjectTabIds = useAppStore((state) => state.hiddenProjectTabIds)
  const pendingPromptCounts = useAppStore((state) => state.pendingPromptCounts)
  const workspaceActivity = useAppStore((state) => state.workspaceActivity)
  const activateWorkspace = useAppStore((state) => state.activateWorkspace)
  const reorderProjectTab = useAppStore((state) => state.reorderProjectTab)
  const closeProjectTab = useAppStore((state) => state.closeProjectTab)
  const renameWorkspace = useAppStore((state) => state.renameWorkspace)
  const changeWorkspaceFolder = useAppStore((state) => state.changeWorkspaceFolder)
  const createWorktreeTab = useAppStore((state) => state.createWorktreeTab)
  const setLinkedTaskDialog = useAppStore((state) => state.setLinkedTaskDialog)
  const setWorkflowPanelOpen = useAppStore((state) => state.setWorkflowPanelOpen)
  const setCurrentView = useAppStore((state) => state.setCurrentView)
  const { show: showMenu, ContextMenuComponent } = useContextMenu()

  const [open, setOpen] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; placement: 'before' | 'after' } | null>(null)
  const renameCancelRef = useRef(false)
  const container = useRef<HTMLDivElement>(null)

  useEscapeToClose(open, () => setOpen(false))
  useEffect(() => {
    if (!open) return
    const dismiss = (event: MouseEvent): void => {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', dismiss)
    return () => document.removeEventListener('mousedown', dismiss)
  }, [open])

  // Every project, in the order the former project tabs had; closed ones stay
  // listed so they can be reopened.
  const ordered = useMemo(
    () => projectTabs(workspaces, projectTabOrder, []),
    [workspaces, projectTabOrder]
  )
  // The project on screen always stays open (the store refuses to close the
  // last one), so the last open project gets no close button. A closed project
  // keeps one: for it the prompt's Remove is the only thing left to do.
  const closable = (workspace: Workspace): boolean =>
    hiddenProjectTabIds.includes(workspace.id) || workspaces.length - hiddenProjectTabIds.length > 1

  const activate = async (workspace: Workspace): Promise<void> => {
    setOpen(false)
    setWorkflowPanelOpen(false)
    if (workspace.id === activeWorkspace?.id) {
      setCurrentView('chat')
      return
    }
    if (await activateWorkspace(workspace.id)) setCurrentView('chat')
  }

  // Single commit path (both Enter and Escape blur the input, which lands here).
  const finishRenaming = (): void => {
    const cancelled = renameCancelRef.current
    renameCancelRef.current = false
    const workspaceId = renamingId
    setRenamingId(null)
    const trimmed = newName.trim()
    if (!cancelled && workspaceId && trimmed) void renameWorkspace(workspaceId, trimmed)
  }

  const startRenaming = (workspace: Workspace): void => {
    renameCancelRef.current = false
    setNewName(workspace.name)
    setRenamingId(workspace.id)
  }

  const handleChangeFolder = async (workspaceId: string): Promise<void> => {
    const path = await window.piDesktop.system.openDialog({ title: t('dialogs.selectWorkspaceFolder.title') })
    if (path) await changeWorkspaceFolder(workspaceId, path)
  }

  const handleContextMenu = (event: React.MouseEvent, workspace: Workspace): void => {
    event.preventDefault()
    event.stopPropagation()
    showMenu(event, [
      {
        id: 'rename',
        label: t('sidebar.workspaceMenu.rename'),
        icon: <Pencil size={14} />,
        action: () => startRenaming(workspace),
      },
      {
        id: 'change-folder',
        label: t('sidebar.workspaceMenu.changeFolder'),
        icon: <FolderOpen size={14} />,
        action: () => { void handleChangeFolder(workspace.id) },
      },
      { id: 'open-path-divider', label: '', divider: true, action: () => {} },
      ...buildOpenPathMenuItems(async () => workspace.path),
      ...(closable(workspace)
        ? [
            { id: 'close-divider', label: '', divider: true, action: () => {} },
            {
              id: 'close',
              label: t('store.confirm.closeTabLabel'),
              icon: <X size={14} />,
              action: () => { void closeProjectTab(workspace.id) },
            },
          ]
        : []),
    ])
  }

  const runAndClose = (action: () => void): void => {
    setOpen(false)
    action()
  }

  return (
    <div ref={container} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((shown) => !shown)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('projectSwitcher.triggerAriaLabel')}
        className={clsx(
          'flex h-7 max-w-64 items-center gap-1.5 rounded-md px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus',
          open ? 'bg-card text-primary' : 'text-secondary hover:bg-surface-hover hover:text-primary'
        )}
        title={activeWorkspace
          ? t('projectSwitcher.triggerTitleWithPath', { path: activeWorkspace.path })
          : t('projectSwitcher.triggerTitleNoProject')}
      >
        {activeWorkspace
          ? <ProjectIcon workspace={activeWorkspace} size={14} />
          : <FolderOpen size={14} className="shrink-0 text-dim" />}
        <span className="min-w-0 truncate font-medium">
          {activeWorkspace ? projectLabel(activeWorkspace) : t('sidebar.workspaceSwitcher.openProjectEllipsis')}
        </span>
        <ChevronDown size={13} className={clsx('shrink-0 text-dim transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('projectSwitcher.dialogAriaLabel')}
          className="absolute start-0 top-full z-50 mt-1 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-border-strong bg-surface shadow-2xl shadow-black/50 animate-fade-in"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              {t('common.project')}
            </span>
            <OpenProjectButton />
          </div>

          <div className="max-h-[50vh] space-y-0.5 overflow-y-auto p-1">
            {ordered.length === 0 && (
              <div className="px-3 py-3 text-xs text-faint">{t('sidebar.workspaceSwitcher.noWorkspace')}</div>
            )}
            {ordered.map((workspace) => {
              const isActive = workspace.id === activeWorkspace?.id
              const closed = hiddenProjectTabIds.includes(workspace.id)
              const promptsWaiting = isActive ? 0 : (pendingPromptCounts[workspace.id] ?? 0)
              const indicator = workspaceActivityIndicator(workspaceActivity[workspace.id])

              if (workspace.id === renamingId) {
                return (
                  <div key={workspace.id} className="flex items-center gap-2 rounded-md bg-card px-2 py-1.5">
                    <ProjectIcon workspace={workspace} />
                    <input
                      type="text"
                      value={newName}
                      onChange={(event) => setNewName(event.target.value)}
                      onKeyDown={(event) => {
                        if (isImeComposing(event.nativeEvent)) return
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          event.currentTarget.blur()
                        } else if (claimEscape(event.nativeEvent)) {
                          renameCancelRef.current = true
                          event.currentTarget.blur()
                        }
                      }}
                      onBlur={(event) => { if (!isFocusMovingIntoMenu(event)) finishRenaming() }}
                      placeholder={t('sidebar.workspaceSwitcher.namePlaceholder')}
                      className="min-w-0 flex-1 rounded border border-border-strong bg-app px-2 py-1 text-sm text-primary placeholder:text-faint focus:border-focus focus:outline-none"
                      autoFocus
                    />
                  </div>
                )
              }

              return (
                <div
                  key={workspace.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(PROJECT_DRAG_TYPE, workspace.id)
                    event.dataTransfer.effectAllowed = 'move'
                    setDraggedId(workspace.id)
                  }}
                  onDragEnd={() => {
                    setDraggedId(null)
                    setDropTarget(null)
                  }}
                  onDragOver={(event) => {
                    if (!draggedId || !event.dataTransfer.types.includes(PROJECT_DRAG_TYPE)) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    const bounds = event.currentTarget.getBoundingClientRect()
                    setDropTarget({ id: workspace.id, placement: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' })
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null)
                  }}
                  onDrop={(event) => {
                    if (!draggedId || event.dataTransfer.getData(PROJECT_DRAG_TYPE) !== draggedId) return
                    event.preventDefault()
                    event.stopPropagation()
                    const bounds = event.currentTarget.getBoundingClientRect()
                    reorderProjectTab(draggedId, workspace.id, event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after')
                    setDraggedId(null)
                    setDropTarget(null)
                  }}
                  onAuxClick={(event) => {
                    // DOM button 1 is the middle mouse button: tab-close.
                    if (event.button !== 1 || !closable(workspace)) return
                    event.preventDefault()
                    void closeProjectTab(workspace.id)
                  }}
                  className={clsx(
                    'group relative flex items-center rounded-md transition-colors',
                    isActive ? 'bg-card' : 'hover:bg-surface-hover',
                    draggedId === workspace.id && 'opacity-50'
                  )}
                >
                  {dropTarget?.id === workspace.id && draggedId !== workspace.id && (
                    <span
                      aria-hidden="true"
                      className={clsx(
                        'pointer-events-none absolute inset-x-0 h-0.5 rounded bg-accent-fg',
                        dropTarget.placement === 'before' ? 'top-0' : 'bottom-0'
                      )}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => void activate(workspace)}
                    onDoubleClick={() => startRenaming(workspace)}
                    onContextMenu={(event) => handleContextMenu(event, workspace)}
                    title={closed ? t('sidebar.workspaceSwitcher.tabClosedTitle') : t('sidebar.workspaceSwitcher.triggerTitle')}
                    aria-current={isActive ? 'true' : undefined}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
                  >
                    <ProjectIcon workspace={workspace} />
                    <div className="min-w-0 flex-1">
                      <div
                        className={clsx(
                          'truncate text-sm',
                          isActive ? 'text-primary' : closed ? 'text-faint' : 'text-secondary'
                        )}
                      >
                        {projectLabel(workspace)}
                      </div>
                      <div className="truncate text-[10px] text-faint">{workspace.path}</div>
                    </div>
                    {promptsWaiting > 0 && (
                      <span
                        className="shrink-0 rounded bg-warning-bg px-1.5 py-0.5 text-[10px] text-warning"
                        title={formatPromptsWaiting(promptsWaiting)}
                      >
                        {promptsWaiting}
                      </span>
                    )}
                    {indicator && (
                      <span
                        className={clsx(
                          'h-2 w-2 shrink-0 rounded-full',
                          indicator.colorClass,
                          indicator.pulse && 'animate-pulse'
                        )}
                        title={indicator.label}
                      />
                    )}
                  </button>
                  {closable(workspace) && (
                    <button
                      type="button"
                      onClick={() => void closeProjectTab(workspace.id)}
                      className="me-1 shrink-0 rounded p-1 text-faint opacity-0 transition-all hover:text-error focus-visible:opacity-100 group-hover:opacity-100"
                      title={t('store.confirm.closeTabLabel')}
                      aria-label={t('workspaceTabs.closeTabAriaLabel', { name: projectLabel(workspace) })}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <div className="border-t border-border p-1">
            <button
              type="button"
              onClick={() => runAndClose(() => { void createWorktreeTab() })}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted transition-colors hover:bg-surface-hover hover:text-primary"
              title={t('workspaceTabs.newIsolatedTabTitle')}
            >
              <GitBranchPlus size={14} className="shrink-0" />
              {t('workspaceTabs.newIsolatedTabAriaLabel')}
            </button>
            <button
              type="button"
              onClick={() => runAndClose(() => setLinkedTaskDialog({ view: 'start' }))}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted transition-colors hover:bg-surface-hover hover:text-primary"
              title={t('workspaceTabs.newLinkedTaskTitle')}
            >
              <Boxes size={14} className="shrink-0" />
              {t('workspaceTabs.newLinkedTaskAriaLabel')}
            </button>
            <div className="px-1">
              <SshConnect variant="sidebar" />
            </div>
          </div>
        </div>
      )}
      {ContextMenuComponent}
    </div>
  )
}
