import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, fifty, inOneProject, people, sha } from './fake-gitlab'
import { sample } from './sample'

// The list of merge requests on the start screen: rows of 28 px, filters with counts, a project picker and the keyboard. Invented data only.
const wide = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '1000' }
const overview = (page: Page) => page.getByRole('region', { name: 'Merge requests that need you' })
const group = (page: Page, name: string) => overview(page).getByRole('region', { name })
const rows = (page: Page) => overview(page).locator('.mr-row')
const head = (page: Page, name: string) => group(page, name).locator('summary')
const scroller = (page: Page) => page.locator('main.start')
const filter = (page: Page, name: string) => overview(page).getByRole('group', { name: 'Status' }).getByRole('button', { name: new RegExp(`^${name} \\d+$`) })
const scope = (page: Page, name: string) => overview(page).getByRole('group', { name: 'Whose merge requests' }).getByRole('button', { name, exact: true })
const top = async (page: Page, selector: ReturnType<typeof head>) => (await selector.boundingBox())!.y
const fiftyAnd12 = () => {
  const fake = createFake(sample)
  // The sample merge request !12 is the only one cairn can open. It is the oldest in "Waiting for your review".
  fake.change((s) => {
    s.others = fifty({ width: 120 })
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
  })
  return fake
}

test('Overlapping refreshes: the newest list stays when the first reply arrives last', async () => {
  const fake = createFake(sample)
  const hold = '/merge_requests/30/reviewers'
  fake.change((s) => {
    s.others = inOneProject()
    s.hold = hold
  })
  const { page, oauth } = await start(newFolder(), fake, wide)
  await expect.poll(() => oauth.api.some((a) => a.path.includes(hold))).toBe(true)
  fake.change((s) => (s.others = inOneProject().slice(1)))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(rows(page)).toHaveCount(2)
  fake.change((s) => delete s.hold)
  await expect.poll(() => fake.log().some((a) => a.path.includes(hold))).toBe(true)
  // Allow the older reply to reach the window.
  await page.waitForTimeout(300)
  await expect(rows(page)).toHaveCount(2)
  await expect(overview(page)).not.toContainText('Count parcels per day')
  expect(fake.writes()).toEqual([])
})

