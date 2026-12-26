import { chromium, expect, type Browser, type Page } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { close, newFolder, oauthOf, start, states, test, openFile } from './app'
import { createFake, link } from './fake-gitlab'
import { testClient, type FakeOAuth } from './fake-oauth'
import { testKeychain } from './keychain'
import { description, sample } from './sample'

// These tests start the packaged app that `npm run mac` makes. They run with `npm run test:mac`, not with `npm test`.
const binary = join(import.meta.dirname, '../out/cairn.app/Contents/MacOS/cairn')
test.skip(!process.env.CAIRN_PACKAGED, 'Only with npm run test:mac')
test.describe.configure({ mode: 'serial' })
// Where screenshots go, when this is set.
const shots = process.env.CAIRN_SHOTS

type Packaged = { child: ChildProcess; browser: Browser; page: Page; started: number; ready: number; quit(): Promise<void> }
const running: Packaged[] = []
test.afterEach(async () => {
  for (const one of running.splice(0)) await one.quit()
})

const newHome = () => mkdtempSync(join(tmpdir(), 'cairn-home-'))

/**
 * What Finder gives the app: almost no environment and a short PATH. Plus the sign-in server of this test.
 * The main process uses Node's fetch, which ignores `--host-resolver-rules`. Only a server on 127.0.0.1 keeps the app away from the real gitlab.com.
 */
function finder(folder: string, oauth: FakeOAuth, home = newHome()) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(oauth.url)) throw new Error('The packaged app may only sign in on 127.0.0.1')
  return {
    HOME: home,
    USER: userInfo().username,
    LOGNAME: userInfo().username,
    SHELL: '/bin/zsh',
    TMPDIR: tmpdir(),
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
    CAIRN_USER_DATA: folder,
    // The same keychain as `start()` gives this folder. Never the login keychain.
    CAIRN_KEYCHAIN: testKeychain(`${folder}.keychain-db`)!,
    CAIRN_WINDOW: 'hidden',
    CAIRN_CLIENT_ID: testClient,
    CAIRN_OAUTH_SERVER: oauth.url,
  }
}

/** Starts the packaged app as Finder does, and connects to its window. It cannot replace the browser, so it never signs in itself. */
async function launch(folder: string, oauth: FakeOAuth): Promise<Packaged> {
  const started = performance.now()
  const child = spawn(binary, ['--remote-debugging-port=0', '--use-mock-keychain', '--host-resolver-rules=MAP * ~NOTFOUND'], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: finder(folder, oauth),
  })
  const address = await new Promise<string>((done, stop) => {
    let log = ''
    child.stderr!.on('data', (part) => {
      log += part
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(log)
      if (found) done(found[1])
    })
    child.once('exit', (code) => stop(new Error(`cairn stopped with code ${code}\n${log}`)))
    setTimeout(() => stop(new Error(`cairn did not start\n${log}`)), 30_000)
  })
  const browser = await chromium.connectOverCDP(address)
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page'))
  await page.getByLabel('Link to a merge request').waitFor()
  const ready = performance.now() - started
  const one: Packaged = {
    child, browser, page, started, ready,
    async quit() {
      if (child.exitCode === null) {
        // The same as closing the last window: cairn stops by itself and closes its database.
        const stopped = new Promise((done) => child.once('exit', done))
        await (await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {})
        await Promise.race([stopped, new Promise((done) => setTimeout(done, 5000))])
        if (child.exitCode === null) child.kill()
      }
      await browser.close().catch(() => {})
    },
  }
  running.push(one)
  return one
}

const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
}
const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: join(shots, name) }) : undefined)

/** Signs in with the normal Electron of `npm start`, as a user does once, and closes it. The packaged app finds that login in the same folder. */
async function signedIn(folder: string, fake = createFake(sample, description)) {
  const before = await start(folder, fake)
  await close(before.app)
  return fake
}

