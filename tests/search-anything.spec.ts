import { expect, type Page } from '@playwright/test'
import { newFolder, start, test } from './app'
import { createFake, link, sha, type Fake, type Files } from './fake-gitlab'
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
  await page.locator('.file', { hasText: name }).first().click()
  await page.getByTestId('page').waitFor()
}
const field = (page: Page) => page.getByRole('combobox', { name: 'Search anything' })
const window_ = (page: Page) => page.getByRole('dialog', { name: 'Search anything' })
const results = (page: Page) => page.getByRole('listbox', { name: 'Results' })
const chosen = (page: Page) => results(page).locator('[aria-selected="true"]')
const selected = (page: Page) => page.evaluate(() => getSelection()!.toString())
const status = (page: Page) => window_(page).getByRole('status')

/** The paths of the files that the main process asked from GitLab. */
const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/raw?')).map((l) => decodeURIComponent(l.path.split('/files/')[1].split('/raw')[0]))

test.describe('Text in all files, in the running app', () => {
  test('searchText through the bridge: the counts go up to all files', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    const before = asked(fake)
    const ask = () => page.evaluate(([head]) => (window as any).cairn.searchText({ host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'parcel'), [sha('head')])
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
    expect(await page.evaluate(([head]) => (window as any).cairn.searchText({ host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'x'.repeat(1001)), [sha('head')])).toMatchObject({ ok: false })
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
    expect(await scroll()).toBe(top)
    await page.keyboard.press('Escape')
    await expect(window_(page)).toBeHidden()
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.shadowRoot?.activeElement)).toBe(true)
    await page.keyboard.press('c')
    const comment = page.getByRole('textbox', { name: /Comment on/ })
    await comment.fill('A courier?')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(field(page)).toBeFocused()
    expect(await scroll()).toBe(top)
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
    await expect.poll(() => options.count()).toBeGreaterThan(12)
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-0')
    await page.keyboard.press('ArrowDown')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-1')
    await expect(chosen(page)).toHaveAttribute('id', 'sa-opt-1')
    await page.keyboard.press('ArrowUp')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', 'sa-opt-0')
    const total = await options.count()
    for (let i = 1; i < total; i++) await page.keyboard.press('ArrowDown')
    await expect(field(page)).toHaveAttribute('aria-activedescendant', `sa-opt-${total - 1}`)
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
    const before = await status(page).textContent()
    await page.keyboard.press('ArrowDown')
    await expect(status(page)).not.toHaveText(before!)
  })
})
