// Rules of the look that tokens alone cannot guard. Each message names the line and what to use instead. See DESIGN.md.
// Usage: node scripts/look.mjs [folder with CSS]
import { globSync, readFileSync } from 'node:fs'

const root = process.argv[2] ?? 'src/renderer'
const fail = (path, line, message) => { console.error(`${path}:${line}: ${message}`); process.exitCode = 1 }
const lineOf = (text, index) => text.slice(0, index).split('\n').length

// A selector that ends in something a user can click or type in.
const control = /(?:^|[\s>+~])(?:button|a|input|select|textarea|summary)(?![\w-])[^\s>+~]*$|\.(?:btn[\w-]*|icon-button|link-button|copy-button|tab|seg|choice|gone|close)(?![\w-])[^\s>+~]*$|\[role=.?button.?\][^\s>+~]*$/
const drawing = /\.map(?![\w])|\.map-|\.connectors/ // the hiking map and the lines between comments are drawings, not icons
const floats = /dialog|\[popover\]|\.search-anything/ // the browser places these above the page
const sentence = /(?:^|[\s>])(?:a|p > [.\w-]+)(?::[\w-]+)*$/ // a link, or a word inside a sentence
// Text on the band at 80 %. It was there before this rule. Do not add to this list: use var(--text-muted).
const dimmedBefore = /^\.band-path$/
const shows = (block) => /(?:^|;)\s*(?:outline:(?!\s*(?:none|0)\b)|box-shadow:(?!\s*none\b))/.test(block)
const first = (part) => part.match(/^[^\s>+~:]+/)?.[0] ?? part

for (const path of globSync(`${root}/**/*.css`)) {
  if (path.endsWith('/tokens.css')) continue
  // Comments become spaces, so a line number stays right.
  const text = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
  const rules = [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim().replace(/\s+/g, ' '), block: match[2], line: lineOf(text, match.index + match[1].length),
  })).filter((rule) => !rule.selector.startsWith('@') && !/^(?:from|to|\d+%)/.test(rule.selector))
  for (const { selector, block, line } of rules) {
    const bad = (message) => fail(path, line, message)
    const parts = selector.split(/,(?![^(]*\))/).map((part) => part.trim())
    const value = (property) => block.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`))?.[1].trim()

    const weight = value('font-weight')
    if (weight && !/^var\(--weight-[\w-]+\)$|^inherit$/.test(weight)) {
      bad(`font-weight: ${weight}. Use var(--weight-regular) or var(--weight-strong).`)
    }

    const stroke = value('stroke-width')
    if (stroke && !stroke.includes('var(--size-icon-stroke)') && !drawing.test(selector)) {
      bad(`stroke-width: ${stroke}. Every icon gets its line from style.css. Remove this, or use var(--size-icon-stroke).`)
    }

    const line2 = value('text-decoration') ?? value('text-decoration-line')
    if (line2 && /underline/.test(line2) && !parts.every((part) => /:hover/.test(part) || sentence.test(part))) {
      bad(`underline on "${selector}". Only a link or a word inside a sentence is underlined. A word that does something is <button class="btn-link">.`)
    }

    if (/var\(--shadow-panel\)/.test(value('box-shadow') ?? '') && !/(?:^|;)\s*position:\s*(?:fixed|absolute|sticky)/.test(block) && !parts.every((part) => floats.test(part))) {
      bad(`shadow on "${selector}". Only what floats above the page has a shadow. Use border: 1px solid var(--border).`)
    }

    // A control without a sign of focus cannot be used with the keyboard.
    if (/^(?:none|0)$/.test(value('outline') ?? '')) {
      const elsewhere = (part) => rules.some((other) => shows(other.block) && other.selector.split(',').some((o) => /:focus-(?:visible|within)/.test(o) && first(o.trim()) === first(part)))
      const blind = parts.filter((part) => control.test(part.replace(/:focus(?:-visible|-within)?/g, '')) && !elsewhere(part))
      if (blind.length && !shows(block.replace(/outline:[^;]+/, ''))) {
        bad(`outline: none on "${blind[0]}". The keyboard user loses the place. Remove it, or show the focus on a part beside it with :focus-visible or :focus-within.`)
      }
    }

    const opacity = value('opacity')
    if (opacity && Number(opacity) > 0 && Number(opacity) < 1 && !drawing.test(selector) && !parts.every((part) => dimmedBefore.test(part))) {
      bad(`opacity: ${opacity} on "${selector}". Dimmed text loses contrast, and no check measures it. Use var(--text-muted).`)
    }

    // Shown under the pointer only: the keyboard never gets there.
    if (parts.some((part) => /:hover/.test(part)) && (opacity === '1' || value('visibility') === 'visible') && !parts.some((part) => /:focus-(?:visible|within)/.test(part))) {
      bad(`"${selector}" shows something only under the pointer. Add the same selector with :focus-visible or :focus-within.`)
    }
  }
}
