import { expect, test, type Page } from '@playwright/test'
import { newFolder, outside, start, type Run } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { folder, sample } from './sample'
import { change, delta, deltaSpec, repository, specChange } from './spec-sample'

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

const runs: Run[] = []
const launch = async (fake: Fake, at = newFolder(), env = {}) => {
  const run = await start(at, fake, env)
  runs.push(run)
  return { ...run, at }
}
test.afterEach(async () => {
  for (const { app } of runs.splice(0)) await app.close().catch(() => {})
})
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}
const names = (page: Page) => page.locator('.file .name').allTextContents()
const file = (page: Page, name: string) => page.locator('.file', { hasText: name })
const here = (page: Page) => page.locator('.file[aria-current="page"] .name')
const viewed = (page: Page) => page.locator('.file.viewed .name').allTextContents()
const card = (page: Page) => page.getByTestId('conversation').getByRole('region', { name: 'Reading order' })
const next = (page: Page) => page.getByRole('button', { name: 'Viewed, next' }).click()

test.describe('Order from the description', () => {
  test('Block with steps, Who wrote it, and Level is shown', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await expect(card(page)).toContainText('from the description · 0 of 8 viewed · 2 high · 2 skipped')
    await expect(page.getByTestId('conversation')).not.toContainText('A parcel could be sent twice')
    // The order of the block goes before our own groups.
    expect((await names(page)).slice(0, 4)).toEqual(['delivery/spec.md', 'retry.ts', 'proposal.md', 'couriers.md'])
    expect(await page.locator('.file .level').allTextContents()).toEqual(['high', 'high', 'low', 'skip'])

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
    await file(page, 'retry.ts').click()
    await expect(page.getByRole('note')).toHaveText(/high.*Line 1.*from the description.*A parcel could be sent twice/s)
  })
  test('File that is not in the block', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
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
  test('Lines that do not exist', async () => {
    const { page } = await launch(createFake(sample, block()))
    await open(page)
    await file(page, 'proposal.md').click()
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
    await look(block().replace('cairn:v1', 'cairn:v2'), 'another version', 'made by cairn')
    expect((await names(page))[0]).toBe('proposal.md')
  })
  test('a hostile reason is only text', async () => {
    const reason = '<img src=x onerror="document.title=1"> [a](javascript:alert(1)) ![b](https://example.com/b.png) <script>document.title=2</script>'
    const { page, app } = await launch(createFake(sample, block(sha('head'), [`1. **high** \`${spec}:${limit}\`: ${reason}`])))
    await open(page)
    await file(page, 'spec.md').click()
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
    await file(page, 'retry.ts').click()
    await expect(page.getByText(`written for commit ${sha('head').slice(0, 8)}. 2 commits are newer`)).toBeVisible()
    expect((await names(page))[0]).toBe('delivery/spec.md')
  })
  test('Commit is gone after a rebase', async () => {
    const { page } = await launch(createFake(sample, block(sha('gone'))))
    await open(page)
    await expect(page.getByText('no longer in this branch, so the order may be outdated')).toBeVisible()
  })
})

test.describe('Viewed files', () => {
  test('Viewed and next, Earlier file left unread, and All files viewed', async () => {
    const fake = createFake(sample, block())
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Why?', fake.position(spec, { new_line: limit }))))
    const { page } = await launch(fake)
    await open(page)
    const order = await names(page)
    // Looking at a file does not mark it.
    await file(page, 'spec.md').click()
    await file(page, 'retry.ts').click()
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
    await file(page, 'spec.md').click()
    await page.keyboard.press('v')
    await expect(here(page)).toHaveText('retry.ts')
    expect(await viewed(page)).toEqual(['delivery/spec.md'])
    await file(page, 'spec.md').click()
    await page.getByRole('button', { name: 'Mark as not viewed' }).click()
    expect(await viewed(page)).toEqual([])
    await expect(page.getByRole('button', { name: 'Viewed, next' })).toBeVisible()
  })
  test('Incomplete file list', async () => {
    const fake = createFake({ 'a.md': { new: 'a\n' } })
    fake.change((s) => (s.mr.changes_count = '1000+'))
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'a.md').click()
    await page.getByRole('button', { name: 'Viewed', exact: true }).click()
    await expect(card(page)).toContainText('The list is not complete')
    await expect(page.getByText(/viewed all/)).toHaveCount(0)
  })
  test('Continue later', async () => {
    const fake = createFake(sample, block())
    const first = await launch(fake)
    await open(first.page)
    await file(first.page, 'spec.md').click()
    await next(first.page)
    await next(first.page)
    await expect(here(first.page)).toHaveText('proposal.md')
    await first.page.getByRole('button', { name: /^Conversation/ }).click()
    await first.app.close()
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(page.locator('.file.viewed .name')).toHaveText(['delivery/spec.md', 'retry.ts'])
    await page.getByRole('button', { name: 'Continue at 3. proposal.md' }).click()
    await expect(here(page)).toHaveText('proposal.md')
  })
  test('File changed after viewing, Rebase without changes, and File is gone', async () => {
    const fake = createFake(sample, block())
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md').click()
    await next(page)
    await next(page)
    await expect(here(page)).toHaveText('proposal.md')
    const { [`${folder}/proposal.md`]: _, ...rest } = sample
    fake.push('newer', { ...rest, 'src/retry.ts': { ...sample['src/retry.ts'], new: 'export const attempts = 9\n' } } as Files)
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(page.getByTestId('conversation')).toBeVisible()
    expect(await viewed(page)).toEqual(['delivery/spec.md'])
    await expect(page.getByRole('button', { name: 'Continue at 2. retry.ts' })).toBeVisible()
    await file(page, 'retry.ts').click()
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
    await file(page, 'pickup-points/spec.md').click()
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
    await file(page, 'pickup-points/spec.md').click()
    await page.locator('.notes').first().getByRole('link', { name: 'docs/RULES.md' }).click()
    await expect(path(page)).toHaveText('docs/RULES.md')
    await expect(page.locator('.sheet-head')).toContainText('Not changed')
    await expect(page.locator('.sheet-head')).not.toContainText('Not explained')
    await expect(page.locator('.sheet-head').getByRole('button', { name: /Viewed/ })).toHaveCount(0)
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('docs/RULES.md')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.rail')).toContainText('0 of 6 viewed')

    // Looking something up does not change where the user goes on, also after a restart.
    await first.app.close()
    const again = (await launch(fake, first.at, width)).page
    await again.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(path(again)).toHaveText('docs/RULES.md')
    await again.getByRole('button', { name: /^Conversation/ }).click()
    await expect(again.getByRole('button', { name: 'Continue at 2. pickup-points/spec.md' })).toBeVisible()
  })

  test('a path, back with the key, and then viewed', async () => {
    const { page } = await launch(setup(), undefined, width)
    await open(page)
    await file(page, 'proposal.md').click()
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
    await file(page, 'lockers.ts').click()
    const reason = page.getByRole('note').filter({ hasText: 'Reason 17,' })
    await reason.getByRole('link', { name: 'docs/HELP.md' }).scrollIntoViewIfNeeded()
    const top = () => page.locator('.page').evaluate((e) => e.scrollTop)
    const before = await top()
    expect(before).toBeGreaterThan(100)
    await reason.getByRole('link', { name: 'docs/HELP.md' }).click()
    await expect(path(page)).toHaveText('docs/HELP.md')
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText('src/lockers.ts')
    expect(Math.abs((await top()) - before)).toBeLessThan(2)
  })
})