test.describe('Rows on one line', () => {
  test('50 rows scroll with the group heads in place, and each row is 28 px high', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), { ...wide, CAIRN_HEIGHT: '700' })
    await expect(rows(page)).toHaveCount(51)
    await expect(overview(page).getByRole('heading', { level: 1 })).toHaveText('46 merge requests need you')
    for (const box of await rows(page).evaluateAll((all) => all.slice(0, 5).map((r) => r.getBoundingClientRect().height))) expect(box).toBe(28)
    const view = (await scroller(page).boundingBox())!
    await test.step('scrolled into the first group: its head stays on top', async () => {
      await scroller(page).evaluate((el) => void (el.scrollTop = 600))
      expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(600)
      await expect(rows(page).first()).not.toBeInViewport()
      expect(Math.abs((await top(page, head(page, 'Waiting for your review'))) - view.y)).toBeLessThanOrEqual(1)
    })
    await test.step('scrolled into the next group: that head takes the place', async () => {
      // The fifth row of the group at the top of the window, under the head.
      const fifth = (await group(page, 'Your merge requests').locator('.mr-row').nth(4).boundingBox())!
      await scroller(page).evaluate((el, by) => void (el.scrollTop += by), fifth.y - view.y)
      expect(Math.abs((await top(page, head(page, 'Your merge requests'))) - view.y)).toBeLessThanOrEqual(1)
      await expect(head(page, 'Your merge requests')).toBeInViewport()
      await expect(head(page, 'Waiting for your review')).not.toBeInViewport()
    })
    await picture(page, 'list-fifty-scrolled')
  })

  test('Same width for a short and a long list: 1200 pixels in a window of 1800, with 5 rows and with 51', async () => {
    const widths: number[] = []
    for (const most of [4, 50]) {
      const fake = fiftyAnd12()
      fake.change((s) => { s.others = s.others!.slice(0, most) })
      const { page, app } = await start(newFolder(), fake, { CAIRN_WIDTH: '1800', CAIRN_HEIGHT: '1000' })
      await expect(rows(page).first()).toBeVisible()
      expect(await rows(page).count()).toBeGreaterThanOrEqual(Math.min(most, 11))
      widths.push((await overview(page).boundingBox())!.width)
      await picture(page, `list-width-${most}`)
      await app.close()
    }
    expect(widths).toEqual([1200, 1200])
  })

  test('a title of 120 characters does not push the next step off the row', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    const first = rows(page).first()
    const title = first.locator('.mr-title')
    await expect(title).toHaveText(/^.{120}$/)
    const [row, name, next, status] = await Promise.all([first, title, first.locator('.mr-next'), first.locator('.mr-status')].map(async (l) => (await l.boundingBox())!))
    expect(row.height).toBe(28)
    expect(name.x + name.width).toBeLessThanOrEqual(next.x)
    expect(next.x + next.width).toBeLessThanOrEqual(row.x + row.width)
    expect(next.y).toBeGreaterThanOrEqual(row.y)
    expect(next.y + next.height).toBeLessThanOrEqual(row.y + row.height)
    await expect(first.locator('.mr-next')).toHaveText('Start reading')
    await expect(first.locator('.mr-status')).toHaveText('Pipeline failed')
    // Cut, with the full title in the tooltip.
    expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect(first.locator('.mr-main')).toHaveAttribute('title', /^.{120}$/)
    await expect(first).toContainText('api!100 · Sam')
    await picture(page, 'list-long-title')
  })

  test('Narrow window: at 700 pixels the title keeps its room, the number stays whole and only the face of the author stays', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), { CAIRN_WIDTH: '700', CAIRN_HEIGHT: '900' })
    const first = rows(page).first()
    await expect(first.locator('.mr-title')).toHaveText(/^.{120}$/)
    const [row, title, ref, next, status] = await Promise.all([first, first.locator('.mr-title'), first.locator('.mr-ref'), first.locator('.mr-next'), first.locator('.mr-status')].map(async (l) => (await l.boundingBox())!))
    expect(row.height).toBe(28)
    expect(title.width).toBeGreaterThanOrEqual(100)
    // The number of the merge request is whole. The author is a face, and the tooltip has both.
    expect(await first.locator('.mr-ref').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(ref.x).toBeGreaterThanOrEqual(title.x + title.width)
    await expect(first.locator('.mr-meta')).toHaveAttribute('title', 'api!100 · Sam')
    await expect(first).toContainText('api!100 · Sam')
    // Next step and status stay on the row, between the title and the number.
    expect(next.x).toBeGreaterThanOrEqual(title.x + title.width)
    expect(ref.x).toBeGreaterThanOrEqual(status.x + status.width)
    expect(status.x + status.width).toBeLessThanOrEqual(row.x + row.width)
    await expect(first.locator('.mr-next')).toHaveText('Start reading')
    await expect(first.locator('.mr-status')).toHaveText('Pipeline failed')
    await picture(page, 'list-narrow')
  })
})

test.describe('Scope and status filters', () => {
  test('Counts per filter, zero stays visible, and one status per row', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    await expect(rows(page)).toHaveCount(51)
    // !12 has no pipeline and GitLab says "unchecked" for it in the fake: no status, so it is in no filter.
    await expect(filter(page, 'Blocked')).toHaveText('Blocked 20')
    await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 2')
    await expect(filter(page, 'Waiting for approval')).toHaveText('Waiting for approval 10')
    await expect(filter(page, 'Open threads')).toHaveText('Open threads 9')
    await test.step('Blocked: a failed pipeline or a conflict', async () => {
      await filter(page, 'Blocked').click()
      await expect(filter(page, 'Blocked')).toHaveAttribute('aria-pressed', 'true')
      await expect(rows(page)).toHaveCount(20)
      for (const words of await overview(page).locator('.mr-status').allTextContents()) expect(['Pipeline failed', 'Conflict']).toContain(words)
      await filter(page, 'Blocked').click()
      await expect(rows(page)).toHaveCount(51)
    })
    await test.step('Mine: only your own, and the counts follow', async () => {
      await scope(page, 'Mine').click()
      await expect(rows(page)).toHaveCount(15)
      await expect(group(page, 'Waiting for your review')).toHaveCount(0)
      await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 2')
      await expect(filter(page, 'Blocked')).toHaveText('Blocked 6')
      await expect(filter(page, 'Open threads')).toHaveText('Open threads 2')
      await scope(page, 'To review').click()
      await expect(rows(page)).toHaveCount(36)
      await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 0')
      await expect(filter(page, 'Ready to merge')).toBeVisible()
    })
    await picture(page, 'list-filters')
  })
})

