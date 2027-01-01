import { describe, expect, test } from 'vitest'
import { pathOf } from './order'
import { findBlocks, outdated, stepsOf, readingOrder, reasonsFor, withoutCairnBlock, type ReadingOrder } from './reading-order'
import type { ChangedFile } from './types'
import { hostileDescriptions } from '../../tests/rule-load'

const head = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const file = (path: string, more: Partial<ChangedFile> = {}): ChangedFile => ({ oldPath: path, newPath: path, kind: 'changed', tooLarge: false, noLines: false, diff: '@@ -1 +1 @@\n-a\n+b\n', ...more })
const moved = (from: string, to: string, diff = '') => file(to, { oldPath: from, kind: 'renamed', diff, noLines: !diff })
const block = (...steps: string[]) => `Why we do this.\n\n<!-- cairn:v1 head=${head} -->\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n<!-- /cairn -->\n`
const paths = (order: ReadingOrder) => order.files.map((f) => pathOf(f.file))
const files = ['internal/delivery/worker.go', 'docs/plan.md', 'go.sum'].map((p) => file(p))

describe('Order from the description', () => {
  test('Block with steps', () => {
    const order = readingOrder(block('**medium** `docs/plan.md`: Says what should happen.', '**high** `internal/delivery/worker.go:32-38`: Possible double send.', '**skip** `go.sum`: Generated.'), files)
    expect(order).toMatchObject({ from: 'description', head, skipped: [], warnings: [] })
    expect(order.files.map((f) => [f.number, pathOf(f.file), f.level])).toEqual([[1, 'docs/plan.md', 'medium'], [2, 'internal/delivery/worker.go', 'high'], [3, 'go.sum', 'skip']])
    const reason = { level: 'high', text: 'Possible double send.', lines: [{ start: 32, end: 38 }] }
    expect(reasonsFor(order, 'internal/delivery/worker.go', 80)).toEqual({ level: 'high', top: [], beside: [{ start: 32, end: 38, reason }] })
  })
  test('File that is not in the block', () => {
    const order = readingOrder(block('**high** `go.sum`: Look at this.'), files)
    expect(order.files.map((f) => [pathOf(f.file), f.level])).toEqual([['go.sum', 'high'], ['docs/plan.md', undefined], ['internal/delivery/worker.go', undefined]])
  })
})

