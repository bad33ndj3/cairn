import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, discussion, link, people, type Fake, type Files } from './fake-gitlab'

// The top of a merge request: the title, where it goes, whose turn it is, and the tabs.
const before = Array.from({ length: 60 }, (_, i) => `  step(${i + 1})`)
const after = before.map((l, i) => (i === 33 || (i > 34 && i < 44) ? l.replace('step', 'retry') : l))
const text = (lines: string[]) => lines.join('\n') + '\n'
const guide = '# Parcels\n\nA parcel is sent at most 8 times.\n\nThen it is dead.\n'
const files: Files = {
  'src/worker.ts': { old: text(before), new: text(after) },
  'docs/guide.md': { old: guide.replace('8', '3'), new: guide },
  'src/other.ts': { old: 'const a = 1\n', new: 'const a = 2\n' },
}

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const top = (page: Page) => page.locator('header.top')
const turn = (page: Page) => top(page).locator('.turn')
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const refresh = (page: Page) => page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
const color = (page: Page, token: string) => page.evaluate((t) => {
  const probe = document.createElement('i')
  probe.style.color = `var(--${t})`
  document.body.append(probe)
  const value = getComputedStyle(probe).color
  probe.remove()
  return value
}, token)
const colorOf = (page: Page, selector: string) => page.locator(selector).evaluate((e) => getComputedStyle(e).color)
const box = async (page: Page, selector: string) => (await top(page).locator(selector).boundingBox())!
const comment = async (page: Page, words: string) => {
  await page.getByRole('button', { name: 'Write a comment' }).click()
  await page.keyboard.type(words)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator('main .pending', { hasText: words })).toBeVisible()
}

