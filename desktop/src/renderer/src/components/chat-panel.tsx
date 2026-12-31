import { sidePanelHidesPreview, useAppStore } from '../store'
import { TernCenter } from './tern-center'
import { ResizeHandle } from './resize-handle'
import {
  DEFAULT_FILE_PANE_WIDTH,
  DEFAULT_SIDE_PANEL_WIDTH,
  MIN_CHAT_COLUMN_WIDTH,
  MIN_EDITOR_PANE_WIDTH,
  MIN_FILE_PANE_WIDTH,
  PANE_GRID_AREA,
  clamp,
  resolvePaneGrid,
  resolvePaneLayout,
  resolveSidePanelMetrics,
  sidePanelContentMinWidth,
} from './chat-panel-widths'
import { ReviewRail } from './review-rail'
import { FileTree, FileSearch, FilePreview } from './file-tree'
import { ImageViewer } from './image-viewer'
import { DiffViewer } from './diff-viewer'
import { SubagentPanel } from './subagent-panel'
import { BrowserPane } from './browser-pane'
import { ChatDockTabs } from './chat-dock-tabs'
import { TerminalPanel } from './terminal'
import { isFileWatchDemanded, useChatVisible, visibleSessionPath } from '../hooks'
import { createMeasureRef } from '../utils/element-measure'
import { useState, useEffect, useMemo } from 'react'
import { clsx } from 'clsx'

const readClientWidth = (element: HTMLElement): number => element.clientWidth

/**
 * Whether the page is on screen. Minimizing/hiding the window pauses the
 * center Tern webview (it unmounts, destroying its renderer); Tern's daemon
 * keeps the agent running, and returning re-mounts and re-focuses the tab.
 */
function usePageVisible(): boolean {
  const [documentVisible, setDocumentVisible] = useState(() => document.visibilityState !== 'hidden')
  const [windowVisible, setWindowVisible] = useState(true)
  useEffect(() => {
    const updateDocument = (): void => setDocumentVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', updateDocument)
    const offWindow = window.piDesktop.system.onWindowVisibility?.((visible) => setWindowVisible(visible))
    return () => {
      document.removeEventListener('visibilitychange', updateDocument)
      offWindow?.()
    }
  }, [])
  return documentVisible && windowVisible
}

/** `read(element)` for the element given the returned ref, updated whenever it mounts or resizes. */
function useElementMeasure(read: (element: HTMLElement) => number, fallback: number): [number, (element: HTMLElement | null) => void] {
  const [value, setValue] = useState(fallback)
  const ref = useMemo(() => createMeasureRef(read, setValue), [read])
  return [value, ref]
}

/**
 * The chat view's frame: the Tern omp view fills the center permanently (Tern's
 * own tabs are terminals or CastIron agent sessions), with the tool dock, file
 * preview, review rail and docked terminal panel around it.
 */