describe('Format of the block', () => {
  const one = (step: string, f = files) => readingOrder(block(step), f)
  test('the order of the lines wins from the numbers, and Windows line ends are fine', () => {
    const text = `<!-- cairn:v1 head=${head} -->\r\n## Reading order\r\n\r\n9. **low** \`go.sum\`: One.\r\n1) **low** \`docs/plan.md\`: Two.\r\n<!-- /cairn -->\r\n`
    expect(paths(readingOrder(text, files)).slice(0, 2)).toEqual(['go.sum', 'docs/plan.md'])
    expect(readingOrder(text, files).skipped).toEqual([])
  })
  test('Folded block: the lines that fold it on GitLab are no steps, also in an old block, and leave nothing in the description', () => {
    const steps = '### Retries: Never twice.\n1. **high** `go.sum`: Look here.\n2. **low** `docs/plan.md`'
    for (const top of ['<details>\n<summary>Reading order</summary>', '<details><summary>Reading order</summary>']) for (const version of [1, 2]) {
      const text = `Why.\n\n<!-- cairn:v${version} head=${head} -->\n${top}\n\n${version === 2 ? steps : '1. **high** `go.sum`: Never twice.\n2. **low** `docs/plan.md`: Read last.'}\n\n</details>\n<!-- /cairn -->\n`
      const order = readingOrder(text, files)
      expect(order).toMatchObject({ from: 'description', skipped: [], warnings: [] })
      expect(paths(order).slice(0, 2)).toEqual(['go.sum', 'docs/plan.md'])
      expect(stepsOf(text)?.levels).toEqual(['high', 'low'])
      expect(withoutCairnBlock(text)).toBe('Why.')
    }
    // Any other line of HTML is still a step that cannot be read, with its own number.
    expect(readingOrder(block('**low** `go.sum`: One.').replace('1. ', '<b>no</b>\n1. '), files).skipped).toEqual([{ step: 1, why: 'format', words: '<b>no</b>' }])
  })
  test('Several lines or ranges', () => {
    const order = one('**high** `go.sum:12,32-38`: Two places.')
    expect(reasonsFor(order, 'go.sum', 50).beside.map((b) => [b.start, b.end])).toEqual([[12, 12], [32, 38]])
  })
  test('Path with spaces or a colon', () => {
    const odd = ['docs/my plan.md', 'docs/a:b.md', 'docs/12:30 plan', 'notes:12'].map((p) => file(p))
    const order = readingOrder(block(...odd.map((f) => `**low** \`${f.newPath}\`: Read.`), '**low** `docs/a:b.md:3`: More.'), odd)
    expect(order.skipped).toEqual([])
    expect(paths(order)).toEqual(odd.map(pathOf))
    expect(reasonsFor(order, 'docs/a:b.md', 9).beside).toHaveLength(1)
    expect(reasonsFor(order, 'notes:12', 90).beside).toEqual([])
  })
  test('Level in capitals', () => {
    expect(one('**High** `go.sum`: A.').files[0].level).toBe('high')
    expect(one('**HIGH** `go.sum`: A.').files[0].level).toBe('high')
  })
  test('Same file twice', () => {
    const order = readingOrder(block('**low** `go.sum:3`: First.', '**medium** `docs/plan.md`: Between.', '**high** `go.sum:7`: Second.'), files)
    expect(paths(order).slice(0, 2)).toEqual(['go.sum', 'docs/plan.md'])
    expect(order.files[0].level).toBe('high')
    expect(reasonsFor(order, 'go.sum', 9).beside.map((b) => [b.start, b.reason.text])).toEqual([[3, 'First.'], [7, 'Second.']])
  })
  test('Renamed or deleted file', () => {
    const all = [moved('a.go', 'b.go'), moved('c.go', 'd.go'), file('gone.go', { kind: 'deleted' }), file('c.go', { kind: 'new' })]
    const order = readingOrder(block('**low** `a.go`: Old name.', '**low** `d.go`: New name.', '**low** `gone.go:1`: Deleted.', '**low** `c.go`: A new file with an old name.'), all)
    expect(order.skipped).toEqual([])
    expect(paths(order)).toEqual(['b.go', 'd.go', 'gone.go', 'c.go'])
    expect(reasonsFor(order, 'gone.go', 5).top).toHaveLength(1)
  })
  test('Step that cannot be read', () => {
    const order = readingOrder(block('**urgent** `go.sum`: A.', '**high** `go.sum`', '**high** `go.sum`:   ', '**high** `old/worker.go:3`: A.', 'go.sum is important', '**low** `docs/plan.md`: Fine.') + '', files)
    expect(order.from).toBe('description')
    expect(order.files[0]).toMatchObject({ level: 'low', number: 1 })
    expect(order.skipped).toEqual([
      { step: 1, why: 'level', level: 'urgent', path: 'go.sum', words: '1. **urgent** `go.sum`: A.' },
      { step: 2, why: 'reason', path: 'go.sum', words: '2. **high** `go.sum`' },
      { step: 3, why: 'reason', path: 'go.sum', words: '3. **high** `go.sum`:' },
      { step: 4, why: 'not-changed', path: 'old/worker.go', words: '4. **high** `old/worker.go:3`: A.' },
      { step: 5, why: 'format', words: '5. go.sum is important' },
    ])
  })
  test('Lines that do not exist', () => {
    for (const lines of ['38-41', '0', '9-3', '-', '1,,2', '99999999999', '5-']) {
      const order = one(`**high** \`go.sum:${lines}\`: Look.`)
      expect(order.skipped).toEqual([])
      expect(reasonsFor(order, 'go.sum', 40)).toMatchObject({ top: [{ text: 'Look.' }], beside: [] })
    }
  })
  test('Two blocks', () => {
    const order = readingOrder(block('**low** `go.sum`: First.') + block('**low** `docs/plan.md`: Second.'), files)
    expect(paths(order)[0]).toBe('go.sum')
    expect(order.warnings).toEqual(['two-blocks'])
  })
  test('Empty, unfinished or newer block', () => {
    const own = ['docs/plan.md', 'go.sum', 'internal/delivery/worker.go']
    for (const [text, warning] of [
      [block('**what** `go.sum`: A.'), 'empty'],
      [`<!-- cairn:v1 head=${head} -->\n<!-- /cairn -->`, 'empty'],
      [block('**low** `go.sum`: A.').replace('<!-- /cairn -->', ''), 'unfinished'],
      [block('**low** `go.sum`: A.').replace('cairn:v1', 'cairn:v3'), 'version'],
    ]) {
      const order = readingOrder(text, files)
      expect(order).toMatchObject({ from: 'cairn', warnings: [warning] })
      expect(paths(order)).toEqual(own)
    }
  })
  test('a block without a commit is used, with a warning', () => {
    expect(readingOrder(block('**low** `go.sum`: A.').replace(` head=${head}`, ''), files)).toMatchObject({ from: 'description', warnings: ['no-commit'] })
  })
  test('an example between code fences is not a block, and a fence that never closes hides nothing', () => {
    const example = `\`\`\`md\n${block('**low** `docs/plan.md`: Example.')}\`\`\`\n`
    expect(readingOrder(example, files)).toMatchObject({ from: 'cairn', warnings: [] })
    expect(paths(readingOrder(example + block('**low** `go.sum`: Real.'), files))[0]).toBe('go.sum')
    expect(paths(readingOrder(`\`\`\`go\nnever closed\n\n${block('**low** `go.sum`: Real.')}`, files))[0]).toBe('go.sum')
  })
})

