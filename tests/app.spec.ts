import { expect, test, type Page } from '@playwright/test'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { newFolder, outside, start, type Run } from './app'
import { createFake, discussion, link, people, sha, type Fake } from './fake-gitlab'
import { description, folder, largeFile, sample } from './sample'

const spec = `${folder}/specs/delivery/spec.md`
const runs: Run[] = []
const launch = async (fake: Fake | undefined, at = newFolder(), env = {}) => {
  const run = await start(at, fake, env)
  runs.push(run)
  return { ...run, at }
}
test.afterEach(async () => {
  for (const { app } of runs.splice(0)) await app.close().catch(() => {})
})

const open = async (page: Page, address = link) => {
  await page.getByLabel('Link to a merge request').fill(address)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
}
const file = async (page: Page, name: string) => {
  await page.locator('.file', { hasText: name }).click()
  await page.locator('.doc .row').first().waitFor()
}
const row = (page: Page, text: string) => page.locator('.row', { has: page.locator('.block', { hasText: text }) }).first()
const field = (page: Page) => page.getByRole('textbox', { name: /Comment on|Answer|General/ })
const send = (page: Page) => page.getByRole('button', { name: 'Send', exact: true }).click()
/** The height of words on the screen. */
const height = (page: Page, text: string) => page.locator('.block', { hasText: text }).first().evaluate((e) => e.getBoundingClientRect().top)
const notes = (fake: Fake) => fake.state.discussions.map((d) => d.notes[0])

test.describe('open', () => {
  test('a wrong link keeps the text, and a right link opens the conversation', async () => {
    const fake = createFake(sample, description)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Good idea.')))
    const { page, at } = await launch(fake)
    await expect(page.getByText('will come back here')).toBeVisible()
    await open(page, 'hello')
    await expect(page.getByRole('alert')).toContainText('not a link to a merge request')
    await expect(page.getByLabel('Link to a merge request')).toHaveValue('hello')
    await open(page, link.replace('/12', '/99'))
    await expect(page.getByRole('alert')).toContainText('no access')
    await open(page)
    const talk = page.getByTestId('conversation')
    await expect(talk).toContainText('Please read the spec first')
    await expect(talk).toContainText('Good idea.')
    await expect(talk).not.toContainText('must not be shown')
    expect(await page.locator('.file .file-name > span:first-child').allTextContents()).toEqual(['proposal.md', 'delivery/spec.md', 'design.md', 'tasks.md', 'by-hand.md', 'couriers.md', 'queue.png', 'retry.ts'])
    await page.getByRole('button', { name: 'Merge requests' }).click()
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(talk).toBeVisible()
    expect(fake.writes()).toEqual([])
    expect(statSync(join(at, 'cairn.db')).mode & 0o777).toBe(0o600)
  })
  test('without glab, and without a login', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake, undefined, { CAIRN_GLAB: '/nowhere/glab' })
    await open(page)
    await expect(page.getByRole('alert')).toContainText('brew install glab')
    await expect(page.getByLabel('Link to a merge request')).toHaveValue(link)
    fake.change((s) => (s.faults = [{ match: '', times: 4, act: 401 }, { match: 'user', times: 1, act: 401 }]))
    const other = await launch(fake)
    await open(other.page)
    await expect(other.page.getByRole('alert')).toContainText('glab auth login --hostname gitlab.example.com')
    fake.change((s) => (s.faults = []))
    await other.page.getByRole('button', { name: 'Check again' }).click()
    await expect(other.page.getByTestId('conversation')).toBeVisible()
  })
  test('a link to a comment goes to that comment', async () => {
    const fake = createFake(sample)
    const d = discussion(people.sam, 'Look at the label', fake.position(spec, { old_line: 17, new_line: 22 }))
    fake.change((s) => s.discussions.push(d))
    const { page } = await launch(fake)
    await open(page, `${link}#note_${d.notes[0].id}`)
    await expect(page.locator('.thread', { hasText: 'Look at the label' })).toBeFocused()
    await expect(row(page, 'Requirement: Label')).toBeInViewport()
  })
  test('without a connection, the stored version opens and says so', async () => {
    const fake = createFake(sample)
    const first = await launch(fake)
    await open(first.page)
    await file(first.page, 'spec.md')
    await first.app.close()
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(page.getByRole('alert')).toContainText('You read the version of')
    await expect(row(page, 'at most 8 times')).toBeVisible()
    await page.locator('.file', { hasText: 'design.md' }).click()
    await expect(page.getByText('needs a connection')).toBeVisible()
  })
})

