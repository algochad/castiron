import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Input } from 'electron'
import { DEFAULT_KEYBOARD_SHORTCUTS } from '../shared/keyboard-shortcuts'
import {
  isBlockedTernRequest,
  isTernClientUrl,
  isTernPermissionAllowed,
  ternGuestKeyAction,
  ternGuestPopupAction,
  ternGuestPreferences,
} from './tern-guest'

function keyInput(overrides: Partial<Input> = {}): Input {
  return {
    type: 'keyDown',
    key: '`',
    code: 'Backquote',
    control: true,
    meta: false,
    alt: false,
    shift: false,
    isComposing: false,
    isAutoRepeat: false,
    ...overrides,
  } as Input
}

test('only the loopback client address is the client', () => {
  assert.equal(isTernClientUrl('http://127.0.0.1:8377/?token=x'), true)
  assert.equal(isTernClientUrl('http://localhost:8377/'), false)
  assert.equal(isTernClientUrl('https://127.0.0.1:8377/'), false)
  assert.equal(isTernClientUrl('http://10.0.0.5:8377/'), false)
  assert.equal(isTernClientUrl('file:///tmp/index.html'), false)
  assert.equal(isTernClientUrl('not a url'), false)
})

test('a top-level load of anything but the client is blocked; subresources are not', () => {
  assert.equal(isBlockedTernRequest('http://127.0.0.1:8377/?token=x', 'mainFrame'), false)
  assert.equal(isBlockedTernRequest('https://example.com/', 'mainFrame'), true)
  assert.equal(isBlockedTernRequest('https://build.stencil.so/web/tern/stencil_tern_web_bg.wasm', 'script'), false)
})

test('the guest runs its own scripts with no Node, no preload and no plugins', () => {
  assert.deepEqual(ternGuestPreferences(), {
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    plugins: false,
    javascript: true,
  })
})

test('the client gets the clipboard and nothing else', () => {
  assert.equal(isTernPermissionAllowed('clipboard-read'), true)
  assert.equal(isTernPermissionAllowed('clipboard-sanitized-write'), true)
  for (const permission of ['media', 'geolocation', 'notifications', 'fullscreen', 'openExternal', 'unknown']) {
    assert.equal(isTernPermissionAllowed(permission), false, permission)
  }
})

test('a link opens in the system browser only when the user just acted', () => {
  assert.equal(ternGuestPopupAction('https://example.com/', 200), 'open-external')
  assert.equal(ternGuestPopupAction('http://example.com/', 1000), 'open-external')
  assert.equal(ternGuestPopupAction('https://example.com/', 1001), 'deny')
  assert.equal(ternGuestPopupAction('https://example.com/', Number.POSITIVE_INFINITY), 'deny')
  assert.equal(ternGuestPopupAction('file:///etc/passwd', 10), 'deny')
  assert.equal(ternGuestPopupAction('javascript:alert(1)', 10), 'deny')
})

test('the terminal shortcut toggles the panel; every other key stays with the pane', () => {
  const shortcuts = { ...DEFAULT_KEYBOARD_SHORTCUTS, terminal: 'Ctrl+Backquote' }
  assert.equal(ternGuestKeyAction(keyInput(), shortcuts, 'linux'), 'toggle-terminal')
  assert.equal(ternGuestKeyAction(keyInput({ key: 'k', code: 'KeyK' }), shortcuts, 'linux'), null)
  assert.equal(ternGuestKeyAction(keyInput({ control: false }), shortcuts, 'linux'), null)
  assert.equal(ternGuestKeyAction(keyInput({ type: 'keyUp' }), shortcuts, 'linux'), null)
  assert.equal(ternGuestKeyAction(keyInput({ isAutoRepeat: true }), shortcuts, 'linux'), null)
  assert.equal(ternGuestKeyAction(keyInput(), { ...shortcuts, terminal: null }, 'linux'), null)
  // Mod is Ctrl on Linux and Command on macOS.
  assert.equal(ternGuestKeyAction(keyInput({ control: false, meta: true }), { ...shortcuts, terminal: 'Mod+Backquote' }, 'darwin'), 'toggle-terminal')
  assert.equal(ternGuestKeyAction(keyInput({ control: false, meta: true }), { ...shortcuts, terminal: 'Mod+Backquote' }, 'linux'), null)
})
