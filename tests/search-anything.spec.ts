import { expect, type Page } from '@playwright/test'
import { holdDiffLibrary, newFolder, picture, start, test, openFile, toFiles } from './app'
import { at, createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { folder, sample } from './sample'

/** A file of code with a change at line 10, so that `n` puts the focus in the diff. */
const code: Files = {
  'src/send.ts': { old: Array.from({ length: 40 }, (_, i) => `  step(${i + 1})`).join('\n') + '\n', new: Array.from({ length: 40 }, (_, i) => (i === 9 ? '  const limit = tries(8, "courier")' : `  step(${i + 1})`)).join('\n') + '\n' },
}

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.waitForFunction(() => innerWidth === 1440)
  return run
}
const open = async (page: Page, name?: string) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  if (!name) return page.getByTestId('conversation').waitFor()
  await openFile(page, name)
  await page.getByTestId('page').waitFor()
}
const field = (page: Page) => page.getByRole('combobox', { name: 'Search anything' })
const window_ = (page: Page) => page.getByRole('dialog', { name: 'Search anything' })
const results = (page: Page) => page.getByRole('listbox', { name: 'Results' })
const chosen = (page: Page) => results(page).locator('[aria-selected="true"]')
const selected = (page: Page) => page.evaluate(() => getSelection()!.toString())
const status = (page: Page) => window_(page).getByRole('status')
/** The results of a group, as the text of each. */
const group = (page: Page, name: string) => results(page).getByRole('group', { name }).getByRole('option')
/** The line of the current match of the Cmd+F bar, and whether it is on the screen. As in `search.spec.ts`. */
const now = (page: Page) =>
  page.evaluate(() => {
    const lineOf = (r: StaticRange) => r.startContainer.parentElement!.closest('[data-line], p, li, h1, h2, h3, h4, pre, header > strong, button')!
    // A diff that draws its lines again leaves the old ranges for a frame, until the bar paints again.
    const all = [...((CSS.highlights.get('cairn-find-now') as unknown as Set<StaticRange>) ?? [])].filter((r) => r.startContainer.isConnected)
    if (!all.length) return
    const ranges = all.filter((r) => lineOf(r) === lineOf(all[0]))
    const range = document.createRange()
    range.setStart(ranges[0].startContainer, ranges[0].startOffset)
    range.setEnd(ranges[0].endContainer, ranges[0].endOffset)
    const box = range.getBoundingClientRect()
    const frame = document.querySelector('.reader, .page, .start')!.getBoundingClientRect()
    return {
      words: ranges.map((r) => (r.startContainer as Text).data.slice(r.startOffset, r.endOffset)).join(''),
      line: lineOf(ranges[0]).textContent!.trim(),
      visible: box.height > 0 && box.top >= frame.top && box.bottom <= frame.bottom,
    }
  })
const bar = (page: Page) => page.getByRole('textbox', { name: 'Find on this page' })
const progress = (page: Page) => window_(page).getByLabel('Text in all files')
/** Many invented files, with some that GitLab holds back until the test lets them go. */
const many = (read: number, late: number): Files => Object.fromEntries([
  ...Array.from({ length: read }, (_, i) => [`docs/note-${String(i + 1).padStart(2, '0')}.md`, { new: `# Note ${i + 1}\n\nThe parcel waits on shelf ${i + 1}.\n` }]),
  ...Array.from({ length: late }, (_, i) => [`docs/wait-${String(i + 1).padStart(2, '0')}.md`, { new: `# Wait ${i + 1}\n\nThis parcel comes late.\n` }]),
])
const groupNames = (page: Page) => results(page).locator('[role="group"] > [role="presentation"]').allTextContents()
const search = async (page: Page, words: string) => {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  // The words of last time stay; text search starts only on a change in the field.
  await field(page).fill('')
  await field(page).fill(words)
}

/** The paths of the files that the main process asked from GitLab. */
const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/raw?')).map((l) => decodeURIComponent(l.path.split('/files/')[1].split('/raw')[0]))

test.describe('Text in all files, in the running app', () => {
  test('searchText through the bridge: the counts go up to all files', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    const before = asked(fake)
    const ask = () => page.evaluate(([head]) => (window as any).cairn.searchText('first', { host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'parcel'), [at('head')])
    const first = await ask()
    expect(first).toMatchObject({ ok: true, value: { files: 8, reading: true } })
    const counts = [first.value.searched]
    await expect.poll(async () => {
      const { value } = await ask()
      counts.push(value.searched)
      return value
    }).toMatchObject({ searched: 7, files: 8, reading: false, offline: 0, skipped: [{ path: 'docs/queue.png', reason: 'It is not text.' }] })
    expect(counts[0]).toBeLessThan(7)
    const { value } = await ask()
    expect(value.lines.map((l: any) => l.path)).toContain(`${folder}/proposal.md`)
    expect(value.lines.find((l: any) => l.path === 'docs/by-hand.md')).toMatchObject({ deleted: true, line: 3, text: 'Search the parcel and press Send.' })
    expect(value.total).toBe(value.lines.length)
    // Only the files that were not read before, and never the picture.
    expect(asked(fake).slice(before.length)).not.toContain('docs/queue.png')
    expect(fake.writes()).toEqual([])
    // The bridge checks the words.
    expect(await page.evaluate(([head]) => (window as any).cairn.searchText('first', { host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'x'.repeat(1001)), [at('head')])).toMatchObject({ ok: false })
  })
})

test.describe('Search window', () => {
  test('Open the window: from a line of a diff and from a comment field, and the page does not move', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await page.keyboard.press('n')
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.shadowRoot?.activeElement)).toBe(true)
    const scroll = () => page.getByTestId('page').evaluate((e) => e.scrollTop)
    const top = await scroll()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(window_(page)).toBeVisible()
    await expect(field(page)).toBeFocused()
    await expect.poll(scroll).toBe(top)
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.shadowRoot?.activeElement)).toBe(true)
    await page.keyboard.press('c')
    const comment = page.getByRole('textbox', { name: /Comment on/ })
    await comment.fill('A courier?')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await expect.poll(scroll).toBe(top)
  })

  test('Open it again: the field keeps the focus and its text is selected', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await field(page).fill('parcel')
    await page.keyboard.press('End')
    await expect.poll(() => selected(page)).toBe('')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await expect.poll(() => selected(page)).toBe('parcel')
    await expect(window_(page)).toBeVisible()
  })

  test('Close the window: Escape or a click outside, the focus goes back and the comment stays', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await page.keyboard.press('n')
    await page.keyboard.press('c')
    const comment = page.getByRole('textbox', { name: /Comment on/ })
    await comment.fill('A courier?')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    await expect(comment).toBeFocused()
    await expect(comment).toHaveValue('A courier?')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await page.mouse.click(8, 880)
    await expect(window_(page)).toBeHidden()
    await expect(comment).toBeFocused()
    await expect(comment).toHaveValue('A courier?')
  })

  test('Words stay: the words of last time, selected', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await field(page).fill('next')
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toHaveValue('next')
    await expect.poll(() => selected(page)).toBe('next')
  })

  test('Search bar is open: the window opens above it, and the bar stays', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    const bar = page.getByRole('textbox', { name: 'Find on this page' })
    await page.keyboard.press('ControlOrMeta+f')
    await bar.fill('parcel')
    const count = page.locator('.find [role="status"]')
    await expect(count).toHaveText(/^1 of \d+$/)
    const before = await count.textContent()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await expect(window_(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    await expect(bar).toBeFocused()
    await expect(bar).toHaveValue('parcel')
    await expect(count).toHaveText(before!)
  })

  test('Cmd+F in the window: the window closes and the bar opens for the page', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await page.keyboard.press('ControlOrMeta+f')
    await expect(window_(page)).toBeHidden()
    const bar = page.getByRole('textbox', { name: 'Find on this page' })
    await expect(bar).toBeFocused()
    await bar.fill('parcel')
    await expect(page.locator('.find [role="status"]')).toHaveText(/^1 of \d+$/)
  })
})

