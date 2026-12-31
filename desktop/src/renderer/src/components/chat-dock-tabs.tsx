import { useTranslation } from 'react-i18next'
import { clsx } from 'clsx'
import { FolderTree, GitCompare, Globe, ListChecks, X } from 'lucide-react'
import { useAppStore, type ChatSidePanel } from '../store'
import { countRunningSubagentTasks } from '../../../shared/subagent-task'

const DOCK_TABS = [
  { panel: 'files', icon: FolderTree, labelKey: 'chat.toolbar.fileTree' },
  { panel: 'diff', icon: GitCompare, labelKey: 'chat.toolbar.diffViewer' },
  { panel: 'tasks', icon: ListChecks, labelKey: 'chat.toolbar.subagents' },
  { panel: 'browser', icon: Globe, labelKey: 'chat.toolbar.browser' },
] as const satisfies { panel: ChatSidePanel; icon: typeof FolderTree; labelKey: string }[]

/**
 * The tabs across the top of the chat's side panel. The panel shows one tool at
 * a time; pressing the tab already open closes the panel, and a file preview
 * (which has no tab) shows whenever the open tool leaves room for it.
 */
export function ChatDockTabs(): React.JSX.Element {
  const { t } = useTranslation()
  const sidePanel = useAppStore((state) => state.chatSidePanel)
  const setSidePanel = useAppStore((state) => state.setChatSidePanel)
  const runningSubagents = useAppStore((state) => countRunningSubagentTasks(state.subagentTasks))

  return (
    <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-border bg-app px-1.5">
      <div role="tablist" aria-label={t('chat.dock.tabsAriaLabel')} className="flex min-w-0 flex-1 items-center gap-0.5">
        {DOCK_TABS.map(({ panel, icon: Icon, labelKey }) => {
          const label = t(labelKey)
          const active = sidePanel === panel
          const badge = panel === 'tasks' ? runningSubagents : 0
          return (
            <button
              key={panel}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => void setSidePanel(active ? null : panel)}
              title={badge > 0 ? t('chat.toolbar.subagentsRunning', { count: badge }) : label}
              aria-label={label}
              className={clsx(
                'relative flex h-full min-w-0 items-center gap-1.5 px-2 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus',
                active
                  ? 'text-primary shadow-[inset_0_-2px_0_0_var(--color-accent)]'
                  : 'text-muted hover:text-secondary'
              )}
            >
              <Icon size={14} className="shrink-0" />
              {/* Only the open tool is named: a narrow panel keeps every other tab reachable as an icon. */}
              {active && <span className="truncate">{label}</span>}
              {badge > 0 && (
                <span className="flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent-bg px-0.5 text-[9px] font-semibold leading-none text-accent-fg tabular-nums">
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => void setSidePanel(null)}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-highlight hover:text-primary"
        title={t('common.close')}
        aria-label={t('chat.dock.closeAriaLabel')}
      >
        <X size={13} />
      </button>
    </div>
  )
}
