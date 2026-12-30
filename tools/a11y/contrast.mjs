import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = join(root, 'docs/accessibility/reports')

function lin(channel) {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(hex) {
  const raw = hex.replace('#', '')
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrast(a, b) {
  const first = luminance(a)
  const second = luminance(b)
  const lighter = Math.max(first, second)
  const darker = Math.min(first, second)
  return (lighter + 0.05) / (darker + 0.05)
}

function parseCssTokens(source, theme) {
  const block = theme === 'dark'
    ? source.match(/\[data-theme='dark'\]\s*\{([\s\S]*?)\}/)?.[1]
    : source.match(/:root\s*\{([\s\S]*?)\}/)?.[1]
  const tokens = {}
  for (const match of block?.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g) ?? []) {
    tokens[match[1]] = match[2]
  }
  return tokens
}

function parseComposeTokens(source, theme) {
  const name = theme === 'dark' ? 'DarkAppColors' : 'LightAppColors'
  const block = source.match(new RegExp(`private val ${name} = AppColors\\(([\\s\\S]*?)\\n\\)`))?.[1] ?? ''
  const tokens = {}
  for (const match of block.matchAll(/(\w+)\s*=\s*Color\(0xFF([0-9A-Fa-f]{6})\)/g)) {
    tokens[match[1]] = `#${match[2]}`
  }
  return tokens
}

function pairs(tokens) {
  return [
    ['faint-on-win', tokens.faint, tokens.win],
    ['faint-on-card', tokens.faint, tokens.card],
    ['faint-on-side', tokens.faint, tokens.side],
    ['mute-on-win', tokens.mute, tokens.win],
    ['mute-on-card', tokens.mute, tokens.card],
    ['accent-on-card', tokens.accent, tokens.card],
    ['accent-on-win', tokens.accent, tokens.win],
    ['ink-on-card', tokens.ink, tokens.card],
    ['ok-on-card', tokens.ok, tokens.card],
    ['bad-on-card', tokens.bad, tokens.card],
    ['warn-on-card', tokens.warn, tokens.card],
    ['on-accent-on-accent', tokens['on-accent'] ?? tokens.onAccent, tokens.accent],
  ].filter((entry) => entry[1] && entry[2])
}

function evaluate(label, tokens) {
  return pairs(tokens).map(([name, fg, bg]) => {
    const ratio = Number(contrast(fg, bg).toFixed(2))
    return {
      client: label,
      pair: name,
      foreground: fg,
      background: bg,
      ratio,
      aaNormal: ratio >= 4.5,
      aaLarge: ratio >= 3,
    }
  })
}

const css = readFileSync(join(root, 'packages/web/src/styles/tokens.css'), 'utf8')
const theme = readFileSync(join(root, 'packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/Theme.kt'), 'utf8')

const results = [
  ...evaluate('web-light', parseCssTokens(css, 'light')),
  ...evaluate('web-dark', parseCssTokens(css, 'dark')),
  ...evaluate('android-light', parseComposeTokens(theme, 'light')),
  ...evaluate('android-dark', parseComposeTokens(theme, 'dark')),
]

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'contrast.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)}\n`)

const failed = results.filter((row) => !row.aaNormal)
console.log(`contrast pairs: ${results.length}, AA normal failures: ${failed.length}`)
for (const row of failed) {
  console.log(`${row.client} ${row.pair} ${row.ratio}:1`)
}