test.describe('Keyboard and screen reader', () => {
  test('Choose a result: the arrows choose, the focus stays in the field, and the result is on the screen', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    const options = results(page).getByRole('option')
    await expect(group(page, 'Merge requests')).toHaveCount(1)
    await expect.poll(() => options.count()).toBeGreaterThan(12)
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-0')
    await page.keyboard.press('ArrowDown')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-1')
    await expect(chosen(page)).toHaveAttribute('id', 'sa-opt-1')
    await page.keyboard.press('ArrowUp')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-0')
    const total = await options.count()
    for (let i = 1; i < total; i++) await page.keyboard.press('ArrowDown')
    // At the end the last result stays chosen, also if one more result came.
    await page.keyboard.press('ArrowDown')
    await expect(options.last()).toHaveAttribute('aria-selected', 'true')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', await options.last().getAttribute('id') as string)
    await expect(field(page)).toBeFocused()
    await expect(chosen(page)).toBeInViewport({ ratio: 1 })
  })

  test('First result: after a key the first result is chosen, and Enter does it', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('by-hand')
    await expect(chosen(page)).toHaveAttribute('id', 'sa-opt-0')
    await expect(chosen(page)).toContainText('by-hand.md')
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    await expect(page.getByTestId('page')).toContainText('Search the parcel and press Send.')
  })

  test('Screen reader: a polite status says the number and the chosen result with its group', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('retry')
    await expect(status(page)).toHaveAttribute('role', 'status')
    await expect(status(page)).toHaveText(/^\d+ results?\. src\/retry\.ts, Files\.$/)
    await expect.poll(async () => page.locator(`#${await field(page).getAttribute('aria-activedescendant')}`).textContent()).toContain('retry.ts')
    // All files read, so the number stays and only the key changes the status.
    await expect(progress(page)).toContainText('Searched 7 of 8 files')
    const before = await status(page).textContent()
    await page.keyboard.press('ArrowDown')
    await expect(status(page)).not.toHaveText(before!)
  })
})

test.describe('Actions', () => {
  test('Find an action: "next th" gives Next thread with its key t, and choosing it does the same as t', async () => {
    const fake = createFake(code)
    fake.change((s) => {
      s.discussions.push(discussion(people.robin, 'Is 8 enough?', fake.position('src/send.ts', { new_line: 10 })))
      s.discussions[0].notes.push({ ...s.discussions[0].notes[0], id: 90_000, body: 'Yes, 8 is enough.', author: people.sam })
    })
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'next th')
    await expect(chosen(page)).toContainText('Next thread')
    await expect(chosen(page).locator('kbd')).toHaveText(['t'])
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    await expect(page.locator('.thread', { hasText: 'Is 8 enough?' }).first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.thread'))).toBe(true)
  })

  test('Do an action: Conversation goes to the conversation, as its button', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await search(page, 'conversation')
    await expect(chosen(page)).toHaveText('Conversation')
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    await expect(page.getByTestId('conversation')).toBeVisible()
  })

  test('Action that does not fit: no Viewed, next on the conversation', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await search(page, '')
    await expect(group(page, 'Actions').first()).toBeVisible()
    await expect(group(page, 'Actions').filter({ hasText: 'Viewed, next' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await openFile(page, 'proposal.md')
    await search(page, 'viewed')
    await expect(group(page, 'Actions').filter({ hasText: 'Viewed, next' })).toHaveCount(1)
  })

  test('Nothing is sent: Finish review opens the screen to finish', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'finish')
    await page.keyboard.press('Enter')
    await expect(page.locator('#finish')).toBeVisible()
    expect(fake.writes()).toEqual([])
  })

  test('Keys panel: every key of today, and a line for Cmd+K', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await page.getByRole('button', { name: 'Keys', exact: true }).click()
    const panel = page.getByRole('dialog', { name: 'Keys' })
    await expect(panel).toBeVisible()
    await expect(panel.locator('dt')).toHaveText([
      'j k', 'Shift j k', '← →', 'n', 'v', 't', 'c', 'p', 'b', 'Tab', 'o', 'Cmd f', 'Cmd k', 'Cmd Enter', 'Cmd Shift Enter', 'Esc',
      '↓ ↑', '→', '←', 'Home End', 'Enter Space',
      '→ ←', 'Home End', 'Enter Space',
    ])
    await expect(panel.locator('dd').nth(12)).toHaveText('Search anything: an action, a merge request, a file or words in all changed files')
    await expect(panel.locator('dd').nth(3)).toHaveText('Next change')
  })
})

