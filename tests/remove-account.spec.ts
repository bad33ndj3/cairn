import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, signIn, start, states, test, type Run } from './app'
import { createFake, link, people, type Files, type User } from './fake-gitlab'

// All names, words and code are invented.
const { robin, home } = people
const homeKey = 'gitlab_gitlab.com_3'
const files: Files = { 'src/worker.ts': { old: 'const tries = 0\n', new: 'const tries = worker(20) // PARCEL-LINE\n' }, 'src/limits.ts': { old: 'const most = 0\n', new: 'const most = limits(20)\n' } }

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const goSettings = (page: Page) => page.locator('.band').getByRole('button', { name: 'Settings', exact: true }).click()
const goList = (page: Page) => button(page, 'Merge requests').click()
const row = (page: Page, user: User) => page.getByRole('group', { name: `@${user.username}`, exact: true })
const opener = (page: Page, user: User) => row(page, user).getByRole('button', { name: 'Remove everything of this account', exact: true })
const question = (page: Page, user: User) => page.getByRole('group', { name: `Remove everything of @${user.username}`, exact: true })
const said = (page: Page) => page.getByRole('region', { name: 'Accounts' }).getByRole('status').filter({ hasText: /removed|remove/ })
/** Writes a comment on line 1 of a file, and does not send it. */
async function write(page: Page, file: string, words: string) {
  await openFile(page, file)
  await page.getByText(`${file.replace('.ts', '')}(20)`).first().click()
  await page.keyboard.press('c')
  await page.getByRole('textbox', { name: 'Comment on line 1' }).fill(words)
}
async function open(page: Page) {
  await page.getByLabel('Link to a merge request').fill(link)
  await button(page, 'Open').click()
  await expect(page.locator('.files-tab')).toBeVisible()
}
async function addHome(run: Run) {
  await goSettings(run.page)
  await button(run.page, 'Add another account').click()
  run.oauth.browser = home
  await signIn(run, button(run.page, 'Open in the browser'))
  await expect(run.page.getByText('@robin-home is signed in.')).toBeVisible()
}
/** The files in this folder that have these words, also the ones of Chromium. */
const filesWith = (folder: string, words: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .filter((name) => statSync(join(folder, name), { throwIfNoEntry: false })?.isFile() && readFileSync(join(folder, name)).includes(words))

test('Words about what stays, Question before it goes, Remove one of two accounts: only what cairn stored of that account is gone', async () => {
  const folder = newFolder()
  const fake = createFake(files)
  const run = await start(folder, fake, {}, { keepLogin: true })
  const { page, oauth } = run
  await open(page)
  await write(page, 'worker.ts', 'FIRST-TEXT of robin')
  await write(page, 'limits.ts', 'SECOND-TEXT of robin')
  await goList(page)
  await addHome(run)
  await expect(page.getByRole('region', { name: 'Accounts' })).toContainText('The code of your last merge requests stays on this computer after you sign out.')
  await opener(page, robin).scrollIntoViewIfNeeded()
  await picture(page, 'safer-settings')
  await opener(page, home).click()
  await expect(question(page, home)).not.toContainText('did not send')
  await question(page, home).getByRole('button', { name: 'Cancel' }).click()

  await opener(page, robin).click()
  await expect(question(page, robin)).toContainText('2 texts that you did not send go too.')
  await expect(question(page, robin)).toContainText('This cannot be undone.')
  await expect(question(page, robin).getByRole('button', { name: 'Cancel' })).toBeFocused()
  await picture(page, 'safer-settings-question')
  await question(page, robin).getByRole('button', { name: 'Cancel' }).click()
  await expect(question(page, robin)).toHaveCount(0)
  await expect(opener(page, robin)).toBeFocused()
  expect(await states(page)).toHaveLength(2)
  expect(oauth.revoked).toEqual([])

  await opener(page, robin).click()
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(said(page)).toHaveText('Everything of @robin is removed from this computer. The list is now of @robin-home.')
  await expect(said(page)).toBeFocused()
  await expect(row(page, robin)).toHaveCount(0)
  await expect(row(page, home)).toContainText('gitlab.com, signed in')
  expect(oauth.revoked.length).toBeGreaterThan(0)
  await picture(page, 'safer-settings-removed')
  await close(run.app)
  for (const words of ['FIRST-TEXT', 'SECOND-TEXT', 'PARCEL-LINE']) expect(filesWith(folder, words), words).toEqual([])
  expect(existsSync(join(folder, 'login')) || existsSync(join(folder, 'login-sealed'))).toBe(false)

  const next = await start(folder, fake, {}, { keepLogin: true })
  await expect(next.page.locator('.status-bar').getByText('gitlab.com · @robin-home', { exact: true })).toBeVisible()
  await goSettings(next.page)
  await expect(row(next.page, home)).toContainText('gitlab.com, signed in')
  await expect(row(next.page, robin)).toHaveCount(0)
})

test('Remove the only account: cairn starts as on the first day, also for the same user', async () => {
  // A narrow window, in the light theme.
  const run = await start(newFolder(), createFake(files), { CAIRN_WIDTH: '700' })
  const { page } = run
  await open(page)
  await write(page, 'worker.ts', 'FIRST-TEXT of robin')
  await goList(page)
  await goSettings(page)
  await page.getByRole('button', { name: /^Light/ }).click()
  await opener(page, robin).click()
  await expect(question(page, robin)).toContainText('1 text that you did not send goes too.')
  await question(page, robin).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await picture(page, 'safer-settings-narrow')
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(said(page)).toHaveText('Everything of @robin is removed from this computer.')
  await expect(opener(page, robin)).toHaveCount(0)
  await goList(page)
  await expect(page.getByRole('heading', { name: 'Connect to GitLab' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Recently opened' })).toContainText('The merge requests you open will come back here.')
  await signIn(run)
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await open(page)
  await openFile(page, 'worker.ts')
  await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).not.toContainText('Not sent')
})

test('Another program has the database open: the question says that nothing is removed, and a text of after that is there after a restart', async () => {
  const folder = newFolder()
  const fake = createFake(files)
  const run = await start(folder, fake, {}, { keepLogin: true })
  const { page } = run
  await open(page)
  await write(page, 'worker.ts', 'FIRST-TEXT of robin')
  await goList(page)
  await goSettings(page)
  await opener(page, robin).click()
  const program = new DatabaseSync(join(folder, 'cairn.db'))
  program.exec('BEGIN IMMEDIATE')
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(question(page, robin).getByRole('alert')).toHaveText('Nothing is removed. Another program can have the data of cairn open, or the disk can be full. Look at that, and try again.')
  program.close()
  await question(page, robin).getByRole('button', { name: 'Cancel' }).click()
  await goList(page)
  await open(page)
  await write(page, 'limits.ts', 'LATER-TEXT of robin')
  await goList(page)
  await close(run.app)
  const next = await start(folder, fake, {}, { keepLogin: true })
  await goSettings(next.page)
  await expect(row(next.page, robin)).toContainText('2 texts that you did not send stay')
  await opener(next.page, robin).click()
  await question(next.page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(said(next.page)).toHaveText('Everything of @robin is removed from this computer.')
  for (const words of ['FIRST-TEXT', 'LATER-TEXT', 'PARCEL-LINE']) expect(filesWith(folder, words), words).toEqual([])
})

test('Damaged files: the question names them, and they stay', async () => {
  const folder = newFolder()
  const fake = createFake(files)
  const run = await start(folder, fake, {}, { keepLogin: true })
  await expect(run.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await close(run.app)
  writeFileSync(join(folder, 'cairn.db'), 'FIRST-TEXT '.repeat(500))
  const { app, page } = await start(folder, fake, {}, { keepLogin: true, answers: ['Start with a new file'] })
  const [asked] = await app.evaluate(() => (globalThis as any).asked as Electron.MessageBoxOptions[])
  expect(asked.detail).toContain('puts the old ones in a folder of their own, and removes nothing.')
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await goSettings(page)
  await opener(page, robin).click()
  await expect(question(page, robin)).toContainText('These damaged files stay. cairn cannot read them, so texts of another account can be in them. Texts and code of @robin can be in them too.')
  await expect(question(page, robin).getByRole('listitem')).toHaveText([join(folder, 'damaged-1')])
  await question(page, robin).scrollIntoViewIfNeeded()
  await picture(page, 'safer-settings-damaged')
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(said(page)).toHaveText('Everything of @robin is removed from this computer, except what is in the damaged files.')
  expect(filesWith(folder, 'FIRST-TEXT')).toEqual(['damaged-1/cairn.db'])
})

test('Stop halfway a removal: the next start removes only what was out of cairn', async () => {
  const folder = newFolder()
  const fake = createFake(files)
  const run = await start(folder, fake, {}, { keepLogin: true })
  await open(run.page)
  await write(run.page, 'worker.ts', 'FIRST-TEXT of robin')
  await goList(run.page)
  await addHome(run)
  await close(run.app)
  // As a stop leaves it, right after the files of @robin-home left cairn.
  mkdirSync(join(folder, 'removed-1'))
  renameSync(join(folder, 'accounts', homeKey), join(folder, 'removed-1', homeKey))
  const { page } = await start(folder, fake, {}, { keepLogin: true })
  await goSettings(page)
  await expect(row(page, robin)).toContainText('1 text that you did not send stays')
  await expect(row(page, home)).toHaveCount(0)
  expect(readdirSync(folder).filter((name) => name.startsWith('removed'))).toEqual([])
  expect(filesWith(folder, 'FIRST-TEXT')).not.toEqual([])
})

test('GitLab does not confirm: the words say where the user can end the login', async () => {
  const { app, page } = await start(newFolder(), createFake(files))
  await goSettings(page)
  // GitLab stops answering at that moment.
  await app.evaluate(() => void (globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'))))
  await opener(page, robin).click()
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(said(page)).toHaveText('Everything of @robin is removed from this computer. GitLab was not told, or did not confirm it. Remove cairn under Applications in your GitLab profile to be sure.')
  expect(await states(page)).toEqual(['out'])
})

test('Account that does not open after a removal that failed: the reason stays on the screen', async () => {
  const { app, page } = await start(newFolder(), createFake(files))
  await goSettings(page)
  // A full disk stops the removal, and then cairn cannot read the database either.
  await app.evaluate(({ ipcMain }) => {
    for (const name of ['removeAccount', 'accounts']) ipcMain.removeHandler(name)
    ipcMain.handle('removeAccount', () => {
      ipcMain.removeHandler('accounts')
      ipcMain.handle('accounts', () => ({ ok: true, value: [] }))
      return { ok: false, problem: { kind: 'other', message: 'Nothing is removed. The disk can be full.' } }
    })
    ipcMain.handle('accounts', () => ({ ok: true, value: [{ key: 'first', host: 'gitlab.com', user: { id: 1, name: 'Robin', username: 'robin' }, state: 'in', unsent: 0 }] }))
  })
  await opener(page, robin).click()
  await question(page, robin).getByRole('button', { name: 'Remove everything' }).click()
  await expect(row(page, robin)).toHaveCount(0)
  await expect(said(page)).toHaveText('Nothing is removed. The disk can be full.')
})
