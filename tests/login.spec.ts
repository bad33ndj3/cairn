import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, close, newFolder, outside, picture, signOut, start, openFile } from './app'
import { createFake, discussion, link, people } from './fake-gitlab'
import { testClient, type FakeOAuth } from './fake-oauth'
import { description, folder, sample } from './sample'

/** The sign-in server that `start()` made for the fake of this test. */
let oauth: FakeOAuth

/** Everything that the app printed. */
let printed = ''
const launch = async (fake: ReturnType<typeof createFake>, at = newFolder()) => {
  // These tests sign in themselves.
  const run = await start(at, fake, {}, { signedOut: true, keepLogin: false })
  oauth = run.oauth
  for (const stream of [run.app.process().stdout, run.app.process().stderr]) stream?.on('data', (part) => (printed += part))
  await noBrowser(run.app)
  return { ...run, at }
}
/** Takes the place of the browser of the user. */
const noBrowser = (app: ElectronApplication) =>
  app.evaluate(({ shell }) => {
    ;(globalThis as any).__browser = []
    shell.openExternal = async (url: string) => void (globalThis as any).__browser.push(url)
  })
/** macOS gets a test keychain in `start()`. A Linux test machine may have no keyring, so here Electron says that it has one. The rest is real. */
const keyring = async (app: ElectronApplication) => {
  if (process.platform === 'linux') await app.evaluate(({ safeStorage }) => void (safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret'))
}
/** The file with the encrypted login (see vault.ts). */
const loginFile = process.platform === 'darwin' ? 'login-sealed' : 'login'
const visit = async (app: ElectronApplication) => {
  await expect.poll(() => app.evaluate(() => (globalThis as any).__browser.length)).toBeGreaterThan(0)
  const url: string = await app.evaluate(() => (globalThis as any).__browser.shift())
  if (new URL(url).origin !== oauth.url) throw new Error('Expected the local sign-in server')
  return (await fetch(url)).text()
}
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
}
const signIn = (page: Page) => page.getByRole('button', { name: 'Sign in with GitLab' })

test('sign in from the start screen, restart, and sign out. No token is readable anywhere', async () => {
  const fake = createFake(sample, description)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Good idea.')))
  printed = ''
  let { app, page, at } = await launch(fake)
  await keyring(app)
  await signIn(page).click()
  await expect(page.getByText('Waiting for your browser')).toBeVisible()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(signIn(page)).toBeVisible()
  await app.evaluate(() => void ((globalThis as any).__browser = []))
  await signIn(page).click()
  expect(await visit(app)).toContain('You are signed in')
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await open(page)
  await expect(page.getByTestId('conversation')).toContainText('Good idea.')
  oauth.expire()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(() => oauth.refreshes).toBe(1)
  await openFile(page, 'design.md')
  await page.locator('.doc .row').first().waitFor()

  // Everything a screen can ask for, and everything on screen.
  const seen = await page.evaluate(async () => {
    const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
    const c = (window as any).cairn
    const answers = await Promise.all([c.accounts(), c.recent('first'), c.refresh('first', ref), c.open('first', 'https://gitlab.com/parcels/api/-/merge_requests/12')])
    return JSON.stringify(answers) + document.documentElement.outerHTML + JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie
  })
  const clean = () => {
    expect(oauth.secrets.length).toBeGreaterThan(4)
    const files = readdirSync(at, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
    expect(files.length).toBeGreaterThan(1)
    for (const secret of oauth.secrets) {
      expect(seen.includes(secret)).toBe(false)
      expect(printed.includes(secret)).toBe(false)
      for (const file of files) expect(readFileSync(file).includes(secret), `${file} holds a secret`).toBe(false)
    }
  }
  clean()
  expect(statSync(join(at, loginFile)).mode & 0o777).toBe(0o600)
  expect(await outside(app)).toEqual([])
  await close(app)
  clean()

  ;({ app, page } = await launch(fake, at))
  await keyring(app)
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(page.locator('.doc .row').first()).toBeVisible()
  await page.getByRole('button', { name: 'Merge requests' }).click()
  await signOut(page)
  await expect(page.getByText('You are signed out.')).toBeVisible()
  await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
  await expect(page.getByText('You are signed out.')).toBeVisible()
  await expect(signIn(page)).toBeVisible()
  expect(oauth.revoked).toHaveLength(2)
  expect(readdirSync(at).filter((f) => f.startsWith('login'))).toEqual([])
})

test('Not signed in on gitlab.com: opening a link asks to sign in, and goes on after it', async () => {
  const fake = createFake(sample, description)
  const { app, page } = await launch(fake)
  await open(page)
  await expect(page.getByRole('alert')).toContainText('not signed in to gitlab.com')
  await expect(page.getByLabel('Link to a merge request')).toHaveValue(link)
  await picture(page, 'asks-to-sign-in')
  oauth.deny = true
  await signIn(page).click()
  await visit(app)
  await expect(page.getByText('You did not give cairn access')).toBeVisible()
  oauth.deny = false
  await signIn(page).click()
  await visit(app)
  await expect(page.getByTestId('conversation')).toBeVisible()
})

test('when the login ends while writing, the text stays and is sent after signing in again', async () => {
  const fake = createFake(sample, description)
  const { app, page } = await launch(fake)
  await signIn(page).click()
  await visit(app)
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await open(page)
  await openFile(page, 'design.md')
  await page.locator('.row .block').nth(2).click()
  await page.keyboard.press('c')
  const field = page.getByRole('textbox', { name: /Comment on/ })
  await field.fill('Why one queue?')
  oauth.end()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.locator('.banner')).toContainText('has ended')
  await page.getByRole('button', { name: 'Send now', exact: true }).click()
  await expect(page.locator('.banner')).toContainText('has ended')
  await expect(field).toHaveValue('Why one queue?')
  expect(fake.writes()).toEqual([])
  await signIn(page).click()
  await visit(app)
  await expect(page.locator('.banner')).toHaveCount(0)
  await expect(field).toHaveValue('Why one queue?')
  await page.getByRole('button', { name: 'Send now', exact: true }).click()
  await expect(page.locator('.thread', { hasText: 'Why one queue?' })).toBeVisible()
  expect(fake.writes()).toHaveLength(1)
  expect(fake.writes()[0].path).toContain(`merge_requests/12/discussions`)
  expect(fake.state.discussions[0].notes[0].position.new_path).toBe(`${folder}/design.md`)
})

test('No command line tool: a glab with a login on the PATH changes nothing, and cairn never runs it', async () => {
  // This glab writes down each call. cairn must never make one.
  const bin = newFolder()
  writeFileSync(join(bin, 'glab'), '#!/bin/sh\necho "$@" >> "$0.calls"\necho "Logged in to gitlab.com as sam"\n', { mode: 0o755 })
  const { page } = await start(newFolder(), createFake(sample, description), { PATH: `${bin}:${process.env.PATH}` })
  await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await open(page)
  await expect(page.getByTestId('conversation')).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/glab|command line/i)
  expect(existsSync(join(bin, 'glab.calls'))).toBe(false)
})