test.describe('Merge requests', () => {
  test('Find a merge request by title, number and project, and open it from the start screen', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(page.getByLabel('Link to a merge request')).toBeVisible()
    for (const words of ['failed parcels', '!12', 'parcels/api']) {
      await search(page, words)
      await expect(group(page, 'Merge requests')).toHaveCount(1)
      await expect(group(page, 'Merge requests')).toContainText('Send failed parcels again')
      await expect(group(page, 'Merge requests')).toContainText('!12')
      await expect(group(page, 'Merge requests')).toContainText('gitlab.com/parcels/api')
      await page.keyboard.press('Escape')
    }
    // On the start screen there are no files and no text.
    await search(page, '')
    await expect.poll(() => groupNames(page)).toEqual(['Actions', 'Merge requests'])
    await field(page).fill('!12')
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Send failed parcels again !12' })).toBeVisible()
  })

  test('Pasted link: the first result opens it, and a wrong link says why', async () => {
    const { page } = await launch(createFake(sample))
    await search(page, link)
    await expect(chosen(page)).toHaveText('Open this merge request')
    await expect(chosen(page)).toHaveAttribute('id', 'sa-opt-0')
    await field(page).fill('https://gitlab.com/parcels/api/-/issues/3')
    await expect(window_(page).getByRole('alert')).toHaveText('cairn does not know this link. It opens a link such as https://gitlab.com/group/project/-/merge_requests/12')
    await expect(results(page).getByRole('option')).toHaveCount(0)
    // The start screen says the same.
    await page.keyboard.press('Escape')
    await page.getByLabel('Link to a merge request').fill('https://gitlab.com/parcels/api/-/issues/3')
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('cairn does not know this link. It opens a link such as https://gitlab.com/group/project/-/merge_requests/12')
    await search(page, link)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Send failed parcels again !12' })).toBeVisible()
  })
})

test.describe('Files and groups', () => {
  test('Find a file: "send ts" gives src/send.ts with its name, folder and whether it is viewed', async () => {
    const { page } = await launch(createFake({ ...code, ...sample }))
    await open(page, 'send.ts')
    await page.keyboard.press('v')
    await search(page, 'send ts')
    const first = group(page, 'Files').first()
    await expect(first).toContainText('send.ts')
    await expect(first).toContainText('src')
    await expect(first).toContainText('Viewed')
  })

  test('Open a file: the window closes and the file is on the screen', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await search(page, 'retry ts')
    await expect(chosen(page)).toContainText('retry.ts')
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    await expect(page.locator('.sheet-head')).toContainText('retry.ts')
  })

  test('Groups: the empty field shows actions, merge requests and the files in reading order', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await toFiles(page)
    await expect(page.locator('.rail .file .name')).toHaveCount(8)
    const rail = (await page.locator('.rail .file .name').allTextContents()).map((n) => n.trim())
    await page.getByRole('button', { name: /^Conversation/ }).click()
    // The merge request is in the recent list after it was opened once.
    await search(page, '')
    await expect.poll(() => groupNames(page)).toEqual(['Actions', 'Merge requests', 'Files'])
    await expect(group(page, 'Files').locator('.sa-name')).toHaveText(rail)
  })

  test('Words in the field: all words in any order and case, and a word at the start first', async () => {
    const { page } = await launch(createFake({ ...sample, 'src/unsend.ts': { new: 'x\n' }, 'src/send.ts': { new: 'x\n' } }))
    await open(page, 'retry.ts')
    await search(page, 'TS SEND')
    await expect(group(page, 'Files').locator('.sa-name')).toHaveText(['send.ts', 'unsend.ts'])
    await field(page).fill('change NEXT')
    await expect(group(page, 'Actions')).toHaveText(['Next changen'])
  })
})

