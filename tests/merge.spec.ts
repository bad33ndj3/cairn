import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test, type Run } from './app'
import { createFake, link, people, sha, type Fake, type Files } from './fake-gitlab'

// Merging from the Checks card: Merge and Merge when ready, the dialog that asks first, and no merge of a commit the user did not see.
const text = (lines: string[]) => lines.join('\n') + '\n'
const before = Array.from({ length: 20 }, (_, i) => `  step(${i + 1})`)
const files: Files = {
  'src/worker.ts': { old: text(before), new: text(before.map((l, i) => (i === 4 ? l.replace('step', 'retry') : l))) },
  'docs/guide.md': { old: '# Parcels\n\nSent at most 3 times.\n', new: '# Parcels\n\nSent at most 8 times.\n' },
}
const ready = (s: Fake['state']) => {
  Object.assign(s.mr, { detailed_merge_status: 'mergeable', has_conflicts: false, blocking_discussions_resolved: true, head_pipeline: { id: 10477, status: 'success' } })
  s.approvals = { ...s.approvals, required: 1, by: [people.sam] }
}

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const side = (page: Page) => page.getByRole('complementary', { name: 'Reading and merging' })
const mergeButton = (page: Page) => side(page).getByRole('button', { name: 'Merge', exact: true })
const whenReadyButton = (page: Page) => side(page).getByRole('button', { name: 'Merge when ready', exact: true })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Merge this merge request' })
const turn = (page: Page) => page.locator('.top .turn')
const refresh = async (page: Page) => {
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect(page.locator('.status-bar').getByRole('button', { name: 'Refresh' })).toBeEnabled()
}
const merges = (fake: Fake) => fake.writes().filter((w) => w.method === 'PUT' && w.path.endsWith('/merge'))
/** The merge call reached the sign-in server of the fake, where `hold` keeps it waiting. */
const asked = (run: Run) => expect.poll(() => run.oauth.api.some((a) => a.path.endsWith('merge_requests/12/merge'))).toBe(true)
/** Links that cairn opened in the browser, instead of opening them. */
async function catchLinks(run: Run) {
  await run.app.evaluate(({ shell }) => {
    const self = globalThis as any
    self.__links = []
    shell.openExternal = async (url: string) => void self.__links.push(url)
  })
  return () => run.app.evaluate(() => (globalThis as any).__links as string[])
}

