import { globSync, readFileSync } from 'node:fs'

const file = 'design/tokens.json'
const tokens = JSON.parse(readFileSync(file, 'utf8'))
const names = new Set([...Object.values(tokens).flatMap((group) => group.tokens?.map((t) => t.name) ?? []),
  ...Object.keys(tokens.type.families).map((name) => 'font-' + name), 'indent', 'digits', // measured per line and per file
  'hidden-text']) // words, from MarkdownFile.tsx
const fail = (message) => { console.error(message); process.exitCode = 1 }

// Inspect CSS, the styles inside the diff's shadow root and React style properties.
for (const path of globSync('src/renderer/**/*.{css,tsx,ts,html}')) {
  if (path.endsWith('/tokens.css')) continue
  for (const [i, line] of readFileSync(path, 'utf8').split('\n').entries()) {
    const bad = (value) => fail(`${path}:${i + 1}: use a design token for ${value}`)
    for (const [use, name, argument] of line.matchAll(/var\(--([\w-]+)(?=[,)])|\b(?:token|color)\('([\w-]+)'/g)) {
      if (!names.has(name ?? argument)) bad(use)
    }
    for (const [raw] of line.matchAll(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi)) bad(raw)
    // Check declarations, including sizes inside min() and calc(), without matching media queries.
    for (const [, property, value] of line.matchAll(/(?:^|[;{,])\s*(height|width|min-height|min-width|minHeight|minWidth|top|inset)\s*:\s*([^;}\n]+)/g)) {
      if (/\b[1-9]\d*(?:\.\d+)?px\b/.test(value)) bad(property + ': ' + value)
    }
    for (const [, property, value] of line.matchAll(/(?<![\w-])(padding\w*|margin\w*|gap|rowGap|columnGap|font(?:Size|Weight)?|lineHeight|borderRadius|boxShadow|line-height|border-radius|box-shadow)(?:-[\w-]+)?\s*:\s*([^;}\n]+)/g)) {
      const plain = value.replace(/var\([^)]+\)/g, '').replace(/['"]/g, '').trim()
      if (/(?:^|[^\w])\d+(?:\.\d+)?(?:px|rem|em|pt)\b/.test(plain) || /^\d/.test(plain) && Number.parseFloat(plain) !== 0) bad(property + ': ' + value)
    }
  }
}

function brightness(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((part) => {
    const x = parseInt(part, 16) / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
}

// Every theme in tokens.json needs every colour, and these pairs in each of them.
const themes = tokens.color.themes.map((theme) => theme.id)
if (themes.length === 0) fail(`${file}: no themes`)
for (const { name, value } of tokens.color.tokens) {
  for (const other of typeof value === 'object' ? Object.keys(value) : []) {
    if (!themes.includes(other)) fail(`${file}: ${name} has a value for ${other}, which is not a theme`)
  }
}
for (const theme of themes) {
  const colors = new Map()
  for (const { name, value } of tokens.color.tokens) {
    const hex = typeof value === 'string' ? value : value?.[theme]
    if (!/^#[a-f\d]{6}$/i.test(hex)) fail(`${file}: ${theme} needs a color for ${name}`)
    else colors.set(name, brightness(hex))
  }
  function check(foregrounds, backgrounds, minimum = 4.5) {
    for (const fg of foregrounds) for (const bg of backgrounds) {
      const a = colors.get(fg)
      const b = colors.get(bg)
      if (a === undefined || b === undefined) continue // named above as missing
      const ratio = Math.max(a, b) / Math.min(a, b)
      if (!(ratio >= minimum)) fail(`${file}: ${theme} ${fg} on ${bg}: ${ratio.toFixed(2)} < ${minimum}`)
    }
  }
  const matching = (pattern) => [...colors.keys()].filter((name) => pattern.test(name))
  const grounds = ['bg', 'bg-bar', 'bg-hover']
  check(['text', 'text-muted', 'accent', 'success', 'danger', 'attention', 'file-test'], grounds)
  check(['on-action'], ['action'])
  check(['on-fill'], matching(/^(avatar-|status-|risk-)/))
  check(['on-brand'], ['bg-brand'])
  check(['text'], ['bg-comment', 'diff-added-word', 'diff-removed-word'])
  check(['text', 'text-muted', ...matching(/^code-/)], ['bg', 'bg-bar', 'diff-added-bg', 'diff-removed-bg'])
  check(['diff-added', 'diff-changed', 'diff-removed'], ['bg'], 3)
  // Outlines of secondary controls and the focus ring. The ring is accent off the band; on the band it is on-brand, which the 4.5:1 above covers.
  check(['outline', 'accent'], grounds, 3)
}
