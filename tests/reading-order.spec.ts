import { expect, type Locator, type Page } from '@playwright/test'
import { test, close, holdDiffLibrary, newFolder, outside, picture, start, openFile, toFiles } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { folder, sample } from './sample'
import { change, delta, deltaSpec, repository, specChange } from './spec-sample'
import { large } from './tree-sample'

const spec = `${folder}/specs/delivery/spec.md`
const line = (path: string, words: string) => sample[path].new!.split('\n').findIndex((l) => l.includes(words)) + 1
const limit = line(spec, 'at most 8 times')
const delay = line(spec, 'double the wait')
const steps = [
  `1. **medium** \`${spec}:${limit},${delay}\`: Is 8 times enough? I am **not sure**.`,
  `2. **high** \`src/retry.ts:1\`: A parcel could be sent twice.`,
  `3. **low** \`${folder}/proposal.md:9999\`: Why we do this.`,
  `4. **high** \`src/gone.ts\`: This file is not here.`,
  `5. **urgent** \`${folder}/design.md\`: An unknown level.`,
  `6. **high** \`${spec}\`: Read this first.`,
  `7. **skip** \`docs/couriers.md\`: Only a new list.`,
]
const block = (head = sha('head'), list = steps) => `Parcels are sent again.\n\n<!-- cairn:v1 head=${head} -->\n## Reading order\n\n${list.join('\n')}\n<!-- /cairn -->\n`

const launch = async (fake: Fake, at = newFolder(), env = {}) => {
  const run = await start(at, fake, env)
  return { ...run, at }
}
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}
const names = (page: Page) => page.locator('.file .name').allTextContents()
const file = (page: Page, name: string) => page.locator('.file', { hasText: name })
const here = (page: Page) => page.locator('.file[aria-current="page"] .name')
const viewed = (page: Page) => page.locator('.file.viewed .name').allTextContents()
const card = (page: Page) => page.getByTestId('conversation').getByRole('region', { name: 'Reading order', exact: true })
const next = (page: Page) => page.getByRole('button', { name: 'Viewed, next' }).click()

test.describe('Order from the description', () => {
  test('Block with steps, Who wrote it, and Level is shown', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await expect(card(page)).toContainText('from the description · 0 of 8 viewed · 2 high · 2 skipped')
    // The files and their reasons have one place: the list of the Files tab.
    await expect(page.getByTestId('conversation')).not.toContainText('A parcel could be sent twice')
    await toFiles(page)
    await expect(page.locator('.rail .trail').first()).toContainText('A parcel could be sent twice')
    // The order of the block goes before our own groups.
    expect((await names(page)).slice(0, 4)).toEqual(['delivery/spec.md', 'retry.ts', 'proposal.md', 'couriers.md'])
    // The row says only high and skip. The level of the open file stands above the page.
    expect(await page.locator('.file .risk').allTextContents()).toEqual(['high', 'high', 'skip'])

    await page.getByRole('button', { name: /^Conversation/ }).click()
    await page.getByRole('button', { name: 'Start with 1. delivery/spec.md' }).click()
    const top = page.getByRole('region', { name: 'Why to read this file' })
    await expect(top.getByRole('note')).toHaveText(/high.*from the description.*Read this first\./s)
    // Two places of one step both show the reason, at the lines.
    const pointed = page.locator('.row.pointed')
    await expect(pointed).toHaveCount(2)
    await expect(pointed.first()).toContainText('at most 8 times')
    await expect(pointed.first().getByRole('note')).toHaveText(new RegExp(`medium.*Line ${limit}.*from the description.*Is 8 times enough`, 's'))
    await expect(pointed.last()).toContainText('double the wait')
    await top.getByRole('button', { name: `line ${delay}` }).click()
    await expect(pointed.last()).toBeFocused()
    await expect(pointed.last()).toBeInViewport()
  })
  test('a file that is not Markdown shows its reasons and lines too', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await openFile(page, 'retry.ts')
    await expect(page.getByRole('note')).toHaveText(/high.*Line 1.*from the description.*A parcel could be sent twice/s)
  })
  test('File that is not in the block', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await toFiles(page)
    const rest = page.getByRole('region', { name: 'Not in the reading order, not explained' })
    expect(await rest.locator('.name').allTextContents()).toEqual(['design.md', 'tasks.md', 'by-hand.md', 'queue.png'])
    await rest.locator('.file', { hasText: 'tasks.md' }).click()
    await expect(page.locator('.sheet-head')).toContainText('Not explained in the reading order')
  })
  test('Step that cannot be read', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await page.getByText('2 steps of the reading order were skipped').click()
    await expect(page.getByText('Step 4 names src/gone.ts, but that file is not changed.')).toBeVisible()
    await expect(page.getByText('Step 5 has an unknown level, “urgent”')).toBeVisible()
  })
  test('Line that is not used', async () => {
    const lost = '## This also changes the limits'
    const { page } = await launch(createFake(sample, block(sha('head'), [steps[0], lost, steps[3]])))
    await open(page)
    // The block is not in the description, so the words of the author have to be here.
    await expect(page.getByRole('region', { name: 'Description' })).not.toContainText('changes the limits')
    await page.getByText('2 steps of the reading order were skipped').click()
    await expect(page.locator('.order-problems li')).toHaveText([`A heading without files is not used.${lost}`, /This file is not here\./])
    await picture(page, 'odd-text-2-reading-order')
  })
  test('Lines that do not exist', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await openFile(page, 'proposal.md')
    await expect(page.locator('.reasons').getByRole('note')).toHaveText(/low.*Line 9999.*Why we do this/s)
    await expect(page.locator('.row.pointed')).toHaveCount(0)
  })
  test('Two blocks, and Empty, unfinished or newer block', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await expect(page.locator('.order-problems')).toHaveCount(0)
    const look = async (description: string, words: string, from: string) => {
      fake.change((s) => (s.mr.description = description))
      await page.getByRole('button', { name: 'Refresh' }).click()
      await expect(page.locator('.order-problems')).toContainText(words)
      await expect(card(page)).toContainText(from)
    }
    await look(block() + block(), 'more than one reading order', 'from the description')
    await look(block(sha('head'), ['1. nothing']), 'no step that cairn can read', 'made by cairn')
    await look(block().replace('<!-- /cairn -->', ''), 'no end line', 'made by cairn')
    await look(block().replace('cairn:v1', 'cairn:v3'), 'another version', 'made by cairn')
    await toFiles(page)
    expect((await names(page))[0]).toBe('proposal.md')
  })
  test('a hostile reason is only text', async () => {
    const reason = '<img src=x onerror="document.title=1"> [a](javascript:alert(1)) ![b](https://example.com/b.png) <script>document.title=2</script>'
    const { page, app } = await launch(createFake(sample, block(sha('head'), [`1. **high** \`${spec}:${limit}\`: ${reason}`])))
    await open(page)
    await openFile(page, 'spec.md')
    await expect(page.getByRole('note')).toContainText('onerror')
    expect(await page.title()).toBe('cairn')
    expect(await outside(app)).toEqual([])
  })
})

