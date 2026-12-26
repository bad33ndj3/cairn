import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, signIn, signOut as leave, start, test, toFiles, type Run } from './app'
import { createFake, link, people, type Fake, type Files, type User } from './fake-gitlab'

// Two accounts of the same person: @robin and @robin-home. All names, words and code are invented.
const { robin, home } = people
const count = (n: number, change: string) => Array.from({ length: 30 }, (_, i) => `const line${i + 1} = ${i + 1 === n ? change : i}\n`).join('')
const files: Files = Object.fromEntries(['worker', 'limits', 'queue', 'courier'].map((name) => [`src/${name}.ts`, { old: count(5, '0'), new: count(5, `${name}(20)`) }]))
const title = 'Send failed parcels again'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const bar = (page: Page, user: User = robin) => page.locator('.status-bar').getByText(`gitlab.com · @${user.username}`, { exact: true })
const field = (page: Page) => page.getByLabel('Link to a merge request')
const recent = (page: Page) => page.getByRole('region', { name: 'Recently opened' })

/** Signs in through the browser as this person. The page can start again as the account of that person. */
async function signInAs(run: Run, user: User) {
  run.oauth.browser = user
  await signIn(run)
  await expect(bar(run.page, user)).toBeVisible()
  await expect(button(run.page, 'Sign in with GitLab')).toHaveCount(0)
}
/** The only account signs out. The list then asks to sign in. */
async function signOut(page: Page, user: User = robin) {
  if (!(await button(page, 'Settings').count())) await button(page, 'Merge requests').click()
  await leave(page, user.username)
  await expect(page.getByText('You are signed out.')).toBeVisible()
  await button(page, 'Merge requests').click()
  await expect(button(page, 'Sign in with GitLab')).toBeVisible()
}
async function openLink(page: Page) {
  await field(page).fill(link)
  await button(page, 'Open').click()
}
async function openReview(page: Page) {
  await openLink(page)
  await expect(page.locator('.files-tab')).toBeVisible()
}
/** Writes on line 5 of a file, and leaves the field open when `add` is false. */
async function write(page: Page, file: string, words: string, add: boolean) {
  await openFile(page, file)
  await page.getByText(`${file.replace('.ts', '')}(20)`).first().click()
  await page.keyboard.press('c')
  await page.getByRole('textbox', { name: 'Comment on line 5' }).fill(words)
  if (add) await button(page, 'Add to review').click()
  else await expect(page.locator('.rail .file', { hasText: file })).toContainText('Not sent')
}
/** Each word that GitLab got, with who sent it. */
const sent = (fake: Fake) => fake.writes().filter((w) => w.body?.note ?? w.body?.body).map((w) => ({ user: w.user, words: String(w.body.note ?? w.body.body).split('\n\n').at(-1) }))
/** One field of the owner of the first folder, as an older cairn or an earlier sign-in left it. */
function changeOwner(folder: string, sql: string, ...values: string[]) {
  const db = new DatabaseSync(join(folder, 'cairn.db'))
  db.prepare(sql).run(...values)
  db.close()
}

