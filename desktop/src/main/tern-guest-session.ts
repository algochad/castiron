// Electron rules of the Tern web client's partition and its <webview> guest.
// The decisions are in tern-guest.ts; this module applies them. index.ts calls
// hardenTernSession once at start and watchTernGuest for every guest of the
// partition.

import { readFileSync, statSync } from 'node:fs'
import { session, shell, type WebContents } from 'electron'
import { TERN_PARTITION } from '../shared/tern'
import { DEFAULT_KEYBOARD_SHORTCUTS, normalizeKeyboardShortcuts, type KeyboardShortcuts } from '../shared/keyboard-shortcuts'
import { isBlockedTernRequest, isTernClientUrl, isTernPermissionAllowed, ternGuestKeyAction, ternGuestPopupAction } from './tern-guest'

// Input events that count as the user acting in the client (see ternGuestPopupAction).
const USER_INPUT_EVENT_TYPES: Record<string, true> = { mouseDown: true, rawKeyDown: true, keyDown: true }

function ternSession(): Electron.Session {
  return session.fromPartition(TERN_PARTITION)
}

/**
 * The app's shortcuts as the settings file has them right now, read without
 * waiting: a key press in the client cannot wait for the async settings
 * loader. The file's modification time is checked on every call, so a changed
 * binding is picked up and an unchanged file is read once.
 */
export function createShortcutReader(settingsPath: string): () => KeyboardShortcuts {
  let cached: { mtimeMs: number; shortcuts: KeyboardShortcuts } | null = null
  return () => {
    try {
      const { mtimeMs } = statSync(settingsPath)
      if (cached?.mtimeMs === mtimeMs) return cached.shortcuts
      const stored = JSON.parse(readFileSync(settingsPath, 'utf-8')) as { shortcuts?: unknown }
      const shortcuts = normalizeKeyboardShortcuts(stored.shortcuts)
      cached = { mtimeMs, shortcuts }
      return shortcuts
    } catch {
      return DEFAULT_KEYBOARD_SHORTCUTS
    }
  }
}

/**
 * Lock the partition down before the client loads: top-level loads only for
 * the client itself (this also covers the host's loadURL calls and
 * redirects, which will-navigate does not see), no permission but the
 * clipboard, and no download.
 */
export function hardenTernSession(): void {
  const client = ternSession()
  client.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: isBlockedTernRequest(details.url, details.resourceType) })
  })
  client.setPermissionRequestHandler((_contents, permission, callback) => callback(isTernPermissionAllowed(permission)))
  client.setPermissionCheckHandler((_contents, permission) => isTernPermissionAllowed(permission))
  client.on('will-download', (event) => event.preventDefault())
}

/** True when `contents` is a Tern client guest (its session is the Tern partition). */
export function isTernGuest(contents: WebContents): boolean {
  return contents.session === ternSession()
}

/**
 * The per-guest rules: a link the user clicked opens in the system browser,
 * the client never navigates away from itself, and the terminal shortcut
 * reaches the app instead of the program in the pane.
 */
export function watchTernGuest(contents: WebContents, controls: { readShortcuts: () => KeyboardShortcuts; onToggleTerminal: () => void }): void {
  // No input yet: a link opened before any click is denied.
  let lastUserInputAt = Number.NEGATIVE_INFINITY
  contents.on('input-event', (_event, input) => {
    if (USER_INPUT_EVENT_TYPES[input.type] === true) lastUserInputAt = Date.now()
  })

  const leave = (url: string): void => {
    if (ternGuestPopupAction(url, Date.now() - lastUserInputAt) === 'open-external') void shell.openExternal(url)
  }

  // Replaces the deny-all handler web-contents-created set just before.
  contents.setWindowOpenHandler(({ url }) => {
    leave(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event) => {
    if (isTernClientUrl(event.url)) return
    event.preventDefault()
    leave(event.url)
  })
  contents.on('will-redirect', (event) => {
    if (event.isMainFrame && !isTernClientUrl(event.url)) event.preventDefault()
  })

  contents.on('before-input-event', (event, input) => {
    if (ternGuestKeyAction(input, controls.readShortcuts(), process.platform) === null) return
    // Also keeps the app menu's accelerators off this key press.
    event.preventDefault()
    controls.onToggleTerminal()
  })
}