test.describe('read', () => {
  test('everything on a page is drawn, and nothing in it runs or goes outside', async () => {
    const { page, app } = await launch(createFake(sample))
    await open(page)
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await expect(page.locator('table')).toContainText('14 minutes')
    await expect(page.locator('pre span[style]').first()).toBeAttached()
    await expect(page.getByAltText('The queue screen')).toBeVisible()
    await expect(page.getByText('<script>document.title')).toBeVisible()
    await expect(page.getByRole('link', { name: 'A bad link' })).toHaveCount(0)
    await page.getByRole('link', { name: 'good link' }).evaluate((e) => e.getAttribute('href'))
    expect(await page.title()).toBe('cairn')
    expect(await outside(app)).toEqual([])
    expect(await page.evaluate(() => fetch('https://example.com').then(() => 'open', () => 'closed'))).toBe('closed')
    expect(await page.evaluate(() => [typeof (globalThis as any).require, typeof (globalThis as any).process])).toEqual(['undefined', 'undefined'])
    await page.getByRole('button', { name: 'Load it from pictures.example.net' }).click()
    await expect(page.getByText('This picture did not load.')).toBeVisible()
    await file(page, 'proposal.md')
    await expect(page.locator('table.front')).toContainText('team-delivery')
    await page.getByRole('link', { name: 'design' }).click()
    await expect(row(page, 'Waiting time')).toBeFocused()
  })
  test('changes in the margin, with the old words', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await file(page, 'spec.md')
    const limit = page.locator('.row.changed').first()
    await expect(limit).toHaveAccessibleName('Changed block, line 5')
    await limit.locator('.bar').click()
    await expect(limit.locator('del')).toHaveText(['1', 'time'])
    await expect(page.locator('.row.new')).toHaveCount(3)
    await page.getByRole('button', { name: 'Show old text' }).click()
    await expect(page.locator('.row.changed:not(:has(ins))')).toHaveCount(0)
    for (const [name, words] of [['by-hand.md', 'Deleted file'], ['couriers.md', 'Was docs/partners.md'], ['proposal.md', 'New file']] as const) {
      await file(page, name)
      await expect(page.locator('.legend')).toContainText(words)
      await expect(page.locator('.bar')).toHaveCount(0)
    }
    await page.locator('.file', { hasText: 'retry.ts' }).click()
    await expect(page.locator('.sheet-head').getByRole('button', { name: 'Open in GitLab' })).toBeVisible()
  })
  test('a broken diagram shows its source, and the next one still works', async () => {
    const { page } = await launch(createFake({ 'a.md': { new: '# A\n\n```mermaid\nflowchart LR\n  A --> [\n```\n\n```mermaid\nflowchart LR\n  A["<img src=https://x.example.net/y.png onerror=alert(1)>"] --> B\n```\n' } }))
    await open(page)
    await file(page, 'a.md')
    await expect(page.getByText('This diagram has an error')).toBeVisible()
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    expect(await outside(runs[0].app)).toEqual([])
  })
})

