import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, start, test } from './app'
import { at, createFake, link, type Fake, type Files } from './fake-gitlab'

const ten = (word: string) => Array.from({ length: 10 }, (_, i) => `${word}(${i + 1})\n`).join('')
const files: Files = { 'src/a.ts': { old: ten('a'), new: ten('a').replace('a(5)', 'b(5)') }, 'src/b.ts': { old: ten('b'), new: ten('b').replace('b(5)', 'c(5)') } }

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const refresh = async (page: Page) => {
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect(page.locator('.status-bar').getByRole('button', { name: 'Refresh' })).toBeEnabled()
}
const panel = (page: Page) => page.getByRole('dialog', { name: 'Finish review' })
const finish = (page: Page) => page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
const decide = (page: Page, name: 'Approve' | 'Comment') => panel(page).getByRole('button', { name, exact: true })
/** What people wrote, without the news of GitLab. */
const bodies = (fake: Fake) => fake.state.discussions.flatMap((d) => d.notes.filter((n: any) => !n.system).map((n: any) => n.body))

/** Another target branch: the same head commit, `b.ts` is not in the changes anymore, and the old `a.ts` has two more lines. */
const retarget = (fake: Fake) => fake.retarget('release', { 'src/a.ts': { old: `extra\nextra\n${ten('a')}`, new: files['src/a.ts'].new } })
const newer = (page: Page) => page.locator('.banner', { hasText: 'There is a newer version of this merge request' })

test('Typing while a comment is on its way: the new words stay in the field', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
  await page.keyboard.type('First words.')
  fake.change((s) => void (s.hold = 'merge_requests/12/notes'))
  await page.keyboard.press('ControlOrMeta+Shift+Enter')
  const field = page.getByRole('textbox', { name: 'General comment' })
  await expect(field).not.toBeEditable()
  // The user reads on, and comes back to the field.
  await openFile(page, 'a.ts')
  await page.getByRole('button', { name: 'Conversation' }).click()
  await expect(field).toBeEditable()
  await field.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' And more.')
  fake.change((s) => void (s.hold = undefined))
  // The first words are on the page as a comment, so the answer of GitLab came.
  await expect(page.getByTestId('conversation').locator('article', { hasText: 'First words.' }).first()).toBeVisible()
  await expect(field).toHaveValue('First words. And more.')
  expect(bodies(fake)).toEqual(['First words.'])
})

test('More lines after a lost answer: the comment is in GitLab once', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await openFile(page, 'a.ts')
  const line = (n: number) => page.locator(`[data-additions] [data-column-number="${n}"], [data-unified] [data-column-number="${n}"]:not([data-line-type="change-deletion"])`).first()
  await line(5).click()
  await page.keyboard.type('Why?')
  // GitLab takes it, and then the connection is gone.
  fake.change((s) => (s.faults = [{ method: 'POST', match: '/discussions', times: 1, act: 'cut' }]))
  await page.keyboard.press('ControlOrMeta+Shift+Enter')
  await expect(page.getByText(/It may have arrived/).first()).toBeVisible({ timeout: 30_000 })
  await line(7).click({ modifiers: ['Shift'] })
  await expect(page.getByText('New thread on lines 5 to 7')).toBeVisible()
  fake.change((s) => (s.cut = false))
  await page.getByRole('button', { name: 'Send now', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /Comment on/ })).toHaveCount(0)
  expect(bodies(fake)).toEqual(['Why?'])
})

test('Summary that arrived after all: it leaves the panel, and other words stay', async () => {
  for (const more of ['', ' And more.']) {
    const fake = createFake(files)
    const { app, page } = await launch(fake)
    await finish(page)
    const summary = panel(page).getByLabel('Summary (optional)')
    await summary.fill('Fine.')
    // GitLab takes it, and then the connection is gone.
    fake.change((s) => (s.faults = [{ method: 'POST', match: '/notes', times: 1, act: 'cut' }]))
    await decide(page, 'Comment').click()
    await expect(panel(page).getByRole('alert')).toContainText('It may have arrived', { timeout: 30_000 })
    await expect(summary).toHaveValue('Fine.')
    if (more) await summary.fill(`Fine.${more}`)
    fake.change((s) => (s.cut = false))
    await panel(page).getByRole('button', { name: 'Close' }).click()
    await refresh(page)
    await finish(page)
    await expect(panel(page).getByText('Your summary did arrive.')).toBeVisible()
    await expect(panel(page).getByRole('alert')).toHaveCount(0)
    await expect(summary).toHaveValue(more && `Fine.${more}`)
    if (more) {
      await decide(page, 'Comment').click()
      await expect(panel(page)).toBeHidden()
    } else await expect(decide(page, 'Comment')).toBeDisabled()
    expect(bodies(fake)).toEqual(more ? ['Fine.', `Fine.${more}`] : ['Fine.'])
    await close(app)
  }
})

