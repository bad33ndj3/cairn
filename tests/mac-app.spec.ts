import { chromium, expect, test, type Browser, type Page } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { newFolder, start } from './app'
import { createFake, link, type Fake } from './fake-gitlab'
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

/** The invented glab of the other tests, in a folder of its own. It needs node, and Finder gives no PATH that has node, so the full path is written in it. */
function fakeGlab(home: string) {
  mkdirSync(join(home, '.local/bin'), { recursive: true })
  const glab = join(home, '.local/bin/glab')
  writeFileSync(glab, `#!/bin/sh\nexec '${process.execPath}' '${join(import.meta.dirname, 'fake-glab.mjs')}' "$@"\n`)
  chmodSync(glab, 0o755)
  return glab
}
const newHome = () => mkdtempSync(join(tmpdir(), 'cairn-home-'))

const defined = (env: Record<string, string | undefined>) => Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined)) as Record<string, string>

/** Starts the packaged app with what Finder gives it: almost no environment and a short PATH. Then connects to its window. */
async function launch(folder: string, fake: Fake | undefined, { home = newHome(), env = {} as Record<string, string | undefined> } = {}): Promise<Packaged> {
  const started = performance.now()
  const child = spawn(binary, ['--remote-debugging-port=0', '--use-mock-keychain', '--host-resolver-rules=MAP * ~NOTFOUND'], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: defined({
      HOME: home,
      USER: userInfo().username,
      LOGNAME: userInfo().username,
      SHELL: '/bin/zsh',
      TMPDIR: tmpdir(),
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      CAIRN_USER_DATA: folder,
      CAIRN_WINDOW: 'hidden',
      CAIRN_CLIENT_ID: '',
      CAIRN_FAKE: fake?.folder ?? '',
      CAIRN_GLAB: fakeGlab(home),
      ...env,
    }),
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

test('starts with the environment of Finder and opens a merge request', async () => {
  const fake = createFake(sample, description)
  const folder = newFolder()
  const app = await launch(folder, fake)
  await shot(app.page, 'start.png')
  await open(app.page)
  await expect(app.page.getByTestId('conversation')).toContainText('Please read the spec first')
  const opened = performance.now() - app.started
  await app.page.locator('.file', { hasText: 'proposal.md' }).click()
  await app.page.locator('.doc .row').first().waitFor()
  await shot(app.page, 'merge-request.png')
  expect(fake.writes()).toEqual([])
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
  await before.page.locator('.file', { hasText: 'retry.ts' }).click()
  await before.page.locator('[data-column-number="1"]').first().click()
  await before.page.keyboard.type('Why 8, and not 5?')
  await before.page.getByRole('button', { name: 'Add to review', exact: true }).click()
  await expect(before.page.locator('main .pending', { hasText: 'Why 8' })).toBeVisible()
  await before.app.close()

  // The second run is the packaged app, with the same folder and no GitLab at all.
  const app = await launch(folder, undefined)
  await app.page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(app.page.getByRole('alert')).toContainText('You read the version of')
  await expect(app.page.getByRole('button', { name: /Finish review · 1/ })).toBeVisible()
  await app.page.locator('.file', { hasText: 'retry.ts' }).click()
  await expect(app.page.locator('main .pending', { hasText: 'Why 8, and not 5?' })).toBeVisible()
  await shot(app.page, 'data-kept.png')
})

test('says what is wrong when glab is missing', async () => {
  const fake = createFake(sample, description)
  const lost = await launch(newFolder(), fake, { env: { CAIRN_GLAB: '/nowhere/glab' } })
  await open(lost.page)
  await expect(lost.page.getByRole('alert')).toContainText('cannot find it')
  await expect(lost.page.getByRole('alert')).toContainText('brew install glab')
  await shot(lost.page, 'no-glab.png')
})

test('finds glab in a usual folder when the PATH is short', async () => {
  // Where cairn looks before the home folder. With glab there, the real glab runs, and it cannot reach the invented GitLab.
  const real = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'].some((folder) => existsSync(join(folder, 'glab')))
  const home = newHome()
  fakeGlab(home)
  const app = await launch(newFolder(), createFake(sample, description), { home, env: { CAIRN_GLAB: undefined } })
  await open(app.page)
  if (real) await expect(app.page.getByRole('alert')).toContainText('GitLab did not answer')
  else await expect(app.page.getByTestId('conversation')).toBeVisible()
  await expect(app.page.getByRole('alert')).not.toContainText('cannot find')
})

test('login on gitlab.com does not use glab', async () => {
  // The normal client id, and a glab that does not exist.
  const normal = await launch(newFolder(), undefined, { env: { CAIRN_CLIENT_ID: undefined, CAIRN_GLAB: '/nowhere/glab' } })
  expect(await normal.page.evaluate(() => (window as any).cairn.login())).toEqual({ ok: true, value: 'out' })
  await expect(normal.page.getByRole('button', { name: 'Sign in with GitLab' })).toBeVisible()
  await shot(normal.page, 'sign-in.png')
})

test('a second start with the same data folder stops, and the first stays. Another folder runs next to it', async () => {
  const folder = newFolder()
  const first = await launch(folder, undefined)
  const second = spawn(binary, ['--use-mock-keychain'], { stdio: 'ignore', env: { PATH: '/usr/bin:/bin', HOME: newHome(), CAIRN_USER_DATA: folder, CAIRN_WINDOW: 'hidden', CAIRN_CLIENT_ID: '' } })
  const code = await new Promise((done) => second.once('exit', done))
  expect(code).toBe(0)
  expect(first.child.exitCode).toBeNull()
  await expect(first.page.getByLabel('Link to a merge request')).toBeVisible()
  const other = await launch(newFolder(), undefined)
  expect(other.child.exitCode).toBeNull()
  expect(first.child.exitCode).toBeNull()
})