test.describe('Outdated order', () => {
  test('New commit after the block', async () => {
    const fake = createFake(sample, block())
    fake.push('second', sample)
    fake.push('third', sample)
    const { page } = await launch(fake)
    await open(page)
    await openFile(page, 'retry.ts')
    await expect(page.getByRole('status', { name: 'Outdated reading order' })).toContainText(`This order was written for ${sha('head').slice(0, 8)}There are 2 newer commits`)
    expect((await names(page))[0]).toBe('delivery/spec.md')
  })
  test('Commit is gone after a rebase', async () => {
    const { page } = await launch(createFake(sample, block(sha('gone'))))
    await open(page)
    await expect(page.getByText('no longer in this branch, so the order can be out of date')).toBeVisible()
  })
})

test.describe('Viewed files', () => {
  test('Viewed and next, Earlier file left unread, and All files viewed', async () => {
    const fake = createFake(sample, block())
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Why?', fake.position(spec, { new_line: limit }))))
    const { page } = await launch(fake)
    await open(page)
    await toFiles(page)
    const order = await names(page)
    // Looking at a file does not mark it.
    await openFile(page, 'spec.md')
    await openFile(page, 'retry.ts')
    expect(await viewed(page)).toEqual([])
    for (const name of order.slice(1)) {
      await expect(here(page)).toHaveText(name)
      await next(page)
    }
    await expect(here(page)).toHaveText(order[0])
    await expect(page.locator('.rail')).toContainText('7 of 8 viewed')
    await page.getByRole('button', { name: 'Viewed', exact: true }).click()
    await expect(card(page)).toContainText('You viewed all 8 files. 1 thread is still open.')
    expect(fake.writes()).toEqual([])
  })
  test('with the key, but not while typing, and it can be taken back', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await page.getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('very')
    await expect(page.getByRole('textbox', { name: 'General comment' })).toHaveValue('very')
    await openFile(page, 'spec.md')
    await page.keyboard.press('v')
    await expect(here(page)).toHaveText('retry.ts')
    expect(await viewed(page)).toEqual(['delivery/spec.md'])
    await openFile(page, 'spec.md')
    await page.getByRole('button', { name: 'Mark as not viewed' }).click()
    expect(await viewed(page)).toEqual([])
    await expect(page.getByRole('button', { name: 'Viewed, next' })).toBeVisible()
  })
  test('Incomplete file list', async () => {
    const fake = createFake({ 'a.md': { new: 'a\n' } })
    fake.change((s) => (s.mr.changes_count = '1000+'))
    const { page } = await launch(fake)
    await open(page)
    await openFile(page, 'a.md')
    await page.getByRole('button', { name: 'Viewed', exact: true }).click()
    await expect(card(page)).toContainText('The list is not complete')
    await expect(page.getByText(/viewed all/)).toHaveCount(0)
  })
  test('Continue later', async () => {
    const fake = createFake(sample, block())
    const first = await launch(fake)
    await open(first.page)
    await openFile(first.page, 'spec.md')
    await next(first.page)
    await next(first.page)
    await expect(here(first.page)).toHaveText('proposal.md')
    await first.page.getByRole('button', { name: /^Conversation/ }).click()
    await close(first.app)
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await page.getByRole('button', { name: 'Continue at 3. proposal.md' }).click()
    await expect(here(page)).toHaveText('proposal.md')
    await expect(page.locator('.file.viewed .name')).toHaveText(['delivery/spec.md', 'retry.ts'])
  })
  test('File changed after viewing, Rebase without changes, and File is gone', async () => {
    const fake = createFake(sample, block())
    const { page } = await launch(fake)
    await open(page)
    await openFile(page, 'spec.md')
    await next(page)
    await next(page)
    await expect(here(page)).toHaveText('proposal.md')
    const { [`${folder}/proposal.md`]: _, ...rest } = sample
    fake.push('newer', { ...rest, 'src/retry.ts': { ...sample['src/retry.ts'], new: 'export const attempts = 9\n' } } as Files)
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(page.getByTestId('conversation')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue at 2. retry.ts' })).toBeVisible()
    await toFiles(page)
    expect(await viewed(page)).toEqual(['delivery/spec.md'])
    await openFile(page, 'retry.ts')
    await expect(page.locator('.sheet-head')).toContainText('Changed since you viewed it')
    await expect(file(page, 'retry.ts')).toContainText('Changed since you viewed it')
  })
})