test.describe('Projects', () => {
  test('One project hides the picker', async () => {
    const fake = createFake(sample)
    fake.change((s) => (s.others = inOneProject()))
    const { page } = await start(newFolder(), fake, wide)
    await expect(rows(page)).toHaveCount(3)
    await expect(overview(page).getByRole('button', { name: /^Projects:/ })).toHaveCount(0)
    await expect(filter(page, 'Open threads')).toHaveText('Open threads 0')
    await expect(rows(page).filter({ hasText: 'Count parcels per day' }).locator('.mr-status')).toHaveText('Pipeline failed')
    await picture(page, 'list-one-project')
  })

  test('Many projects: the picker finds and chooses one, with how many need you', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    const picker = overview(page).getByRole('button', { name: /^Projects:/ })
    await expect(picker).toHaveText('Projects: All 14')
    await picker.click()
    await page.getByRole('searchbox', { name: 'Find a project' }).fill('maps')
    const menu = overview(page).getByRole('group', { name: 'Projects' })
    await expect(menu.getByRole('button')).toHaveCount(1)
    await expect(menu.getByRole('button', { name: /parcels\/maps/ })).toHaveText('parcels/maps3')
    await picture(page, 'list-picker')
    await menu.getByRole('button', { name: /parcels\/maps/ }).click()
    await expect(picker).toHaveText('Projects: parcels/maps')
    await expect(rows(page)).toHaveCount(3)
    for (const text of await rows(page).allTextContents()) expect(text).toContain('maps!')
    await expect(overview(page).getByRole('heading', { level: 1 })).toHaveText('3 merge requests need you')
  })
})

test.describe('Come back', () => {
  test('scroll position and folds survive opening a merge request and coming back', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    await expect(rows(page)).toHaveCount(51)
    await head(page, 'Waiting for the author').click()
    await expect(group(page, 'Waiting for the author').locator('.mr-row').first()).toBeHidden()
    const twelve = rows(page).filter({ hasText: 'Send failed parcels again' })
    await twelve.scrollIntoViewIfNeeded()
    const scrolled = await scroller(page).evaluate((el) => el.scrollTop)
    expect(scrolled).toBeGreaterThan(400)
    await twelve.click()
    await page.getByTestId('conversation').waitFor()
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(rows(page).first()).toBeVisible()
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(scrolled)
    await expect(group(page, 'Waiting for the author').locator('.mr-row').first()).toBeHidden()
    await expect(group(page, 'Waiting for the author').locator('details')).not.toHaveAttribute('open')
  })
})

test('Keyboard: down from the field goes into the list, up and down move, Enter opens', async () => {
  const fake = createFake(sample)
  fake.change((s) => {
    s.others = inOneProject()
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
  })
  const { page } = await start(newFolder(), fake, wide)
  await expect(rows(page)).toHaveCount(4)
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '')
  await page.getByLabel('Search, or paste a GitLab link to a merge request').focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).toContain('Count parcels per day')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).toContain('Retry a failed pickup')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  // The group head is on the way: Enter there folds the group.
  await expect.poll(focused).toMatch(/^Waiting for your review/)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).toContain('Send failed parcels again')
  await page.keyboard.press('Enter')
  await page.getByTestId('conversation').waitFor()
})

