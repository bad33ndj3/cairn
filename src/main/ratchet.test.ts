import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// scripts/ratchet.mjs on an invented repository: `known` is what scripts/ratchet.json allows.
function ratchet(files: Record<string, string>, known: object, ...args: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'cairn-ratchet-'))
  for (const [path, text] of Object.entries({ ...files, 'scripts/ratchet.json': JSON.stringify(known) })) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const run = spawnSync(process.execPath, ['scripts/ratchet.mjs', root, ...args], { encoding: 'utf8' })
  return { status: run.status, said: run.stderr, known: JSON.parse(readFileSync(join(root, 'scripts/ratchet.json'), 'utf8')) }
}
const effect = 'useEffect(() => load(), [])\n'

test('cairn as it is: no message', () => {
  const run = spawnSync(process.execPath, ['scripts/ratchet.mjs'], { encoding: 'utf8' })
  expect({ status: run.status, said: run.stderr }).toEqual({ status: 0, said: '' })
})

test.each([
  ['an effect', 'src/renderer/New.tsx', `\n${effect}`, 'work it out while drawing'],
  ['a layout effect', 'src/renderer/New.tsx', '\nuseLayoutEffect(() => {})\n', 'work it out while drawing'],
  ['an any', 'src/main/new.ts', '\nconst a = answer as any\n', 'take unknown'],
  ['a list of any', 'src/shared/new.ts', '\nconst read = (rows: any[]) => rows\n', 'take unknown'],
  ['a fixed wait', 'tests/new.spec.ts', '\nawait page.waitForTimeout(400)\n', 'expect.poll'],
  ['a fixed wait in other words', 'tests/new.spec.ts', '\nawait new Promise((done) => setTimeout(done, 400))\n', 'expect.poll'],
])('One more, %s: the check names the file, the line and what to use', (_, path, text, says) => {
  const { status, said } = ratchet({ [path]: text }, {})
  expect(status).toBe(1)
  expect(said).toContain(`${path}: 1 times`)
  expect(said).toContain('(lines 2)')
  expect(said).toContain(says)
})

test.each([
  ['with the head of another version', '\nif (now.refs.head !== at.head) reload()\n'],
  ['with a head in a name of its own', '\nconst same = d.head! === head\n'],
  ['turned around', '\nconst same = commit === rows[0].refs.head\n'],
  ['in the words of GitLab', '\nconst same = sha === answer.diff_refs?.head_sha\n'],
])('One more comparison of a head, %s: the check names sameRefs', (_, text) => {
  const { status, said } = ratchet({ 'src/shared/new.ts': text }, {})
  expect(status).toBe(1)
  expect(said).toContain('src/shared/new.ts: 1 times head, and 0 is the most (lines 2)')
  expect(said).toContain('sameRefs(a, b) from src/shared/refs.ts')
})

test('The owner of the comparison, and a name that only holds the word, do not count', () => {
  expect(ratchet({
    'src/shared/refs.ts': 'export const sameRefs = (a: Refs, b: Refs) => a.head === b.head && a.base === b.base\n',
    'src/renderer/New.tsx': "const a = reviewedHead === undefined\nconst b = heading === wanted\nconst c = document.head.append(node)\nconst d = response.headers === undefined\n",
  }, {})).toMatchObject({ status: 0, said: '' })
})

test('What was there may stay, and one more in the same file fails', () => {
  const known = { useEffect: { 'src/renderer/Old.tsx': 1 } }
  expect(ratchet({ 'src/renderer/Old.tsx': effect }, known).status).toBe(0)
  expect(ratchet({ 'src/renderer/Old.tsx': effect + effect }, known).said).toContain('2 times useEffect, and 1 is the most (lines 1, 2)')
})

test('One fewer, or a file that is gone: the number goes down, and --lower never raises one', () => {
  const known = { useEffect: { 'src/renderer/Old.tsx': 2, 'src/renderer/Gone.tsx': 1 } }
  const files = { 'src/renderer/Old.tsx': effect, 'src/renderer/New.tsx': effect }
  expect(ratchet(files, known).said).toContain('1 times useEffect, down from 2')
  const after = ratchet(files, known, '--lower')
  expect(after.status).toBe(1)
  expect(after.said).toContain('src/renderer/New.tsx: 1 times useEffect, and 0 is the most')
  expect(after.known.useEffect).toEqual({ 'src/renderer/Old.tsx': 1 })
})

