import { unwatchFile, watchFile } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DEFAULT_SETTINGS } from '../shared/default-settings'
import { tEnglish } from '../shared/i18n'
import type { AppSettings } from '../shared/ipc-contracts'
import { contrastRatio, isLight, mix, parseHex, stepLstar, toHex, withContrast } from '../shared/theme/color'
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
 * `colors.toml` keys mapped onto the palette names the desktop scheme reads.
 * A theme only has to define background, foreground and accent; every other
 * colour is optional and falls back to the theme's own defaults.
 */
const TOML_KEY_TO_VAR: Record<string, string> = {
  background: 'background',
  foreground: 'foreground',
  accent: 'accent',
  selection: 'selectionBackground',
  selection_background: 'selectionBackground',
  selection_foreground: 'selectionForeground',
  cursor: 'cursor',
  muted: 'muted',
  dark_background: 'darkBackground',
  darker_background: 'darkerBackground',
  lighter_background: 'lighterBackground',
  dark_foreground: 'darkForeground',
  light_foreground: 'lightForeground',
  bright_foreground: 'brightForeground',
  red: 'red',
  green: 'green',
  yellow: 'yellow',
  blue: 'blue',
  magenta: 'magenta',
  cyan: 'cyan',
  orange: 'orange',
  brown: 'brown',
  bright_red: 'brightRed',
  bright_green: 'brightGreen',
  bright_yellow: 'brightYellow',
  bright_blue: 'brightBlue',
  bright_magenta: 'brightMagenta',
  bright_cyan: 'brightCyan',
}
for (let index = 0; index < 16; index++) TOML_KEY_TO_VAR[`color${index}`] = `color${index}`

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

/**
 * The base colours of a rendered `omp.json` / `pi.json`, under the names
 * `colors.toml` maps to. Only the keys a theme file can define are taken: the
 * mixes such a file derives for itself (panels, borders, muted text) are not
 * read, so the desktop computes its own with the contrast floors below.
 */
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
  const known = new Set(Object.values(TOML_KEY_TO_VAR))
  const vars: Record<string, string> = {}
  for (const [key, value] of Object.entries(rawVars)) {
    if (known.has(key) && isThemeColor(value)) vars[key] = value
  }
  return Object.keys(vars).length > 0 ? vars : null
}

/**
 * Reads the active Omarchy palette. `colors.toml` is the theme's own
 * definition and wins; the rendered `omp.json` (what the CLI copies) and
 * `pi.json` only fill in what it leaves out. Returns null when Omarchy is
 * absent or the palette lacks the colours a desktop theme needs.
 */
export async function readOmarchyPalette(themeDir: string = defaultOmarchyThemeDir()): Promise<OmarchyPalette | null> {
  const toml = await readTomlPalette(themeDir)
  const rendered = await readJsonPalette(join(themeDir, 'omp.json'))
    ?? await readJsonPalette(join(themeDir, 'pi.json'))
  const vars: Record<string, string> = { ...(rendered ?? {}), ...toml.vars }
  const background = vars.background
  const foreground = vars.foreground
  const accent = vars.accent ?? vars.blue ?? vars.color4 ?? vars.cyan ?? vars.color6
  if (!background || !foreground || !accent) return null
  if (!vars.accent) vars.accent = accent
  const kind: OmarchyThemeKind = toml.kind ?? (isLight(background) ? 'light' : 'dark')
  return { vars, kind }
}

/**
 * WCAG 2.x contrast floors of the tokens this builder fills in. A theme
 * palette is a set of hues, not a set of legible pairs: an accent can be
 * lighter than the text it sits beside, a "muted" grey can vanish on its own
 * background. Every colour below is moved until it clears its floor.
 */
const CONTRAST = {
  /** Body text: muted text, accent-coloured text, status text, code. */
  text: 4.5,
  /** Text meant to recede but still be read: dim text, code comments. */
  secondary: 3.5,
  /** Controls and focus rings, which WCAG 1.4.11 puts at 3:1. */
  control: 3,
  /** Disabled text and placeholders, the tier Tern gives 2.3:1. */
  faint: 2.3,
} as const

/**
 * Tern's surface ladder: CIE L* steps from the theme background for the
 * sunken field, page, pane, card, raised card and popover face (dark then
 * light). Mirrors `LADDER` in Tern's themes.rs so the desktop shell's surfaces
 * sit where Tern's own chrome paints its background and tab bar.
 */
