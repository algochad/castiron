import { unwatchFile, watchFile } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DEFAULT_SETTINGS } from '../shared/default-settings'
import { tEnglish } from '../shared/i18n'
import type { AppSettings } from '../shared/ipc-contracts'
import {
  THEME_SCHEMA_V1, isThemeColor, validateThemeFile,
  type SyntaxKey, type ThemeFile,
} from '../shared/theme/theme-file'
import type { TokenName } from '../shared/theme/tokens'

/** The user theme id Omarchy's rendered palette is stored under. */
export const OMARCHY_THEME_ID = 'omarchy-system'
const OMARCHY_THEME_NAME = 'Omarchy System'
const OMARCHY_THEME_FILE = `${OMARCHY_THEME_ID}.json`

export type OmarchyThemeKind = 'dark' | 'light'

export interface OmarchyPalette {
  vars: Record<string, string>
  kind: OmarchyThemeKind
}

export interface OmarchyThemeSyncResult {
  id: string
  theme: ThemeFile
  changed: boolean
}

/** The rendered theme directory for the active Omarchy theme. */
export function defaultOmarchyThemeDir(homeDir: string = homedir()): string {
  return join(homeDir, '.local', 'state', 'omarchy', 'current', 'theme')
}

/**
 * colors.toml keys mapped onto the omp theme var names the desktop palette
 * derives from. omp.json / pi.json (when present) take precedence.
 */
const TOML_KEY_TO_VAR: Record<string, string> = {
  background: 'background',
  foreground: 'foreground',
  accent: 'accent',
  selection: 'selectionBackground',
  muted: 'mutedText',
  dark_background: 'darkBackground',
  darker_background: 'darkerBackground',
  lighter_background: 'lighterBackground',
  dark_foreground: 'darkForeground',
  light_foreground: 'lightForeground',
  bright_foreground: 'brightForeground',
  red: 'color1',
  green: 'color2',
  yellow: 'color3',
  blue: 'color4',
  magenta: 'color5',
  cyan: 'color6',
  orange: 'orange',
  brown: 'brown',
  bright_red: 'color9',
  bright_green: 'color10',
  bright_yellow: 'color11',
  bright_blue: 'color12',
  bright_magenta: 'color13',
  bright_cyan: 'color14',
}

async function readTomlPalette(themeDir: string): Promise<{ vars: Record<string, string>; kind?: OmarchyThemeKind }> {
  let text: string
  try {
    text = await readFile(join(themeDir, 'colors.toml'), 'utf8')
  } catch {
    return { vars: {} }
  }
  const vars: Record<string, string> = {}
  let kind: OmarchyThemeKind | undefined
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^([a-z0-9_]+)\s*=\s*"([^"]*)"\s*$/i.exec(line)
    if (!match) continue
    const key = match[1]
    const value = match[2]
    if (key === 'mode') {
      if (value === 'dark' || value === 'light') kind = value
      continue
    }
    const mapped = TOML_KEY_TO_VAR[key]
    if (mapped && isThemeColor(value)) vars[mapped] = value
  }
  return { vars, kind }
}

async function readJsonPalette(filePath: string): Promise<Record<string, string> | null> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(filePath, 'utf8'))
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || !('vars' in parsed)) return null
  const rawVars = parsed.vars
  if (typeof rawVars !== 'object' || rawVars === null || Array.isArray(rawVars)) return null
  const vars: Record<string, string> = {}
  for (const [key, value] of Object.entries(rawVars)) {
    if (isThemeColor(value)) vars[key] = value
  }
  return Object.keys(vars).length > 0 ? vars : null
}

function hexLuminance(color: string): number | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color)
  if (!match) return null
  let digits = match[1]
  if (digits.length === 3 || digits.length === 4) {
    digits = [...digits].map((char) => char + char).join('')
  }
  const red = parseInt(digits.slice(0, 2), 16)
  const green = parseInt(digits.slice(2, 4), 16)
  const blue = parseInt(digits.slice(4, 6), 16)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/**
 * Reads the active Omarchy palette. The rendered `omp.json` (what the CLI
 * copies) is preferred; `pi.json` and `colors.toml` fill in when a theme has
 * not rendered the omp file. Returns null when Omarchy is absent or the
 * palette lacks the colors a desktop theme needs.
 */
