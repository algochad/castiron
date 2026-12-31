import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../shared/default-settings'
import { makeTempDir } from '../shared/temp-dir.test-helper'
import { contrastRatio, mix, parseHex, stepLstar } from '../shared/theme/color'
import { SYNTAX_KEYS, validateThemeFile } from '../shared/theme/theme-file'
import type { SeedName, TokenName } from '../shared/theme/tokens'
import {
  OMARCHY_THEME_ID, buildDesktopThemeFromOmarchy, isDefaultThemeSettings,
  readOmarchyPalette, startOmarchyThemeWatcher, syncOmarchyTheme,
} from './omarchy-theme'

function colorDistance(a: string, b: string): number {
  const first = parseHex(a)
  const second = parseHex(b)
  return first && second ? Math.hypot(first.r - second.r, first.g - second.g, first.b - second.b) : 0
}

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
    red: 'color1', green: 'color2', yellow: 'color3', blue: 'color4',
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
  // The page is Tern's first ladder step off the background (--bg-2), and the
  // surfaces are the rest of its ladder: --bg-4 card, --bg-5 raised, --bg-6.
  assert.equal(theme.seeds.app, '#282121')
  assert.equal(theme.seeds.surface, stepLstar('#2c2525', 3.5))
  assert.equal(theme.overrides?.card, stepLstar('#2c2525', 6.5))
  assert.equal(theme.overrides?.elevated, stepLstar('#2c2525', 9.5))
  assert.equal(theme.seeds.text, '#e6d9db')
  // An accent that already stands out from the background is the theme's own.
  assert.equal(theme.seeds.accent, '#f38d70')
})

test('colors.toml wins over the rendered omp.json, which only fills in what it omits', async () => {
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await writeOmarchyTheme(themeDir, OMP_JSON.vars)
  await writeFile(join(themeDir, 'colors.toml'), [
    'mode = "dark"',
    'background = "#101820"',
    'foreground = "#f2f2f2"',
    'accent = "#4fd1c5"',
  ].join('\n'))
  const palette = await readOmarchyPalette(themeDir)
  assert.ok(palette)
  assert.equal(palette.vars.background, '#101820')
  assert.equal(palette.vars.accent, '#4fd1c5')
  // A colour only the rendered file has is still read.
  assert.equal(palette.vars.color6, '#85dacc')
  // The mixes a rendered file derives for itself are not part of the palette.
  assert.equal(palette.vars.panel, undefined)
  assert.equal(palette.vars.mutedText, undefined)
})

const JADE = [
  'mode = "dark"',
  'accent = "#D1FFb0"',
  'cursor = "#E25F4B"',
  'foreground = "#e6f6f0"',
  'background = "#00110b"',
  'selection = "#E25F4B"',
  'red = "#ff3370"',
  'green = "#00a86b"',
  'yellow = "#D1FFb0"',
  'blue = "#FF6600"',
  'magenta = "#8fc85c"',
  'cyan = "#80d4b5"',
  'muted = "#3E6650"',
]
const LATTE = [
  'mode = "light"',
  'accent = "#1e66f5"',
  'foreground = "#4c4f69"',
  'background = "#eff1f5"',
  'selection = "#ccd0da"',
  'red = "#d20f39"',
  'green = "#40a02b"',
  'yellow = "#df8e1d"',
  'blue = "#1e66f5"',
  'magenta = "#ea76cb"',
  'cyan = "#179299"',
  'muted = "#acb0be"',
]