test('starts with the environment of Finder and opens a merge request', async () => {
  const folder = newFolder()
  const fake = await signedIn(folder)
  const oauth = await oauthOf(fake)
  const asked = oauth.api.length
  const app = await launch(folder, oauth)
  await expect(app.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
  await shot(app.page, 'start.png')
  await open(app.page)
  await expect(app.page.getByTestId('conversation')).toContainText('Please read the spec first')
  const opened = performance.now() - app.started
  await openFile(app.page, 'proposal.md')
  await app.page.locator('.doc .row').first().waitFor()
  await shot(app.page, 'merge-request.png')
  expect(fake.writes()).toEqual([])
  // The packaged app asked the local GitLab, each time with the login that `npm start` stored.
  const reads = oauth.api.slice(asked)
  expect(reads.length).toBeGreaterThan(0)
  expect(reads.map((r) => r.authorization?.split(' ')[0])).toEqual(reads.map(() => 'Bearer'))
  expect(oauth.refreshes).toBe(0)
  expect(statSync(join(folder, 'cairn.db')).mode & 0o777).toBe(0o600)
  console.log(`start screen after ${Math.round(app.ready)} ms, merge request open after ${Math.round(opened)} ms`)
})

test('keeps what `npm start` stored: the merge request, and a comment that was not sent', async () => {
  const fake = createFake(sample, description)
  const folder = newFolder()
  // The first run is the normal Electron of `npm start`.
  const before = await start(folder, fake)
  await open(before.page)
  await before.page.getByTestId('conversation').waitFor()
  await openFile(before.page, 'retry.ts')
  await before.page.locator('[data-column-number="1"]').first().click()
  await before.page.keyboard.type('Why 8, and not 5?')
  await before.page.getByRole('button', { name: 'Add to review', exact: true }).click()
  await expect(before.page.locator('main .pending', { hasText: 'Why 8' })).toBeVisible()
  await close(before.app)

  // The second run is the packaged app, with the same folder and login, and a GitLab that no longer answers.
  fake.change((state) => { state.cut = true })
  const app = await launch(folder, await oauthOf(fake))
  await app.page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(app.page.getByRole('alert')).toContainText('You read the version of')
  await expect(app.page.getByRole('button', { name: /Finish review · 1/ })).toBeVisible()
  await openFile(app.page, 'retry.ts')
  await expect(app.page.locator('main .pending', { hasText: 'Why 8, and not 5?' })).toBeVisible()
  await shot(app.page, 'data-kept.png')
})

test('Login from `npm start`: the packaged app asks once to sign in when it cannot read the stored login', async () => {
  const folder = newFolder()
  const fake = await signedIn(folder)
  // Without its keychain, the key of the stored login is gone. `finder()` makes a new, empty keychain.
  rmSync(`${folder}.keychain-db`)
  const app = await launch(folder, await oauthOf(fake))
  // `out` is only for a user who signed out. Here the login is gone, but the account is still the one of this folder.
  expect(await states(app.page)).toEqual(['ended'])
  await expect(app.page.getByRole('button', { name: 'Sign in with GitLab' })).toHaveCount(1)
  await expect(app.page.getByText('Your login on gitlab.com has ended.', { exact: true })).toBeVisible()
  await expect(app.page.getByRole('alert')).toHaveCount(0)
  await shot(app.page, 'login-unreadable.png')
})

test('Sign in from Finder: the start screen offers to sign in, and asks for no other program', async () => {
  // A fresh folder, without a login, and nothing on the short PATH that cairn could use.
  const app = await launch(newFolder(), await oauthOf(undefined))
  expect(await states(app.page)).toEqual(['out'])
  await expect(app.page.getByRole('button', { name: 'Sign in with GitLab' })).toBeVisible()
  await expect(app.page.locator('body')).not.toContainText(/glab|install/i)
  await shot(app.page, 'sign-in.png')
})

test('a second start with the same data folder stops, and the first stays. Another folder runs next to it', async () => {
  const folder = newFolder()
  const oauth = await oauthOf(undefined)
  const first = await launch(folder, oauth)
  const second = spawn(binary, ['--use-mock-keychain'], { stdio: 'ignore', env: finder(folder, oauth) })
  const code = await new Promise((done) => second.once('exit', done))
  expect(code).toBe(0)
  expect(first.child.exitCode).toBeNull()
  await expect(first.page.getByLabel('Link to a merge request')).toBeVisible()
  const other = await launch(newFolder(), oauth)
  expect(other.child.exitCode).toBeNull()
  expect(first.child.exitCode).toBeNull()
})