const SURFACE_LADDER: Record<OmarchyThemeKind, readonly number[]> = {
  dark: [-2.5, -2.0, 0.0, 3.5, 6.5, 9.5],
  light: [-4.5, -3.5, 0.0, -1.8, -3.6, -2.0],
}

/** Squared RGB distance under which two palette colours read as the same hue. */
const SAME_HUE_DISTANCE_SQ = 48 * 48

function colorDistanceSq(a: string, b: string): number {
  const first = parseHex(a)
  const second = parseHex(b)
  if (!first || !second) return 0
  return (first.r - second.r) ** 2 + (first.g - second.g) ** 2 + (first.b - second.b) ** 2
}

/**
 * Converts an Omarchy palette into the desktop `pi-theme/v1` format.
 *
 * Surfaces and text are mixes of the theme's background and foreground, the
 * way the engine derives them for any other theme; hues come from the palette.
 * Nothing is copied verbatim except the background, the foreground and the
 * text colour of the code view: everything else is lifted to the floors above,
 * against the lightest surface its text can sit on.
 */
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
  const accent = pick('accent', 'blue', 'color4', 'cyan', 'color6')
  if (!background || !foreground || !accent) return null
  const backgroundRgb = parseHex(background)
  const foregroundRgb = parseHex(foreground)
  if (!backgroundRgb || !foregroundRgb) return null

  const backgroundHex = toHex(backgroundRgb)
  const text = toHex(foregroundRgb)
  // Tern's surface ladder: the page, pane, cards and popover faces are L*
  // steps off the theme background (its --bg-2 … --bg-6), so the shell's
  // surfaces line up with Tern's chrome instead of inventing their own mixes.
  const ladder = SURFACE_LADDER[palette.kind].map((step, index) =>
    index === 2 ? backgroundHex : stepLstar(backgroundHex, step))
  const app = ladder[1]
  const pane = ladder[2]
  const surface = ladder[3]
  const card = ladder[4]
  const elevated = ladder[5]
  // Chrome text reads on the page, the pane, the card and the popover; the
  // surface it reads worst on is the one every floor is measured against.
  const surfaces = [ladder[1], ladder[2], ladder[3], ladder[5]]
  const worstGround = surfaces.reduce((worst, on) =>
    (contrastRatio(on, text) ?? 0) < (contrastRatio(worst, text) ?? 0) ? on : worst)
  const legible = (color: string): string =>
    surfaces.reduce((value, on) => withContrast(value, on, CONTRAST.text), color)
  // A tier strengthened to stay above the one below it on every surface,
  // Tern's `above()`.
  const above = (candidate: string, below: string): string => {
    const stronger = surfaces.reduce((value, on) => {
      const ceiling = Math.max(contrastRatio('#000000', on) ?? 1, contrastRatio('#ffffff', on) ?? 1)
      return withContrast(value, on, Math.min((contrastRatio(below, on) ?? 1) + 0.35, ceiling))
    }, candidate)
    return surfaces.every((on) => (contrastRatio(stronger, on) ?? 0) >= (contrastRatio(below, on) ?? 0))
      ? stronger
      : below
  }
  const readable = (color: string | undefined, floor: number, against: string = worstGround): string | undefined =>
    color === undefined ? undefined : withContrast(color, against, floor)
  // A background that keeps the text colour readable on top of it.
  const under = (color: string): string => withContrast(color, text, CONTRAST.text)
  // The hover shade of a fill: darker when the fill is light, lighter when it is dark.
  const shade = (color: string): string => mix(color, isLight(color) ? '#000000' : '#ffffff', 0.14)
  const distinct = (candidates: (string | undefined)[], taken: string[]): string | undefined =>
    candidates.find((candidate) =>
      candidate !== undefined && taken.every((other) => colorDistanceSq(candidate, other) > SAME_HUE_DISTANCE_SQ))

  const red = pick('red', 'color1', 'brightRed', 'color9')
  const green = pick('green', 'color2', 'brightGreen', 'color10')
  const yellow = pick('yellow', 'color3', 'brightYellow', 'color11')
  const blue = pick('blue', 'color4', 'brightBlue', 'color12')
  const magenta = pick('magenta', 'color5', 'brightMagenta', 'color13')
  const cyan = pick('cyan', 'color6', 'brightCyan', 'color14')
  const selection = pick('selectionBackground', 'cursor', 'accent') ?? accent

  const accentFill = withContrast(accent, app, CONTRAST.control)
  const success = readable(green ?? accent, CONTRAST.text) ?? accentFill
  const error = readable(red ?? accent, CONTRAST.text) ?? accentFill
  // Some themes use their accent as the yellow; a warning the eye cannot tell
  // from the accent is no warning, so the first distinct warm hue is taken.
  const warningColor = distinct([yellow, pick('orange'), pick('brown'), blue], [accentFill, success, error])
  const warning = readable(warningColor ?? yellow ?? accent, CONTRAST.text) ?? accentFill
  const info = readable(cyan ?? blue ?? accent, CONTRAST.text) ?? accentFill
  const special = readable(magenta ?? blue ?? accent, CONTRAST.text) ?? accentFill
  const accentText = readable(accentFill, CONTRAST.text) ?? accentFill
  const border = mix(app, text, 0.18)
  const borderStrong = withContrast(mix(app, text, 0.3), app, CONTRAST.control)
  const borderStrongHover = withContrast(mix(app, text, 0.6), app, CONTRAST.control)
  const comment = readable(mix(text, backgroundHex, 0.5), CONTRAST.secondary, surface) ?? text
  // Tern's text tiers: meta (muted) reads at 4.5 on every surface, secondary
  // stays a step above it, dim is the faint tier and faint is for placeholders.
  const muted = legible(mix(text, backgroundHex, 0.34))
  const secondary = above(legible(mix(text, backgroundHex, 0.25)), muted)
  const dim = readable(mix(text, backgroundHex, 0.52), CONTRAST.secondary) ?? text
  const faint = readable(mix(text, backgroundHex, 0.65), CONTRAST.faint) ?? text

  const seeds = { app, surface, text, accent: accentFill, success, warning, error }

  const overrides: Partial<Record<TokenName, string>> = {
    card,
    elevated,
    secondary,
    muted,
    dim,
    faint,
    border,
    'border-strong': borderStrong,
    'border-strong-hover': borderStrongHover,
    focus: accentFill,
    'accent-hover': shade(accentFill),
    'accent-fg': accentText,
    'error-hover': shade(error),
    info,
    special,
    'chat-column': pane,
    'chat-column-border': border,
    scrollbar: border,
    'scrollbar-hover': borderStrong,
    'md-code': info,
    'md-pre-bg': surface,
  }

  const syntax: Partial<Record<SyntaxKey, string>> = {
    keyword: readable(magenta, CONTRAST.text, surface) ?? special,
    string: readable(green, CONTRAST.text, surface) ?? success,
    comment,
    function: readable(blue, CONTRAST.text, surface) ?? info,
    type: readable(cyan, CONTRAST.text, surface) ?? info,
    number: readable(yellow, CONTRAST.text, surface) ?? warning,
    operator: readable(magenta, CONTRAST.text, surface) ?? special,
    property: readable(cyan, CONTRAST.text, surface) ?? info,
    tag: readable(red, CONTRAST.text, surface) ?? error,
    variable: text,
    constant: readable(yellow, CONTRAST.text, surface) ?? warning,
    heading: readable(magenta, CONTRAST.text, surface) ?? special,
    link: accentText,
    list: readable(magenta, CONTRAST.text, surface) ?? special,
    quote: muted,
    meta: comment,
    mark: warning,
    invalid: error,
    // The editor keeps the text colour over these, so the fill gives way.
    'active-line-bg': under(mix(app, selection, 0.16)),
    'selection-bg': under(selection),
    'selection-match-bg': under(mix(app, selection, 0.35)),
  }

  // The builder must never emit a value the engine would reject; a palette
  // that yields one is not usable as a theme.
  if (Object.values(overrides).some((value) => !isThemeColor(value))) return null
  if (Object.values(syntax).some((value) => !isThemeColor(value))) return null
  if (Object.values(seeds).some((value) => !isThemeColor(value))) return null
  try {
    return validateThemeFile({
      $schema: THEME_SCHEMA_V1,
      name: OMARCHY_THEME_NAME,
      kind: palette.kind,
      description: 'Follows the active Omarchy theme',
      seeds,
      overrides,
      syntax,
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
