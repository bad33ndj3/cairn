import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, start, test } from './app'
import { at, createFake, discussion, link, people, type Fake, type Files } from './fake-gitlab'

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

const showNewer = async (page: Page) => {
  await refresh(page)
  await newer(page).getByRole('button', { name: 'Show the newer version' }).click()
  await expect(newer(page)).toHaveCount(0)
}
const onLine = async (page: Page, side: 'addition' | 'deletion', line: number, words: string) => {
  await page.locator(`[data-${side}s] [data-column-number="${line}"], [data-line-type="change-${side}"][data-column-number="${line}"]`).first().click()
  await page.keyboard.type(words)
  // The words are on the disk before the version changes.
  await expect(page.getByRole('navigation', { name: 'Changed files' })).toContainText('Not sent')
}

test('Removed line after a new target branch: the comment and the unsent text go along, and say it when the line is gone', async () => {
  const fake = createFake(files)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Why is this gone?', fake.position('src/a.ts', { old_line: 5 }))))
  const { page } = await launch(fake)
  const talk = page.getByTestId('conversation').locator('.thread')
  const excerpt = talk.getByLabel('Lines in this change').locator('.deletion')
  await expect(excerpt).toHaveText('5a(5)')
  await openFile(page, 'a.ts')
  await onLine(page, 'deletion', 5, 'My own')
  await page.getByRole('button', { name: 'Conversation' }).click()

  retarget(fake)
  await showNewer(page)
  await expect(excerpt).toHaveText('7a(5)')
  await expect(talk).toContainText('line 7')
  await expect(talk).not.toContainText('line 5')
  await picture(page, 'removed-line-moved-conversation')
  await openFile(page, 'a.ts')
  const below = page.locator('.code-notes[data-at="old:7"]')
  await expect(below).toContainText('Why is this gone?')
  const own = below.getByRole('textbox', { name: 'Comment on old line 7' })
  await expect(own).toHaveValue('My own')
  // Typing on stores the words, and not the number of today.
  await own.fill('My own words')
  await expect(own).toHaveValue('My own words')
  await expect(page.locator('.code-notes[data-at="old:5"]')).toHaveCount(0)
  await picture(page, 'removed-line-moved-file')
  await page.getByRole('button', { name: 'Conversation' }).click()

  // The third target branch never had this line.
  fake.retarget('third', { 'src/a.ts': { old: ten('a').replace('a(5)\n', ''), new: files['src/a.ts'].new } })
  await showNewer(page)
  await expect(talk).toContainText('Outdated thread, old line 5 of the version it was written on')
  await expect(talk.getByRole('group', { name: 'What happened to these lines' }).locator('pre')).toHaveText('a(5)')
  await expect(talk.getByLabel('Lines in this change')).toHaveCount(0)
  await picture(page, 'removed-line-gone-conversation')
  await openFile(page, 'a.ts')
  const above = page.getByRole('region', { name: 'Comments without a line in this diff' })
  await expect(above).toContainText('Outdated thread, old line 5 of the version it was written on')
  await expect(above.getByRole('textbox')).toHaveValue('My own words')
  await expect(page.locator('.code-notes .thread, .code-notes [data-draft]')).toHaveCount(0)
  await picture(page, 'removed-line-gone-file')
  // It goes to the line that the user read.
  await above.getByRole('button', { name: 'Send now' }).click()
  await expect.poll(() => bodies(fake)).toEqual(['Why is this gone?', 'My own words'])
  expect(fake.state.discussions[1].notes[0].position).toMatchObject({ base_sha: at('head').base, old_line: 5 })
})