test.describe('Two accounts on one computer', () => {
  test('Same merge request with two accounts: what one wrote and viewed is not there for the other, and comes back', async () => {
    const fake = createFake(files)
    const folder = newFolder()
    const run = await start(folder, fake, {}, { signedOut: true, keepLogin: true })
    const { page } = run
    await test.step('As @robin: a pending comment, a text that is not sent, and 3 viewed files', async () => {
      await signInAs(run, robin)
      await openReview(page)
      await write(page, 'worker.ts', 'Why 20, asks robin', true)
      await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Pending')
      await write(page, 'limits.ts', 'Not ready, says robin', false)
      for (const name of ['worker.ts', 'queue.ts', 'courier.ts']) {
        await openFile(page, name)
        await button(page, 'Viewed, next').click()
      }
      await toFiles(page)
      await expect(page.locator('.rail .file.viewed')).toHaveCount(3)
      await signOut(page)
    })
    await test.step('As @robin-home: nothing of it is there', async () => {
      await signInAs(run, home)
      await expect(recent(page).locator('li')).toHaveCount(0)
      await openReview(page)
      await toFiles(page)
      await expect(page.locator('.rail .file')).toHaveCount(4)
      await expect(page.locator('.rail .file.viewed')).toHaveCount(0)
      await expect(page.locator('.rail')).not.toContainText(/Pending|Not sent/)
      for (const name of ['worker.ts', 'limits.ts']) {
        await openFile(page, name)
        await expect(page.getByText(`${name.replace('.ts', '')}(20)`).first()).toBeVisible()
        await expect(page.locator('main')).not.toContainText('robin')
      }
      await picture(page, 'accounts-other-one')
    })
    await test.step('Finish review sends only what @robin-home wrote', async () => {
      await write(page, 'queue.ts', 'Fine, says home', true)
      await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
      const panel = page.getByRole('dialog', { name: 'Finish review' })
      await expect(panel).not.toContainText('robin')
      await panel.getByRole('button', { name: 'Comment', exact: true }).click()
      await expect(panel).toBeHidden()
      expect(sent(fake)).toEqual([{ user: 'robin', words: 'Why 20, asks robin' }, { user: 'robin-home', words: 'Fine, says home' }])
      // GitLab still has the comment that waits, of @robin.
      expect(fake.state.drafts).toMatchObject([{ author_id: robin.id }])
      await signOut(page, home)
    })
    const back = async (page: Page) => {
      await openReview(page)
      await toFiles(page)
      await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Pending')
      await expect(page.locator('.rail .file', { hasText: 'limits.ts' })).toContainText('Not sent')
      await expect(page.locator('.rail .file.viewed')).toHaveCount(3)
      await openFile(page, 'limits.ts')
      await expect(page.getByRole('textbox', { name: 'Comment on line 5' }).or(page.locator('main .pending'))).toBeVisible()
      await expect(page.getByText('Not ready, says robin').or(page.getByRole('textbox', { name: 'Comment on line 5' })).first()).toBeVisible()
    }
    await test.step('As @robin again: everything is back, also after a restart', async () => {
      await signInAs(run, robin)
      await expect(recent(page).locator('li')).toHaveCount(1)
      await back(page)
      await picture(page, 'accounts-back')
      await close(run.app)
      const next = await start(folder, fake, {}, { signedOut: true, keepLogin: true })
      await expect(bar(next.page)).toBeVisible()
      await back(next.page)
    })
    expect(sent(fake).filter((w) => w.user !== (w.words!.includes('robin') ? 'robin' : 'robin-home'))).toEqual([])
  })

  test('Private code: a project that only the other account can read stays unseen, with and without a connection', async () => {
    const fake = createFake(files)
    fake.change((s) => (s.closed = { robin: ['parcels/api'] }))
    const run = await start(newFolder(), fake, {}, { signedOut: true })
    const { page } = run
    await signInAs(run, home)
    await openReview(page)
    await openFile(page, 'worker.ts')
    await expect(page.getByText('worker(20)').first()).toBeVisible()
    await signOut(page, home)
    await signInAs(run, robin)
    const nothing = async () => {
      await expect(page.getByRole('alert').first()).toBeVisible()
      await expect(page.locator('body')).not.toContainText(title)
      await expect(page.locator('body')).not.toContainText('worker')
      await expect(page.getByTestId('conversation')).toHaveCount(0)
    }
    await expect(recent(page).locator('li')).toHaveCount(0)
    await openLink(page)
    await expect(page.getByRole('alert')).toContainText('You cannot open !12 in parcels/api')
    await nothing()
    await picture(page, 'accounts-no-access')
    await button(page, 'Back').click()
    fake.change((s) => (s.faults = [{ match: '', times: 999, act: 'drop' }]))
    await openLink(page)
    await nothing()
  })

  test('Another user name: it is the same account, with its text', async () => {
    const fake = createFake(files)
    const run = await start(newFolder(), fake, {}, { signedOut: true })
    const { page } = run
    await signInAs(run, robin)
    await openReview(page)
    await write(page, 'limits.ts', 'Not ready, says robin', false)
    await signOut(page)
    const renamed = { ...robin, username: 'robin-new' }
    fake.change((s) => (s.me = renamed))
    await signInAs(run, renamed)
    await expect(recent(page).locator('li')).toHaveCount(1)
    await openReview(page)
    await toFiles(page)
    await expect(page.locator('.rail .file', { hasText: 'limits.ts' })).toContainText('Not sent')
  })

  test('Update without a connection: what is stored is there, and nothing goes out before cairn knows who it is', async () => {
    const fake = createFake(files)
    const folder = newFolder()
    const before = await start(folder, fake, {}, { keepLogin: true })
    await openReview(before.page)
    await openFile(before.page, 'queue.ts')
    await expect(before.page.getByText('queue(20)').first()).toBeVisible()
    await write(before.page, 'limits.ts', 'Not ready, says robin', false)
    await close(before.app)
    // An older cairn did not write whose folder it is.
    changeOwner(folder, "DELETE FROM setting WHERE name = 'account'")
    const log = fake.log().length
    fake.change((s) => (s.faults = [{ match: '', times: 9999, act: 'drop' }]))
    const { page } = await start(folder, fake, {}, { signedOut: true, keepLogin: true })
    // Nobody said yet whose folder it is, so the bar gives no name.
    await expect(page.locator('.status-bar').getByText('gitlab.com', { exact: true })).toBeVisible()
    await recent(page).getByRole('button').click()
    await write(page, 'queue.ts', 'Written on the train, says robin', true)
    await toFiles(page)
    await expect(page.locator('.rail .file', { hasText: 'limits.ts' })).toContainText('Not sent')
    await picture(page, 'accounts-update-offline')
    expect(new Set(fake.log().slice(log).map((l) => `${l.method} ${l.path}`))).toEqual(new Set(['GET user']))
    fake.change((s) => (s.faults = []))
    const online = fake.log().length
    await button(page, 'Refresh').click()
    await expect.poll(() => sent(fake)).toEqual([{ user: 'robin', words: 'Written on the train, says robin' }])
    expect(fake.log()[online].path).toBe('user')
  })

  test('Someone else signed in on the older version: the window starts again as the account of that login', async () => {
    const fake = createFake(files)
    const folder = newFolder()
    const before = await start(folder, fake, {}, { keepLogin: true })
    await openReview(before.page)
    await close(before.app)
    // The folder is of @robin-home, and the login in it is of @robin.
    changeOwner(folder, "UPDATE setting SET value = json_set(value, '$.user', '3', '$.username', 'robin-home') WHERE name = 'account'")
    // GitLab says who it is when the window is there.
    fake.change((s) => (s.hold = 'user'))
    const { page, app } = await start(folder, fake, {}, { signedOut: true, keepLogin: true })
    fake.change((s) => (s.hold = undefined))
    await expect.poll(() => page.evaluate(() => localStorage.getItem('account'))).toBe('gitlab_gitlab.com_1')
    await expect(bar(page)).toBeVisible()
    await openReview(page)
    expect(new Set(fake.log().map((l) => l.user))).toEqual(new Set(['robin']))
    await close(app)
    const next = await start(folder, fake, {}, { signedOut: true, keepLogin: true })
    await expect(bar(next.page)).toBeVisible()
    await expect(recent(next.page).locator('li')).toHaveCount(1)
  })
})