test('Another target branch just before approving: nothing is sent, and the new changes are one click away', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  retarget(fake)
  await refresh(page)
  await expect(newer(page)).toBeVisible()
  await finish(page)
  await panel(page).getByLabel('Summary (optional)').fill('Fine.')
  await decide(page, 'Approve').click()
  await expect(panel(page).getByRole('alert')).toContainText('There is a newer version that you did not read. Nothing is sent')
  expect([fake.state.approvals.by, bodies(fake)]).toEqual([[], []])
  await panel(page).getByRole('button', { name: 'Show the newer version' }).click()
  await expect(newer(page)).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Changed files' }).getByText('b.ts')).toHaveCount(0)
  await finish(page)
  await expect(panel(page).getByLabel('Summary (optional)')).toHaveValue('Fine.')
})

test('Approval that GitLab refuses until the next push: cairn says why, and opens it in GitLab', async () => {
  const fake = createFake(files)
  const { app, page } = await launch(fake)
  retarget(fake)
  await refresh(page)
  await newer(page).getByRole('button', { name: 'Show the newer version' }).click()
  await finish(page)
  await decide(page, 'Approve').click()
  const alert = panel(page).getByRole('alert')
  await expect(alert).toContainText('Until the next push, you can only approve on the website of GitLab. Your approval is not sent.')
  await expect(alert).not.toContainText('newer version')
  await expect(alert.getByRole('button', { name: 'Show the newer version' })).toHaveCount(0)
  await app.evaluate(({ shell }) => ((shell as any).openExternal = async (url: string) => ((globalThis as any).opened = url)))
  await alert.getByRole('button', { name: 'Open in GitLab' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toBe(link)
  expect(fake.state.approvals.by).toEqual([])
})

test('Comment on the version before: it goes to the lines that the user read, also of a file that left the merge request', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  retarget(fake)
  await refresh(page)
  // The user reads on in the version before.
  await expect(newer(page)).toBeVisible()
  for (const [name, side, line, words] of [['a.ts', 'deletions', 5, 'Why is this gone?'], ['b.ts', 'additions', 5, 'And this?']] as const) {
    await openFile(page, name)
    await page.locator(`[data-${side}] [data-column-number="${line}"], [data-line-type="change-${side === 'deletions' ? 'deletion' : 'addition'}"][data-column-number="${line}"]`).first().click()
    await page.keyboard.type(words)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(() => fake.state.drafts.map((d) => d.note)).toContainEqual(expect.stringContaining(words))
  }
  const places = fake.state.drafts.map((d) => [d.position.new_path, d.position.base_sha, d.position.old_line ?? null, d.position.new_line ?? null])
  expect(places).toEqual([['src/a.ts', at('head').base, 5, null], ['src/b.ts', at('head').base, null, 5]])
  // A text on that file that is not sent stays within reach in the newer version.
  await page.locator('[data-line-type="change-deletion"][data-column-number="5"]').first().click()
  await page.keyboard.type('Not sent yet')
  await newer(page).getByRole('button', { name: 'Show the newer version' }).click()
  await page.getByRole('button', { name: 'Conversation' }).click()
  await expect(page.getByRole('region', { name: 'Comments on files that are gone' }).getByRole('textbox')).toHaveValue('Not sent yet')
})

test('Viewed on the version before: the newer version still has to be read', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  retarget(fake)
  await refresh(page)
  await expect(newer(page)).toBeVisible()
  await openFile(page, 'a.ts')
  await page.keyboard.press('v')
  const row = page.getByRole('navigation', { name: 'Changed files' }).locator('.file[data-path="src/a.ts"]')
  await expect(row).toContainText('Viewed, ')
  await newer(page).getByRole('button', { name: 'Show the newer version' }).click()
  await expect(newer(page)).toHaveCount(0)
  await openFile(page, 'a.ts')
  await expect(row).toContainText('Not viewed, ')
})