test('GitLab does not answer: a line above the list, the last list stays, and it goes when GitLab is back', async () => {
  const fake = createFake(sample)
  fake.change((s) => (s.others = inOneProject()))
  const { page } = await start(newFolder(), fake, wide)
  await expect(rows(page)).toHaveCount(3)
  fake.change((s) => (s.cut = true))
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  const line = overview(page).locator('.list-line')
  await expect(line).toHaveText(/^GitLab does not answer\. The list is from \d+ s ago\. cairn tries again by itself\.$/)
  // Above the list, and the rows stay.
  expect((await line.boundingBox())!.y).toBeLessThan((await rows(page).first().boundingBox())!.y)
  await expect(rows(page)).toHaveCount(3)
  await picture(page, 'list-no-answer')
  fake.change((s) => (s.cut = false))
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect(line).toHaveCount(0)
})

test('Progress of a large merge request: the bar stays inside its own small track', async () => {
  const paths = Array.from({ length: 12 }, (_, i) => `docs/route-${10 + i}.md`)
  const fake = createFake(Object.fromEntries(paths.map((path, i) => [path, { new: `# Route ${i}\n` }])))
  fake.change((s) => {
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
    s.others = inOneProject()
  })
  const { page } = await start(newFolder(), fake, wide)
  const row = rows(page).filter({ hasText: 'Send failed parcels again' })
  await row.click()
  await page.locator('.files-tab').click()
  await expect(page.locator('.bar-line .path')).toHaveText(paths[0])
  await page.getByRole('button', { name: 'Viewed, next' }).click()
  await expect(page.locator('.bar-line .path')).toHaveText(paths[1])
  await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
  await expect(row.locator('.mr-viewed')).toContainText('1 of 12 viewed')
  await picture(page, 'home-large-progress')
  const track = (await row.locator('.track').boundingBox())!
  const fill = (await row.locator('.track > span').boundingBox())!
  expect(fill).toMatchObject({ x: track.x, y: track.y, height: track.height })
  expect(Math.abs(fill.width - track.width * 0.08)).toBeLessThan(1)
})

for (const theme of ['Black', 'Light', 'Lavender']) {
  test(`Progress after reading in ${theme}: the home row has 3 of 9 viewed and risk from the order`, async () => {
    const paths = Array.from({ length: 9 }, (_, i) => `docs/route-${i}.md`)
    const order = paths.map((path, i) => `${i + 1}. **${i < 2 ? 'high' : 'low'}** \`${path}\`: Check the retry limit.`)
    const fake = createFake(Object.fromEntries(paths.map((path, i) => [path, { new: `# Route ${i}\n` }])), [`<!-- cairn:v2 head=${sha('head')} -->`, '### Delivery: Read the routes.', ...order, '<!-- /cairn -->'].join('\n'))
    fake.change((s) => {
      s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
      s.others = inOneProject()
    })
    const { page } = await start(newFolder(), fake, { CAIRN_HEIGHT: '900' })
    const band = page.locator('.band')
    if (theme !== 'Black') {
      await band.getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await band.getByRole('button', { name: 'Merge requests' }).click()
    }
    await expect(band.getByRole('searchbox')).toBeEditable()
    await expect(page.locator('main.start form')).toHaveCount(0)
    const row = rows(page).filter({ hasText: 'Send failed parcels again' })
    await expect(row.locator('.mr-risk')).toHaveText('2 high')
    await expect(rows(page).filter({ hasText: 'Show the courier' }).locator('.mr-risk')).toBeEmpty()
    await row.click()
    await page.locator('.files-tab').click()
    for (let i = 0; i < 3; i++) {
      await expect(page.locator('.bar-line .path')).toHaveText(paths[i])
      await page.getByRole('button', { name: 'Viewed, next' }).click()
    }
    await expect(page.locator('.bar-line .path')).toHaveText(paths[3])
    await band.getByRole('button', { name: 'Merge requests' }).click()
    await expect(row.locator('.mr-viewed')).toContainText('3 of 9 viewed')
    await expect(row.locator('.dots .on')).toHaveCount(3)
    await expect(row.locator('.mr-risk')).toHaveText('2 high')
    await picture(page, `home-${theme === 'Black' ? 'oled' : theme.toLowerCase()}`)
    expect(fake.writes()).toEqual([])
  })
}