test('A comment, a test and the speed tests do not count', () => {
  expect(ratchet({
    'src/renderer/New.tsx': '// useEffect(() => {})\n/* a: any */\nimport { useEffect } from "react"\n',
    'src/main/new.test.ts': 'const a: any = 1\n',
    'tests/speed.spec.ts': 'await page.waitForTimeout(400)\n',
  }, {})).toMatchObject({ status: 0, said: '' })
})

test.each([
  ['a name in a message', 'src/main/new.ts', "\nfail('other', 'GitLab did not answer.')\n"],
  ['a name in a screen', 'src/renderer/New.tsx', '\n<button>Open in GitLab</button>\n'],
  ['the name of the other service', 'src/renderer/New.tsx', '\n<p>GitHub keeps an approval.</p>\n'],
  ['a name after a colon', 'src/shared/new.ts', "\nconst a = 'Not sent: GitLab did not answer.'\n"],
  ['the thing in a tooltip', 'src/renderer/New.tsx', '\n<b title="Merge requests that need you" />\n'],
  ['the thing over two lines', 'src/renderer/New.tsx', '\n<p>Open this pull\n  request again.</p>\n'],
  ['the sign in a screen', 'src/renderer/New.tsx', '\n<span>!{ref.iid}</span>\n'],
  ['the sign in a text', 'src/shared/new.ts', '\nconst a = `Merge #${mr.ref.iid} now`\n'],
  ['a name in other capitals', 'src/renderer/New.tsx', '\n<p>Open it in Gitlab.</p>\n'],
  ['the thing in capitals', 'src/renderer/New.tsx', '\n<h2>Merge Request</h2>\n'],
  ['a name in a style', 'src/renderer/new.css', "\n.a::before { content: 'Hidden in GitLab'; }\n"],
])('One word of a service outside the table, %s: the check says where the words are', (_, path, text) => {
  const { status, said } = ratchet({ [path]: text }, {})
  expect(status).toBe(1)
  expect(said).toContain(`${path}: 1 times words, and 0 is the most (lines 2)`)
  expect(said).toContain('The words are in src/shared/words.ts')
})

test('The table, the files of one service, a type, a key and an address do not count as words', () => {
  expect(ratchet({
    'src/shared/words.ts': "export const wordsOf = { gitlab: { name: 'GitLab', thing: 'merge request' } }\n",
    'src/main/gitlab.ts': "fail('other', 'GitLab refused this merge request.')\n",
    'src/main/github-login.ts': "fail('other', 'GitHub did not answer.')\n",
    'src/main/new.ts': "import { read, type GitLab } from './gitlab'\nimport type { GitLab } from './gitlab'\nconst make = (gitlab: GitLab, own: Pick<GitLab, 'trace'>, all: GitLab['read']) => 'only-in-gitlab'\n",
    'src/shared/link.ts': '// A merge request of GitLab.\nconst key = `${ref.project}!${ref.iid}`\nconst at = `https://gitlab.com/${ref.project}/-/merge_requests/${ref.iid}`\n',
  }, {})).toMatchObject({ status: 0, said: '' })
})

test.each([
  ['in a screen', 'src/renderer/New.tsx', '\n<b>{project}!{iid}</b>\n'],
  ['in a text', 'src/renderer/new.ts', '\nconst name = `${ref.project}!${ref.iid}`\n'],
  ['of the other service', 'src/shared/new.ts', '\nconst name = `${ref.project}#${ref.iid}`\n'],
])('The sign between a project and a number, %s: the check says where it is', (_, path, text) => {
  const { status, said } = ratchet({ [path]: text }, {})
  expect(status).toBe(1)
  expect(said).toContain(`${path}: 1 times sign, and 0 is the most (lines 2)`)
  expect(said).toContain('service.sign')
})