describe('Outdated order', () => {
  const order = readingOrder(block('**low** `go.sum`: A.'), files)
  const commit = (c: string) => c.repeat(40)
  test('New commit after the block', () => {
    expect(outdated(order, commit('f'), [commit('f'), commit('e'), head, commit('0')])).toEqual({ commit: head, newer: 2 })
  })
  test('Commit is gone after a rebase', () => {
    expect(outdated(order, commit('f'), [commit('f')])).toEqual({ commit: head, gone: true })
  })
  test('the latest commit, also when it is written short', () => {
    expect(outdated(order, head)).toBeUndefined()
    const short = readingOrder(block('**low** `go.sum`: A.').replace(head, head.slice(0, 8)), files)
    expect(outdated(short, head)).toBeUndefined()
  })
  test('without the list of commits, it only says that they differ', () => {
    expect(outdated(order, commit('f'))).toEqual({ commit: head, gone: false })
  })
})

test('the block is left out of the description, and nothing else', () => {
  const text = block('**high** `a.md`: read this')
  expect(withoutCairnBlock(`${text}\nAfter`)).toBe('Why we do this.\n\n\nAfter')
  expect(withoutCairnBlock(text.slice(text.indexOf('<!--')))).toBe('')
  expect(withoutCairnBlock('Text <!-- cairn:v1 --> in a line')).toBe('Text <!-- cairn:v1 --> in a line')
  expect(withoutCairnBlock('<!-- cairn:v1 head=a -->\nnever closed')).toContain('never closed')
  // Of these cairn shows nothing in the list, so their words stay in the description.
  expect(withoutCairnBlock(`${text}\n${block('**low** `b.md`: the second')}`)).toContain('the second')
  expect(withoutCairnBlock(text.replace('cairn:v1', 'cairn:v3'))).toContain('read this')
  const [found] = findBlocks(text)
  expect(text.slice(found.from, found.to)).toBe(text.slice(text.indexOf('<!--')))
})

// How long it takes: "the rules" in tests/speed.spec.ts.
describe('a huge or hostile description stays small', () => {
  test.each(hostileDescriptions())('%s', (_, text) => {
    const order = readingOrder(text, files)
    withoutCairnBlock(text)
    reasonsFor(order, 'go.sum', 10)
    expect(order.files).toHaveLength(3)
    expect(order.files.every((f) => f.reasons.length <= 20 && f.reasons.every((r) => r.text.length <= 1001 && r.lines.length <= 20))).toBe(true)
  })
})