test.describe('threads', () => {
  const full = () => {
    const fake = createFake(sample)
    fake.change((s) => s.discussions.push(
      discussion(people.sam, 'First', fake.position(spec, { new_line: 5 })),
      discussion(people.sam, 'Second', fake.position(spec, { new_line: 5 })),
      discussion(people.sam, 'On old text', fake.position(spec, { old_line: 5 })),
      discussion(people.sam, 'Unchanged line', fake.position(spec, { old_line: 17, new_line: 22 })),
      discussion(people.sam, 'Two blocks', fake.position(spec, { new_line: 11, line_range: { start: { new_line: 10 }, end: { new_line: 11 } } })),
      discussion(people.sam, 'Done already', fake.position(spec, { new_line: 15 }), { resolved: true, resolved_by: people.robin }),
      discussion(people.sam, 'Whole file', fake.position(spec, { position_type: 'file' })),
      discussion(people.sam, 'From another version', fake.position(spec, { new_line: 3 }, sha('gone'))),
      discussion(people.sam, 'File is gone', fake.position('docs/gone.md', { new_line: 3 })),
      discussion(people.sam, 'On code', fake.position('src/retry.ts', { new_line: 1 })),
    ))
    return fake
  }
  test('every thread has a place', async () => {
    const { page } = await launch(full())
    await open(page)
    await expect(page.getByTestId('conversation').locator('.thread')).toContainText(['File is gone'])
    await expect(page.locator('.file', { hasText: 'spec.md' }).locator('.count')).toContainText('7')
    await file(page, 'spec.md')
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText(['First', 'Second', 'On old text'])
    await expect(row(page, 'Requirement: Label').locator('.thread')).toContainText('Unchanged line')
    await expect(row(page, 'kept for 30 days').locator('.thread')).toContainText('On 2 blocks')
    await expect(page.locator('.above .thread')).toContainText(['Whole file', 'From another version'])
    const done = page.locator('.thread', { hasText: 'Done already' })
    await expect(done.locator('.comment')).toHaveCount(0)
    await done.getByRole('button').click()
    await expect(done.getByRole('button', { name: 'Reopen' })).toBeVisible()
    await page.locator('.file', { hasText: 'retry.ts' }).click()
    await expect(page.locator('.thread')).toContainText('On code')
  })
  test('cards beside each other never overlap, and go below the text in a narrow window', async () => {
    const { page } = await launch(full(), undefined, { CAIRN_WIDTH: '1440' })
    await open(page)
    await file(page, 'spec.md')
    const boxes = async () => (await page.locator('.doc .thread').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()))) as DOMRect[]
    const wide = await boxes()
    for (let i = 1; i < wide.length; i++) expect(wide[i].top).toBeGreaterThanOrEqual(wide[i - 1].bottom)
    const text = (await row(page, 'at most 8 times').locator('.block').boundingBox())!
    expect(wide[0].left).toBeGreaterThan(text.x + text.width)
    const before = await height(page, 'Scenario: The courier stays down')
    await page.evaluate(() => getSelection()?.removeAllRanges())
    await page.setViewportSize({ width: 900, height: 900 }).catch(() => {})
    await runs[0].app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 900))
    await expect.poll(async () => (await boxes())[0].left).toBeLessThan(text.x + 100)
    expect(before).toBeGreaterThan(0)
  })
  test('answer, resolve and reopen', async () => {
    const fake = full()
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    const card = page.locator('.thread', { hasText: 'First' })
    await card.getByRole('button', { name: 'Answer' }).click()
    await expect(field(page)).toBeFocused()
    await page.keyboard.type('My answer')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(card.locator('.comment')).toHaveCount(2)
    await card.getByRole('button', { name: 'Resolve', exact: true }).click()
    await expect(card.locator('.comment')).toHaveCount(0)
    await card.getByRole('button').click()
    await card.getByRole('button', { name: 'Reopen' }).click()
    await expect(card.getByRole('button', { name: 'Resolve', exact: true })).toBeVisible()
    expect(fake.state.discussions[0].notes.map((n: any) => [n.body, n.resolved])).toEqual([['First', false], ['My answer', false]])
    expect(fake.writes().map((w) => w.method)).toEqual(['POST', 'PUT', 'PUT'])
  })
})