test.describe('Together with the current spec and with paths', () => {
  const at = (words: string) => deltaSpec.split('\n').findIndex((l) => l.includes(words)) + 1
  const [text, removed] = [at('for 14 days. After'), at('### Requirement: Paper list')]
  const proposal = `${change}/proposal.md`
  const steps = [
    `1. **low** \`${proposal}\`: Why we do this.`,
    `2. **high** \`${delta}:${text},${removed}\`: Is 14 days enough? The shops read \`docs/RULES.md\`.`,
    `3. **medium** \`src/lockers.ts\`: The rules are in \`docs/RULES.md\`.`,
  ]
  const setup = () => {
    const fake = createFake({ ...specChange, 'src/lockers.ts': { new: 'export const lockers = 4\n' } }, block(sha('head'), steps), repository)
    fake.change((s) => [text, removed].forEach((line) => s.discussions.push(discussion(people.sam, `A question about line ${line}`, fake.position(delta, { new_line: line })))))
    return fake
  }
  const path = (page: Page) => page.locator('.sheet-head .path')
  const width = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '1000' }

  test('reasons stay at their own lines when the current text opens, and no card covers another', async () => {
    const { page, app } = await launch(setup(), undefined, width)
    await open(page)
    await openFile(page, 'pickup-points/spec.md')
    await expect(page.locator('.legend')).toContainText('Compared with')
    const pointed = page.locator('.row.pointed')
    const look = async () => {
      await expect(pointed).toHaveCount(2)
      for (const [i, line, words] of [[0, text, 'After that, the parcel goes back'], [1, removed, 'Requirement: Paper list']] as const) {
        await expect(pointed.nth(i).locator('.block')).toContainText(words)
        await expect(pointed.nth(i).getByRole('note')).toContainText(new RegExp(`^highLines? ${line}`))
        await expect(pointed.nth(i).locator('.thread')).toContainText(`A question about line ${line}`)
      }
      const cards = await page.locator('.notes > *').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((b) => [b.top, b.bottom]).sort((a, b) => a[0] - b[0]))
      expect(cards).toHaveLength(4)
      for (let i = 1; i < cards.length; i++) expect(cards[i][0]).toBeGreaterThanOrEqual(cards[i - 1][1])
    }
    await look()
    await page.keyboard.press('o')
    await expect(page.locator('.row.current').first()).toBeVisible()
    await expect(pointed.first().locator('ins')).toHaveText('14')
    await look()
    // The link above the text also finds the removed requirement now.
    await page.locator('.reasons').getByRole('button', { name: `line ${removed}` }).click()
    await expect(pointed.last()).toBeFocused()
    // In a narrow window the cards stand below their lines.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 900))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThan(1100)
    await look()
  })

  test('a file outside the merge request is never viewed, and going on starts at the last file of the list', async () => {
    const fake = setup()
    const first = await launch(fake, undefined, width)
    const { page } = first
    await open(page)
    await openFile(page, 'pickup-points/spec.md')
    await page.locator('.notes').first().getByRole('link', { name: 'docs/RULES.md' }).click()
    await expect(path(page)).toHaveText('docs/RULES.md')
    await expect(page.locator('.sheet-head')).toContainText('Not changed')
    await expect(page.locator('.sheet-head')).not.toContainText('Not explained')
    await expect(page.locator('.sheet-head').getByRole('button', { name: /Viewed/ })).toHaveCount(0)
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('docs/RULES.md')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.rail')).toContainText('0 of 6 viewed')
    // No file of the list is open, so Tab goes to the first row of the tree.
    await page.getByRole('button', { name: 'File tree', exact: true }).click()
    await expect(page.getByRole('treeitem').first()).toHaveAttribute('tabindex', '0')

    // Looking something up does not change where the user goes on, also after a restart.
    await close(first.app)
    const again = (await launch(fake, first.at, width)).page
    await again.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(path(again)).toHaveText('docs/RULES.md')
    await again.getByRole('button', { name: /^Conversation/ }).click()
    await expect(again.getByRole('button', { name: 'Continue at 2. pickup-points/spec.md' })).toBeVisible()
  })

  test('a path, back with the key, and then viewed', async () => {
    const { page } = await launch(setup(), undefined, width)
    await open(page)
    await openFile(page, 'proposal.md')
    await page.locator('.block').getByRole('link', { name: 'specs/pickup-points/spec.md' }).last().click()
    // A file of the merge request can be viewed, also when a path led to it. Only looking does not mark it.
    await expect(path(page)).toHaveText(delta)
    await expect(page.getByRole('button', { name: 'Viewed, next' })).toBeVisible()
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText(proposal)
    expect(await viewed(page)).toEqual([])
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText(delta)
    expect(await viewed(page)).toEqual(['proposal.md'])
    await expect(page.getByRole('button', { name: /Back to/ })).toHaveCount(0)
  })

  test('back to a file that is not Markdown returns to the same position', async () => {
    const fake = setup()
    const many = Array.from({ length: 18 }, (_, i) => `${i + 3}. **medium** \`src/lockers.ts\`: Reason ${i + 1}, see \`docs/HELP.md\`.`)
    fake.change((s) => (s.mr.description = block(sha('head'), [...steps.slice(0, 2), ...many])))
    const { page } = await launch(fake, undefined, width)
    await open(page)
    await openFile(page, 'lockers.ts')
    const reason = page.getByRole('note').filter({ hasText: 'Reason 17,' })
    await reason.getByRole('link', { name: 'docs/HELP.md' }).scrollIntoViewIfNeeded()
    const top = () => page.locator('.reader').evaluate((e) => e.scrollTop)
    const before = await top()
    expect(before).toBeGreaterThan(100)
    await reason.getByRole('link', { name: 'docs/HELP.md' }).click()
    await expect(path(page)).toHaveText('docs/HELP.md')
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText('src/lockers.ts')
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(2)
    await page.waitForTimeout(400)
    expect(Math.abs((await top()) - before)).toBeLessThan(2)
  })
})