export function ChatPanel(): React.JSX.Element {
  const [panelRowWidth, panelRowRef] = useElementMeasure(readClientWidth, Number.POSITIVE_INFINITY)
  const previewTarget = useAppStore((state) => state.previewTarget)
  const reviewOpen = useAppStore((state) => state.reviewOpen)
  const sidePanel = useAppStore((state) => state.chatSidePanel)
  const setSidePanel = useAppStore((state) => state.setChatSidePanel)
  const fileSearchOpen = useAppStore((state) => state.fileSearchOpen)
  const toggleFileSearch = useAppStore((state) => state.toggleFileSearch)
  const [sidePanelWidth, setSidePanelWidth] = useState(DEFAULT_SIDE_PANEL_WIDTH)
  const [filePaneWidth, setFilePaneWidth] = useState(DEFAULT_FILE_PANE_WIDTH)
  const chatVisible = useChatVisible()
  const pageVisible = usePageVisible()

  const showSidePanel = sidePanel !== null || previewTarget !== null
  const showFileTree = sidePanel === 'files'
  const previewAllowed = !sidePanelHidesPreview(sidePanel)
  const showImage = previewTarget?.kind === 'image' && previewAllowed
  const showEditor = previewTarget?.kind === 'code' && previewAllowed
  const showDiff = sidePanel === 'diff'
  const showTasks = sidePanel === 'tasks'
  const showBrowser = sidePanel === 'browser'
  const sidePanes = { showFileTree, showEditor, showImage }
  const paneLayout = resolvePaneLayout(
    panelRowWidth,
    showSidePanel ? sidePanelContentMinWidth(sidePanes) : null,
    reviewOpen && chatVisible
  )
  const sidePanelStacked = paneLayout.sidePanel === 'stacked'
  const {
    fileTreeOnly: showFileTreeOnly,
    minSidePanelWidth,
    maxSidePanelWidth,
    contentWidth: sidePanelContentWidth,
    filePaneWidth: effectiveFilePaneWidth,
    maxFilePaneWidth,
  } = resolveSidePanelMetrics(
    sidePanes,
    sidePanelWidth,
    filePaneWidth,
    sidePanelStacked ? paneLayout.sidePanelRowWidth + MIN_CHAT_COLUMN_WIDTH : paneLayout.sidePanelRowWidth
  )

  // Disk watching is demand-driven for the file tree and diff panel.
  const fileWatchDemanded = useAppStore(isFileWatchDemanded)
  useEffect(() => {
    void window.piDesktop.files.setWatchDemand(fileWatchDemanded).catch(() => {})
    return () => {
      void window.piDesktop.files.setWatchDemand(false).catch(() => {})
    }
  }, [fileWatchDemanded])

  // Main marks a session unread when a turn ends while it is not on screen.
  const visibleSession = useAppStore(visibleSessionPath)
  useEffect(() => {
    void window.piDesktop.session.setVisible(visibleSession).catch(() => {})
    return () => {
      void window.piDesktop.session.setVisible(null).catch(() => {})
    }
  }, [visibleSession])

  const sidePanelPane = showSidePanel ? (
    <div
      className={clsx('relative flex flex-col bg-app', sidePanelStacked ? 'border-t border-border' : 'border-l border-border')}
      style={{ gridArea: PANE_GRID_AREA.sidePanel, width: sidePanelStacked ? undefined : sidePanelContentWidth }}
    >
      {sidePanel !== null && <ChatDockTabs />}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!sidePanelStacked && (
          <ResizeHandle
            onResize={(delta) => {
              if (showFileTreeOnly) {
                setFilePaneWidth((width) => clamp(width - delta, MIN_FILE_PANE_WIDTH, maxFilePaneWidth))
                return
              }
              setSidePanelWidth((width) => clamp(width - delta, minSidePanelWidth, maxSidePanelWidth))
            }}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-row-reverse overflow-hidden">
          {showFileTree && (
            <>
              <div
                className={clsx('flex min-w-0 flex-col overflow-hidden', showFileTreeOnly && sidePanelStacked ? 'flex-1' : 'shrink-0')}
                style={showFileTreeOnly && sidePanelStacked ? undefined : { width: effectiveFilePaneWidth }}
              >
                <FileTree />
              </div>
              {(showEditor || showImage) && (
                <ResizeHandle
                  onResize={(delta) =>
                    setFilePaneWidth((width) => clamp(width - delta, MIN_FILE_PANE_WIDTH, maxFilePaneWidth))
                  }
                />
              )}
            </>
          )}
          {showDiff && (
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <DiffViewer onClose={() => setSidePanel(null)} />
            </div>
          )}
          {showTasks && (
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <SubagentPanel onClose={() => setSidePanel(null)} />
            </div>
          )}
          {showBrowser && (
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <BrowserPane onClose={() => setSidePanel(null)} />
            </div>
          )}
          {showEditor && (
            <div
              className={clsx('flex flex-1 flex-col overflow-hidden', showFileTree && 'border-r border-border')}
              style={{ minWidth: MIN_EDITOR_PANE_WIDTH }}
            >
              <FilePreview />
            </div>
          )}
          {showImage && (
            <div className="flex flex-1 flex-col overflow-hidden" style={{ minWidth: MIN_EDITOR_PANE_WIDTH }}>
              <ImageViewer />
            </div>
          )}
        </div>
      </div>
    </div>
  ) : null

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div ref={panelRowRef} className="grid min-h-0 flex-1 overflow-hidden" style={resolvePaneGrid(paneLayout)}>
        <div className="chat-center flex flex-col overflow-hidden" style={{ gridArea: PANE_GRID_AREA.chat }}>
          {chatVisible && pageVisible ? <TernCenter /> : null}
        </div>
        {sidePanelPane}
        {paneLayout.review !== null && <ReviewRail placement={paneLayout.review} />}
      </div>

      {/* Docked terminal panel stays available beside the center Tern view. */}
      <TerminalPanel />

      <FileSearch isOpen={fileSearchOpen} onClose={toggleFileSearch} />
    </div>
  )
}