test.describe('comment', () => {
  test('on a block, with the button in the margin and with the key', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').hover()
    await page.getByRole('button', { name: 'Comment on this block' }).click()
    await page.keyboard.type('Changed')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    await row(page, 'Requirement: Label').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Not changed c j k')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(2)
    // A second thread at the same place.
    await row(page, 'Requirement: Label').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Again')
    await send(page)
    await expect(row(page, 'Requirement: Label').locator('.thread')).toHaveCount(2)
    expect(notes(fake)).toMatchObject([
      { body: 'Changed', position: { new_line: 5, old_line: null } },
      { body: 'Not changed c j k', position: { new_line: 22, old_line: 17 } },
      { body: 'Again', position: { new_line: 22, old_line: 17 } },
    ])
  })
  test('on several blocks, on selected words, on lines of code and on removed text', async () => {
    const fake = createFake({ ...sample, 'a.md': { old: '# A\n\nGone for ever and ever.\n\nStays.\n', new: '# A\n\nStays.\n' } })
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'GIVEN a courier').locator('.block').click()
    await row(page, 'kept for 30 days').locator('.block').click({ modifiers: ['Shift'] })
    await expect(page.locator('.row.chosen')).toHaveCount(3)
    await page.keyboard.press('c')
    await page.keyboard.type('Three')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    const select = (text: string, words: string) => page.locator('.block', { hasText: text }).first().evaluate((block, words) => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let all = ''
      const nodes: [Text, number][] = []
      while (walker.nextNode()) (nodes.push([walker.currentNode as Text, all.length]), (all += walker.currentNode.textContent))
      const from = all.indexOf(words)
      const at = (n: number) => nodes.filter(([, s]) => s <= n).pop()!
      range.setStart(at(from)[0], from - at(from)[1])
      range.setEnd(at(from + words.length - 1)[0], from + words.length - at(from + words.length - 1)[1])
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
    }, words)
    await select('double the wait', 'after every failed')
    await page.keyboard.press('c')
    await page.keyboard.type('Words')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(2)
    await file(page, 'design.md')
    await expect(page.locator('pre span[style]').first()).toBeAttached()
    await select('waitBefore', 'if (attempt <= 1) return 0\n  return 2')
    await page.keyboard.press('c')
    await page.keyboard.type('Code')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    await file(page, 'a.md')
    await row(page, 'Removed: Gone for ever').locator('.bar').click()
    await row(page, 'Gone for ever').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Old')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    const code = fake.state.texts[sha('head')][`${folder}/design.md`].split('\n').findIndex((l) => l.includes('if (attempt')) + 1
    expect(notes(fake)).toMatchObject([
      { body: 'Three', position: { new_line: 11, line_range: { start: { old_line: 9, new_line: 9 }, end: { new_line: 11 } } } },
      { body: '> after every failed\n\nWords', position: { new_line: 15 } },
      { body: expect.stringContaining('Code'), position: { new_line: code + 1, line_range: { start: { new_line: code } } } },
      { body: 'Old', position: { old_line: 3, new_line: null } },
    ])
  })
  test('in general', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await page.getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('/close this')
    await send(page)
    await expect(page.locator('.thread')).toContainText('/close this')
    expect(notes(fake)).toMatchObject([{ body: '\\/close this' }])
  })
  test('a file that is too large: the user knows it, and cairn shows it at the lines', async () => {
    const fake = createFake({ 'docs/large.md': { new: largeFile(300_000) } })
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'large.md')
    await row(page, 'keep parcel 7 ').locator('.block').click()
    await page.keyboard.press('c')
    await expect(page.locator('.notice')).toContainText('It will show this comment at the file')
    await page.keyboard.type('Why 7?')
    await send(page)
    const card = row(page, 'keep parcel 7 ').locator('.thread')
    await expect(card).toContainText('Why 7?')
    await expect(card).not.toContainText('cairn:lines')
    const [note] = notes(fake)
    const line = fake.state.texts[sha('head')]['docs/large.md'].split('\n').findIndex((l) => l.includes('keep parcel 7 ')) + 1
    expect(note.position).toMatchObject({ position_type: 'file', new_path: 'docs/large.md' })
    expect(note.body).toContain(`<!-- cairn:lines ${line} -->\n\`docs/large.md:${line}\`\n\n> The system SHALL keep parcel 7`)
    await app.close()
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(row(again.page, 'keep parcel 7 ').locator('.thread')).toContainText('Why 7?')
  })
  test('a refused line: only after the user agrees, it goes to the whole file', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why?')
    fake.change((s) => s.diffs.forEach((d) => (d.too_large = true)))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('You can send it to the whole file')
    expect(fake.state.discussions).toEqual([])
    await page.getByRole('button', { name: 'Send to the whole file' }).click()
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText('Why?')
    expect(notes(fake)).toMatchObject([{ position: { position_type: 'file' } }])
  })
})

test.describe('text is never lost', () => {
  test('a click, another file, a failed send and a restart', async () => {
    const fake = createFake(sample)
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Half a sen')
    await row(page, 'Scenario: The third').locator('.block').click()
    await expect(field(page)).toHaveValue('Half a sen')
    await file(page, 'tasks.md')
    await expect(page.locator('.file', { hasText: 'spec.md' })).toContainText('Not sent')
    await file(page, 'spec.md')
    await expect(field(page)).toHaveValue('Half a sen')
    await field(page).focus()
    await page.keyboard.press('Escape')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.getByRole('button', { name: /Half a sen/ }).click()
    await expect(field(page)).toHaveValue('Half a sen')
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 403 }]))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('not allowed')
    await field(page).fill('Half a sentence')
    // As a crash would do it.
    await page.waitForTimeout(100)
    app.process().kill('SIGKILL')
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(field(again.page)).toHaveValue('Half a sentence')
    await send(again.page)
    await expect(row(again.page, 'at most 8 times').locator('.thread')).toContainText('Half a sentence')
    expect(fake.state.discussions).toHaveLength(1)
    await expect(field(again.page)).toHaveCount(0)
  })
  test('no answer after sending: never twice', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Once')
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: 1, act: 'drop' }]))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('cairn looks first')
    await send(page)
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText('Once')
    await expect(field(page)).toHaveCount(0)
    expect(fake.writes()).toHaveLength(1)
  })
  test('a new commit while writing', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    for (const [at, words] of [['at most 8 times', 'On a line that changes'], ['Requirement: Label', 'On a line that moves']]) {
      await row(page, at).locator('.block').click()
      await page.keyboard.press('c')
      await page.keyboard.type(words)
    }
    const before = await height(page, 'at most 8 times')
    const now = sample[spec]
    fake.push('newer', { ...sample, [spec]: { ...now, new: now.new!.replace('# Delivery\n', '# Delivery\n\nA new first line.\n').replace('at most 8 times', 'at most 9 times') } })
    fake.change((s) => s.discussions.push(discussion(people.sam, 'While you read', fake.position(spec, { new_line: 5 }, sha('newer')))))
    // The window gets the focus after more than a minute.
    await page.evaluate(() => {
      const real = Date.now
      Date.now = () => real() + 61_000
      dispatchEvent(new Event('focus'))
    })
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await expect(row(page, 'at most 8 times')).toBeVisible()
    expect(Math.abs((await height(page, 'at most 8 times')) - before)).toBeLessThan(2)
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(row(page, 'at most 9 times')).toBeVisible()
    await expect(page.locator('.above')).toContainText('changed after you wrote it')
    await expect(page.locator('.above textarea')).toHaveValue('On a line that changes')
    await expect(row(page, 'Requirement: Label').locator('textarea')).toHaveValue('On a line that moves')
  })
})

