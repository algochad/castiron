import { useTranslation, Trans } from 'react-i18next'
import { Sidebar } from './components/sidebar'
import { ChatPanel } from './components/chat-panel'
import { SettingsPanel } from './components/settings-panel'
import { SessionPanel } from './components/session-panel'
import { Timeline } from './components/timeline'
import { PackageBrowser } from './components/package-browser'
import { DiffViewer } from './components/diff-viewer'
import { HomeScreen } from './components/home-screen'
import { NotesPanel } from './components/notes-panel'
import { SkillsPanel } from './components/skills-panel'
import { DiagnosticsPanel } from './components/diagnostics-panel'
import { MissionControl } from './components/mission-control'
import { TaskLauncher } from './components/task-launcher'
import { NotePicker } from './components/note-picker'
import { CommandPalette } from './components/command-palette'
import { ExtensionUiDialog, AppConfirmDialog } from './components/extension-ui-dialog'
import { TopBar } from './components/top-bar'
import { FocusModeControls } from './components/focus-mode-controls'
import { OpenProjectButton } from './components/open-project-button'
import { MainColumnHeader, MIN_COLUMN_WIDTH, SplitPanes } from './components/split-panes'
import { splitDropTargets } from './components/split-drag'
import { RepoBar } from './components/repo-bar'
import { GitMissingBanner } from './components/git-missing-banner'
import { LinkedTaskDialog } from './components/linked-task-dialog'
import { WorkflowNavigator } from './components/workflow-navigator'
import { useContextMenu, buildDefaultContextMenu } from './components/context-menu'
import { usePiEvents, useMenuActions, useInitialize } from './hooks'
import { useFolderDrop } from './hooks/use-folder-drop'
import { useAppStore } from './store'
import { MainChatProvider } from './main-chat-provider'
import { handleAppShortcut, handleAppShortcutAfterTarget, handleAppShortcutRelease, releasePushToTalk } from './utils/app-shortcuts'
import { emitVoiceShortcut } from './voice/voice-shortcut'
import { setRendererErrorContextSource } from './utils/renderer-error-report'
import { useEffect } from 'react'
import { ArrowUpCircle, FolderOpen, X } from 'lucide-react'