describe('Named steps in v2', () => {
  const v2 = (lines: string[]) => `<!-- cairn:v2 head=${head} -->\n${lines.join('\n')}\n<!-- /cairn -->`
  test('individual reasons first, then the shared reason, then unlisted files', () => {
    const text = v2(['### Delivery: Read both files.', '1. **low** `docs/plan.md`', '2. **high** `internal/delivery/worker.go:2`: Check the lock.'])
    const order = readingOrder(text, files)
    expect(paths(order)).toEqual(['internal/delivery/worker.go', 'docs/plan.md', 'go.sum'])
    expect(order.files[1]).toMatchObject({ number: 2, heading: { name: 'Delivery', reason: 'Read both files.' }, shared: true })
    expect(reasonsFor(order, 'docs/plan.md').top[0].text).toBe('Read both files.')
    expect(reasonsFor(order, paths(order)[0], 4).beside[0].start).toBe(2)
    expect(order.files[2].heading).toBeUndefined()
    expect(stepsOf(text)?.levels).toEqual(['low', 'high'])
    expect(withoutCairnBlock(text)).toBe('')
  })
  test('one missing file invalidates its step only', () => {
    const order = readingOrder(v2(['### Before: Why.', '1. **low** `docs/plan.md`', '2. **low** `old.md`', '### After: Generated.', '3. **skip** `go.sum`']), files)
    expect(order.skipped).toEqual([{ heading: 'Before', step: 2, why: 'not-changed', path: 'old.md', words: '### Before: Why.\n1. **low** `docs/plan.md`\n2. **low** `old.md`' }])
    expect(paths(order)).toEqual(['go.sum', 'docs/plan.md', 'internal/delivery/worker.go'])
    expect(order.files[1].reasons).toEqual([])
  })
  test('Line that is not used: it is a skipped step, with its words', () => {
    const skipped = (text: string) => readingOrder(text, files).skipped
    const lost = '## This also changes the limits'
    expect(skipped(block('**low** `go.sum`: One.').replace('1. ', `${lost}\n1. `))).toEqual([{ step: 1, why: 'heading', words: lost }])
    expect(skipped(v2(['### Delivery: Read both files.', '1. **low** `docs/plan.md`', lost, '2. **low** `go.sum`: One.']))).toEqual([{ step: 2, why: 'heading', words: lost }])
    // A heading with a reason, but without a file that shows it.
    expect(skipped(v2(['1. **low** `go.sum`: One.', '### Limits: They are higher now.', '### Again: Look here too.', '2. **low** `go.sum:3`: Two.']))).toEqual([
      { step: 2, why: 'heading', words: '### Limits: They are higher now.' },
      { step: 2, why: 'heading', words: '### Again: Look here too.' },
    ])
    expect(skipped(v2(['<details>', '<summary>Also the limits</summary>', '1. **low** `go.sum`: One.', '</details>']))).toEqual([{ step: 1, why: 'format', words: '<summary>Also the limits</summary>' }])
    // The name of the order itself says nothing.
    for (const title of ['# Reading order', '## reading order', '<summary>Reading order</summary>']) expect(skipped(v2([title, '1. **low** `go.sum`: One.']))).toEqual([])
    const long = skipped(block(`go.sum ${'a'.repeat(5000)}`))[0].words
    expect(long).toHaveLength(1001)
    expect(long.endsWith('…')).toBe(true)
  })
  test('missing reasons still require a valid heading', () => {
    expect(readingOrder(v2(['1. **low** `go.sum`']), files).skipped[0].why).toBe('reason')
    expect(readingOrder(v2(['### Empty:', '1. **low** `go.sum`']), files).skipped.map((s) => s.why)).toEqual(['format', 'reason'])
    expect(readingOrder(block('**low** `go.sum`'), files).skipped[0].why).toBe('reason')
  })
})
