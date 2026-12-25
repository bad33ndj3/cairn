import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, picture, start, test } from './app'
import { createFake, link, type Fake, type Files } from './fake-gitlab'

// Reading, deciding and coming back: the screen offers the next step. Invented data only.
const code = (name: string, ...own: string[]) => Array.from({ length: 120 }, (_, i) => own.find((l) => l.startsWith(`${i + 1} `))?.replace(/^\d+ /, '') ?? `  ${name}(${i + 1})`).join('\n') + '\n'
const files: Files = {
  'docs/guide.md': { old: '# Parcels\n\nA parcel is sent once.\n', new: '# Parcels\n\nA parcel is sent 8 times.\n' },
  'src/limits.ts': { old: code('limit'), new: code('limit', '4   most(8)') },
  'src/worker.ts': { old: code('step'), new: code('step', '20   retry(20)') },
}
const second: Files = { ...files, 'src/worker.ts': { old: code('step'), new: code('step', '20   retry(20)', '24   lock(24)') } }
const reviewed = () => {
  const fake = createFake(files)
  fake.decide('requested changes')
  return fake
}

const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.locator('.top').waitFor()
}
const launch = async (fake: Fake) => {
  const at = newFolder()
  const run = await start(at, fake)
  await open(run.page)
  return { ...run, at }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const path = (page: Page) => page.locator('.sheet-head .path')
const line = (page: Page, words: string) => page.locator('[data-line]', { hasText: words }).first()

test.describe('A file without news', () => {
  test('File that is not new: v goes to the next changed file, and marks nothing', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    await button(page, 'Since your review').click()
    await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
    await picture(page, 'next-step-4-nothing-changed')
    await expect(page.locator('main .btn-primary')).toHaveText(['Next changed file: worker.ts'])
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('src/worker.ts')
    await expect(line(page, 'lock(24)')).toBeVisible()
    await button(page, 'All changes').click()
    await expect(page.locator('.rail .progress')).toHaveText('0 of 3 viewed')
  })
  test('A file without news that is viewed already: it stays viewed, and v goes on', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    await page.keyboard.press('v')
    await openFile(page, 'limits.ts')
    await button(page, 'Since your review').click()
    await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
    await expect(page.locator('.sheet-head .viewed-label')).toHaveText('Viewed')
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('src/worker.ts')
    await button(page, 'All changes').click()
    await expect(page.locator('.rail .progress')).toHaveText('1 of 3 viewed')
  })
})