export function App(): React.JSX.Element {
  const { t } = useTranslation()
  usePiEvents()
  useMenuActions()
  useInitialize()
  const { isDraggingFolder } = useFolderDrop()

  const currentView = useAppStore((state) => state.currentView)
  const splitOpen = useAppStore((state) => state.splitPanes.length > 0)
  const mainSplitWeight = useAppStore((state) => state.mainSplitWeight)
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const focusMode = useAppStore((state) => state.focusMode)
  const updateInfo = useAppStore((state) => state.updateInfo)
  const updateDismissed = useAppStore((state) => state.updateDismissed)
  const dismissUpdate = useAppStore((state) => state.dismissUpdate)
  const workflowPanelOpen = useAppStore((state) => state.workflowPanelOpen)
  const workflowPanelFilter = useAppStore((state) => state.workflowPanelFilter)
  const workflowPanelWorkspaceId = useAppStore((state) => state.workflowPanelWorkspaceId)

  // Renderer error records name the view and session they happened in.
  useEffect(() => setRendererErrorContextSource(() => {
    const state = useAppStore.getState()
    return { view: state.currentView, sessionId: state.sessionState?.sessionId ?? null }
  }), [])

  // Global context menu
  const { show, ContextMenuComponent } = useContextMenu()

  // Override default right-click globally
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      show(e as unknown as React.MouseEvent, buildDefaultContextMenu(e.target as HTMLElement))
    }

    document.addEventListener('contextmenu', handleContextMenu)
    return () => document.removeEventListener('contextmenu', handleContextMenu)
  }, [show])

  useEffect(() => {
    document.addEventListener('keydown', handleAppShortcut, true)
    // Bubble phase: the code editor and the terminal handle their own keys first.
    document.addEventListener('keydown', handleAppShortcutAfterTarget)
    document.addEventListener('keyup', handleAppShortcutRelease, true)
    window.addEventListener('blur', releasePushToTalk)
    const unsubscribeVoiceShortcut = window.piDesktop.voice.onShortcut(() => emitVoiceShortcut('toggle'))
    return () => {
      document.removeEventListener('keydown', handleAppShortcut, true)
      document.removeEventListener('keydown', handleAppShortcutAfterTarget)
      document.removeEventListener('keyup', handleAppShortcutRelease, true)
      window.removeEventListener('blur', releasePushToTalk)
      unsubscribeVoiceShortcut()
    }
  }, [])

  // Focus mode is the only thing that hides the chrome: the sidebar and the top
  // bar stay around the launcher, the chat and every tool view alike.
  const showChrome = !focusMode
  const showUpdateBanner = !!updateInfo?.updateAvailable && !updateDismissed
  const globalWorkflowOpen =
    showChrome && workflowPanelOpen && !workflowPanelFilter && workflowPanelWorkspaceId === null

  return (
    <MainChatProvider>
    <div className="relative flex h-screen flex-col bg-app text-primary">
      {isDraggingFolder && (
        <div
          className="pointer-events-none absolute inset-0 z-[100] flex items-center justify-center bg-app/80 backdrop-blur-sm"
          aria-live="polite"
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-accent bg-surface/95 px-10 py-8 shadow-xl shadow-black/40">
            <FolderOpen size={36} className="text-accent" />
            <div className="text-center">
              <div className="text-base font-semibold text-primary">
                {t('app.dropFolder.title')}
              </div>
              <div className="mt-1 text-sm text-dim">
                {t('app.dropFolder.description')}
              </div>
            </div>
          </div>
        </div>
      )}
      {showUpdateBanner && updateInfo && (
        <div className="flex shrink-0 items-center justify-center gap-3 bg-accent px-4 py-1.5 text-xs text-on-accent">
          <ArrowUpCircle size={14} className="shrink-0" />
          <span>
            <Trans
              i18nKey="app.updateBanner.available"
              values={{ latestVersion: updateInfo.latestVersion, currentVersion: updateInfo.currentVersion }}
              components={{ strong: <strong /> }}
            />
          </span>
          <button
            onClick={() => window.piDesktop.system.openExternal(updateInfo.url)}
            className="rounded bg-on-accent/20 px-2 py-0.5 font-medium hover:bg-on-accent/30 transition-colors"
          >
            {t('app.updateBanner.downloadButton')}
          </button>
          <button
            onClick={dismissUpdate}
            className="rounded p-0.5 text-on-accent/80 hover:bg-on-accent/20 hover:text-on-accent transition-colors"
            aria-label={t('app.updateBanner.dismissAriaLabel')}
            title={t('common.dismiss')}
          >
            <X size={13} />
          </button>
        </div>
      )}
      {focusMode && (
        <div className="absolute start-3 top-3 z-30 flex animate-fade-in items-center gap-1">
          <div className="flex items-center rounded-md border border-border-strong bg-surface/95 p-0.5 shadow-sm backdrop-blur-sm">
            <OpenProjectButton compact />
          </div>
          <FocusModeControls />
        </div>
      )}
      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen && showChrome && <Sidebar />}

        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {showChrome && <TopBar />}
          {showChrome && <RepoBar />}
          {showChrome && <GitMissingBanner placement="workspace" />}
          <div className="flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
            <main
              data-split-column="main"
              {...(currentView === 'chat' && !globalWorkflowOpen && splitDropTargets.main)}
              className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
              style={splitOpen && currentView === 'chat' && !globalWorkflowOpen ? { flex: `${mainSplitWeight} 1 0%`, minWidth: MIN_COLUMN_WIDTH } : undefined}
            >
              <div className={globalWorkflowOpen ? 'hidden' : 'contents'}>
                {currentView === 'home' && <HomeScreen />}
                {currentView === 'mission-control' && <MissionControl />}
                {/* Kept mounted (just hidden) so chat drafts and scroll state survive
                    navigating to another view or opening global workflows. */}
                <div className={currentView === 'chat' ? 'flex min-w-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
                  <MainColumnHeader />
                  <ChatPanel />
                </div>
                {currentView === 'settings' && <SettingsPanel />}
                {currentView === 'sessions' && <SessionPanel />}
                {currentView === 'timeline' && <Timeline />}
                {currentView === 'packages' && <PackageBrowser />}
                {currentView === 'diff' && <DiffViewer />}
                {currentView === 'notes' && <NotesPanel />}
                {currentView === 'skills' && <SkillsPanel />}
                {currentView === 'diagnostics' && <DiagnosticsPanel />}
              </div>
              {globalWorkflowOpen && <WorkflowNavigator embedded />}
            </main>
            <SplitPanes hidden={currentView !== 'chat' || globalWorkflowOpen} />
          </div>
        </div>
      </div>

      {showChrome && !globalWorkflowOpen && <WorkflowNavigator />}
      <ExtensionUiDialog />
      <LinkedTaskDialog />
      <AppConfirmDialog />
      <NotePicker />
      <TaskLauncher />
      <CommandPalette />
      {ContextMenuComponent}
    </div>
    </MainChatProvider>
  )
}
