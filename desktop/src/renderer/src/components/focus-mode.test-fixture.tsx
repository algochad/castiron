import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { i18n } from '../../../shared/i18n'
import { handleAppShortcut } from '../utils/app-shortcuts'
import { useAppStore } from '../store'
import { FocusModeControls } from './focus-mode-controls'
import { Sidebar } from './sidebar'
import { TopBar } from './top-bar'
import type { ChromiumProbeResult } from './chromium-probe.test-helper'
import type { SessionListItem, SessionRuntimeInfo, Workspace } from '../../../shared/ipc-contracts'

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const DAY_MS = 86_400_000

/** What App shows: the sidebar and the top bar outside focus mode, the exit control inside it. */
function Shell(): React.JSX.Element {
  const focusMode = useAppStore((state) => state.focusMode)
  return (
    <I18nextProvider i18n={i18n}>
      {!focusMode && <><TopBar /><Sidebar /></>}
      <FocusModeControls />
    </I18nextProvider>
  )
}

export async function run(): Promise<ChromiumProbeResult[]> {
  await i18n.changeLanguage('en')
  let folderPicks = 0
  Object.defineProperty(window, 'piDesktop', { value: {
    system: {
      platform: 'win32',
      openDialog: async () => { folderPicks++; return null },
    },
    git: { status: async () => ({ branch: 'main', head: 'abc123' }), localBranches: async () => ['main'] },
    onFileChange: () => () => {},
  } })
  const project: Workspace = { id: 'local', name: 'Local', path: '/local', color: '', createdAt: 0, lastActiveAt: 0 }
  const now = Date.now()
  const session = (sessionId: string, name: string, ageMs: number): SessionListItem => ({
    path: `/local/${sessionId}.jsonl`,
    name,
    preview: null,
    sessionId,
    lastModified: now - ageMs,
    messageCount: 1,
    projectPath: '/local',
    projectName: 'Local',
  })
  const runtime = {
    runtimeId: 'r1',
    workspaceId: 'local',
    sessionPath: '/local/s1.jsonl',
    sessionId: 's1',
    activity: null,
    active: true,
    status: 'running',
    pid: null,
    error: null,
  } satisfies SessionRuntimeInfo
  useAppStore.setState({
    currentView: 'chat',
    workspaces: [project],
    activeWorkspace: project,
    sessionList: [
      session('s1', 'Kelvin support', 0),
      session('s2', 'Rain forecast', 3 * DAY_MS),
      session('s3', 'Archived work', 10 * DAY_MS),
    ],
    sessionRuntimes: { r1: runtime },
    activeSessionRuntimeId: 'r1',
    archivedSessions: { s3: now },
  })
  document.addEventListener('keydown', handleAppShortcut, true)
  const host = document.getElementById('root')!
  const root = createRoot(host)
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  const layoutTrigger = () => button(i18n.t('workspaceLayout.layout'))
  const projects = () => button(i18n.t('projectSwitcher.triggerAriaLabel'))
  const sessionTabClose = () => button(i18n.t('workspaceTabs.closeSessionTab'))
  const exit = () => button(i18n.t('workspaceLayout.exitFocusMode'))
  const press = (key: string, options?: KeyboardEventInit): boolean => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    flushSync(() => { (document.activeElement ?? document.body).dispatchEvent(event) })
    return event.defaultPrevented
  }
  const results: ChromiumProbeResult[] = []
  try {
    flushSync(() => root.render(<Shell />))
    check(layoutTrigger() && projects(), 'The layout menu and the project switcher must be available')
    check(sessionTabClose(), 'An open session must have a tab in the top bar')
    flushSync(() => layoutTrigger()!.click())
    const row = [...host.querySelectorAll('label')].find((label) => label.textContent === i18n.t('workspaceLayout.sessionTabs'))
    const checkbox = row?.querySelector('input')
    check(checkbox, 'The layout menu must expose the session strip')
    checkbox.focus()
    flushSync(() => checkbox.click())
    check(!sessionTabClose() && projects(), 'Hiding the session strip must remove its tabs and keep the project switcher')
    check(press('Escape') && document.activeElement === layoutTrigger(), 'Escape must be claimed and return focus to Layout')
    flushSync(() => layoutTrigger()!.click())
    flushSync(() => [...host.querySelectorAll('label')].find((label) => label.textContent === i18n.t('workspaceLayout.sessionTabs'))!.click())
    check(sessionTabClose(), 'The session strip must come back')
    results.push({ name: 'the session strip can be hidden and restored from the layout menu, which Escape closes' })

    const focusChord = { code: 'KeyB', ctrlKey: true, shiftKey: true }
    check(press('B', focusChord), 'The focus shortcut must claim the key')
    check(!projects() && exit(), 'Focus mode must hide the chrome and leave a visible exit')
    press('B', { ...focusChord, repeat: true })
    check(exit(), 'Holding the shortcut must not toggle twice')
    flushSync(() => exit()!.click())
    check(!exit() && projects() && useAppStore.getState().sidebarOpen, 'Leaving focus must restore the chrome')
    press('B', focusChord)
    press('b', { code: 'KeyB', ctrlKey: true })
    check(!exit() && useAppStore.getState().sidebarOpen, 'The keyboard must restore the sidebar')
    results.push({ name: 'focus mode hides the chrome, and its exit control and the sidebar shortcut restore it' })

    // The sidebar alone, so a session title in the list is not also a tab title.
    const sidebarOnly = () => flushSync(() => root.render(<I18nextProvider i18n={i18n}><Sidebar /></I18nextProvider>))
    sidebarOnly()
    const openProject = () => button(i18n.t('sidebar.openProjectFolder.ariaLabel'))
    check(openProject(), 'The sidebar can open another project')
    flushSync(() => openProject()!.click())
    await Promise.resolve()
    check(folderPicks === 1 && useAppStore.getState().currentView === 'chat', 'Cancelling the folder picker keeps the current chat open')
    check(host.textContent?.includes(i18n.t('sidebar.groups.today')) && host.textContent.includes(i18n.t('sidebar.groups.week')),
      'Sessions must be grouped by recency')
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')
    check(search, 'The sidebar must have a session search')
    const setSearch = (value: string): void => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, value)
      flushSync(() => { search.dispatchEvent(new Event('input', { bubbles: true })) })
    }
    setSearch('rain')
    check(host.textContent?.includes('Rain forecast') && !host.textContent.includes('Kelvin support'), 'The search must filter the list')
    flushSync(() => button(i18n.t('sidebar.search.clearAriaLabel'))!.click())
    check(host.textContent?.includes('Kelvin support'), 'Clearing the search must restore the list')

    const archivedToggle = () => [...host.querySelectorAll<HTMLButtonElement>('aside section button[aria-expanded]')]
      .find((item) => item.title === i18n.t('sidebar.archived.collapseTitle'))
    check(archivedToggle() && host.textContent?.includes('Archived work'), 'Archived sessions start expanded')
    flushSync(() => archivedToggle()!.click())
    check(!host.textContent?.includes('Archived work'), 'The archived section must collapse')
    sidebarOnly()
    check(!host.textContent?.includes('Archived work'), 'The collapsed archived section must survive a remount')
    results.push({ name: 'the sidebar opens projects, filters sessions by search, and keeps its archived section state' })
    return results
  } finally {
    document.removeEventListener('keydown', handleAppShortcut, true)
    flushSync(() => root.unmount())
  }
}
