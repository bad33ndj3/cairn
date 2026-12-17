import { readFileSync } from 'node:fs'
import { build, type InlineConfig } from 'vite'
import { describe, expect, test } from 'vitest'
// @ts-expect-error A build script, without types.
import { skill } from '../../scripts/skill.mjs'
import { parseTree } from '../shared/blocks'
import { toFile } from '../shared/files'
import { readingOrder, startLine } from '../shared/reading-order'
import { newLines, problemsOf, putBlock } from './check'

const head = 'a'.repeat(40)
const file = (path: string, more: object = {}) => toFile({ old_path: path, new_path: path, diff: '@@ -1 +1 @@\n-a\n+b\n', ...more })
const nine = ['openspec/changes/a/proposal.md', 'openspec/changes/a/specs/x/spec.md', 'openspec/changes/a/design.md', 'openspec/changes/a/tasks.md', 'src/a.ts', 'src/b.ts', 'src/c.ts', 'test/a.ts', 'go.sum'].map((p) => file(p))
const step = (path: string, level = 'medium', reason = 'Is this right?') => `1. **${level}** \`${path}\`: ${reason}`
const order = (steps: string[], commit = head) => `${startLine(commit)}\n## Reading order\n\n${steps.join('\n')}\n\n<!-- /cairn -->\n`
const all = nine.map((f) => step(f.newPath))
const check = (steps: string[], files = nine, commit = head) => problemsOf(order(steps, commit), files, head, () => 40)

describe('Complete and readable block', () => {
  test('Merge request with nine files', () => {
    expect(check(all)).toEqual([])
    expect(readingOrder(order(all), nine).skipped).toEqual([])
    expect(check(all.slice(1))).toEqual(['`openspec/changes/a/proposal.md` has no step.'])
    expect(check([...all, step('go.sum:3')])[0]).toContain('has 2 steps')
  })
  test('Many files of the same kind', () => {
    const many = [...nine, ...Array.from({ length: 60 }, (_, i) => file(`gen/${i}.ts`))]
    expect(check(all, many)).toHaveLength(60)
    expect(check([...all, ...many.slice(9).map((f) => step(f.newPath, 'skip', 'Generated.'))], many)).toEqual([])
  })
  test('steps that cairn would skip', () => {
    const found = check([...all, step('src/gone.ts'), step('src/a.ts', 'urgent'), '- something', '1. **low** `src/b.ts`:']).join('\n')
    for (const words of ['Step 10: `src/gone.ts` is not changed', 'Step 11: "urgent" is not a level', 'Step 12: not in the form', 'Step 13: there is no reason']) expect(found).toContain(words)
    expect(problemsOf('1. **low** `a`: b', nine, head, () => 1)[0]).toContain('must have one block')
  })
  test('lines that do not exist, and lines of a deleted file', () => {
    expect(check(all.map((s) => s.replace('src/a.ts', 'src/a.ts:12,40')))).toEqual([])
    expect(check(all.map((s) => s.replace('src/a.ts', 'src/a.ts:12,41')))[0]).toContain('has 40 lines')
    expect(check([step('old.ts:1')], [file('old.ts', { deleted_file: true })])[0]).toContain('is deleted')
  })
  test('another commit', () => {
    expect(check(all, nine, 'b'.repeat(40))[0]).toContain('for commit bbbbbbbb, but the latest is aaaaaaaa')
  })
})
test('Read in GitLab: a normal numbered list, and the marks are not visible', () => {
  const tree = parseTree(putBlock('Why.', order(all).trim())) as any
  expect(tree.children.map((n: any) => n.type)).toEqual(['paragraph', 'html', 'heading', 'list', 'html'])
  expect(tree.children[3]).toMatchObject({ ordered: true, children: { length: 9 } })
  expect(tree.children.filter((n: any) => n.type === 'html').every((n: any) => /^<!--.*-->$/.test(n.value))).toBe(true)
})
describe('Order that explains', () => {
  test('OpenSpec change', () => {
    expect(check([all[4], ...all.slice(0, 4), ...all.slice(5)])[0]).toContain('Put it before `src/a.ts`')
  })
})
describe('Honest reasons', () => {
  test('Everything is important', () => {
    expect(check(nine.map((f) => step(f.newPath, 'high')))[0]).toContain('9 of 9 files have level high')
    expect(check(nine.map((f, i) => step(f.newPath, i < 4 ? 'high' : 'low')))).toEqual([])
    expect(check([step('a.ts', 'high')], [file('a.ts')])).toEqual([])
  })
  test('too long, and names that get a message', () => {
    expect(check([step('a.ts', 'low', 'x'.repeat(301))], [file('a.ts')])[0]).toContain('301 characters')
    expect(check([step('a.ts', 'low', 'Ask @sam.')], [file('a.ts')])[0]).toContain('after an @')
    expect(check([step('a.ts', 'low', 'Uses `@types/node` and mail a@b.c.')], [file('a.ts')])).toEqual([])
  })
})
describe('Keep the rest of the description', () => {
  const block = order(all).trim()
  test('Existing description', () => {
    for (const text of ['Why.', 'Why.\n', 'Why.\r\n\r\n- a\r\n', '```diff\n+ a\n```'])
      expect([putBlock(text, block).startsWith(text), readingOrder(putBlock(text, block), nine).from]).toEqual([true, 'description'])
    expect(putBlock('', block)).toBe(`${block}\n`)
  })
  test('Update after a new commit', () => {
    const before = `Why.\n\n${order(all, 'b'.repeat(40))}\nText of someone after it.\n`
    expect(putBlock(before, block)).toBe(`Why.\n\n${block}\n\nText of someone after it.\n`)
    expect(putBlock(putBlock('Why.', block), block)).toBe(putBlock('Why.', block))
  })
  test('a description that is not clear is left alone', () => {
    expect(() => putBlock(`${block}\n${block}`, block)).toThrow('more than one')
    expect(() => putBlock(`Why.\n${startLine(head)}\n1. a`, block)).toThrow('no line')
  })
})
test('the new lines of a diff', () => {
  expect(newLines('@@ -1,4 +1,5 @@\n a\n+b\n+c\n-d\n e\n+f\n@@ -90 +95 @@\n-x\n+y\n')).toBe('2-3, 5, 95')
})
test('the script in git is made from this source, and needs no package', async () => {
  const [made] = (await build({ ...skill, build: { ...skill.build, write: false } } as InlineConfig)) as any[]
  const script = readFileSync('skills/reading-order/reading-order.mjs', 'utf8')
  expect(script === made.output[0].code, 'run npm run build').toBe(true)
  expect(script).not.toMatch(/^import .*"(?!node:)[^"]*";$/m)
})