test.describe('Attention lines in code', () => {
  const path = 'src/send.ts'
  /** 120 lines. Line 34 and line 90 change. */
  const before = Array.from({ length: 120 }, (_, i) => `  step(${i + 1})`)
  const after = before.map((text, i) => (i === 33 || i === 89 ? `  again(${i + 1})` : text))
  const code = (lines: string[]) => `${lines.join('\n')}\n`
  const files: Files = {
    [path]: { old: code(before), new: code(after) },
    'src/gone.ts': { old: 'const a = 1\nconst b = 2\n' },
    'made/api.ts': { old: code(before), new: code(after), generated: true },
    'docs/plan.md': { new: '# Plan\n\nSee `lib/help.ts` and `src/send.ts`.\n' },
  }
  const rest = { 'lib/help.ts': `${Array.from({ length: 80 }, (_, i) => `help(${i + 1})`).join('\n')}\n` }
  const list = [
    `1. **high** \`${path}:32-38\`: A parcel could be sent **twice**. See \`lib/help.ts\`.`,
    `2. **medium** \`${path}:60-62\`: This did not change, but now it runs more often.`,
    `3. **low** \`${path}:500\`: These lines are not there.`,
    `4. **medium** \`${path}:1\`: The first line.`,
    `5. **medium** \`src/gone.ts:1-2\`: Nothing uses this.`,
    `6. **high** \`made/api.ts:60\`: Look at this one.`,
    `7. **low** \`docs/plan.md\`: The plan.`,
  ]
  const setup = () => {
    const fake = createFake(files, block(sha('head'), list), rest)
    fake.change((s) => [31, 34, 62].forEach((n) => s.discussions.push(discussion(people.sam, `A question about line ${n}`, fake.position(path, n === 34 ? { new_line: n } : { old_line: n, new_line: n })))))
    return fake
  }
  const wide = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '900' }
  const row = (page: Page, n: number) => page.locator(`:is([data-additions], [data-unified]) [data-content] > [data-line="${n}"]:not([data-line-type="change-deletion"])`)
  const reason = (page: Page, words: string) => page.getByRole('note').filter({ hasText: words })
  const box = async (at: Locator) => (await at.boundingBox())!
  const bar = (page: Page) => page.locator('.sheet-head .path')

  for (const layout of ['Side by side', 'Inline'])
    test(`Step with lines, and Lines outside the diff, ${layout}`, async () => {
      const { page } = await launch(setup(), undefined, wide)
      await open(page)
      await openFile(page, 'send.ts')
      await page.getByRole('button', { name: layout }).click()

      // What has no lines in this file stands above the code, with links to the others.
      const top = page.getByRole('region', { name: 'Why to read this file' })
      await expect(top.getByRole('note')).toHaveCount(1)
      await expect(top.getByRole('note')).toHaveText(/low.*Line 500.*from the description.*These lines are not there/s)
      await expect(top.getByRole('button')).toHaveText(['lines 32 to 38', 'lines 60 to 62', 'line 1'])
      await expect(reason(page, 'The first line.')).toHaveText(/medium.*Line 1.*from the description/s)
      expect((await box(reason(page, 'The first line.'))).y).toBeLessThan((await box(row(page, 1))).y)

      // At its lines, between the thread of the line before and the first line.
      await top.getByRole('button', { name: 'lines 32 to 38' }).click()
      const twice = reason(page, 'sent twice')
      await expect(twice).toBeInViewport()
      await expect(twice).toHaveText(/high.*Lines 32 to 38.*from the description/s)
      await page.waitForTimeout(300)
      const [thread, card, first] = [await box(page.locator('.thread', { hasText: 'line 31' })), await box(twice), await box(row(page, 32))]
      expect(card.y).toBeGreaterThanOrEqual(thread.y + thread.height)
      expect(first.y).toBeGreaterThanOrEqual(card.y + card.height)
      await expect(page.locator('.code-notes[data-at="new:34"] .thread')).toContainText('A question about line 34')
      await page.keyboard.press('Escape')
      await expect(row(page, 32)).toBeFocused()

      // These lines did not change. Without the reason they would be behind a button.
      await top.getByRole('button', { name: 'lines 60 to 62' }).click()
      await expect(reason(page, 'runs more often')).toBeInViewport()
      for (const n of [57, 60, 62, 65]) await expect(row(page, n)).toBeAttached()
      await expect(row(page, 50)).toHaveCount(0)
      await expect(page.locator('.code-notes[data-at="new:62"] .thread')).toContainText('A question about line 62')
      const pointed = await page.locator(':is([data-additions], [data-unified]) [data-column-number][data-pointed]').evaluateAll((all) => all.map((e) => Number((e as HTMLElement).dataset.columnNumber)))
      expect(pointed.filter((n) => n > 38)).toEqual([60, 61, 62])
      await page.keyboard.press('Escape')
      await expect(row(page, 60)).toBeFocused()
    })

  test('a deleted and a closed file show their reasons above, and an open one at the lines', async () => {
    const { page } = await launch(setup(), undefined, wide)
    await open(page)
    await openFile(page, 'gone.ts')
    await expect(page.locator('.code-top').getByRole('note')).toHaveText(/Lines 1 to 2.*Nothing uses this/s)
    await openFile(page, 'api.ts')
    await expect(page.getByText('This file is made by a program.')).toBeVisible()
    await expect(page.locator('.reasons').getByRole('note')).toHaveText(/Line 60.*Look at this one/s)
    await page.getByRole('button', { name: 'Show the changes' }).click()
    await expect(page.locator('.reasons').getByRole('note')).toHaveCount(0)
    await page.getByRole('button', { name: 'line 60' }).click()
    await expect(page.locator('.code-notes[data-at="new:59"]').getByRole('note')).toContainText('Look at this one')
  })

  test('v marks a code file and goes on, with one button, and letters in a comment do nothing else', async () => {
    const { page } = await launch(setup(), undefined, wide)
    await open(page)
    await openFile(page, 'send.ts')
    await expect(page.getByRole('button', { name: /^Viewed, next$/ })).toHaveCount(1)
    await expect(page.getByRole('button', { name: /^Next: / })).toHaveCount(0)
    // After a path, b also has a meaning.
    await openFile(page, 'plan.md')
    await page.getByRole('link', { name: path }).click()
    await expect(page.getByRole('button', { name: 'Back to plan.md' })).toBeVisible()
    await row(page, 34).click()
    await page.keyboard.press('c')
    await page.keyboard.type('vbn above, very bad')
    await expect(page.getByRole('textbox', { name: 'Comment on line 34' })).toHaveValue('vbn above, very bad')
    await expect(bar(page)).toHaveText(path)
    expect(await viewed(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(row(page, 34)).toBeFocused()
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText('src/gone.ts')
    expect(await viewed(page)).toEqual(['send.ts'])
    await openFile(page, 'send.ts')
    await expect(page.getByRole('button', { name: /^Next: / })).toHaveCount(1)
    await expect(page.getByRole('button', { name: /^Viewed, next$/ })).toHaveCount(0)
  })

  test('from code to a file outside the merge request, and back to the same line at the same height', async () => {
    const { app, page } = await launch(setup(), undefined, wide)
    const library = await holdDiffLibrary(app)
    await open(page)
    // A text, and a code file that is only there to read, never wait for the diff library.
    await openFile(page, 'plan.md')
    await page.getByRole('link', { name: 'lib/help.ts' }).click()
    await expect(page.locator('.block')).toContainText('help(80)')
    await expect(page.locator('.sheet-head')).toContainText('Not changed')
    await expect.poll(library.asked).toBe(true)
    await library.release()

    await openFile(page, 'send.ts')
    await page.locator('.reader').hover()
    await page.mouse.wheel(0, 420)
    await page.waitForTimeout(800)
    const link = reason(page, 'sent twice').getByRole('link', { name: 'lib/help.ts' })
    await expect(link).toBeInViewport()
    const at = (await box(row(page, 33))).y
    await link.click()
    await expect(bar(page)).toHaveText('lib/help.ts')
    await expect(page.getByRole('button', { name: 'Back to send.ts' })).toBeVisible()
    await page.keyboard.press('b')
    await expect(bar(page)).toHaveText(path)
    await expect.poll(async () => Math.abs(((await row(page, 33).boundingBox())?.y ?? 9999) - at)).toBeLessThan(2)
    await page.waitForTimeout(400)
    expect(Math.abs((await box(row(page, 33))).y - at)).toBeLessThan(2)
  })
})

test.describe('File tree', () => {
  const tree = (page: Page) => page.getByRole('tree', { name: 'File tree' })
  /** A row of the tree by its full path, for a folder or a file. */
  const row = (page: Page, path: string) => tree(page).locator(`[data-path="${path}"]`)
  const folderRow = (page: Page, path: string) => row(page, path).locator('> .folder-row')
  const toTree = async (page: Page) => {
    await toFiles(page)
    await page.getByRole('button', { name: 'File tree', exact: true }).click()
    await expect(page.getByRole('button', { name: 'File tree', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(tree(page)).toBeVisible()
  }
  const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest('[role="treeitem"]')?.getAttribute('data-path') ?? document.activeElement?.textContent ?? null)
  const expanded = (page: Page) => tree(page).locator('[aria-expanded="true"]').evaluateAll((all) => all.map((e) => e.getAttribute('data-path')))
  const bar = (page: Page) => page.locator('.sheet-head .path')
  const retry = 'src/retry.ts'
  const proposal = `${folder}/proposal.md`

  /** What a screen reader gets: the rows of Chromium's accessibility tree, with their role, name, level and state. */
  async function readTree(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    try {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree')
      return nodes.filter((n) => !n.ignored && ['tree', 'group', 'treeitem'].includes(n.role?.value as string)).map((n) => {
        const state = Object.fromEntries((n.properties ?? []).map((p) => [p.name, p.value.value]))
        return { role: n.role!.value as string, name: (n.name?.value as string | undefined)?.replace(/\s+/g, ' ').trim() ?? '', level: state.level as number | undefined, expanded: state.expanded as boolean | undefined, focusable: state.focusable as boolean | undefined }
      })
    } finally {
      await cdp.detach()
    }
  }

  const work = (fake: Fake) => fake.change((s) => s.discussions.push(
    discussion(people.sam, 'Twice?', fake.position('src/delivery/worker.go', { new_line: 2 })),
    discussion(people.sam, 'Logged?', fake.position('src/delivery/worker.go', { new_line: 1 })),
    discussion(people.sam, 'How long?', fake.position('src/delivery/retry/wait.go', { new_line: 2 })),
  ))
  const workFirst = block(sha('head'), ['1. **high** `src/delivery/worker.go`: The worker sends a parcel again.'])

  test('Folder row and File row: roles, levels and names in the accessibility tree, with one stop for Tab', async () => {
    const fake = createFake(large, workFirst)
    work(fake)
    const { page } = await launch(fake)
    await open(page)
    await toTree(page)
    await row(page, 'src/delivery/courier.go').click()
    await expect(bar(page)).toHaveText('src/delivery/courier.go')
    await page.keyboard.press('v')
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText('src/delivery/retry/limit.go')
    await folderRow(page, 'src/delivery').click()
    await expect(row(page, 'src/delivery')).toHaveAttribute('aria-expanded', 'false')
    let read = await readTree(page)
    expect(read).toContainEqual(expect.objectContaining({ role: 'tree', name: 'File tree' }))
    expect(read).toContainEqual({ role: 'treeitem', name: 'src, 2 of 41 viewed', level: 1, expanded: true, focusable: true })
    expect(read).toContainEqual({ role: 'treeitem', name: 'delivery, 2 of 5 viewed, 3 open threads', level: 2, expanded: false, focusable: true })
    expect(read.filter((r) => r.role === 'group').length).toBeGreaterThan(0)
    await folderRow(page, 'src/delivery').click()
    read = await readTree(page)
    const file = (name: string) => read.find((r) => r.role === 'treeitem' && new RegExp(`\\b${name.replace('.', '\\.')}\\b`).test(r.name))
    expect(file('worker.go')).toMatchObject({ name: 'Not viewed, 1 worker.go Open threads: 2 high', level: 3 })
    expect(file('courier.go')).toMatchObject({ name: expect.stringMatching(/^Viewed, \d+ courier\.go not explained$/), level: 3 })
    expect(file('limit.go')).toMatchObject({ name: expect.stringMatching(/^Not viewed, \d+ limit\.go not explained$/), level: 4 })
    expect(file('limit.go')?.expanded).toBeUndefined()
    // The current file says so too. Once the focus leaves the tree, the current file is its one stop for Tab.
    await expect(row(page, 'src/delivery/retry/limit.go')).toHaveAttribute('aria-current', 'page')
    await page.keyboard.press('Tab')
    await expect(tree(page).locator(':focus')).toHaveCount(0)
    await expect(tree(page).locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
    await expect(tree(page).locator('[role="treeitem"][tabindex="0"]')).toHaveAttribute('data-path', 'src/delivery/retry/limit.go')
    await picture(page, 'tree-87')
  })

  test('One stop for Tab, Move with the arrows, Open a file with the keyboard, and Keys of the reader', async () => {
    const fake = createFake(sample, block())
    fake.change((s) => s.discussions.push(discussion(people.robin, 'Is 8 enough?', fake.position(retry, { new_line: 1 }))))
    fake.change((s) => s.discussions[0].notes.push({ ...s.discussions[0].notes[0], id: 90_000, body: 'Yes.', author: people.sam, position: undefined }))
    const { page } = await launch(fake)
    await open(page)
    await toTree(page)
    // Tab from the controls above goes to the open file, and the next Tab leaves the tree.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Hide', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByText('2 steps of the reading order were skipped')).toBeFocused()
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe(`${folder}/specs/delivery/spec.md`)
    await page.keyboard.press('Tab')
    await expect(tree(page).locator(':focus')).toHaveCount(0)
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe(`${folder}/specs/delivery/spec.md`)

    const press = async (key: string, to: string) => {
      await page.keyboard.press(key)
      expect(await focused(page), key).toBe(to)
    }
    await press('Home', 'docs')
    await press('ArrowDown', 'docs/by-hand.md')
    await press('ArrowDown', 'docs/couriers.md')
    await press('End', retry)
    await press('Home', 'docs')
    await press('ArrowLeft', 'docs')
    await expect(row(page, 'docs')).toHaveAttribute('aria-expanded', 'false')
    await press('ArrowDown', folder)
    await press('ArrowUp', 'docs')
    await press('ArrowRight', 'docs')
    await expect(row(page, 'docs')).toHaveAttribute('aria-expanded', 'true')
    await press('ArrowRight', 'docs/by-hand.md')
    await press('ArrowRight', 'docs/by-hand.md')
    await press('ArrowLeft', 'docs')
    await press('ArrowDown', 'docs/by-hand.md')
    await press('ArrowLeft', 'docs')
    await expect(row(page, 'docs')).toHaveAttribute('aria-expanded', 'true')

    // A code file opens with Enter. The focus stays in the tree, and the arrows move only the tree.
    await press('End', retry)
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveText(retry)
    await expect(page.locator('[data-line]').first()).toBeAttached()
    await page.waitForTimeout(300)
    expect(await focused(page)).toBe(retry)
    await expect(row(page, retry)).toHaveAttribute('aria-current', 'page')
    await press('ArrowUp', 'src')
    await press('ArrowDown', retry)
    await press('ArrowUp', 'src')
    await press('ArrowUp', `${folder}/tasks.md`)
    await press('ArrowUp', proposal)
    await expect(bar(page)).toHaveText(retry)

    // A Markdown file opens with Space.
    await page.keyboard.press(' ')
    await expect(bar(page)).toHaveText(proposal)
    await page.locator('.doc .row').first().waitFor()
    const top = () => page.locator('.page').evaluate((e) => e.scrollTop)
    const before = await top()
    await press('ArrowDown', `${folder}/tasks.md`)
    await press('ArrowUp', proposal)
    await expect(page.locator('.doc .row:focus')).toHaveCount(0)
    expect(await top()).toBe(before)
    await expect(bar(page)).toHaveText(proposal)
    // Back into the tree with Tab: the current file.
    await press('ArrowDown', `${folder}/tasks.md`)
    await page.keyboard.press('Tab')
    await expect(tree(page).locator(':focus')).toHaveCount(0)
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe(proposal)

    // The letters of cairn keep working in the tree: b, v and t.
    // Return to the tree before the linked heading arrives.
    fake.change((s) => (s.hold = 'design.md'))
    await page.locator('.block').getByRole('link', { name: 'design' }).click()
    await expect(bar(page)).toHaveText(`${folder}/design.md`)
    await row(page, `${folder}/design.md`).focus()
    fake.change((s) => delete s.hold)
    await expect(page.getByRole('heading', { name: 'Waiting time' })).toBeVisible()
    await page.keyboard.press('b')
    await expect(bar(page)).toHaveText(proposal)
    await expect.poll(() => focused(page)).toBe(`${folder}/design.md`)
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText('docs/couriers.md')
    await expect(row(page, proposal)).toHaveClass(/viewed/)
    await row(page, 'docs').focus()
    await page.keyboard.press('t')
    await expect(bar(page)).toHaveText(retry)
    await expect(page.locator('main .thread', { hasText: 'Is 8 enough?' })).toBeFocused()
    expect(fake.writes()).toEqual([])
  })

  test('the keys of the tree are in the Keys panel, and at 900 pixels the panel covers no button', async () => {
    const { page } = await launch(createFake(sample, block()), undefined, { CAIRN_WIDTH: '900', CAIRN_HEIGHT: '900' })
    await open(page)
    await page.getByRole('button', { name: 'Start with 1. delivery/spec.md' }).click()
    await page.locator('.doc .row').first().waitFor()
    await page.getByRole('button', { name: 'Keys', exact: true }).click()
    const panel = page.getByRole('dialog', { name: 'Keys' })
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('In the file tree')
    for (const words of ['Next or previous row', 'Open a folder, or go into it', 'Close a folder, or go to the folder above', 'First or last row', 'Open the file']) await expect(panel).toContainText(words)
    await picture(page, 'keys-900')
    const covered = await page.evaluate(() => {
      const box = document.querySelector('#keys')!.getBoundingClientRect()
      return [...document.querySelectorAll('button')].filter((b) => !b.closest('#keys') && b.checkVisibility()).filter((b) => {
        const r = b.getBoundingClientRect()
        return r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom
      }).map((b) => b.textContent)
    })
    expect(covered).toEqual([])
  })

  test('Switch to the tree, First time, and View is remembered in another merge request', async () => {
    const fake = createFake(sample, block())
    const first = await launch(fake)
    const { page } = first
    await open(page)
    await toFiles(page)
    await expect(page.getByRole('button', { name: 'Reading order', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(tree(page)).toHaveCount(0)
    const numbers = () => page.locator('.rail .file').evaluateAll((all) => Object.fromEntries(all.map((e) => [e.getAttribute('data-path'), e.querySelector('.file-number')!.textContent])))
    const inOrder = await numbers()
    expect(Object.keys(inOrder)).toHaveLength(8)
    await openFile(page, 'retry.ts')
    await toTree(page)
    expect(await numbers()).toEqual(inOrder)
    await expect(bar(page)).toHaveText(retry)
    await expect(row(page, retry)).toHaveAttribute('aria-current', 'page')
    await expect(row(page, retry)).toHaveAttribute('tabindex', '0')
    await close(first.app)

    // The choice is for every merge request on this computer.
    const again = await launch(fake, first.at)
    fake.change((s) => {
      s.mr.iid = 13
      s.mr.title = 'Print labels for parcels'
    })
    await again.page.getByLabel('Link to a merge request').fill(link.replace(/12$/, '13'))
    await again.page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(again.page.locator('h1')).toContainText('Print labels for parcels')
    await toFiles(again.page)
    await expect(tree(again.page)).toBeVisible()
    await expect(again.page.getByRole('button', { name: 'File tree', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })

  test('Not explained in the tree, and Problems with the reading order in the tree', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await toTree(page)
    await expect(row(page, `${folder}/design.md`)).toContainText('not explained')
    await expect(tree(page).getByRole('treeitem', { name: /design\.md new not explained/ })).toBeVisible()
    await expect(row(page, `${folder}/specs/delivery/spec.md`)).not.toContainText('not explained')
    const problems = page.locator('.rail .order-problems')
    await expect(problems).toContainText('2 steps of the reading order were skipped')
    expect((await problems.boundingBox())!.y).toBeLessThan((await tree(page).boundingBox())!.y)
    // The reading order says it on the row too.
    await page.getByRole('button', { name: 'Reading order', exact: true }).click()
    await expect(file(page, 'design.md')).toContainText('not explained')
    await expect(file(page, 'retry.ts')).not.toContainText('not explained')
  })

  test('Next file in the tree, and Open file in a closed folder by v, Continue at and Back', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await toTree(page)
    await folderRow(page, 'src').click()
    await expect(row(page, 'src')).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: /^Conversation/ }).click()
    await page.getByRole('button', { name: 'Start with 1. delivery/spec.md' }).click()
    await expect(bar(page)).toHaveText(`${folder}/specs/delivery/spec.md`)
    // The reading order goes on to retry.ts, not to design.md below it in the tree.
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText(retry)
    await expect(row(page, 'src')).toHaveAttribute('aria-expanded', 'true')
    await expect(row(page, retry)).toHaveAttribute('aria-current', 'page')
    await expect(row(page, retry)).toBeInViewport()

    await folderRow(page, 'src').click()
    await page.getByRole('button', { name: /^Conversation/ }).click()
    await page.getByRole('button', { name: 'Continue at 2. retry.ts' }).click()
    await expect(bar(page)).toHaveText(retry)
    await expect(row(page, 'src')).toHaveAttribute('aria-expanded', 'true')
    await expect(row(page, retry)).toBeInViewport()

    await row(page, proposal).click()
    await page.locator('.block').getByRole('link', { name: 'design' }).click()
    await expect(bar(page)).toHaveText(`${folder}/design.md`)
    await folderRow(page, folder).click()
    await expect(row(page, folder)).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: 'Back to proposal.md' }).click()
    await expect(bar(page)).toHaveText(proposal)
    await expect(row(page, folder)).toHaveAttribute('aria-expanded', 'true')
    await expect(row(page, proposal)).toHaveAttribute('aria-current', 'page')
    await expect(row(page, proposal)).toBeInViewport()
  })

  for (const width of ['900', '1440'])
    test(`Narrow window with the tree, and Hide and show the tree, at ${width} pixels`, async () => {
      const { page } = await launch(createFake(sample, block()), undefined, { CAIRN_WIDTH: width })
      const files = page.getByRole('button', { name: 'Files, 0 of 8 viewed' })
      await open(page)
      await toTree(page)
      await row(page, retry).click()
      await expect(bar(page)).toHaveText(retry)
      // The bar is drawn again when the code has loaded. A button that goes away loses the focus.
      await expect(page.locator('[data-line]').first()).toBeAttached()
      await page.getByRole('button', { name: 'Hide', exact: true }).click()
      await expect(page.locator('.rail')).toHaveCount(0)
      await expect(files).toBeFocused()
      await files.click()
      await expect(tree(page)).toBeVisible()
      await expect(row(page, retry)).toBeFocused()
      await picture(page, `tree-shown-${width}`)
    })

  test('Hide and show the tree: the open file gets the focus, also when the review was drawn again just before the click', async () => {
    const { page } = await launch(createFake(sample, block()))
    // The width of the window, in the hands of the test: a change draws the review again, and not from a click.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window)
      const lists = ((window as any).widths = [] as { matches: boolean; heard: (() => void)[] }[])
      window.matchMedia = (query: string) => {
        if (!query.includes('1201px')) return real(query)
        const list = { matches: true, media: query, heard: [] as (() => void)[], addEventListener: (_: string, hear: () => void) => list.heard.push(hear), removeEventListener() {} }
        lists.push(list)
        return list as unknown as MediaQueryList
      }
    })
    await page.reload()
    await open(page)
    await toTree(page)
    await row(page, retry).click()
    await expect(page.locator('[data-line]').first()).toBeAttached()
    await page.getByRole('button', { name: 'Hide', exact: true }).click()
    await expect(page.locator('.rail')).toHaveCount(0)
    // A slow computer does this by itself: the click comes after the drawing, and before React has run the effects of that drawing.
    await page.evaluate(() => new Promise<void>((done, fail) => {
      const seen = new MutationObserver(() => {
        seen.disconnect()
        document.querySelector<HTMLElement>('.show-files')!.click()
        done()
      })
      seen.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
      for (const list of (window as any).widths) {
        list.matches = false
        for (const hear of list.heard) hear()
      }
      setTimeout(() => fail(new Error('The review was not drawn again')), 5000)
    }))
    await expect(tree(page)).toBeVisible()
    await expect(row(page, retry)).toBeFocused()
  })

  test('Only the changes since your review: the tree holds only those files, and the gone ones stay below it', async () => {
    const first: Files = { 'src/a.ts': { old: 'a\n', new: 'b\n' }, 'src/b.ts': { old: 'a\n', new: 'b\n' }, 'docs/c.md': { new: '# C\n' }, 'src/extra.ts': { new: 'x\n' } }
    const fake = createFake(first)
    fake.decide('requested changes')
    const { 'src/extra.ts': _, ...rest } = first
    fake.push('second', { ...rest, 'src/a.ts': { old: 'a\n', new: 'c\n' } })
    const { page } = await launch(fake)
    await open(page)
    await toTree(page)
    await expect(tree(page).locator('.file')).toHaveCount(3)
    await page.getByRole('button', { name: 'Since your review', exact: true }).click()
    await expect(tree(page).locator('.file')).toHaveCount(1)
    await expect(row(page, 'src/a.ts')).toBeVisible()
    const gone = page.getByRole('region', { name: 'No longer in this merge request' })
    await expect(gone).toContainText('extra.ts')
    expect((await gone.boundingBox())!.y).toBeGreaterThan((await tree(page).boundingBox())!.y)
  })

  test('Stored version without a connection: both views work with the files of that version', async () => {
    const fake = createFake(sample, block())
    const first = await launch(fake)
    await open(first.page)
    await toTree(first.page)
    await row(first.page, retry).click()
    await expect(first.page.locator('[data-line]').first()).toBeAttached()
    await close(first.app)
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(page.getByRole('alert')).toContainText('You read the version of')
    await expect(tree(page).locator('.file')).toHaveCount(8)
    await expect(row(page, retry)).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: 'Reading order', exact: true }).click()
    await expect(page.locator('.rail .file')).toHaveCount(8)
    await expect(file(page, 'retry.ts')).toHaveAttribute('aria-current', 'page')
    await toTree(page)
    await row(page, `${folder}/design.md`).click()
    await expect(page.getByText('needs a connection')).toBeVisible()
  })

  const five: Files = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((n) => [`src/delivery/${n}.go`, { old: `// ${n}\nsend()\n`, new: `// ${n}\nsend(8, '${n}')\n` }]))
  const delivery = 'src/delivery'
  const tick = (page: Page) => folderRow(page, delivery).locator('.folder-count svg')
  const loaded = (page: Page) => expect(page.locator('[data-line]').first()).toBeAttached()

  test('Count in a folder, Folder fully viewed, File changed after viewing in a folder, and Threads in a closed folder', async () => {
    const files: Files = { ...five, 'README.md': { new: '# Parcels\n' } }
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(...['a', 'b', 'c'].map((n) => discussion(people.sam, `Why ${n}?`, fake.position(`${delivery}/${n}.go`, { new_line: 2 })))))
    const { page } = await launch(fake)
    await open(page)
    await toTree(page)
    await row(page, `${delivery}/a.go`).click()
    await loaded(page)
    await page.keyboard.press('v')
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText(`${delivery}/c.go`)
    await expect(folderRow(page, delivery)).toContainText('2 of 5 viewed')
    await expect(tick(page)).toHaveCount(0)
    for (let i = 0; i < 3; i++) await page.keyboard.press('v')
    await expect(bar(page)).toHaveText('README.md')
    await expect(folderRow(page, delivery)).toContainText('5 of 5 viewed')
    await expect(tick(page)).toHaveCount(1)

    // A new commit changes c.go.
    fake.push('newer', { ...files, [`${delivery}/c.go`]: { old: '// c\nsend()\n', new: '// c\nsend(9)\n' } })
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(folderRow(page, delivery)).toContainText('4 of 5 viewed')
    await expect(tick(page)).toHaveCount(0)

    // A pending comment and three open threads, in a closed folder.
    await row(page, `${delivery}/d.go`).click()
    await loaded(page)
    await page.locator('[data-additions] [data-column-number="2"], [data-unified] [data-column-number="2"]:not([data-line-type="change-deletion"])').click()
    await page.keyboard.type('Is 8 right?')
    await page.getByRole('button', { name: 'Add to review', exact: true }).click()
    await expect(page.locator('main .pending', { hasText: 'Is 8 right?' })).toBeVisible()
    await expect(folderRow(page, delivery)).not.toContainText('Pending')
    await folderRow(page, delivery).click()
    await expect(row(page, delivery)).toHaveAttribute('aria-expanded', 'false')
    await expect(folderRow(page, delivery).locator('.count')).toHaveText('Open threads: 3')
    await expect(folderRow(page, delivery)).toContainText('Pending')
    await expect(tree(page).getByRole('treeitem', { name: 'delivery, 4 of 5 viewed, 3 open threads, Pending' })).toBeVisible()
    await picture(page, 'closed-folder')
  })

  test('Incomplete file list in the tree: no folder gets a tick, and the list says it is not complete', async () => {
    const fake = createFake({ 'docs/a.md': { new: '# A\n' } })
    fake.change((s) => (s.mr.changes_count = '1000+'))
    const { page } = await launch(fake)
    await open(page)
    await toTree(page)
    await row(page, 'docs/a.md').click()
    await page.getByRole('button', { name: 'Viewed', exact: true }).click()
    // After the last file the conversation is there.
    await expect(card(page)).toBeVisible()
    await toFiles(page)
    await expect(folderRow(page, 'docs')).toContainText('1 of 1 viewed')
    await expect(folderRow(page, 'docs').locator('.folder-count svg')).toHaveCount(0)
    await expect(page.locator('.rail')).toContainText('This list is not complete.')
  })

  test('Strange folder name: a folder named <b> and a file name of 200 letters are plain text, cut, with the full path', async () => {
    const long = `docs/${'parcel'.repeat(33)}ab.md`
    const { page, app } = await launch(createFake({ 'src/<b>/x.ts': { new: 'x\n' }, [long]: { new: '# Long\n' } }))
    await open(page)
    await toTree(page)
    await expect(folderRow(page, 'src/<b>')).toContainText('src/<b>')
    await expect(folderRow(page, 'src/<b>')).toHaveAttribute('title', 'src/<b>')
    await expect(tree(page).locator('b')).toHaveCount(0)
    const name = row(page, long).locator('.name')
    await expect(name).toHaveText(long.slice(5))
    await expect(row(page, long)).toHaveAttribute('title', long)
    expect(await name.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
    expect((await row(page, long).boundingBox())!.width).toBeLessThanOrEqual((await tree(page).boundingBox())!.width)
    expect(await page.title()).toBe('cairn')
    expect(await outside(app)).toEqual([])
  })

  test('First look: a merge request of 50 files or fewer opens every folder', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await toTree(page)
    expect(await expanded(page)).toEqual(['docs', folder, `${folder}/specs/delivery`, 'src'])
    await expect(tree(page).locator('[aria-expanded="false"]')).toHaveCount(0)
  })

  test('Large merge request in the tree, Closed folder stays closed, and switching takes less than 100 ms', async () => {
    const fake = createFake(large)
    const first = await launch(fake)
    let { page } = first
    await open(page)
    await expect(page.getByRole('button', { name: 'Start with 1. proposal.md' })).toBeVisible()
    await toTree(page)
    // The folders of the file that opens, which is also the first one that is not viewed.
    expect(await expanded(page)).toEqual(['openspec/changes/retry-parcels'])
    await expect(tree(page).locator('[aria-expanded]')).toHaveCount(7)
    await folderRow(page, 'src').click()
    await folderRow(page, 'src/labels').click()
    await row(page, 'src/labels/label-03.go').click()
    await expect(bar(page)).toHaveText('src/labels/label-03.go')
    await close(first.app)

    // With a file open: only its folders.
    page = (await launch(fake, first.at)).page
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(bar(page)).toHaveText('src/labels/label-03.go')
    expect(await expanded(page)).toEqual(['src', 'src/labels'])
    await folderRow(page, 'web/screens').click()
    await folderRow(page, 'src/labels').click()
    await row(page, 'web/screens/screen-02.tsx').click()
    await expect(bar(page)).toHaveText('web/screens/screen-02.tsx')
    expect(await expanded(page)).toEqual(['src', 'web/screens'])
    await page.keyboard.press('v')
    await expect(bar(page)).toHaveText('web/screens/screen-03.tsx')
    expect(await expanded(page)).toEqual(['src', 'web/screens'])

    const times = await page.evaluate(async () => {
      const button = (name: string) => [...document.querySelectorAll<HTMLElement>('.rail-head .seg button')].find((b) => b.textContent === name)!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const all: Record<string, number[]> = { 'File tree': [], 'Reading order': [] }
      for (let i = 0; i < 10; i++) for (const name of ['Reading order', 'File tree']) {
        const from = performance.now()
        button(name).click()
        await frame()
        await frame()
        all[name].push(performance.now() - from)
      }
      return all
    })
    const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
    console.log(`Switch views with 87 files: to the tree ${times['File tree'].map(Math.round).join(', ')} ms, median ${Math.round(median(times['File tree']))} ms; to the reading order ${times['Reading order'].map(Math.round).join(', ')} ms, median ${Math.round(median(times['Reading order']))} ms`)
    expect(median(times['File tree'])).toBeLessThan(100)
    expect(median(times['Reading order'])).toBeLessThan(100)
    await expect(tree(page)).toBeVisible()
  })
})

