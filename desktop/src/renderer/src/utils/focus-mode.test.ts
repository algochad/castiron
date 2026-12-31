import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { readWorkspaceLayout, toggleWorkspaceLayout, WORKSPACE_LAYOUT_STORAGE_KEY } from './focus-mode'
import { readHiddenProjectTabs, rememberHiddenProjectTabs } from './tab-navigation'

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const saved = new Map<string, string>()

beforeEach(() => {
  saved.clear()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value) },
  } })
})

afterEach(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

test('the sidebar can be hidden and restored, and a layout saved with the old session strip still loads', () => {
  rememberHiddenProjectTabs(['closed'])
  toggleWorkspaceLayout(readWorkspaceLayout(), 'sidebarOpen')
  assert.deepEqual(readWorkspaceLayout(), { sidebarOpen: false, focusMode: false })
  toggleWorkspaceLayout(readWorkspaceLayout(), 'sidebarOpen')
  assert.deepEqual(readWorkspaceLayout(), { sidebarOpen: true, focusMode: false })
  // A layout saved before the top bar's session strip was removed still loads.
  saved.set(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify({ sidebarOpen: false, sessionTabsVisible: true, projectTabsVisible: false }))
  assert.deepEqual(readWorkspaceLayout(), { sidebarOpen: false, focusMode: false })
  assert.deepEqual(readHiddenProjectTabs(), ['closed'])
})

test('leaving focus after a reload restores a mixed layout, including a previously closed sidebar', () => {
  const normal = { sidebarOpen: false, focusMode: false }
  toggleWorkspaceLayout(normal, 'focusMode')
  assert.equal(readWorkspaceLayout().focusMode, true)
  assert.deepEqual(toggleWorkspaceLayout(readWorkspaceLayout(), 'focusMode'), normal)
  assert.deepEqual(readWorkspaceLayout(), normal)
})

test('the first sidebar toggle in focus opens it regardless of its previous state', () => {
  for (const sidebarOpen of [true, false]) {
    const focused = { sidebarOpen, focusMode: true }
    const opened = toggleWorkspaceLayout(focused, 'sidebarOpen')
    assert.deepEqual(opened, { sidebarOpen: true, focusMode: false })
    assert.equal(toggleWorkspaceLayout(opened, 'sidebarOpen').sidebarOpen, false)
  }
})

test('damaged or blocked storage cannot strand the window in focus or prevent restoration', () => {
  const normal = { sidebarOpen: true, focusMode: false }
  for (const value of ['{', 'null', '{"sidebarOpen":0,"focusMode":"true"}']) {
    saved.set(WORKSPACE_LAYOUT_STORAGE_KEY, value)
    assert.deepEqual(readWorkspaceLayout(), normal)
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Storage blocked') } })
  const focused = toggleWorkspaceLayout(readWorkspaceLayout(), 'focusMode')
  assert.equal(focused.focusMode, true)
  assert.deepEqual(toggleWorkspaceLayout(focused, 'focusMode'), normal)
})