test.describe('place and keys', () => {
  test('the same sentence at the same height: another file, a restart and a late diagram', async () => {
    const fake = createFake(sample)
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await page.locator('.doc').hover({ position: { x: 300, y: 200 } })
    await page.mouse.wheel(0, 420)
    await page.waitForTimeout(700)
    const words = 'The wait stands in the database'
    const before = await height(page, words)
    await file(page, 'tasks.md')
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    expect(Math.abs((await height(page, words)) - before)).toBeLessThan(2)
    await page.waitForTimeout(300)
    await app.close()
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(again.page.getByAltText(/^Diagram/)).toBeVisible()
    await expect.poll(async () => Math.abs((await height(again.page, words)) - before)).toBeLessThan(2)
  })
  test('only the keyboard', async () => {
    const fake = createFake(sample)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'A question', fake.position(spec, { new_line: 5 }))))
    const { page } = await launch(fake)
    await expect(page.getByLabel('Link to a merge request')).toBeFocused()
    await page.keyboard.type(link)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('conversation')).toBeVisible()
    await page.locator('.file', { hasText: 'spec.md' }).focus()
    await page.keyboard.press('Enter')
    await page.locator('.doc .row').first().waitFor()
    await page.keyboard.press('j')
    await expect(row(page, 'Delivery')).toBeFocused()
    await page.keyboard.press('n')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Resolve', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.keyboard.press('j')
    await page.keyboard.press('Shift+J')
    await page.keyboard.press('c')
    await page.keyboard.type('Two blocks')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.locator('.thread')).toHaveCount(2)
    expect(notes(fake)[1].position.line_range).toMatchObject({ start: { new_line: 7 }, end: { new_line: 9 } })
    await page.keyboard.press('k')
    await expect(page.locator('.row:focus')).toHaveCount(1)
  })
})

test.describe('size', () => {
  for (const [name, files] of [
    ['a new file of 500 kB', { 'docs/large.md': { new: largeFile(500_000) } }],
    ['a file of 480 kB with one small change', { 'docs/large.md': { old: largeFile(480_000), new: largeFile(480_000, 'warn') } }],
  ] as const) {
    test(name, async () => {
      const { page } = await launch(createFake(files))
      await open(page)
      await page.getByTestId('conversation').waitFor()
      const time = await page.evaluate(async () => {
        const from = performance.now()
        document.querySelector<HTMLElement>('.file')!.click()
        while (!document.querySelector('.doc .row')) await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        return performance.now() - from
      })
      const step = await page.evaluate(async () => {
        const times: number[] = []
        for (let i = 0; i < 20; i++) {
          const from = performance.now()
          dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
          await new Promise(requestAnimationFrame)
          times.push(performance.now() - from)
        }
        return Math.max(...times)
      })
      const typing = await page.evaluate(async () => {
        const from = performance.now()
        document.querySelector<HTMLElement>('.row[tabindex="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
        while (!document.querySelector('textarea')) await new Promise(requestAnimationFrame)
        return performance.now() - from
      })
      console.log(`${name}: open ${Math.round(time)} ms, slowest step ${Math.round(step)} ms, open a field ${Math.round(typing)} ms`)
      expect(time).toBeLessThan(6000)
      if (name.includes('change')) {
        await page.getByRole('button', { name: 'Next change' }).click()
        await expect(row(page, 'warn the sender')).toBeInViewport()
        await expect(page.locator('.row:not(.same)')).toHaveCount(1)
      }
    })
  }
})
