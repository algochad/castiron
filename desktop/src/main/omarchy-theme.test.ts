import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../shared/default-settings'
import { makeTempDir } from '../shared/temp-dir.test-helper'
import { validateThemeFile } from '../shared/theme/theme-file'
import {
  OMARCHY_THEME_ID, buildDesktopThemeFromOmarchy, isDefaultThemeSettings,
  readOmarchyPalette, startOmarchyThemeWatcher, syncOmarchyTheme,
} from './omarchy-theme'

const OMP_JSON = {
  name: 'omarchy-system',
  vars: {
    background: '#2c2525',
    foreground: '#e6d9db',
    accent: '#f38d70',
    selectionBackground: '#403e41',
    selectedBackground: '#583c36',
    panel: '#373030',
    panelAlt: '#3f3737',
    panelPending: '#44312e',
    panelSuccess: '#3b3b2f',
    panelError: '#452d30',
    border: '#645b5c',
    borderMuted: '#514949',
    mutedText: '#a79c9d',
    dimText: '#857b7c',
    color0: '#2c2525',
    color1: '#fd6883',
    color2: '#adda78',
    color3: '#f9cc6c',
    color4: '#f38d70',
    color5: '#a8a9eb',
    color6: '#85dacc',
    color7: '#e6d9db',
    color8: '#72696a',
    color9: '#ff8297',
    color10: '#c8e292',
    color11: '#fcd675',
    color12: '#f8a788',
    color13: '#bebffd',
    color14: '#9bf1e1',
    color15: '#e6d9db',
  },
}

async function writeOmarchyTheme(dir: string, vars: Record<string, string>, mode = 'dark'): Promise<void> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'omp.json'), JSON.stringify({ name: 'omarchy-system', vars }))
  const lines = [`mode = "${mode}"`]
  const tomlKeys: Record<string, string> = {
    background: 'background', foreground: 'foreground', accent: 'accent', selection: 'selectionBackground',
    muted: 'mutedText', red: 'color1', green: 'color2', yellow: 'color3', blue: 'color4',
    magenta: 'color5', cyan: 'color6', bright_blue: 'color12',
  }
  for (const [key, varName] of Object.entries(tomlKeys)) {
    if (vars[varName]) lines.push(`${key} = "${vars[varName]}"`)
  }
  await writeFile(join(dir, 'colors.toml'), `${lines.join('\n')}\n`)
}

test('builds a valid desktop theme from the active Omarchy palette', async () => {
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await writeOmarchyTheme(themeDir, OMP_JSON.vars)
  const palette = await readOmarchyPalette(themeDir)
  assert.ok(palette)
  assert.equal(palette.kind, 'dark')
  const theme = buildDesktopThemeFromOmarchy(palette)
  assert.ok(theme)
  assert.doesNotThrow(() => validateThemeFile(theme))
  assert.equal(theme.name, 'Omarchy System')
  assert.equal(theme.kind, 'dark')
  assert.equal(theme.seeds.app, '#2c2525')
  assert.equal(theme.seeds.surface, '#373030')
  assert.equal(theme.seeds.text, '#e6d9db')
  assert.equal(theme.seeds.accent, '#f38d70')
  assert.equal(theme.seeds.success, '#adda78')
  assert.equal(theme.seeds.warning, '#f9cc6c')
  assert.equal(theme.seeds.error, '#fd6883')
  assert.equal(theme.overrides?.muted, '#a79c9d')
  assert.equal(theme.overrides?.border, '#645b5c')
  assert.equal(theme.syntax?.keyword, '#a8a9eb')
})

test('falls back to colors.toml when no rendered omp.json exists', async () => {
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await mkdir(themeDir, { recursive: true })
  await writeFile(join(themeDir, 'colors.toml'), [
    'mode = "light"',
    'background = "#f5efe0"',
    'foreground = "#2c2525"',
    'accent = "#c84b31"',
    'red = "#d14b4b"',
    'green = "#4f8f3a"',
    'yellow = "#b98a1e"',
  ].join('\n'))
  const palette = await readOmarchyPalette(themeDir)
  assert.ok(palette)
  assert.equal(palette.kind, 'light')
  const theme = buildDesktopThemeFromOmarchy(palette)
  assert.ok(theme)
  assert.equal(theme.kind, 'light')
  assert.equal(theme.seeds.app, '#f5efe0')
  assert.equal(theme.seeds.accent, '#c84b31')
  assert.equal(theme.seeds.success, '#4f8f3a')
})

test('a missing palette yields no theme', async () => {
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await mkdir(themeDir, { recursive: true })
  assert.equal(await readOmarchyPalette(themeDir), null)
  assert.equal(await syncOmarchyTheme(makeTempDir('pi-themes-'), themeDir), null)
})

test('sync writes omarchy-system.json and reports only real changes', async () => {
  const themesDir = makeTempDir('pi-themes-')
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await writeOmarchyTheme(themeDir, OMP_JSON.vars)

  const first = await syncOmarchyTheme(themesDir, themeDir)
  assert.ok(first)
  assert.equal(first.id, OMARCHY_THEME_ID)
  assert.equal(first.changed, true)
  const written = JSON.parse(await readFile(join(themesDir, `${OMARCHY_THEME_ID}.json`), 'utf8'))
  assert.equal(written.seeds.accent, '#f38d70')

  const second = await syncOmarchyTheme(themesDir, themeDir)
  assert.ok(second)
  assert.equal(second.changed, false)

  await writeOmarchyTheme(themeDir, { ...OMP_JSON.vars, accent: '#22d3ee' })
  const third = await syncOmarchyTheme(themesDir, themeDir)
  assert.ok(third)
  assert.equal(third.changed, true)
  assert.equal(third.theme.seeds.accent, '#22d3ee')
})

test('only the untouched default theme selection adopts Omarchy', () => {
  assert.equal(isDefaultThemeSettings(DEFAULT_SETTINGS), true)
  assert.equal(isDefaultThemeSettings({ ...DEFAULT_SETTINGS, theme: 'omarchy-system' }), false)
  assert.equal(isDefaultThemeSettings({ ...DEFAULT_SETTINGS, theme: 'nord' }), false)
  assert.equal(isDefaultThemeSettings({ ...DEFAULT_SETTINGS, systemDarkTheme: 'gruvbox' }), false)
})

test('watcher resyncs the theme when the active Omarchy palette changes', async () => {
  // node:watchFile polls the real filesystem, so this integration test needs
  // the real clock rather than fake timers.
  const themesDir = makeTempDir('pi-themes-')
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await writeOmarchyTheme(themeDir, OMP_JSON.vars)

  const changed = Promise.withResolvers<string>()
  let notified = false
  const stop = startOmarchyThemeWatcher({
    themesDir,
    themeDir,
    intervalMs: 20,
    onChange: (result) => {
      if (notified) return
      notified = true
      changed.resolve(result.theme.seeds.accent)
    },
  })
  try {
    await writeOmarchyTheme(themeDir, { ...OMP_JSON.vars, accent: '#22d3ee' })
    const timedOut = Promise.withResolvers<never>()
    const timer = setTimeout(() => timedOut.reject(new Error('timed out waiting for Omarchy theme sync')), 4000)
    try {
      const accent = await Promise.race([changed.promise, timedOut.promise])
      assert.equal(accent, '#22d3ee')
    } finally {
      clearTimeout(timer)
    }
  } finally {
    stop()
  }
})
