// Pure decisions for the Tern web client's <webview> guest
// (components/terminal.tsx). Kept free of any runtime `electron` import so
// they can be unit-tested under a plain Node runtime; tern-guest-session.ts
// applies them.

import type { Input } from 'electron'
import { isBrowserPaneUrl } from '../shared/browser-pane'
import { matchesShortcut, type KeyboardShortcuts } from '../shared/keyboard-shortcuts'
import { KEY_DOWN_INPUT_TYPE, shortcutKeyEvent } from './shortcut-input'

const MAIN_FRAME_RESOURCE_TYPE = 'mainFrame'

/** How long after the user's last mouse-down or key-down in the client a link counts as clicked. */
export const USER_GESTURE_WINDOW_MS = 1000

/** Permissions the client gets: the clipboard its terminal copies from and pastes into. Nothing else. */
const TERN_PERMISSIONS: Record<string, true> = { 'clipboard-read': true, 'clipboard-sanitized-write': true }

/**
 * Whether `url` is the client `tern web serve` serves: plain http on the
 * loopback address the app starts that server on.
 */
export function isTernClientUrl(url: string): boolean {
  const parsed = URL.parse(url)
  return parsed !== null && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
}

/**
 * Whether the Tern partition cancels a request: a top-level load of anything
 * but the client itself. Subresources (the client's WebAssembly from its build
 * service, for one) load as in any browser.
 */
export function isBlockedTernRequest(url: string, resourceType: string): boolean {
  return resourceType === MAIN_FRAME_RESOURCE_TYPE && !isTernClientUrl(url)
}

/**
 * The web preferences of every Tern client guest: no Node in any frame, no
 * preload, isolated and sandboxed, web security on, no plugins. The client is
 * a WebAssembly program and runs its own scripts.
 */
export function ternGuestPreferences(): {
  nodeIntegration: false
  nodeIntegrationInSubFrames: false
  contextIsolation: true
  sandbox: true
  webSecurity: true
  allowRunningInsecureContent: false
  plugins: false
  javascript: true
} {
  return {
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    plugins: false,
    javascript: true,
  }
}

export function isTernPermissionAllowed(permission: string): boolean {
  return TERN_PERMISSIONS[permission] === true
}

export type TernGuestPopupAction = 'open-external' | 'deny'

/**
 * What a link out of the client (window.open, target=_blank, a navigation
 * away) does. Electron gives no user-gesture flag, so the caller passes the
 * time since the guest's last mouse-down or key-down. A clicked http or https
 * link opens in the system browser; anything else is denied without a word,
 * so the client cannot open windows or the browser on its own.
 */
export function ternGuestPopupAction(url: string, msSinceUserInput: number): TernGuestPopupAction {
  if (!isBrowserPaneUrl(url)) return 'deny'
  return msSinceUserInput <= USER_GESTURE_WINDOW_MS ? 'open-external' : 'deny'
}

/**
 * The app shortcut a key press in the client asks for, or null. The client is
 * a terminal: every other key belongs to the program in its pane, and the
 * host window never sees it. Only the shortcut that hides the terminal panel
 * is taken, so the panel can be closed from inside it.
 */
export function ternGuestKeyAction(input: Input, shortcuts: KeyboardShortcuts, platform: string): 'toggle-terminal' | null {
  if (input.type !== KEY_DOWN_INPUT_TYPE || input.isAutoRepeat) return null
  return matchesShortcut(shortcutKeyEvent(input), shortcuts.terminal, platform) ? 'toggle-terminal' : null
}