test.describe('merging', () => {
  test('Merge after the dialog: nothing is written before Merge now, the button is off while GitLab answers, and the head on screen goes along', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      ready(s)
      s.mr.author = people.robin
    })
    const run = await launch(fake)
    const { page } = run
    await test.step('Your own merge request is ready: the header says so, and the Checks card has Merge', async () => {
      await expect(turn(page)).toHaveText('Ready to merge')
      await expect(side(page).locator('.checks-card summary')).toHaveText(/^Ready to merge$/)
      await expect(mergeButton(page)).toBeVisible()
      await picture(page, 'merge-checks-card')
    })
    await test.step('The dialog asks first. Cancel writes nothing', async () => {
      await mergeButton(page).click()
      await expect(dialog(page).getByRole('heading', { name: 'Merge !12 into main?' })).toBeVisible()
      await expect(dialog(page)).toContainText('Send failed parcels again. Pipeline passed, 1 of 1 approved, no open threads, no conflicts.')
      await expect(dialog(page).getByRole('checkbox', { name: 'Squash the commits into one' })).toBeChecked()
      await expect(dialog(page).getByRole('checkbox', { name: 'Delete the branch retry-parcels' })).toBeChecked()
      await expect(dialog(page)).toContainText('This writes to GitLab and cannot be undone from cairn.')
      await picture(page, 'merge-dialog')
      await dialog(page).getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog(page)).toBeHidden()
      expect(fake.writes()).toEqual([])
    })
    await test.step('GitLab refuses the merge: the dialog says so, and nothing changed', async () => {
      fake.change((s) => s.faults.push({ method: 'PUT', match: 'merge_requests/12/merge', times: 1, act: 405 }))
      await mergeButton(page).click()
      await dialog(page).getByRole('button', { name: 'Merge now' }).click()
      await expect(dialog(page).getByRole('alert')).toContainText('Not merged')
      await expect(dialog(page).getByRole('alert')).toContainText('GitLab refused this: invented fault')
      expect(fake.state.mr.state).toBe('opened')
      await dialog(page).getByRole('button', { name: 'Close' }).click()
    })
    await test.step('Merge now: off while GitLab answers, then merged with the choices and the head commit on screen', async () => {
      await mergeButton(page).click()
      // Opened again, the dialog starts without the old refusal.
      await expect(dialog(page).getByRole('alert')).toHaveCount(0)
      await dialog(page).getByRole('checkbox', { name: 'Squash the commits into one' }).uncheck()
      fake.change((s) => (s.hold = 'merge_requests/12/merge'))
      const writesBefore = merges(fake).length
      await dialog(page).getByRole('button', { name: 'Merge now' }).click()
      await asked(run)
      await expect(dialog(page).getByRole('button', { name: 'Merging…' })).toBeDisabled()
      await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeDisabled()
      await picture(page, 'merge-busy')
      fake.change((s) => (s.hold = undefined))
      await expect(dialog(page)).toBeHidden()
      await expect(turn(page)).toHaveText('Merged. You can still read and comment.')
      await expect(mergeButton(page)).toHaveCount(0)
      await expect(side(page).locator('.checks-card')).toHaveCount(0)
      expect(merges(fake).slice(writesBefore).map((w) => w.body)).toEqual([{ sha: sha('head'), squash: false, should_remove_source_branch: true }])
      expect(fake.state.mr.state).toBe('merged')
    })
  })

  /** How Merge looks, and where it stands. */
  const look = (page: Page) => mergeButton(page).evaluate((button: HTMLButtonElement) => {
    const style = getComputedStyle(button)
    return { fill: style.backgroundColor, edge: style.borderTopColor, word: style.color, x: button.getBoundingClientRect().x, height: button.getBoundingClientRect().height, title: button.title, row: button.parentElement!.className }
  })
  /** A check that passed is plain, one that asks for something is bold. */
  const weights = (page: Page) => side(page).locator('.check').evaluateAll((all) => all.map((check) => [!!check.querySelector('.state-icon.success'), getComputedStyle(check.querySelector('strong')!).fontWeight]))

  test('Quiet Merge until every file is viewed: only an edge, the same place, and it works; green after the last file', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      ready(s)
      s.mr.author = people.robin
    })
    const { page } = await launch(fake)
    const clear = 'rgba(0, 0, 0, 0)'
    const quiet = await look(page)
    await test.step('Two files are not viewed: Merge has only its edge and says why', async () => {
      expect(quiet).toMatchObject({ fill: clear, title: '2 files not viewed yet', height: 32, row: 'merge-actions' })
      expect(quiet.edge).toBe(quiet.word)
      await expect(mergeButton(page)).toHaveAccessibleName('Merge')
      // "Start with" is the only filled button of the column.
      expect(await side(page).locator('.btn-primary').evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe(clear)
      expect(await weights(page)).toEqual([[true, '400'], [true, '400'], [true, '400'], [true, '400']])
      await picture(page, 'merge-quiet')
    })
    await test.step('It works: the dialog opens', async () => {
      await mergeButton(page).click()
      await expect(dialog(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
      expect(fake.writes()).toEqual([])
    })
    await test.step('One file viewed: still quiet, with the new number', async () => {
      await page.locator('.tabs .files-tab').click()
      await page.getByRole('button', { name: 'Viewed, next', exact: true }).click()
      await page.locator('.tabs').getByRole('button', { name: /^Conversation/ }).click()
      expect(await look(page)).toMatchObject({ fill: clear, title: '1 file not viewed yet', x: quiet.x })
    })
    await test.step('Every file viewed: Merge is the green button, on the same place, and says nothing more', async () => {
      await page.locator('.tabs .files-tab').click()
      await page.locator('.rail .file:not(.viewed)').click()
      await page.locator('.sheet-head .btn-primary').click()
      await page.locator('.tabs').getByRole('button', { name: /^Conversation/ }).click()
      expect(await look(page)).toEqual({ ...quiet, fill: quiet.edge, word: expect.not.stringMatching(quiet.word.replace(/[()]/g, '\\$&')), title: '' })
      await expect(mergeButton(page)).toHaveAccessibleName('Merge')
      await picture(page, 'merge-all-viewed')
    })
  })

  test('Merge request without files: there is nothing to view, so Merge is green and says nothing about files', async () => {
    const fake = createFake({})
    fake.change((s) => {
      ready(s)
      s.mr.author = people.robin
    })
    const { page } = await launch(fake)
    const now = await look(page)
    expect(now.title).toBe('')
    expect(now.fill).toBe(now.edge)
    expect(now.fill).not.toBe('rgba(0, 0, 0, 0)')
  })

  test('New commits between opening the Merge dialog and confirming: no merge, "There is a newer commit. Read it first."', async () => {
    const fake = createFake(files)
    fake.change(ready)
    const run = await launch(fake)
    const { page } = run
    await test.step('A push after the dialog opened: cairn asks first and does not call merge', async () => {
      await mergeButton(page).click()
      fake.push('second', { ...files, 'docs/guide.md': { ...files['docs/guide.md'], new: '# Parcels\n\nSent at most 9 times.\n' } })
      await dialog(page).getByRole('button', { name: 'Merge now' }).click()
      await expect(dialog(page).getByRole('alert')).toContainText('There is a newer commit. Read it first.')
      await expect(dialog(page).getByRole('alert')).toContainText('Nothing is merged.')
      await expect(dialog(page).getByRole('button', { name: 'Merge now' })).toBeDisabled()
      await expect(page.getByRole('status').filter({ hasText: 'There is a newer version of this merge request.' })).toBeVisible()
      await picture(page, 'merge-newer-commit')
      expect(merges(fake)).toEqual([])
      expect(fake.state.mr.state).toBe('opened')
    })
    await test.step('A push while the merge call waits: GitLab refuses the head commit cairn sends', async () => {
      await dialog(page).getByRole('button', { name: 'Show the newer version' }).click()
      await expect(dialog(page)).toBeHidden()
      await mergeButton(page).click()
      await expect(dialog(page).getByRole('alert')).toHaveCount(0)
      fake.change((s) => (s.hold = 'merge_requests/12/merge'))
      await dialog(page).getByRole('button', { name: 'Merge now' }).click()
      await asked(run)
      fake.push('third', { ...files, 'docs/guide.md': { ...files['docs/guide.md'], new: '# Parcels\n\nSent at most 10 times.\n' } })
      fake.change((s) => (s.hold = undefined))
      await expect(dialog(page).getByRole('alert')).toContainText('There is a newer commit. Read it first.')
      expect(merges(fake).map((w) => w.body.sha)).toEqual([sha('second')])
      expect(fake.state.mr.state).toBe('opened')
    })
  })

  test('Target changed: confirming the old target writes nothing', async () => {
    const fake = createFake(files)
    fake.change(ready)
    const { page } = await launch(fake)
    await mergeButton(page).click()
    await expect(dialog(page)).toContainText('into main?')
    fake.change((s) => (s.mr.target_branch = 'release'))
    await dialog(page).getByRole('button', { name: 'Merge now' }).click()
    await expect(dialog(page).getByRole('alert')).toContainText('The target branch changed.')
    expect(fake.writes()).toEqual([])
  })

  test('Merge when ready: only the pipeline still runs, GitLab gets auto_merge, and the card says it merges by itself', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      ready(s)
      Object.assign(s.mr, { detailed_merge_status: 'ci_still_running', head_pipeline: { id: 10478, status: 'running' } })
    })
    const { page } = await launch(fake)
    await expect(side(page).locator('.checks-card summary')).toHaveText(/Not ready to merge\s*The pipeline is still running\./)
    await expect(mergeButton(page)).toHaveCount(0)
    // The check that does not pass is the bold one.
    expect((await weights(page)).map(([passed, weight]) => weight === (passed ? '400' : '600'))).not.toContain(false)
    expect((await weights(page)).some(([passed]) => !passed)).toBe(true)
    await whenReadyButton(page).click()
    await expect(dialog(page).getByRole('heading', { name: 'Merge !12 into main when the pipeline passes?' })).toBeVisible()
    await picture(page, 'merge-when-ready-dialog')
    expect(fake.writes()).toEqual([])
    await dialog(page).getByRole('button', { name: 'Merge when ready' }).click()
    await expect(dialog(page)).toBeHidden()
    await expect(side(page).locator('.merge-auto')).toHaveText('GitLab merges it when the pipeline passes.')
    await expect(whenReadyButton(page)).toHaveCount(0)
    await expect(mergeButton(page)).toHaveCount(0)
    expect(merges(fake).map((w) => w.body)).toEqual([{ sha: sha('head'), squash: true, should_remove_source_branch: true, auto_merge: true }])
    await picture(page, 'merge-when-ready')
  })

  test('Merged or closed: the header says it, reading and comments still work, and there is no Merge', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      ready(s)
      Object.assign(s.mr, { state: 'merged', detailed_merge_status: 'not_open' })
    })
    const { page } = await launch(fake)
    const noMerge = async () => {
      await expect(page.getByRole('button', { name: /^Merge( now| when ready)?$/ })).toHaveCount(0)
      await expect(page.locator('.checks-card')).toHaveCount(0)
    }
    await test.step('Merged', async () => {
      await expect(turn(page)).toHaveText('Merged. You can still read and comment.')
      await noMerge()
      await picture(page, 'merge-merged')
    })
    await test.step('A comment still goes to GitLab', async () => {
      const talk = page.getByTestId('conversation')
      await talk.getByRole('button', { name: 'Write a comment' }).click()
      await page.keyboard.type('Thanks, this helps the couriers.')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(talk.locator('.pending', { hasText: 'Thanks, this helps the couriers.' })).toBeVisible()
      await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
      await page.getByRole('dialog', { name: 'Finish review' }).getByRole('button', { name: 'Comment', exact: true }).click()
      await expect(page.getByRole('dialog', { name: 'Finish review' })).toBeHidden()
      expect(fake.state.discussions.flatMap((d) => d.notes.filter((n: any) => !n.system).map((n: any) => n.body))).toEqual(['Thanks, this helps the couriers.'])
    })
    await test.step('A file can still be read', async () => {
      await page.locator('.top').getByRole('button', { name: /^Files/ }).click()
      await expect(page.getByTestId('page')).toContainText(/retry\(5\)|Sent at most 8 times/)
    })
    await test.step('Closed', async () => {
      fake.change((s) => (s.mr.state = 'closed'))
      await refresh(page)
      await expect(turn(page)).toHaveText('Closed without merging. You can still read and comment.')
      await page.locator('.top').getByRole('button', { name: /^Conversation/ }).click()
      await noMerge()
    })
    expect(merges(fake)).toEqual([])
  })

  test('Other actions open GitLab: Rebase, Back to draft, Edit and Mark as ready write nothing, and no Merge without the right', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      ready(s)
      s.mr.author = people.robin
      s.mr.detailed_merge_status = 'need_rebase'
    })
    const run = await launch(fake)
    const { page } = run
    const links = await catchLinks(run)
    await side(page).getByRole('button', { name: 'Rebase in GitLab' }).click()
    await page.locator('.top').getByRole('button', { name: 'Back to draft in GitLab' }).click()
    await page.getByRole('region', { name: 'Description' }).getByRole('button', { name: 'Edit in GitLab' }).click()
    await expect.poll(links).toEqual([link, link, `${link}/edit`])
    await expect(mergeButton(page)).toHaveCount(0)

    fake.change((s) => Object.assign(s.mr, { draft: true, detailed_merge_status: 'draft_status' }))
    await refresh(page)
    await expect(page.locator('.top').getByRole('button', { name: 'Back to draft in GitLab' })).toHaveCount(0)
    await side(page).getByRole('button', { name: 'Mark as ready in GitLab' }).click()
    await expect.poll(links).toEqual([link, link, `${link}/edit`, link])

    // GitLab says the user may not merge: no button, though it is ready.
    fake.change((s) => Object.assign(s.mr, { draft: false, detailed_merge_status: 'mergeable', user: { can_merge: false } }))
    await refresh(page)
    await expect(side(page).locator('.checks-card summary')).toHaveText(/^Ready to merge$/)
    await expect(mergeButton(page)).toHaveCount(0)
    expect(fake.writes()).toEqual([])
  })
})