test('every text token clears its contrast floor, on dark and light palettes alike', async () => {
  for (const [name, toml] of [['shades-of-jade', JADE], ['catppuccin-latte', LATTE]] as const) {
    const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
    await mkdir(themeDir, { recursive: true })
    await writeFile(join(themeDir, 'colors.toml'), `${toml.join('\n')}\n`)
    const palette = await readOmarchyPalette(themeDir)
    assert.ok(palette, name)
    const theme = buildDesktopThemeFromOmarchy(palette)
    assert.ok(theme, name)
    const surface = theme.seeds.surface
    const card = theme.overrides?.card ?? mix(surface, theme.seeds.text, 0.06)
    const value = (token: TokenName): string =>
      theme.overrides?.[token] ?? theme.seeds[token === 'primary' ? 'text' : token as SeedName]!
    const floors: [TokenName, number][] = [
      // The theme's own foreground is kept as is; it only has to be legible.
      // Tern's tiers: secondary and meta (muted) read at 4.5 on every surface,
      // dim is the faint tier and faint is only for placeholders.
      ['primary', 4.5], ['secondary', 4.5], ['muted', 4.5], ['dim', 3.5], ['faint', 2.3],
      ['accent-fg', 4.5], ['success', 4.5], ['warning', 4.5], ['error', 4.5], ['info', 4.5], ['special', 4.5],
    ]
    for (const [token, floor] of floors) {
      const ratio = contrastRatio(value(token), card)
      assert.ok(ratio !== null && ratio >= floor, `${name}: ${token} ${value(token)} on ${card} is ${ratio?.toFixed(2)}`)
    }
    // Every tier stays a step above the one below it instead of collapsing.
    const ratios = (['secondary', 'muted', 'dim', 'faint'] as const).map((token) => contrastRatio(value(token), card) ?? 0)
    for (let tier = 1; tier < ratios.length; tier++) {
      assert.ok(ratios[tier - 1] > ratios[tier], `${name}: text tier ${tier} collapsed`)
    }
    // Hover borders are their own shade, not the resting one again.
    assert.notEqual(theme.overrides!['border-strong-hover'], theme.overrides!['border-strong'], `${name}: border hover`)
    assert.ok((contrastRatio(theme.overrides!['border-strong-hover']!, theme.seeds.app) ?? 0) > 3, `${name}: border hover`)
    assert.ok((contrastRatio(theme.overrides!['border-strong']!, theme.seeds.app) ?? 0) >= 3, `${name}: border-strong`)
    assert.ok((contrastRatio(theme.seeds.accent, theme.seeds.app) ?? 0) >= 3, `${name}: accent fill`)
    for (const key of SYNTAX_KEYS) {
      const floor = key === 'comment' || key === 'meta' ? 3.5 : 4.5
      if (key.endsWith('-bg')) continue
      const ratio = contrastRatio(theme.syntax![key]!, surface)
      assert.ok(ratio !== null && ratio >= floor, `${name}: syntax ${key} ${theme.syntax![key]} on ${surface} is ${ratio?.toFixed(2)}`)
    }
    for (const key of ['active-line-bg', 'selection-bg', 'selection-match-bg'] as const) {
      const ratio = contrastRatio(theme.seeds.text, theme.syntax![key]!)
      assert.ok(ratio !== null && ratio >= 4.5, `${name}: ${key} under the text colour is ${ratio?.toFixed(2)}`)
    }
    // A warning the eye cannot tell from the accent is no warning.
    assert.ok(colorDistance(theme.seeds.warning, theme.seeds.accent) > 48, `${name}: warning vs accent`)
  }
})

test('a palette without the base colours yields no theme', async () => {
  const themeDir = join(makeTempDir('pi-omarchy-'), 'theme')
  await mkdir(themeDir, { recursive: true })
  await writeFile(join(themeDir, 'colors.toml'), 'mode = "dark"\nbackground = "#101820"\n')
  assert.equal(await readOmarchyPalette(themeDir), null)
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
  assert.equal(theme.seeds.app, stepLstar('#f5efe0', -3.5))
  assert.equal(theme.seeds.accent, '#c84b31')
  // The theme's green is too light on its own background, so it is darkened.
  assert.notEqual(theme.seeds.success, '#4f8f3a')
  assert.ok((contrastRatio(theme.seeds.success, theme.seeds.app) ?? 0) >= 4.5)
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