test.describe('Text results in the window', () => {
  test('Still reading: "Searched X of Y files", and the chosen result stays when more arrive', async () => {
    const fake = createFake(many(20, 6))
    const { page } = await launch(fake)
    await open(page)
    fake.change((s) => void (s.hold = 'wait-'))
    await search(page, 'parcel')
    await expect(progress(page)).toContainText(/Searched \d+ of 26 files/)
    await expect.poll(() => group(page, 'Text').count()).toBeGreaterThan(5)
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
    const before = await chosen(page).textContent()
    expect(before).toMatch(/note-\d+\.md/)
    fake.change((s) => void (s.hold = undefined))
    await expect(progress(page)).not.toContainText('Searched', { timeout: 15_000 })
    await expect(group(page, 'Text')).toHaveCount(26)
    await expect(chosen(page)).toHaveText(before!)
    await expect(chosen(page)).toBeInViewport()
    await expect(field(page)).toBeFocused()
  })

  test('No matches: only when every file is searched, and the files that are not searched with why', async () => {
    const { page } = await launch(createFake(code))
    await open(page)
    await search(page, 'zebra')
    await expect(progress(page)).toHaveText('No matches')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    const other = await launch(createFake(sample))
    await open(other.page)
    await search(other.page, 'zebra')
    await expect(progress(other.page)).toContainText('Searched 7 of 8 files')
    await expect(progress(other.page)).not.toContainText('No matches')
    await progress(other.page).getByText('1 file not searched').click()
    await expect(progress(other.page)).toContainText('docs/queue.png: It is not text.')
  })

  test('Open at the line: the file opens there, with the Cmd+F bar on the same words', async () => {
    const fake = createFake(code)
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'courier')
    const line = group(page, 'Text').first()
    await expect(line).toContainText('src/send.ts 10')
    await expect(line.locator('mark')).toHaveText(['courier'])
    await line.click()
    await expect(window_(page)).toBeHidden()
    await expect(bar(page)).toHaveValue('courier')
    await expect.poll(async () => (await now(page))?.line).toMatch(/tries\(8/)
    await expect.poll(() => now(page)).toMatchObject({ words: 'courier', visible: true })
    await expect(page.locator('.find [role="status"]')).toHaveText(/^1 of \d+$/)
    expect(fake.writes()).toEqual([])
  })

  test('Words only in the source of a page: the block is on the screen, and the bar says what it finds', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await search(page, 'docs.example.net')
    await expect(group(page, 'Text').first()).toContainText(`${folder}/design.md 52`)
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveValue('docs.example.net')
    await expect(page.getByTestId('page').getByText('good link')).toBeInViewport()
    await expect(page.locator('.find [role="status"]')).not.toHaveText('')
  })

  test('Newer version: the results stay those of the version on the screen', async () => {
    const fake = createFake(code)
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'courier')
    await expect(group(page, 'Text')).toHaveCount(1)
    await page.keyboard.press('Escape')
    fake.push('newer', { 'src/send.ts': { old: code['src/send.ts'].old, new: code['src/send.ts'].new!.replace('step(20)', 'step(20, "courier")') } })
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await search(page, 'courier')
    await expect(progress(page)).not.toContainText('Searched')
    await expect(group(page, 'Text')).toHaveCount(1)
    await expect(group(page, 'Text').first()).toContainText('src/send.ts 10')
    expect(fake.log().filter((l) => l.path.includes('/raw?') && l.path.includes(sha('newer')))).toEqual([])
  })

  test('Markup in a line and in a title, and characters that change the direction', async () => {
    const fake = createFake({ 'src/markup.ts': { new: `const a = '<img src=x onerror="document.title=1"> parcel'\nconst b = '[link](https://example.net/x) <b>bold</b> parcel'\nconst c = 'abc \u202Edcba parcel'\n` } })
    fake.change((s) => void (s.mr.title = '<b>Bold</b> [link](https://example.net/y) parcels'))
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'parcel')
    await expect(group(page, 'Text')).toHaveCount(3)
    await expect(group(page, 'Text').nth(0)).toContainText('<img src=x onerror="document.title=1"> parcel')
    await expect(group(page, 'Text').nth(1)).toContainText('[link](https://example.net/x) <b>bold</b> parcel')
    await expect(group(page, 'Merge requests')).toContainText('<b>Bold</b> [link](https://example.net/y) parcels')
    await expect(results(page).locator('img, a, b, script, iframe')).toHaveCount(0)
    expect(await page.title()).not.toBe('1')
    // The direction character turns only its own line.
    const third = group(page, 'Text').nth(2)
    await expect(third.locator('bdi.sa-line')).toContainText('\u202E')
    await expect(third.locator('.sa-where')).toHaveText('src/markup.ts 3')
    const left = async (n: number) => (await group(page, 'Text').nth(n).locator('.sa-where').boundingBox())!.x
    await expect.poll(async () => (await left(2)) - (await left(0))).toBe(0)
    await expect(third.locator('bdi.sa-line .sa-where')).toHaveCount(0)
    await picture(page, 'markup-and-direction')
  })
})

test.describe('Speed', () => {
  test('Large merge request: 200 files and 50,000 lines that were read before', async () => {
    test.setTimeout(240_000)
    const files: Files = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`src/part-${String(i).padStart(3, '0')}.ts`, { new: Array.from({ length: 250 }, (_, j) => `  await courier.send(parcel${i}_${j})`).join('\n') + '\n' }]))
    const { page } = await launch(createFake(files))
    await open(page)
    // The first search reads and stores every file.
    await search(page, 'courier')
    await expect(progress(page)).toContainText('Showing 500 of 50000 lines', { timeout: 180_000 })
    await expect(progress(page)).not.toContainText('Searched')
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      const own = window as any
      own.keys = []
      own.changes = []
      addEventListener('keydown', () => own.keys.push(performance.now()), true)
      new MutationObserver(() => own.changes.push(performance.now())).observe(document.querySelector('.search-anything')!, { subtree: true, childList: true, characterData: true, attributes: true })
    })
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await page.evaluate(() => ((window as any).keys = []))
    // Fast, as a person who types. Each key replaces the old words or adds a letter.
    await page.keyboard.type('parcel17_', { delay: 0 })
    await expect(group(page, 'Text')).toHaveCount(250)
    await expect(progress(page)).not.toContainText('Searched')
    const { keys, changes } = await page.evaluate(() => ({ keys: (window as any).keys as number[], changes: (window as any).changes as number[] }))
    const firstAfter = keys.map((k) => changes.find((c) => c >= k)! - k)
    const lastKey = keys[keys.length - 1]
    const complete = changes[changes.length - 1] - lastKey
    console.log(`Search anything, 200 files, 50,000 lines read before: first screen change after each key ${firstAfter.map((n) => n.toFixed(0)).join(', ')} ms; text results complete ${complete.toFixed(0)} ms after the last key`)
    expect(Math.max(...firstAfter)).toBeLessThan(100)
    expect(complete).toBeLessThan(300)
  })
})