export async function readOmarchyPalette(themeDir: string = defaultOmarchyThemeDir()): Promise<OmarchyPalette | null> {
  const toml = await readTomlPalette(themeDir)
  const rendered = await readJsonPalette(join(themeDir, 'omp.json'))
    ?? await readJsonPalette(join(themeDir, 'pi.json'))
  const vars: Record<string, string> = { ...toml.vars, ...(rendered ?? {}) }
  const background = vars.background
  const foreground = vars.foreground
  const accent = vars.accent ?? vars.color4 ?? vars.color6
  if (!background || !foreground || !accent) return null
  if (!vars.accent) vars.accent = accent
  const kind: OmarchyThemeKind = toml.kind
    ?? ((hexLuminance(background) ?? 0) > 140 ? 'light' : 'dark')
  return { vars, kind }
}

/** Converts an Omarchy palette into the desktop `pi-theme/v1` format. */
export function buildDesktopThemeFromOmarchy(palette: OmarchyPalette): ThemeFile | null {
  const vars = palette.vars
  const pick = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = vars[key]
      if (value && isThemeColor(value)) return value
    }
    return undefined
  }
  const background = pick('background')
  const foreground = pick('foreground')
  const accent = pick('accent', 'color4', 'color6')
  if (!background || !foreground || !accent) return null

  const surface = pick('panel', 'panelAlt', 'lighterBackground', 'color0') ?? background
  const seeds = {
    app: background,
    surface,
    text: foreground,
    accent,
    success: pick('color2', 'green', 'brightGreen') ?? accent,
    warning: pick('color3', 'yellow', 'brightYellow') ?? accent,
    error: pick('color1', 'red', 'brightRed') ?? accent,
  }

  const overrides: Partial<Record<TokenName, string>> = {}
  const setOverride = (token: TokenName, value: string | undefined): void => {
    if (value && isThemeColor(value)) overrides[token] = value
  }
  setOverride('surface-hover', pick('panelAlt', 'selectionBackground', 'lighterBackground'))
  setOverride('card', pick('panelAlt', 'selectionBackground'))
  setOverride('elevated', pick('selectedBackground', 'panelAlt', 'selectionBackground'))
  setOverride('highlight', surface)
  setOverride('highlight-strong', pick('panelAlt', 'selectionBackground'))
  setOverride('secondary', pick('lightForeground', 'color7', 'foreground'))
  setOverride('muted', pick('mutedText', 'muted', 'color8', 'dimText'))
  setOverride('dim', pick('dimText', 'darkForeground', 'color8'))
  setOverride('faint', pick('color8', 'borderMuted', 'darkForeground'))
  setOverride('ghost', pick('borderMuted', 'color8'))
  setOverride('inverse', background)
  setOverride('border', pick('border', 'lighterBackground', 'selectionBackground'))
  setOverride('border-strong', pick('selectionBackground', 'border', 'borderMuted'))
  setOverride('border-strong-hover', pick('selectedBackground', 'selectionBackground', 'border'))
  setOverride('focus', accent)
  setOverride('accent-hover', pick('color12', 'color4', 'brightBlue'))
  setOverride('accent-fg', pick('color12', 'color4', 'color6'))
  setOverride('error-hover', pick('color9', 'brightRed', 'color1'))
  setOverride('info', pick('color6', 'cyan', 'color4'))
  setOverride('special', pick('color5', 'magenta', 'color4'))
  setOverride('chat-column', background)
  setOverride('chat-column-border', overrides.border)
  setOverride('scrollbar', pick('borderMuted', 'border', 'selectionBackground'))
  setOverride('scrollbar-hover', pick('selectionBackground', 'panelAlt'))
  setOverride('md-code', pick('color6', 'cyan', 'color4'))
  setOverride('md-pre-bg', pick('panel', 'panelAlt', 'selectionBackground'))

  const syntax: Partial<Record<SyntaxKey, string>> = {}
  const setSyntax = (key: SyntaxKey, value: string | undefined): void => {
    if (value && isThemeColor(value)) syntax[key] = value
  }
  setSyntax('keyword', pick('color5', 'magenta'))
  setSyntax('string', pick('color2', 'green'))
  setSyntax('comment', pick('color8', 'dimText'))
  setSyntax('function', pick('color4', 'blue'))
  setSyntax('type', pick('color4', 'blue'))
  setSyntax('number', pick('color3', 'yellow'))
  setSyntax('operator', pick('color5', 'magenta'))
  setSyntax('property', pick('color6', 'cyan'))
  setSyntax('tag', pick('color1', 'red'))
  setSyntax('variable', accent)
  setSyntax('constant', pick('color3', 'yellow'))
  setSyntax('heading', pick('color5', 'magenta'))
  setSyntax('link', accent)
  setSyntax('list', pick('color5', 'magenta'))
  setSyntax('quote', pick('mutedText', 'muted'))
  setSyntax('meta', pick('color8', 'dimText'))
  setSyntax('mark', pick('color3', 'yellow'))
  setSyntax('invalid', pick('color1', 'red'))
  setSyntax('active-line-bg', pick('selectionBackground', 'panel'))
  setSyntax('selection-bg', pick('selectionBackground', 'panel'))
  setSyntax('selection-match-bg', pick('selectedBackground', 'selectionBackground'))

  try {
    return validateThemeFile({
      $schema: THEME_SCHEMA_V1,
      name: OMARCHY_THEME_NAME,
      kind: palette.kind,
      description: 'Follows the active Omarchy theme',
      seeds,
      ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
      ...(Object.keys(syntax).length > 0 ? { syntax } : {}),
    }, tEnglish)
  } catch {
    return null
  }
}

