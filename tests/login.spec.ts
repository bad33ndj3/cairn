import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { newFolder, outside, start, type Run } from './app'
import { createFake, discussion, people } from './fake-gitlab'
import { createFakeOAuth, testClient, type FakeOAuth } from './fake-oauth'
import { description, folder, sample } from './sample'

const link = 'https://gitlab.com/parcels/api/-/merge_requests/12'
const runs: Run[] = []
let oauth: FakeOAuth
test.afterEach(async () => {
  for (const { app } of runs.splice(0)) await app.close().catch(() => {})
  await oauth.close()
})

/** Everything that the app printed. */
let printed = ''
const launch = async (fake: ReturnType<typeof createFake>, at = newFolder()) => {
  // glab must not be used for gitlab.com.
  const run = await start(at, fake, { CAIRN_CLIENT_ID: testClient, CAIRN_OAUTH_SERVER: oauth.url, CAIRN_GLAB: '/nowhere/glab' })
  runs.push(run)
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
const visit = async (app: ElectronApplication) => {
  await expect.poll(() => app.evaluate(() => (globalThis as any).__browser.length)).toBeGreaterThan(0)
  const url: string = await app.evaluate(() => (globalThis as any).__browser.shift())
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
  oauth = await createFakeOAuth(fake.folder)
  printed = ''
  let { app, page, at } = await launch(fake)
  await signIn(page).click()
  await expect(page.getByText('Waiting for your browser')).toBeVisible()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(signIn(page)).toBeVisible()
  await app.evaluate(() => void ((globalThis as any).__browser = []))
  await signIn(page).click()
  expect(await visit(app)).toContain('You are signed in')
  await expect(page.getByText('Signed in to gitlab.com')).toBeVisible()
  await open(page)
  await expect(page.getByTestId('conversation')).toContainText('Good idea.')
  oauth.expire()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(() => oauth.refreshes).toBe(1)
  await page.locator('.file', { hasText: 'design.md' }).click()
  await page.locator('.doc .row').first().waitFor()

  // Everything a screen can ask for, and everything on screen.
  const seen = await page.evaluate(async () => {
    const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
    const c = (window as any).cairn
    const answers = await Promise.all([c.login(), c.recent(), c.refresh(ref), c.open('https://gitlab.com/parcels/api/-/merge_requests/12')])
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
  expect(statSync(join(at, 'login')).mode & 0o777).toBe(0o600)
  expect(await outside(app)).toEqual([])
  await app.close()
  clean()

  ;({ app, page } = await launch(fake, at))
  await expect(page.getByText('Signed in to gitlab.com')).toBeVisible()
  await page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(page.locator('.doc .row').first()).toBeVisible()
  await page.getByRole('button', { name: 'Merge requests' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('You are signed out.')).toBeVisible()
  await expect(signIn(page)).toBeVisible()
  expect(oauth.revoked).toHaveLength(2)
  expect(readdirSync(at)).not.toContain('login')
})

test('opening a link asks to sign in, and goes on after it', async () => {
  const fake = createFake(sample, description)
  oauth = await createFakeOAuth(fake.folder)
  const { app, page } = await launch(fake)
  await open(page)
  await expect(page.getByRole('alert')).toContainText('not signed in to gitlab.com')
  await expect(page.getByLabel('Link to a merge request')).toHaveValue(link)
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
  oauth = await createFakeOAuth(fake.folder)
  const { app, page } = await launch(fake)
  await signIn(page).click()
  await visit(app)
  await expect(page.getByText('Signed in to gitlab.com')).toBeVisible()
  await open(page)
  await page.locator('.file', { hasText: 'design.md' }).click()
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

test('a computer without a safe place for the login says so', async () => {
  const fake = createFake(sample, description)
  oauth = await createFakeOAuth(fake.folder)
  const { app, page, at } = await launch(fake)
  await app.evaluate(({ safeStorage }) => void (safeStorage.isAsyncEncryptionAvailable = async () => false))
  await signIn(page).click()
  await visit(app)
  await expect(page.getByText('cannot store your login safely')).toBeVisible()
  expect(readdirSync(at)).not.toContain('login')
  await open(page)
  await expect(page.getByTestId('conversation')).toBeVisible()
})