test('Keychain not available: a computer without a safe place for the login says so', async () => {
  // On macOS a missing keychain makes the system show a dialog, so `src/main/keychain.test.ts` covers it with a fake keychain.
  test.skip(process.platform === 'darwin', 'Covered by keychain.test.ts without a dialog')
  const fake = createFake(sample, description)
  const at = newFolder()
  const { app, page } = await launch(fake, at)
  await app.evaluate(({ safeStorage }) => void (safeStorage.isAsyncEncryptionAvailable = async () => false))
  await signIn(page).click()
  await visit(app)
  await expect(page.getByText('cannot store your login safely')).toBeVisible()
  expect(readdirSync(at).filter((f) => f.startsWith('login'))).toEqual([])
  await open(page)
  await expect(page.getByTestId('conversation')).toBeVisible()
})

test.describe('Migration from safeStorage', () => {
  test.skip(process.platform !== 'darwin', 'Only macOS moves the login to the keychain')

  /** What an older cairn left: the login, encrypted with safeStorage in the file `login`. */
  const oldLogin = async (fake: ReturnType<typeof createFake>, at: string, text?: string) => {
    const { app } = await launch(fake, at)
    const login = text ?? JSON.stringify({ server: oauth.url, clientId: testClient, tokens: oauth.mint() })
    const sealed = await app.evaluate(async ({ safeStorage }, t) => [...(await safeStorage.encryptStringAsync(t))], login)
    await close(app)
    writeFileSync(join(at, 'login'), Buffer.from(text === undefined ? sealed : [1, 2, 3]), { mode: 0o600 })
  }

  test('the old login moves to the keychain once, and the user stays signed in', async () => {
    const fake = createFake(sample, description)
    const at = newFolder()
    await oldLogin(fake, at)
    const { app, page } = await launch(fake, at)
    await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
    await expect.poll(() => readdirSync(at).filter((f) => f.startsWith('login'))).toEqual(['login-sealed'])
    await open(page)
    await expect(page.getByTestId('conversation')).toBeVisible()
    await picture(page, 'moved-login')
    await close(app)
    // The next start reads only the new file.
    const again = await launch(fake, at)
    await expect(again.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  })

  test('Old login cannot be read: it goes, and the user signs in again', async () => {
    const fake = createFake(sample, description)
    const at = newFolder()
    await oldLogin(fake, at, 'unreadable')
    const { page } = await launch(fake, at)
    await expect(signIn(page)).toBeVisible()
    await expect.poll(() => readdirSync(at).filter((f) => f.startsWith('login'))).toEqual([])
  })
})
