import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, picture, start, test, toFiles } from './app'
import { createFake, link, people, type Fake, type Files } from './fake-gitlab'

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
const bar = (page: Page) => page.getByRole('region', { name: 'Since your review' })
const banner = (page: Page) => page.locator('.banner', { hasText: 'There is a newer version of this merge request' })
const card = (page: Page) => page.getByRole('region', { name: 'Reading order' })
const path = (page: Page) => page.locator('.sheet-head .path')
const line = (page: Page, words: string) => page.locator('[data-line]', { hasText: words }).first()

test.describe('After the decision', () => {
  /** Marks every file, and goes to the conversation. */
  const readAll = async (page: Page) => {
    await toFiles(page)
    for (let left = await page.locator('.rail .file:not(.viewed)').count(); left; left--) {
      await page.locator('.rail .file:not(.viewed)').first().click()
      await page.keyboard.press('v')
      await expect(page.locator('.rail .file:not(.viewed)')).toHaveCount(left - 1)
    }
    await page.getByTestId('conversation').waitFor()
  }
  const decide = async (page: Page, name: 'Approve' | 'Request changes' | 'Comment', words?: string) => {
    await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
    const panel = page.getByRole('dialog', { name: 'Finish review' })
    if (words) await panel.getByRole('textbox').first().fill(words)
    await panel.getByRole('button', { name, exact: true }).click()
    await expect(panel).toBeHidden()
  }

  test('Approve with every file viewed: the card says it, and leads back to the list', async () => {
    const { page } = await launch(createFake(files))
    await readAll(page)
    await expect(card(page).getByRole('button')).toHaveText('Finish review')
    await decide(page, 'Approve')
    await expect(page.locator('.top .turn')).toHaveText('You approved this')
    await picture(page, 'next-step-2-after-approve')
    await expect(card(page)).toContainText('You approved this.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await expect(card(page).getByRole('button')).toHaveClass('btn-primary')
    await card(page).getByRole('button').click()
    await expect(page.getByRole('region', { name: 'Recently opened' })).toBeVisible()
  })

  test('Beside Merge, the way back is a plain button', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      Object.assign(s.mr, { detailed_merge_status: 'mergeable', has_conflicts: false, blocking_discussions_resolved: true, head_pipeline: { id: 10477, status: 'success' } })
      s.approvals = { ...s.approvals, required: 1, by: [people.sam] }
    })
    const { page } = await launch(fake)
    await readAll(page)
    await decide(page, 'Approve')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await expect(page.getByRole('button', { name: 'Merge', exact: true })).toHaveClass('btn-merge')
    await expect(card(page).getByRole('button')).toHaveClass('btn')
  })

  test('Request changes and Comment lead back too, and new commits bring "Finish review" back', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await readAll(page)
    await decide(page, 'Comment', 'Two questions.')
    await expect(card(page)).toContainText('You sent your comments. Waiting for Sam.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await decide(page, 'Request changes', 'Please lock the job.')
    await expect(card(page)).toContainText('You requested changes. Waiting for Sam.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await test.step('The author pushes while the page is open', async () => {
      fake.push('second', second)
      await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
      await expect(banner(page)).toBeVisible()
      await expect(card(page).getByRole('button')).toHaveText('Finish review')
    })
    await test.step('Also after reading the new file', async () => {
      await button(page, 'Show the newer version').click()
      await expect(bar(page)).toContainText('1 new commit since your review')
      await readAll(page)
      await expect(card(page).getByRole('button')).toHaveText('Finish review')
    })
  })

  test('A pending comment after the decision: "Finish review" is back', async () => {
    const { page } = await launch(createFake(files))
    await readAll(page)
    await decide(page, 'Approve')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('One more thing.')
    await button(page, 'Add to review').click()
    await expect(card(page)).toContainText('You have 1 pending comment.')
    await expect(card(page).getByRole('button')).toHaveText('Finish review')
  })
})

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

test.describe('The next change', () => {
  const gone = Array.from({ length: 60 }, (_, i) => `  step(${i + 1})\n`)
  const changed: Files = { 'src/worker.ts': { old: gone.join(''), new: gone.map((l, i) => (i === 9 || i === 10 ? l.replace('step', 'retry') : i === 39 ? '' : l)).join('') } }

  test('Side by side: n goes to the new line, and c comments on that line', async () => {
    const fake = createFake(changed)
    const { page } = await launch(fake)
    await openFile(page, 'worker.ts')
    await button(page, 'Side by side').click()
    await expect(line(page, 'retry(10)')).toBeVisible()
    await page.keyboard.press('n')
    await page.keyboard.press('c')
    await page.getByRole('textbox', { name: 'Comment on line 10' }).fill('Why again?')
    await button(page, 'Send now').click()
    await expect.poll(() => fake.state.discussions.length).toBe(1)
    expect(fake.state.discussions[0].notes[0].position).toMatchObject({ new_line: 10 })
    await test.step('A line that is only gone has no new line, so it stays the old one', async () => {
      await line(page, 'retry(10)').click()
      await page.keyboard.press('n')
      await page.keyboard.press('c')
      await expect(page.getByRole('textbox', { name: 'Comment on old line 40' })).toBeFocused()
    })
  })
})