test.describe('the header of a merge request', () => {
  test('Your turn, then You approved: the sentence, the tabs with counts, and Finish review top right', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Is this fine?', fake.position('src/worker.ts', { new_line: 36 }))))
    const { page } = await launch(fake)
    await test.step('Your turn', async () => {
      await expect(turn(page)).toHaveText('Your turn: 3 files left')
      expect(await colorOf(page, 'header.top .turn')).toBe(await color(page, 'attention'))
      await expect(top(page).locator('.wants')).toHaveText(/^Open · Sam wants to merge retry-parcels into main · opened /)
    })
    await test.step('Counts', async () => {
      await expect(top(page).locator('.tab').first()).toHaveText('Conversation 1 open')
      await expect(top(page).locator('.files-tab')).toHaveText('Files 3')
      // Commits and Pipelines come from package 10 (commits-and-pipelines). The fake has 1 commit and no pipeline.
      await expect(top(page).locator('.tab')).toHaveText(['Conversation 1 open', 'Files 3', 'Commits 1', 'Pipelines 0'])
      await expect(top(page).locator('.line-counts')).toHaveText('+12 −12')
    })
    await test.step('Finish review top right, on the line of the title', async () => {
      const [title, finish] = [await box(page, 'h1'), await box(page, '.finish-button')]
      expect(finish.y).toBeLessThan(title.y + title.height)
      expect(finish.x).toBeGreaterThan(title.x + title.width)
      expect(finish.x + finish.width).toBeGreaterThan(1440 - 40)
    })
    await test.step('Pending comments on the button', async () => {
      await comment(page, 'Looks right')
      await expect(turn(page)).toHaveText('Your turn: 3 files left, 1 pending comment')
      await expect(top(page).locator('.finish-button')).toHaveText('Finish review · 1 pending')
      await picture(page, 'header-your-turn')
    })
    await test.step('You approved', async () => {
      await top(page).locator('.finish-button').click()
      await page.getByRole('dialog', { name: 'Finish review' }).getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(turn(page)).toHaveText('You approved this')
      expect(await colorOf(page, 'header.top .turn')).toBe(await color(page, 'success'))
      await expect(button(page, 'Take back approval')).toBeVisible()
      await picture(page, 'header-approved')
    })
  })

  test('Waiting for the author, New commits while you read, New commits since your review: the sentence follows', async () => {
    const fake = createFake(files)
    fake.change((s) => (s.reviewers = [{ user: people.robin, state: 'requested_changes' }]))
    fake.decide('requested changes')
    const { page } = await launch(fake)
    await expect(turn(page)).toHaveText('You requested changes. Waiting for Sam.')
    expect(await colorOf(page, 'header.top .turn')).toBe(await color(page, 'text-muted'))
    await page.locator('.file', { hasText: 'guide.md' }).click()
    await button(page, 'Viewed, next').click()
    await expect(page.locator('.file.viewed', { hasText: 'guide.md' })).toBeVisible()
    fake.push('second', { ...files, 'src/other.ts': { old: 'const a = 1\n', new: 'const a = 3\n' } }, { title: 'Count again' })
    await refresh(page)
    await expect(turn(page)).toHaveText('Your turn: new commits came while you read')
    await button(page, 'Show the newer version').click()
    await expect(turn(page)).toHaveText('Your turn: 1 new commit since your review')
    // Viewed marks stay for files that did not change.
    await expect(page.locator('.file.viewed', { hasText: 'guide.md' })).toBeVisible()
    expect(fake.writes().filter((w) => !w.path.endsWith('/draft_notes'))).toEqual([])
  })

  test('Your own merge request, Long title, Long branch name: two lines, cut in the middle, and Copy copies all of it', async () => {
    const fake = createFake(files)
    const title = `Send failed parcels again ${'and keep the parcel safe while it waits '.repeat(12)}`.slice(0, 400)
    const branch = 'feature/PARCEL-1482-retry-failed-parcels-with-a-growing-wait-and-keep-dead-ones-for-support'
    fake.change((s) => Object.assign(s.mr, { author: people.robin, title, source_branch: branch }))
    const { page, app } = await launch(fake)
    await test.step('Your own merge request', async () => {
      await expect(turn(page)).toHaveText('Your merge request. Waiting for the reviewers.')
      await expect(top(page).locator('.wants')).toContainText('Open · You want to merge')
    })
    await test.step('Long title', async () => {
      const h1 = top(page).locator('h1')
      await expect(h1).toHaveAttribute('title', title)
      const { height, lineHeight, cut } = await h1.evaluate((e) => ({ height: e.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(e).lineHeight), cut: e.scrollHeight > e.clientHeight }))
      expect(height).toBeLessThanOrEqual(2 * lineHeight + 1)
      expect(height).toBeGreaterThan(lineHeight + 1)
      expect(cut).toBe(true)
      const [head, finish] = [await box(page, 'h1'), await box(page, '.finish-button')]
      expect(finish.y).toBeLessThan(head.y + head.height)
    })
    await test.step('Long branch name', async () => {
      const code = top(page).locator('.wants code').first()
      await expect(code).toHaveText('feature/PARCEL-1482-re…dead-ones-for-support')
      await expect(code).toHaveAttribute('title', branch)
      await picture(page, 'header-long')
    })
    await test.step('Copy the branch', async () => {
      await top(page).getByRole('button', { name: 'Copy source branch name' }).click()
      await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(branch)
      await expect(page.locator('.review > .unseen[role="status"]')).toHaveText(`${branch} is copied.`)
    })
    await test.step('Someone else wrote last in a thread: your turn', async () => {
      fake.change((s) => s.discussions.push(discussion(people.sam, 'Why so often?', fake.position('src/worker.ts', { new_line: 36 }))))
      await refresh(page)
      await expect(turn(page)).toHaveText('Your turn: answer 1 thread')
    })
    expect(fake.writes()).toEqual([])
  })

  test('Merged: the header says so, comments still work, and there is no Merge button', async () => {
    const fake = createFake(files)
    fake.change((s) => (s.mr.state = 'merged'))
    const { page } = await launch(fake)
    await expect(top(page).locator('.wants')).toHaveText(/^Merged · Sam asked to merge retry-parcels into main/)
    await expect(turn(page)).toHaveText('Merged. You can still read and comment.')
    expect(await colorOf(page, 'header.top .turn')).toBe(await color(page, 'success'))
    await expect(button(page, 'Merge')).toHaveCount(0)
    await comment(page, 'Thanks')
    await expect(top(page).locator('.finish-button')).toHaveText('Finish review · 1 pending')
    await picture(page, 'header-merged')
  })
})
