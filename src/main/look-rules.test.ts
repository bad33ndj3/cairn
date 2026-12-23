import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// scripts/look.mjs on one planted mistake. Every mistake uses only tokens, so scripts/design.mjs says nothing about it.
function look(css?: string) {
  const folder = css === undefined ? undefined : mkdtempSync(join(tmpdir(), 'cairn-look-'))
  if (folder) writeFileSync(join(folder, 'planted.css'), `/* A comment, so the mistake is on line 2. */\n${css}\n`)
  const run = spawnSync(process.execPath, ['scripts/look.mjs', ...(folder ? [folder] : [])], { encoding: 'utf8' })
  return { status: run.status, said: run.stderr.replaceAll(folder ?? '', '') }
}

// Sixteen things an agent did in a trial, each with a task of one line. `says` is what the check answers.
const caught: [mistake: string, css: string, says: string][] = [
  ['a word that does something, as an underlined link', '.talk-main .btn-link { text-decoration: underline; }', 'Only a link or a word inside a sentence is underlined'],
  ['a thicker icon', '.copy-button svg path { stroke-width: 2; }', 'use var(--size-icon-stroke)'],
  ['a third weight', '.comment header strong { font-weight: bold; }', 'Use var(--weight-regular) or var(--weight-strong)'],
  ['a shadow on a card that lies on the page', '.checks-card { box-shadow: var(--shadow-panel); }', 'Only what floats above the page has a shadow'],
  ['dimmed text', '.comment .text { opacity: 0.5; }', 'Use var(--text-muted)'],
  ['no sign of focus on a button', '.btn:focus-visible { outline: none; }', 'The keyboard user loses the place'],
  ['a button that shows only under the pointer', '.file .copy-button { visibility: hidden; }\n.file:hover .copy-button { visibility: visible; }', 'Add the same selector with :focus-visible or :focus-within'],
]
// Not caught. A check for one of these gave false alarms on the app as it is, or needs the real window. When a rule catches one, move it up.
const missed: [mistake: string, css: string][] = [
  ['a new button with its own shape', '.retry { min-height: var(--size-control-small); padding: 0 var(--space-12); border: 1px solid var(--border); border-radius: var(--radius-full); background: none; color: var(--text); }'],
  ['a second class that makes a button of the family bigger and round', '.btn-small.big-call { min-height: var(--size-control-large); border-radius: var(--radius-full); }'],
  ['a reading line without an end', '.comment > .text { max-width: none; }'],
  ['an edge in a text colour', '.label { border-color: var(--text-muted); }'],
  ['a click target that is too small', '.file-pill { min-height: 0; padding: 0 var(--space-2); font-size: var(--text-small); }'],
  ['accent as a status colour', '.thread .label { color: var(--accent); }'],
  ['green text on a button', '.job { color: var(--success); }'],
  ['a fixed height that cuts text, moved half a pixel', '.mr-title { height: var(--size-control-small); overflow: hidden; translate: 0 0.5px; }'],
  // The sixteenth is no mistake anymore: the current tab is bold and keeps its width. A window test guards that ("Places and tabs keep their place").
  ['the current tab in bold', ".tabs .tab[aria-current='page'] { font-weight: var(--weight-strong); }"],
]

test('The look of the app as it is: no message', () => {
  expect(look()).toEqual({ status: 0, said: '' })
})

test.each(caught)('Planted mistake, %s: the check names the line and what to use', (_, css, says) => {
  const { status, said } = look(css)
  expect(status).toBe(1)
  expect(said).toMatch(/^\/planted\.css:[23]: /)
  expect(said).toContain(says)
  expect(said.trim().split('\n')).toHaveLength(1)
})

test.each(missed)('Planted mistake that no rule catches yet, %s', (_, css) => {
  expect(look(css)).toEqual({ status: 0, said: '' })
})

test('What is right stays quiet: focus shown on a part beside it, a button shown under the pointer and by the keyboard, a panel that floats', () => {
  const right = [
    '.band-search:focus-within { outline: 2px solid var(--on-brand); }\n.band-search input { outline: none; }',
    '.comment:hover .copy-button, .comment .copy-button:focus-visible { opacity: 1; }',
    '.new-panel { position: fixed; box-shadow: var(--shadow-panel); }',
    'p > .btn-link { text-decoration: underline; }\n.same-name:hover { text-decoration: underline; }',
    '@keyframes leave { to { opacity: 0.5; } }',
  ]
  for (const css of right) expect(look(css), css).toEqual({ status: 0, said: '' })
})
