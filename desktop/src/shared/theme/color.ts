/**
 * Pure sRGB colour maths for theme derivation: parsing, WCAG contrast, and
 * OKLab mixing. Shared by main (building the Omarchy theme) and the renderer
 * (text colour on a filled surface), so it touches no DOM and no Node API.
 *
 * Only hex colours are understood. A caller that holds `rgb()`/`transparent`
 * gets `null` from the parsers and keeps its own fallback.
 */

export interface Rgb {
  /** 0–255, sRGB encoded. */
  r: number
  g: number
  b: number
}

const HEX = /^#(?:([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])?|([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?)$/i

export function parseHex(color: string): Rgb | null {
  const match = HEX.exec(color.trim())
  if (!match) return null
  const channel = (short: string | undefined, long: string | undefined): number =>
    parseInt(long ?? short!.repeat(2), 16)
  return {
    r: channel(match[1], match[5]),
    g: channel(match[2], match[6]),
    b: channel(match[3], match[7]),
  }
}

export function toHex(rgb: Rgb): string {
  const channel = (value: number): string =>
    Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0')
  return `#${channel(rgb.r)}${channel(rgb.g)}${channel(rgb.b)}`
}

const srgbToLinear = (value: number): number => {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const linearToSrgb = (value: number): number => {
  const c = Math.min(1, Math.max(0, value))
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
}

/** WCAG 2.x relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b)
}

/** WCAG 2.x contrast ratio, 1 to 21. `null` when either colour is not hex. */
export function contrastRatio(a: string, b: string): number | null {
  const first = parseHex(a)
  const second = parseHex(b)
  if (!first || !second) return null
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second))
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second))
  return (lighter + 0.05) / (darker + 0.05)
}

/** Luminance above which a colour counts as light (WCAG mid-grey is about 0.18). */
export const LIGHT_LUMINANCE = 0.18

export function isLight(color: string): boolean {
  const rgb = parseHex(color)
  return rgb !== null && relativeLuminance(rgb) > LIGHT_LUMINANCE
}

// ─── OKLab ──────────────────────────────────────────────────────────────────
// The same space the CSS engine mixes derived tokens in (`color-mix(in oklab)`),
// so a value computed here sits where the engine would have put it.

interface Oklab { l: number; a: number; b: number }

function toOklab(rgb: Rgb): Oklab {
  const r = srgbToLinear(rgb.r)
  const g = srgbToLinear(rgb.g)
  const b = srgbToLinear(rgb.b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

function fromOklab(lab: Oklab): Rgb {
  const l = (lab.l + 0.3963377774 * lab.a + 0.2158037573 * lab.b) ** 3
  const m = (lab.l - 0.1055613458 * lab.a - 0.0638541728 * lab.b) ** 3
  const s = (lab.l - 0.0894841775 * lab.a - 1.291485548 * lab.b) ** 3
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

/** CIE L* (0 black – 100 white) of a colour. */
function lstar(rgb: Rgb): number {
  const y = 0.2126729 * srgbToLinear(rgb.r) + 0.7151522 * srgbToLinear(rgb.g) + 0.072175 * srgbToLinear(rgb.b)
  const f = y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116
  return 116 * f - 16
}

function toOklch(rgb: Rgb): { l: number; c: number; h: number } {
  const lab = toOklab(rgb)
  return { l: lab.l, c: Math.hypot(lab.a, lab.b), h: Math.atan2(lab.b, lab.a) }
}

function fromOklch(l: number, c: number, h: number): Rgb {
  return fromOklab({ l, a: c * Math.cos(h), b: c * Math.sin(h) })
}

/**
 * `color` relit in its own OKLCH hue and chroma until its CIE L* moves by
 * `delta` (clamped to black/white). Tern's surface ladder steps a theme's
 * background this way (`stepped_lstar` in its themes.rs), so the shell's
 * surfaces land exactly where Tern's chrome puts its own.
 */
export function stepLstar(color: string, delta: number): string {
  const rgb = parseHex(color)
  if (!rgb) return color
  const { l, c, h } = toOklch(rgb)
  const target = Math.min(100, Math.max(0, lstar(rgb) + delta))
  let lo = delta < 0 ? 0 : l
  let hi = delta < 0 ? l : 1
  for (let step = 0; step < 32; step++) {
    const mid = (lo + hi) / 2
    if (lstar(fromOklch(mid, c, h)) < target) lo = mid
    else hi = mid
  }
  const below = fromOklch(lo, c, h)
  const above = fromOklch(hi, c, h)
  return toHex(Math.abs(target - lstar(below)) <= Math.abs(lstar(above) - target) ? below : above)
}

/**
 * `a` moved `weight` of the way toward `b` in OKLab (`weight` 0 keeps `a`, 1
 * gives `b`). Returns lowercase `#rrggbb`; an unparsable colour is returned as
 * given, so a caller never loses a value it could not compute with.
 */
export function mix(a: string, b: string, weight: number): string {
  const from = parseHex(a)
  const to = parseHex(b)
  if (!from || !to) return a
  const t = Math.min(1, Math.max(0, weight))
  const x = toOklab(from)
  const y = toOklab(to)
  return toHex(fromOklab({
    l: x.l + (y.l - x.l) * t,
    a: x.a + (y.a - x.a) * t,
    b: x.b + (y.b - x.b) * t,
  }))
}

/**
 * The smallest change to `color` that makes it reach `min` contrast against
 * `against`: it is moved toward black on a light background, toward white on a
 * dark one, until the ratio is met. A colour that already passes is returned
 * normalised to hex; one that cannot reach `min` even at the pole returns the
 * pole.
 */
export function withContrast(color: string, against: string, min: number): string {
  const start = parseHex(color)
  if (!start || parseHex(against) === null) return color
  const normalized = toHex(start)
  if ((contrastRatio(normalized, against) ?? 0) >= min) return normalized
  const pole = isLight(against) ? '#000000' : '#ffffff'
  let low = 0
  let high = 1
  for (let step = 0; step < 20; step++) {
    const middle = (low + high) / 2
    if ((contrastRatio(mix(normalized, pole, middle), against) ?? 0) >= min) high = middle
    else low = middle
  }
  return mix(normalized, pole, high)
}

/**
 * The colour to draw text in on top of `fill`. `preferred` (normally the theme's
 * own background) is used when it is legible on the fill, so a button keeps the
 * theme's dark or light ink; otherwise black or white, whichever reads better.
 */
export function onFill(fill: string, preferred: string): string {
  const onPreferred = contrastRatio(fill, preferred)
  if (onPreferred !== null && onPreferred >= 4.5) return preferred
  const onBlack = contrastRatio(fill, '#000000') ?? 0
  const onWhite = contrastRatio(fill, '#ffffff') ?? 0
  if (onBlack === 0 && onWhite === 0) return '#ffffff'
  return onBlack >= onWhite ? '#000000' : '#ffffff'
}