test('Number of a removed line without its texts: after a new target branch cairn says of which version it is', async () => {
  const made: Files = { 'src/a.ts': { ...files['src/a.ts'], generated: true }, 'src/b.ts': files['src/b.ts'] }
  const fake = createFake(made)
  fake.change((s) => s.discussions.push(
    discussion(people.sam, 'Why is this gone?', fake.position('src/a.ts', { old_line: 5 })),
    discussion(people.sam, 'And this?', fake.position('src/b.ts', { old_line: 5 })),
  ))
  const { page } = await launch(fake)
  const card = page.getByRole('region', { name: 'Comments on this file' })
  await openFile(page, 'a.ts')
  await expect(card).toContainText('Old line 5')
  await expect(card).not.toContainText('of the version')
  await openFile(page, 'b.ts')
  await onLine(page, 'deletion', 5, 'My own')
  await page.getByRole('button', { name: 'Add to review' }).click()
  await finish(page)
  const pending = panel(page).locator('.pending-list')
  await expect(pending.getByRole('button', { name: 'b.ts:5 (old)', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  fake.retarget('release', { 'src/a.ts': { ...made['src/a.ts'], old: `extra\nextra\n${ten('a')}` }, 'src/b.ts': { ...made['src/b.ts'], old: `extra\nextra\n${ten('b')}` } })
  await showNewer(page)
  await finish(page)
  await expect(pending.getByRole('button', { name: 'b.ts:5 (old) of the version it was written on', exact: true })).toBeVisible()
  await picture(page, 'old-number-finish')
  await page.keyboard.press('Escape')
  await openFile(page, 'a.ts')
  await expect(card).toContainText('Old line 5 of the version it was written on')
  await picture(page, 'old-number-collapsed')
  await page.getByRole('button', { name: 'Show the changes' }).click()
  await expect(page.locator('.code-notes[data-at="old:7"]')).toContainText('Old line 7')

  // The third target branch has the same b.ts as the merge request, so that file is gone from it.
  fake.retarget('third', { 'src/a.ts': made['src/a.ts'] })
  await showNewer(page)
  await page.getByRole('button', { name: 'Conversation' }).click()
  await expect(page.getByRole('region', { name: 'Comments on files that are gone' })).toContainText('src/b.ts, line 5 of the version it was written on')
})

test('Number of a removed line in the changes since a review: cairn says of which version it is', async () => {
  const text = 'One.\n\nGone.\n\nLast.\n'
  const now = { 'src/a.ts': { old: ten('a'), new: `${files['src/a.ts'].new}more\n` }, 'docs/a.md': { old: text, new: 'One.\n\nLast.\n\nMore.\n' } }
  const fake = createFake({ 'src/a.ts': files['src/a.ts'], 'docs/a.md': { old: text, new: 'One.\n\nLast.\n' } })
  fake.decide('requested changes')
  fake.push('second', now)
  fake.change((s) => s.discussions.push(
    discussion(people.sam, 'Why is this gone?', fake.position('src/a.ts', { old_line: 5 }, at('second').head)),
    discussion(people.sam, 'And this?', fake.position('docs/a.md', { old_line: 3 }, at('second').head)),
  ))
  fake.retarget('release', { 'src/a.ts': { ...now['src/a.ts'], old: `extra\nextra\n${ten('a')}` }, 'docs/a.md': { ...now['docs/a.md'], old: `Extra.\n\n${text}` } })
  const { page } = await launch(fake)
  for (const [name, words] of [['a.ts', 'On old line 5 of the version it was written on. Choose All changes to see it there'], ['a.md', 'On old text of this file. Choose All changes to see it there (old line 3 of the version it was written on)']]) {
    await openFile(page, name)
    await page.getByRole('button', { name: 'Since your review', exact: true }).click()
    await expect(page.locator('.above .thread')).toContainText(words)
  }
})

for (const [what, path, now, before, after, line, quote] of [
  ['code that moved', 'src/a.ts', files['src/a.ts'].new!, ten('a'), `extra\nextra\n${ten('a')}`, 5, 'a(5)'],
  ['code that is gone', 'src/a.ts', files['src/a.ts'].new!, ten('a'), ten('a').replace('a(5)\n', ''), 5, 'a(5)'],
  ['Markdown that moved', 'docs/a.md', 'One.\n\nLast.\n', 'One.\n\nGone.\n\nLast.\n', 'Extra.\n\nOne.\n\nGone.\n\nLast.\n', 3, 'Gone.'],
  ['Markdown that is gone', 'docs/a.md', 'One.\n\nLast.\n', 'One.\n\nGone.\n\nLast.\n', 'Extra.\n\nOne.\n\nLast.\n', 3, 'Gone.'],
] as const) test(`Quote after a new target branch, ${what}: a file without a diff gets the words of the line that the user read`, async () => {
  const fake = createFake({ [path]: { old: before, new: now } })
  const noDiff = () => fake.change((s) => s.versions.flatMap((v) => v.diffs).concat(s.diffs).forEach((d) => Object.assign(d, { diff: '', too_large: true })))
  noDiff()
  const { page } = await launch(fake)
  const name = path.split('/')[1]
  await openFile(page, name)
  if (name === 'a.ts') {
    await page.getByRole('button', { name: 'Compare both versions' }).click()
    await onLine(page, 'deletion', line, 'My own')
  } else {
    await page.getByRole('button', { name: 'Show old text' }).click()
    await page.locator('.block', { hasText: 'Gone.' }).last().click()
    await page.keyboard.press('c')
    await page.keyboard.type('My own')
    await expect(page.getByRole('navigation', { name: 'Changed files' })).toContainText('Not sent')
  }
  fake.retarget('release', { [path]: { old: after, new: now } })
  noDiff()
  await showNewer(page)
  await openFile(page, name)
  await page.getByRole('textbox', { name: /^Comment on/ }).fill('My own words')
  await page.getByRole('button', { name: 'Send now' }).click()
  await expect.poll(() => bodies(fake)).toEqual([`<!-- cairn:lines ${line} -->\n\`${path}:${line}\`\n\n> ${quote}\n\nMy own words`])
  expect(fake.state.discussions[0].notes[0].position).toMatchObject({ position_type: 'file', base_sha: at('head').base })
})

test('Quote after a push, a new line that moved: a file without a diff gets the words of the line that the user read', async () => {
  const fake = createFake(files)
  const noDiff = () => fake.change((s) => s.versions.flatMap((v) => v.diffs).concat(s.diffs).forEach((d) => Object.assign(d, { diff: '', too_large: true })))
  noDiff()
  const first = fake.state.mr.diff_refs.head_sha
  const { page } = await launch(fake)
  await openFile(page, 'a.ts')
  await page.getByRole('button', { name: 'Compare both versions' }).click()
  await onLine(page, 'addition', 5, 'My own')
  fake.push('newer', { ...files, 'src/a.ts': { old: ten('a'), new: `extra\nextra\n${files['src/a.ts'].new}` } })
  noDiff()
  await showNewer(page)
  await openFile(page, 'a.ts')
  await page.getByRole('textbox', { name: 'Comment on line 7' }).fill('My own words')
  await page.getByRole('button', { name: 'Send now' }).click()
  await expect.poll(() => bodies(fake)).toEqual(['<!-- cairn:lines 5 -->\n`src/a.ts:5`\n\n> b(5)\n\nMy own words'])
  expect(fake.state.discussions[0].notes[0].position).toMatchObject({ position_type: 'file', head_sha: first })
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
