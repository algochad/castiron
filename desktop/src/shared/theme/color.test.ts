import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contrastRatio, isLight, mix, onFill, parseHex, relativeLuminance, toHex, withContrast } from './color'

const close = (a: string, b: string, tolerance = 1): boolean => {
  const first = parseHex(a)
  const second = parseHex(b)
  return !!first && !!second &&
    Math.abs(first.r - second.r) <= tolerance &&
    Math.abs(first.g - second.g) <= tolerance &&
    Math.abs(first.b - second.b) <= tolerance
}

test('hex colours parse in every notation and round-trip through toHex', () => {
  assert.deepEqual(parseHex('#abc'), { r: 170, g: 187, b: 204 })
  assert.deepEqual(parseHex('#AABBCCDD'), { r: 170, g: 187, b: 204 })
  assert.equal(toHex({ r: 170, g: 187, b: 204 }), '#aabbcc')
  assert.equal(toHex({ r: -5, g: 300, b: 12.4 }), '#00ff0c')
  for (const bad of ['', '#', '#12', '#12345', '#1234567', '#gggggg', 'rgb(1, 2, 3)', 'transparent']) {
    assert.equal(parseHex(bad), null, bad)
  }
})

test('contrast follows WCAG: 21 for black on white, 1 for a colour on itself', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21)
  assert.equal(contrastRatio('#ffffff', '#000000'), 21)
  assert.equal(contrastRatio('#3b82f6', '#3B82F6'), 1)
  assert.equal(contrastRatio('#3b82f6', 'rgb(1,2,3)'), null)
  assert.ok(relativeLuminance({ r: 255, g: 255, b: 255 }) > 0.999)
  assert.ok(relativeLuminance({ r: 0, g: 0, b: 0 }) < 0.001)
})

test('isLight splits at the WCAG mid-grey', () => {
  assert.equal(isLight('#ffffff'), true)
  assert.equal(isLight('#000000'), false)
  // The split is where black and white read equally well: L = sqrt(21)/21 - 1/21 ≈ 0.18.
  assert.equal(isLight('#757575'), false)
  assert.equal(isLight('#767676'), true)
})

test('mix keeps both ends and moves between them in OKLab', () => {
  assert.equal(mix('#ff0000', '#0000ff', 0), '#ff0000')
  assert.equal(mix('#ff0000', '#0000ff', 1), '#0000ff')
  // OKLab L of #808080 is 0.5999 (oklch.com), so that weight reproduces it.
  assert.ok(close(mix('#000000', '#ffffff', 0.5999), '#808080', 2), mix('#000000', '#ffffff', 0.5999))
  // An even mix in OKLab is darker than the sRGB midpoint (119).
  const middle = parseHex(mix('#000000', '#ffffff', 0.5))
  assert.ok(middle && middle.r > 90 && middle.r < 105, `mid-grey channel ${middle?.r}`)
  // Out-of-range weights clamp instead of overshooting.
  assert.equal(mix('#ff0000', '#0000ff', -1), '#ff0000')
  assert.equal(mix('#ff0000', '#0000ff', 2), '#0000ff')
  // An unparsable input is returned unchanged.
  assert.equal(mix('rgb(1,2,3)', '#000000', 0.5), 'rgb(1,2,3)')
})

test('withContrast leaves a passing colour alone and lifts a failing one just enough', () => {
  assert.equal(withContrast('#ffffff', '#000000', 4.5), '#ffffff')
  assert.equal(withContrast('#D1FFb0', '#00110b', 4.5), '#d1ffb0')
  for (const [color, against] of [['#3E6650', '#00110b'], ['#e6f6f0', '#eff1f5'], ['#808080', '#ffffff'], ['#123456', '#000000']]) {
    const lifted = withContrast(color, against, 4.5)
    const ratio = contrastRatio(lifted, against)
    assert.ok(ratio !== null && ratio >= 4.5, `${color} on ${against} reached ${ratio}`)
    assert.ok(ratio !== null && ratio < 4.8, `${color} on ${against} overshot to ${ratio}`)
    // The lift moves away from the background: darker on light, lighter on dark.
    assert.equal(relativeLuminance(parseHex(lifted)!) < relativeLuminance(parseHex(color)!), isLight(against))
  }
  // A floor no pole can reach (7:1 against mid-grey) returns the pole.
  assert.equal(withContrast('#808080', '#767676', 7), '#000000')
  assert.equal(withContrast('transparent', '#000000', 4.5), 'transparent')
})

test('onFill prefers the theme ink when it reads on the fill, else the better of black and white', () => {
  assert.equal(onFill('#d1ffb0', '#00110b'), '#00110b')
  assert.equal(onFill('#2563eb', '#0a0a0a'), '#ffffff')
  // A light theme's own ink is near-white: it reads on a mid blue, so it is kept.
  assert.equal(onFill('#2563eb', '#eff1f5'), '#eff1f5')
  assert.equal(onFill('#facc15', '#eff1f5'), '#000000')
  for (const fill of ['#d1ffb0', '#2563eb', '#facc15', '#ff3370', '#00a86b', '#808080']) {
    const ink = onFill(fill, '#00110b')
    assert.ok((contrastRatio(fill, ink) ?? 0) >= 4.5, `${fill} with ${ink}`)
  }
  assert.equal(onFill('rgb(1,2,3)', '#000000'), '#ffffff')
  assert.ok(close(onFill('#000000', '#ffffff'), '#ffffff'))
})
