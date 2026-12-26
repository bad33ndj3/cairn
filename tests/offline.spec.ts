import { expect, type Page } from '@playwright/test'
import { close, newFolder, picture, start, test, toFiles } from './app'
import { createFake, link, type Files } from './fake-gitlab'
import { folder, largeFile, sample } from './sample'

// The picture is still part of the repository. All nine changed files have lines to return to.
const { 'docs/queue.png': pictureFile, ...readable } = sample
// Give the short examples room to scroll when the offline banner appears.
const details = '\n\n' + largeFile(3200)
const couriers = readable['docs/couriers.md'].new + details
const files: Files = {
  ...readable,
  [`${folder}/tasks.md`]: { new: readable[`${folder}/tasks.md`].new + details },
  'docs/by-hand.md': { old: readable['docs/by-hand.md'].old + details },
  'docs/couriers.md': { ...readable['docs/couriers.md'], old: couriers, new: couriers },
  'src/retry.ts': { new: '// Retry a delivery.\n'.repeat(16) + readable['src/retry.ts'].new + 'retry()\n'.repeat(48) },
  'docs/queue.md': { new: largeFile(8000) },
  'src/queue.ts': { new: Array.from({ length: 60 }, (_, i) =>
    i === 24 ? `const delay = "${'Wait for the next courier. '.repeat(15)}"` : `send(${i})`).join('\n') + '\n' },
}
const stops = [
  [`${folder}/proposal.md`, 'Last month that happened'],
  [`${folder}/design.md`, 'The wait stands in the database'],
  [`${folder}/tasks.md`, 'Show the failed list'],
  [`${folder}/specs/delivery/spec.md`, 'The system SHALL double the wait'],
  ['docs/by-hand.md', 'Search the parcel'],
  ['docs/couriers.md', 'North and South'],
  ['docs/queue.md', 'The system SHALL keep parcel 8 for'],
  ['src/retry.ts', 'export const limit = 8'],
  ['src/queue.ts', 'const delay'],
] as const
const mark = process.env.CAIRN_MARK
const marks = mark ? [mark] : ['proposal.md', 'tasks.md']
const size = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '900' }
const viewed = (page: Page) => page.locator('.file.viewed .name')

for (const [path, words] of stops) {
  const lines = (files[path].new ?? files[path].old)!.split('\n')
  const line = 1 + lines.findIndex((s) => s.includes(words))
  const place = (page: Page) => page.locator(path.endsWith('.ts')
    ? `[data-additions] [data-content] > [data-line="${line}"], [data-unified] [data-content] > [data-line="${line}"]:not([data-line-type="change-deletion"])`
    : `.block [data-start="${line}"]`).filter({ hasText: words }).first()
  const top = (page: Page) => place(page).evaluate((e) => e.getBoundingClientRect().top)
  test(`Interrupted review · ${path} line ${line} · ${words}`, async () => {
    const data = newFolder()
    const fake = createFake(files, 'Please read the spec first.', { 'docs/queue.png': pictureFile.new! })
    const { app, page, oauth } = await start(data, fake, size, { keepLogin: true })
    await test.step('Open the sample and mark only ' + marks.join(', '), async () => {
      await page.getByLabel('Link to a merge request').fill(link)
      await picture(page, 'link')
      await page.getByRole('button', { name: 'Open', exact: true }).click()
      await expect(page.getByTestId('conversation')).toContainText('Please read the spec first')
      await toFiles(page)
      await expect(page.locator('.file')).toHaveCount(9)
      await page.getByRole('button', { name: 'Refresh' }).click()
      await expect(viewed(page)).toHaveCount(0)
      for (const name of marks) {
        await page.locator('.file .name').filter({ hasText: name }).click()
        await page.getByRole('button', { name: 'Viewed, next' }).click()
      }
      await expect(viewed(page)).toHaveText(marks)
    })
    await page.locator(`.file[data-path="${path}"]`).click()
    if (path.endsWith('design.md')) await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await expect(place(page)).toBeVisible()
    if (path.endsWith('queue.ts')) expect((await place(page).boundingBox())!.height).toBeGreaterThan(20)
    // A place in the last 40 px of the page comes back 80 px from the top, on purpose. So a line that stands low is first read
    // in the middle of the page, with the wheel, as a reader does. Then the test does not depend on how high the rows above it are.
    if ((await place(page).boundingBox())!.y > 600) {
      await place(page).hover()
      await page.mouse.wheel(0, (await top(page)) - 400)
      await expect.poll(() => top(page)).toBeLessThan(420)
    }
    await place(page).click()
    await expect(place(page)).toBeInViewport()
    await page.waitForTimeout(350) // The app saves the reading place after 150 ms.
    const expected = await top(page)
    await picture(page, 'stopped')
    await close(app)
    const reads = fake.log()
    expect(reads.some((r) => r.path.includes('/diffs'))).toBe(true)
    expect(reads.filter((r) => r.method !== 'GET')).toEqual([])
    // Every request reached the fake GitLab, each with cairn's own login.
    expect(oauth.api.map((r) => r.authorization?.split(' ')[0])).toEqual(reads.map(() => 'Bearer'))
    fake.change((state) => { state.cut = true })
    await test.step(`Continue offline at ${path}:${line} within 2 px of ${expected}`, async () => {
      const again = (await start(data, fake, size, { keepLogin: true })).page
      await again.getByRole('button', { name: /Send failed parcels again/ }).click()
      await expect(again.getByRole('alert')).toContainText('You read the version of')
      await expect(again.locator('.file[aria-current="page"]')).toHaveAttribute('data-path', path)
      await expect(viewed(again)).toHaveText(marks)
      if (path.endsWith('design.md')) await expect(again.getByAltText(/^Diagram/)).toBeVisible()
      await expect(place(again)).toBeInViewport()
      await expect.poll(async () => Math.abs(await top(again) - expected)).toBeLessThan(2)
      expect(fake.log().length).toBeGreaterThan(reads.length)
      expect(fake.writes()).toEqual([])
      test.info().annotations.push({ type: 'result', description: `${path}:${line} at ${await top(again)} px. Viewed: ${await viewed(again).allTextContents()}. No writes.` })
    })
  })
}