test.describe('File tree in the running app', () => {
  const tree = (page: Page) => page.getByRole('tree', { name: 'File tree' })
  const path = (page: Page) => page.locator('.sheet-head .path')
  const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest('[role="treeitem"]')?.getAttribute('data-path'))

  test('every file of the sample opens in the tree with only the keyboard, with a visible focus ring', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await expect(page.getByLabel('Link to a merge request')).toBeFocused()
    await page.keyboard.type(link)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('conversation')).toBeVisible()
    for (const button of ['Files 8', 'File tree']) {
      for (let i = 0; i < 40 && (await page.evaluate(() => document.activeElement?.textContent)) !== button; i++) await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
    }
    await expect(tree(page)).toBeVisible()
    // Hide, then the line of the folded card "No reading order", then the tree. "Get the skill" is not in between while the card is folded.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Home')
    expect(await focused(page)).toBe('docs')
    await picture(page, 'focus-on-folder')
    const opened: string[] = []
    for (let i = 0; i < 12; i++) {
      const at = (await focused(page))!
      if (await tree(page).locator(`[data-path="${at}"]`).evaluate((e) => e.classList.contains('file'))) {
        await page.keyboard.press('Enter')
        await expect(path(page)).toHaveText(at)
        opened.push(at)
        if (opened.length === 1) await picture(page, 'focus-on-file')
      }
      await page.keyboard.press('ArrowDown')
    }
    expect(opened.sort()).toEqual(Object.keys(sample).sort())
    expect(fake.writes()).toEqual([])
  })

  for (const [name, files, description] of [['8 files', sample, block()], ['87 files', large, '']] as const)
    for (const width of ['1440', '900'])
      // At 900 pixels the list is 220 pixels wide: the three buttons need about 240, so they take two lines there (task 2.8 stays open).
      test(`both views of ${name} at ${width} pixels, ${width === '1440' ? 'with the head of the list on one line' : 'with every button on one line of text'}`, async () => {
        const { page } = await launch(createFake(files, description), undefined, { CAIRN_WIDTH: width })
        await open(page)
        await page.getByRole('button', { name: /^Start with 1\./ }).click()
        if (width === '900') await page.getByRole('button', { name: /^Files, 0 of \d+ viewed$/ }).click()
        await expect(page.locator('.rail [aria-current="page"]')).toBeVisible()
        for (const view of ['Reading order', 'File tree']) {
          await page.getByRole('button', { name: view, exact: true }).click()
          const tops = await page.locator('.rail-head button').evaluateAll((all) => all.map((b) => [b.getBoundingClientRect().top, b.getBoundingClientRect().height]))
          expect(tops).toHaveLength(3)
          // The middle: the choice has an edge around its buttons, so these start one pixel lower than Hide.
          if (width === '1440') expect(new Set(tops.map(([top, height]) => top + height / 2)).size, 'one line').toBe(1)
          expect(tops.every(([, height]) => height < 40), 'no button wraps its words').toBe(true)
          await picture(page, `${view === 'File tree' ? 'tree' : 'order'}-${name.split(' ')[0]}-${width}`)
        }
      })

  test('2 of 5 viewed in a folder stays after a restart, and nothing is written to GitLab', async () => {
    const fake = createFake(large)
    const first = await launch(fake)
    await open(first.page)
    await toFiles(first.page)
    await first.page.getByRole('button', { name: 'File tree', exact: true }).click()
    await first.page.getByRole('treeitem', { name: /^src,/ }).locator('> .folder-row').click()
    await first.page.getByRole('treeitem', { name: /^delivery,/ }).locator('> .folder-row').click()
    await tree(first.page).locator('[data-path="src/delivery/courier.go"]').click()
    await first.page.keyboard.press('v')
    await first.page.keyboard.press('v')
    await expect(path(first.page)).toHaveText('src/delivery/retry/limit.go')
    await close(first.app)
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(path(page)).toHaveText('src/delivery/retry/limit.go')
    await expect(tree(page).getByRole('treeitem', { name: 'delivery, 2 of 5 viewed' })).toBeVisible()
    await expect(tree(page).locator('[data-path="src/delivery"] > .folder-row')).toContainText('2 of 5 viewed')
    await picture(page, 'two-of-five-after-restart')
    expect(fake.writes()).toEqual([])
  })
})