test.describe('Checks in the running app, with only the keyboard', () => {
  test('Start screen and review, dark theme: the focus is visible and no text is cut off', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(chosen(page)).toHaveCSS('outline-style', 'solid')
    await picture(page, 'review-empty-field')
    await field(page).fill('parcel')
    await expect(group(page, 'Text').first()).toBeVisible()
    await picture(page, 'review-parcel')
    const cut = () => window_(page).evaluate((box) => [...box.querySelectorAll<HTMLElement>('.sa-name, .sa-more, .sa-where, .sa-line, .sa-group, .sa-progress p')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
    expect(await cut()).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveCSS('outline-style', 'solid')
    // The words of last time stay. An empty field shows all.
    await field(page).fill('')
    await expect.poll(() => groupNames(page)).toEqual(['Actions', 'Merge requests'])
    expect(await cut()).toEqual([])
    await picture(page, 'start-screen')
  })

  test('Next thread, a merge request and a file, each found and chosen with the keyboard', async () => {
    const fake = createFake({ ...code, ...sample })
    fake.change((s) => {
      s.discussions.push(discussion(people.robin, 'Is 8 enough?', fake.position('src/send.ts', { new_line: 10 })))
      s.discussions[0].notes.push({ ...s.discussions[0].notes[0], id: 90_000, body: 'Yes, 8 is enough.', author: people.sam })
    })
    const { page } = await launch(fake)
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('next th')
    await picture(page, 'keyboard-next-thread')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.thread'))).toBe(true)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('retry ts')
    await picture(page, 'keyboard-file')
    await page.keyboard.press('Enter')
    await expect(page.locator('.sheet-head')).toContainText('retry.ts')
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('!12')
    await expect(chosen(page)).toContainText('Send failed parcels again')
    await picture(page, 'keyboard-merge-request')
    const opened = () => fake.log().filter((l) => l.path.endsWith('/merge_requests/12')).length
    const before = opened()
    await page.keyboard.press('Enter')
    await expect(window_(page)).toBeHidden()
    // cairn opens it again, as from the recent list: at the file of last time.
    await expect.poll(opened).toBeGreaterThan(before)
    await expect(page.locator('.sheet-head')).toContainText('retry.ts')
  })

  test('A long line is cut around the match, and the progress reads "Searched 40 of 52 files"', async () => {
    const files = many(40, 12)
    files['docs/note-01.md'] = { new: `# Note 1\n\n${'A very long sentence about shelves. '.repeat(30)}The parcel is here. ${'And more words after it. '.repeat(30)}\n` }
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    fake.change((s) => void (s.hold = 'wait-'))
    await search(page, 'parcel')
    await expect(progress(page)).toHaveText('Searched 40 of 52 files')
    const long = group(page, 'Text').filter({ hasText: 'docs/note-01.md' })
    await expect(long.locator('.sa-line')).toHaveText(/^….*The parcel is here\..*…$/)
    await expect(long.locator('mark')).toHaveText(['parcel'])
    await picture(page, 'searched-40-of-52')
    fake.change((s) => void (s.hold = undefined))
    await expect(progress(page)).not.toContainText('Searched', { timeout: 15_000 })
    await expect(group(page, 'Text')).toHaveCount(52)
  })

  test('From Cmd+K to a word in another file, and through its matches', async () => {
    const twice = code['src/send.ts'].new!.replace('step(30)', 'step(30, "courier")')
    const { page } = await launch(createFake({ ...sample, 'src/send.ts': { old: code['src/send.ts'].old, new: twice } }))
    await open(page, 'proposal.md')
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('courier')
    const line = group(page, 'Text').filter({ hasText: 'src/send.ts 10' })
    await expect(line).toHaveCount(1)
    // All read: the picture is the one file that is not searched.
    await expect(progress(page)).toContainText('Searched 8 of 9 files')
    await expect(chosen(page)).toHaveAttribute('id', 'sa-opt-0')
    const target = await line.getAttribute('id')
    for (let i = 0; i < Number(target!.slice('sa-opt-'.length)); i++) await page.keyboard.press('ArrowDown')
    await expect(chosen(page)).toHaveAttribute('id', target!)
    await picture(page, 'cmd-k-courier')
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveValue('courier')
    await expect.poll(async () => (await now(page))?.line).toMatch(/tries\(8/)
    await expect.poll(() => now(page)).toMatchObject({ words: 'courier', visible: true })
    await picture(page, 'cmd-f-first-match')
    const covered = () => page.evaluate(() => {
      const bar = document.querySelector('.find')!.getBoundingClientRect()
      return [...document.querySelectorAll('button')].filter((b) => !b.closest('.find') && b.checkVisibility()).filter((b) => {
        const r = b.getBoundingClientRect()
        return r.width > 0 && r.left < bar.right && r.right > bar.left && r.top < bar.bottom && r.bottom > bar.top
      }).map((b) => b.textContent)
    })
    expect(await covered()).toEqual([])
    await expect(page.locator('.find [role="status"]')).toHaveText('1 of 2')
    await page.keyboard.press('ControlOrMeta+g')
    await expect(page.locator('.find [role="status"]')).toHaveText('2 of 2')
    await expect.poll(() => now(page)).toMatchObject({ words: 'courier', visible: true })
    await picture(page, 'cmd-f-next-match')
    expect(await covered()).toEqual([])
  })
})

test.describe('Back after Search anything', () => {
  /** Two long files of code and a long page, so that every file has a place to return to. */
  const steps = (name: string, word: string) => Array.from({ length: 120 }, (_, i) => (i === 99 ? `  ${word}(100)` : `  ${name}(${i + 1})`)).join('\n') + '\n'
  const long: Files = {
    'src/pack.ts': { new: steps('pack', 'lastBox') },
    'src/send.ts': { new: steps('send', 'lastTruck') },
    'docs/guide.md': { new: '# Guide\n\n' + Array.from({ length: 60 }, (_, i) => (i === 49 ? 'The lighthouse is here.' : `Rule ${i + 1} of the guide.`)).join('\n\n') + '\n' },
  }
  const path = (page: Page) => page.locator('.sheet-head .path')
  const back = (page: Page) => page.getByRole('button', { name: /^‹ Back to/ })
  const line = (page: Page, words: string) => page.locator('[data-line], .doc .row').filter({ hasText: words }).first()
  const top = async (page: Page, words: string) => (await line(page, words).boundingBox())?.y ?? 9999
  /** Scrolls the open file until these words are on the screen, and gives their height. */
  const read = async (page: Page, words: string) => {
    await expect(line(page, '1')).toBeVisible()
    await page.locator('.reader, .page').hover()
    await expect(async () => {
      if (!(await line(page, words).isVisible()) || !((await top(page, words)) < 600)) await page.mouse.wheel(0, 200)
      expect(await top(page, words)).toBeLessThan(600)
    }).toPass({ intervals: [50] })
    await page.waitForTimeout(500)
    return top(page, words)
  }
  const returned = async (page: Page, words: string, at: number) => {
    await expect.poll(async () => Math.abs((await top(page, words)) - at)).toBeLessThan(2)
    await page.waitForTimeout(400)
    expect(Math.abs((await top(page, words)) - at)).toBeLessThan(2)
  }
  const toFile = async (page: Page, words: string) => {
    await search(page, words)
    await group(page, 'Files').first().click()
    await expect(window_(page)).toBeHidden()
  }
  const toText = async (page: Page, word: string) => {
    await search(page, word)
    await group(page, 'Text').first().click()
    await expect(bar(page)).toHaveValue(word)
    await expect.poll(() => now(page)).toMatchObject({ words: word, visible: true })
    await page.keyboard.press('Escape')
    await expect(bar(page)).toBeHidden()
  }

  for (const [from, words] of [['src/pack.ts', 'pack(50)'], ['docs/guide.md', 'Rule 30 of']]) {
    test(`Back after a file: the same place in ${from}`, async () => {
      const { page } = await launch(createFake(long))
      await open(page, from.split('/')[1])
      const at = await read(page, words)
      await toFile(page, 'send ts')
      await expect(path(page)).toHaveText('src/send.ts')
      await page.keyboard.press('b')
      await expect(path(page)).toHaveText(from)
      await returned(page, words, at)
      await expect(back(page)).toHaveCount(0)
    })

    test(`Back after a text result in another file: the same place in ${from}`, async () => {
      const { page } = await launch(createFake(long))
      await open(page, from.split('/')[1])
      const at = await read(page, words)
      await toText(page, 'lastTruck')
      await expect(path(page)).toHaveText('src/send.ts')
      await page.keyboard.press('b')
      await expect(path(page)).toHaveText(from)
      await returned(page, words, at)
    })
  }

  for (const [from, words, word] of [['src/pack.ts', 'pack(30)', 'lastBox'], ['docs/guide.md', 'Rule 12 of', 'lighthouse']]) {
    test(`Back after a text result in the same file: the same place in ${from}`, async () => {
      const { page } = await launch(createFake(long))
      await open(page, from.split('/')[1])
      const at = await read(page, words)
      await toText(page, word)
      await expect(line(page, words)).not.toBeInViewport()
      await page.keyboard.press('b')
      await returned(page, words, at)
      await expect(path(page)).toHaveText(from)
    })
  }

  test('Back twice: through both files, and the file on the screen is no step', async () => {
    const { page } = await launch(createFake(long))
    await open(page, 'pack.ts')
    const first = await read(page, 'pack(50)')
    await toText(page, 'lighthouse')
    const second = await top(page, 'The lighthouse')
    await toFile(page, 'send ts')
    await expect(path(page)).toHaveText('src/send.ts')
    await toFile(page, 'send ts')
    await expect(back(page)).toHaveText('‹ Back to guide.md')
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText('docs/guide.md')
    await returned(page, 'The lighthouse', second)
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText('src/pack.ts')
    await returned(page, 'pack(50)', first)
    await expect(back(page)).toHaveCount(0)
  })

  test('Back to the conversation, the commits and the pipelines, and not after a choice in the list of files', async () => {
    const { page } = await launch(createFake(long))
    await open(page)
    await toFile(page, 'send ts')
    await back(page).click()
    await expect(page.getByTestId('conversation')).toBeVisible()
    for (const part of ['commits', 'pipelines']) {
      await page.locator(`.${part}-tab`).click()
      await toFile(page, 'send ts')
      await expect(back(page)).toHaveText(`‹ Back to the ${part}`)
      await page.keyboard.press('b')
      await expect(page.getByTestId(part)).toBeVisible()
    }
    await toFile(page, 'send ts')
    await openFile(page, 'pack.ts')
    await expect(path(page)).toHaveText('src/pack.ts')
    await expect(back(page)).toHaveCount(0)
  })

  test('Back before the line is there: the Cmd+F bar does not open later and move the page', async () => {
    const { app, page } = await launch(createFake(long))
    const library = await holdDiffLibrary(app)
    await open(page, 'guide.md')
    const at = await read(page, 'Rule 30 of')
    await search(page, 'lastTruck')
    await group(page, 'Text').first().click()
    await expect(path(page)).toHaveText('src/send.ts')
    await page.keyboard.press('b')
    await expect(path(page)).toHaveText('docs/guide.md')
    // After 3 seconds the bar opens by itself, also without its line.
    await page.waitForTimeout(3300)
    await expect(bar(page)).toBeHidden()
    await returned(page, 'Rule 30 of', at)
    await library.release()
  })
})

test.describe('Reading only when needed, in the window', () => {
  test('Open without typing: the words of last time show, and no file is read before a key', async () => {
    const fake = createFake(code)
    const { page } = await launch(fake)
    await open(page)
    await search(page, 'courier')
    await expect(group(page, 'Text')).toHaveCount(1)
    await page.keyboard.press('Escape')
    // A newer version has no file that cairn read before.
    fake.push('newer', { 'src/send.ts': { old: code['src/send.ts'].old, new: code['src/send.ts'].new!.replace('step(20)', 'step(20, "courier")') } })
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await page.getByRole('button', { name: 'Show the newer version', exact: true }).click()
    await expect(page.getByText('There is a newer version')).toHaveCount(0)
    // Wait until the review itself reads nothing more.
    let before = -1
    await expect.poll(() => before === (before = asked(fake).length), { intervals: [500] }).toBe(true)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toHaveValue('courier')
    await page.waitForTimeout(1000)
    expect(asked(fake)).toHaveLength(before)
    await expect(group(page, 'Text')).toHaveCount(0)
    await page.keyboard.press('End')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('r')
    await expect(group(page, 'Text')).toHaveCount(2)
    expect(asked(fake).length).toBeGreaterThan(before)
  })

  test('Close while reading: after Escape no further file is asked', async () => {
    const fake = createFake(many(4, 8))
    const { page } = await launch(fake)
    await open(page)
    fake.change((s) => void (s.hold = 'wait-'))
    await search(page, 'parcel')
    await expect(progress(page)).toContainText('Searched 4 of 12 files')
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    fake.change((s) => void (s.hold = undefined))
    // The four that were on their way arrive. No other one is asked.
    const late = () => asked(fake).filter((p) => p.includes('wait-')).length
    await expect.poll(late).toBe(4)
    await page.waitForTimeout(1000)
    expect(late()).toBe(4)
  })
})

test.describe('Deleted file, in the window', () => {
  test('a line of a deleted file says so, and opens on the old side', async () => {
    const { page } = await launch(createFake({ ...sample, 'src/old.ts': { old: 'const a = 1\nconst courier = "gone"\n' } }))
    await open(page)
    await search(page, 'press send')
    const doc = group(page, 'Text').first()
    await expect(doc).toContainText('docs/by-hand.md 3 · Deleted')
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveValue('press send')
    await expect.poll(async () => (await now(page))?.line).toMatch(/Search the parcel and press Send/)
    await expect.poll(() => now(page)).toMatchObject({ words: 'press Send', visible: true })
    await search(page, 'courier = "gone"')
    const code = group(page, 'Text').first()
    await expect(code).toContainText('src/old.ts 2 · Deleted')
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveValue('courier = "gone"')
    await expect.poll(async () => (await now(page))?.line).toMatch(/courier = "gone"/)
    await expect.poll(() => now(page)).toMatchObject({ visible: true })
  })
})

test.describe('Quick with many results', () => {
  test('hundreds of files: the arrows reach the last one, and all are there for a screen reader', async () => {
    const fake = createFake(many(200, 0))
    const { page } = await launch(fake)
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(group(page, 'Files')).toHaveCount(200)
    await page.keyboard.type('note')
    // The first ones are there at once, and the arrows do not wait for the rest.
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown')
    await expect(chosen(page)).toContainText('note-61.md')
    await expect(chosen(page)).toBeInViewport()
    await expect(status(page)).toHaveText(/^\d+ results\. docs\/note-61\.md, Files\.$/)
    await expect(group(page, 'Files')).toHaveCount(200)
    expect(await results(page).getByRole('option').evaluateAll((all) => all.every((e, i) => e.id === `sa-opt-${i}`))).toBe(true)
  })
  test('the chosen file is read before Enter, and only read', async () => {
    const fake = createFake(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`src/part-${i + 1}.ts`, { old: `parcel(${i})\n`, new: `courier(${i})\n` }])))
    const { page } = await launch(fake)
    await open(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('part-8')
    // The old and the new text are on their way. Another question for them would wait.
    await expect.poll(() => fake.log().filter((l) => decodeURIComponent(l.path).includes('part-8.ts/raw')).length).toBe(2)
    fake.change((s) => void (s.hold = 'part-8'))
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-line]', { hasText: 'courier(7)' })).toBeVisible()
    expect(fake.writes()).toEqual([])
  })
})