/**
 * Writes the active Omarchy palette into `themesDir/omarchy-system.json` when
 * it differs from what is already there. A missing or unreadable Omarchy
 * palette leaves the directory untouched.
 */
export async function syncOmarchyTheme(
  themesDir: string,
  themeDir: string = defaultOmarchyThemeDir(),
): Promise<OmarchyThemeSyncResult | null> {
  const palette = await readOmarchyPalette(themeDir)
  if (!palette) return null
  const theme = buildDesktopThemeFromOmarchy(palette)
  if (!theme) return null
  const target = join(themesDir, OMARCHY_THEME_FILE)
  const content = `${JSON.stringify(theme, null, 2)}\n`
  let current: string | null = null
  try {
    current = await readFile(target, 'utf8')
  } catch {
    // Missing target: first write.
  }
  if (current === content) return { id: OMARCHY_THEME_ID, theme, changed: false }
  await mkdir(themesDir, { recursive: true })
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, content)
  await rename(temp, target)
  return { id: OMARCHY_THEME_ID, theme, changed: true }
}

/** Whether the user still has the untouched default theme selection. */
export function isDefaultThemeSettings(
  settings: Pick<AppSettings, 'theme' | 'systemLightTheme' | 'systemDarkTheme'>,
): boolean {
  return settings.theme === DEFAULT_SETTINGS.theme
    && settings.systemLightTheme === DEFAULT_SETTINGS.systemLightTheme
    && settings.systemDarkTheme === DEFAULT_SETTINGS.systemDarkTheme
}

export interface OmarchyThemeWatcherOptions {
  themesDir: string
  themeDir?: string
  intervalMs?: number
  onChange(result: OmarchyThemeSyncResult): void
}

/**
 * Watches the active Omarchy theme files (including the generation marker
 * Omarchy bumps on every switch) and re-syncs the desktop theme when they
 * change. Returns a function that stops watching.
 */
export function startOmarchyThemeWatcher(options: OmarchyThemeWatcherOptions): () => void {
  const themeDir = options.themeDir ?? defaultOmarchyThemeDir()
  const watched = [
    join(themeDir, 'omp.json'),
    join(themeDir, 'pi.json'),
    join(themeDir, 'colors.toml'),
    join(dirname(themeDir), 'theme.generation'),
  ]
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let running = false
  let queued = false

  const check = async (): Promise<void> => {
    if (stopped) return
    if (running) {
      queued = true
      return
    }
    running = true
    try {
      const result = await syncOmarchyTheme(options.themesDir, themeDir).catch(() => null)
      if (!stopped && result?.changed) options.onChange(result)
    } finally {
      running = false
      if (queued && !stopped) {
        queued = false
        void check()
      }
    }
  }
  const listener = (): void => {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      void check()
    }, 150)
    timer.unref?.()
  }
  for (const file of watched) {
    watchFile(file, { interval: options.intervalMs ?? 1500, persistent: false }, listener)
  }
  return () => {
    stopped = true
    clearTimeout(timer)
    for (const file of watched) unwatchFile(file, listener)
  }
}