test.describe('The app itself', () => {
  /** Invented. Long enough to scroll. */
  const long: Files = { 'src/send.ts': { old: Array.from({ length: 200 }, (_, i) => `  step(${i + 1})`).join('\n') + '\n', new: Array.from({ length: 200 }, (_, i) => (i % 20 === 9 ? `  again(${i + 1})` : `  step(${i + 1})`)).join('\n') + '\n' } }
  const settings = (page: Page) => page.locator('main.settings')
  const choose = async (page: Page, words: string, name: string) => {
    await search(page, words)
    await group(page, 'Actions').filter({ has: page.locator('.sa-name', { hasText: new RegExp(`^${name}$`) }) }).click()
    await expect(window_(page)).toBeHidden()
  }
  const root = (page: Page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, text: document.documentElement.dataset.text }))

  const open_ = async (page: Page, file: string) => {
    if (!(await page.locator('.band').getByRole('button', { name: 'Merge requests', exact: true }).isVisible()) || (await page.getByLabel('Link to a merge request').isVisible())) return open(page, file)
    await openFile(page, file)
    await page.getByTestId('page').or(page.locator('main .reader')).first().waitFor()
  }

  test('Go to Settings: "settings" on the start screen gives Settings first, and opens it', async () => {
    const { page } = await launch(createFake(sample))
    await page.getByLabel('Link to a merge request').waitFor()
    await search(page, 'settings')
    await expect(chosen(page)).toHaveText('Settings')
    await picture(page, 'search-settings')
    await page.keyboard.press('Enter')
    await expect(settings(page).getByRole('heading', { name: 'Settings', level: 1 })).toBeFocused()
    await expect(page.getByRole('button', { name: 'Back to the review' })).toHaveCount(0)
  })

  test('Settings from a review: unsent text and the place stay, and the review takes no keys behind Settings', async () => {
    const fake = createFake(long)
    const { page } = await launch(fake)
    await open(page, 'send.ts')
    await page.getByText('again(10)').first().click()
    await page.keyboard.press('c')
    const comment = page.getByRole('textbox', { name: 'Comment on line 10' })
    await comment.fill('Why again?')
    const reader = page.locator('main .reader')
    // With the wheel, as a user: cairn then knows that this is the place to keep.
    await reader.hover()
    await page.mouse.wheel(0, 900)
    await expect.poll(() => reader.evaluate((e) => e.scrollTop)).toBeGreaterThan(500)
    let at = 0
    await expect.poll(async () => at === (at = await reader.evaluate((e) => e.scrollTop)), { intervals: [200] }).toBe(true)
    await choose(page, 'settings', 'Settings')
    await expect(settings(page).getByRole('heading', { name: 'Settings', level: 1 })).toBeFocused()
    await expect(comment).toBeHidden()
    // Behind Settings the review is not there for keys, nor for Search anything.
    for (const key of ['v', 'c', 'j', 'n']) await page.keyboard.press(key)
    await search(page, 'viewed')
    await expect(group(page, 'Actions').filter({ hasText: 'Viewed, next' })).toHaveCount(0)
    await field(page).fill('send')
    await expect(group(page, 'Files')).toHaveCount(0)
    await page.keyboard.press('Escape')
    // Cmd+F looks at Settings, not at the review behind it.
    await page.keyboard.press('ControlOrMeta+f')
    await bar(page).fill('again')
    await expect(page.getByRole('search')).toContainText('No matches')
    await page.keyboard.press('Escape')
    await choose(page, 'file tree', 'Open files in: File tree')
    await page.getByRole('button', { name: 'Back to the review' }).click()
    await expect(settings(page)).toHaveCount(0)
    await expect(page.getByRole('tree', { name: 'File tree' })).toBeVisible()
    await expect.poll(() => reader.evaluate((e) => e.scrollTop)).toBe(at)
    // The field is further up, where cairn does not draw it until it is in sight.
    await reader.hover()
    await page.mouse.wheel(0, -5000)
    await expect(comment).toHaveValue('Why again?')
    await expect(page.locator('main textarea')).toHaveCount(1)
    expect(fake.writes()).toEqual([])
    // The other way out leaves the review, as the button says. Opening it again has the text and the file.
    await choose(page, 'settings', 'Settings')
    await page.locator('.band').getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(page.getByLabel('Link to a merge request')).toBeVisible()
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    // cairn goes back to the place it kept, and can still be doing so. The user scrolls up to the field.
    await expect(async () => {
      await reader.hover()
      await page.mouse.wheel(0, -5000)
      await expect(comment).toHaveValue('Why again?', { timeout: 1000 })
    }).toPass()
  })

  test('Signed out in Settings: the review of that account goes, and Settings stays', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await choose(page, 'settings', 'Settings')
    await settings(page).getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Back to the review' })).toHaveCount(0)
    await expect(settings(page)).toContainText('You are signed out.')
    await expect(page.locator('.band').getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
    // A stored review of a signed-out account still opens, and Settings over it keeps it.
    await page.locator('.band').getByRole('button', { name: 'Merge requests', exact: true }).click()
    await page.getByRole('region', { name: 'Recently opened' }).getByRole('button').first().click()
    await page.getByTestId('conversation').waitFor()
    await choose(page, 'settings', 'Settings')
    await page.getByRole('button', { name: 'Back to the review' }).click()
    await expect(page.getByTestId('conversation')).toBeVisible()
    // Removing the account takes its review off the screen, also when it was signed out before.
    await choose(page, 'settings', 'Settings')
    await settings(page).getByRole('button', { name: 'Remove everything of this account' }).click()
    await settings(page).getByRole('button', { name: 'Remove everything', exact: true }).click()
    await expect(settings(page)).toContainText('is removed from this computer')
    await expect(page.getByRole('button', { name: 'Back to the review' })).toHaveCount(0)
  })

  test('Status bar over a review: Pipeline failed and Refresh bring the review back', async () => {
    const fake = createFake(long)
    fake.change((s) => void Object.assign(s.mr, { head_pipeline: { id: 10477, status: 'failed' } }))
    const { page } = await launch(fake)
    await open(page, 'send.ts')
    const bar_ = page.locator('.status-bar')
    await choose(page, 'settings', 'Settings')
    await bar_.getByRole('button', { name: 'Pipeline failed' }).click()
    await expect(settings(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Pipelines/ })).toHaveAttribute('aria-current', /page|true/)
    await choose(page, 'settings', 'Settings')
    await bar_.getByRole('button', { name: 'Refresh' }).click()
    await expect(settings(page)).toHaveCount(0)
  })

  test('Layout in a narrow window: Inline and Side by side only with code on the screen, and a wide window keeps its choice', async () => {
    const { page } = await start(newFolder(), createFake(long), { CAIRN_WIDTH: '900' })
    await search(page, 'inline')
    await expect(group(page, 'Actions')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await open(page, 'send.ts')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await choose(page, 'side by side', 'Code changes: Side by side')
    await expect(button('Side by side')).toHaveAttribute('aria-pressed', 'true')
    await choose(page, 'inline', 'Code changes: Inline')
    await expect(button('Inline')).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => localStorage.getItem('layout'))).toBeNull()
    await choose(page, 'settings', 'Settings')
    await search(page, 'inline')
    await expect(group(page, 'Actions').filter({ hasText: 'Code changes: Inline' })).toHaveCount(0)
  })

  test('Settings over a page: Cmd+F finds nothing of the page behind it', async () => {
    const { page } = await launch(createFake(sample))
    const errors: Error[] = []
    page.on('pageerror', (error) => errors.push(error))
    for (const [file, word] of [['proposal.md', 'parcel'], ['retry.ts', 'const']]) {
      await open_(page, file)
      await page.keyboard.press('ControlOrMeta+f')
      await bar(page).fill(word)
      await expect(page.getByRole('search')).not.toContainText('No matches')
      await page.keyboard.press('Escape')
      await choose(page, 'settings', 'Settings: Version')
      await expect(page.locator('main .sheet-head').first()).toBeHidden()
      await page.keyboard.press('ControlOrMeta+f')
      await bar(page).fill(word)
      await expect(page.getByRole('search')).toContainText('No matches')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
      if (file === 'proposal.md') await picture(page, 'settings-over-review')
      await page.getByRole('button', { name: 'Back to the review' }).click()
    }
    expect(errors).toEqual([])
  })

  test('A part of Settings: every part is found by its own words, and has the focus', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    for (const [words, name] of [['dark', 'Theme'], ['font', 'Text size'], ['open files', 'Open files in'], ['diff', 'Code changes'], ['account', 'Accounts'], ['project', 'Projects'], ['agent', 'Reading order from your agent'], ['update', 'Version']]) {
      await choose(page, words, `Settings: ${name}`)
      const part = settings(page).getByRole('region', { name, exact: true })
      await expect(part).toBeFocused()
      await expect(part.getByRole('heading', { name })).toBeInViewport()
    }
  })

  test('A choice at once: theme, text size, file list, code changes and updates, without the one that is on', async () => {
    const { page } = await launch(createFake(long))
    await open(page, 'send.ts')
    await search(page, 'theme')
    await expect(group(page, 'Actions').locator('.sa-name')).toHaveText(['Theme: Light', 'Theme: Lavender', 'Settings: Theme'])
    await picture(page, 'search-theme')
    await page.keyboard.press('Escape')
    await choose(page, 'theme', 'Theme: Light')
    await choose(page, 'font', 'Text size: Larger')
    expect(await root(page)).toEqual({ theme: 'light', text: 'larger' })
    await search(page, 'side by side')
    await expect(group(page, 'Actions')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await choose(page, 'inline', 'Code changes: Inline')
    await expect(page.getByRole('button', { name: 'Inline', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await choose(page, 'side by side', 'Code changes: Side by side')
    await expect(page.getByRole('button', { name: 'Side by side', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await choose(page, 'tree', 'Open files in: File tree')
    await expect(page.getByRole('tree', { name: 'File tree' })).toBeVisible()
    await choose(page, 'reading order', 'Open files in: Reading order')
    await expect(page.getByRole('tree', { name: 'File tree' })).toHaveCount(0)
    await choose(page, 'update', 'Check for updates')
    await expect(page.getByRole('status', { name: 'Updates' })).toContainText('This build of cairn gets no updates.')
  })

  test('Signing out is not offered: nothing to sign out, remove or send', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    for (const words of ['sign out', 'remove', 'send comment', 'approve', 'merge now']) {
      await search(page, words)
      await expect(group(page, 'Actions')).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
    expect(fake.writes()).toEqual([])
  })

  test('Empty field without the app: the choices show once the user types, and Keys stays the same', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await search(page, '')
    await expect(group(page, 'Files').first()).toBeVisible()
    await expect(group(page, 'Actions').filter({ hasText: /Settings|Theme|Text size|updates/ })).toHaveCount(0)
  })
})
