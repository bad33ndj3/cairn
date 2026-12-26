import { _electron, expect, test as base, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import type { Fake } from './fake-gitlab'
import { createFakeOAuth, testClient, type FakeOAuth } from './fake-oauth'
import { testKeychain } from './keychain'

export const newFolder = () => mkdtempSync(join(tmpdir(), 'cairn-app-'))
export type Run = { app: ElectronApplication; page: Page; oauth: FakeOAuth }
export const runs: Run[] = []
const samples = new Set<Fake>()
/** One sign-in server per fake GitLab, for the whole test. A stored login names its address, so a restart must find the same one. */
const servers = new Map<Fake | undefined, FakeOAuth>()
/** The main process uses Node's fetch, which ignores `--host-resolver-rules`. Only this address keeps a test away from the real gitlab.com. */
const loopback = /^http:\/\/127\.0\.0\.1:\d+$/
/**
 * The updater uses Chromium's fetch in its own session, which passes neither the guard in `no-dialog.cjs` nor the filter of the window.
 * The resolver rules let it reach only 127.0.0.1, and every test checks the addresses it asked for.
 */
const updateAddress = /^http:\/\/127\.0\.0\.1:\d+\//
/** The tests can run on a packaged app (`CAIRN_MAC_INSPECT=1 npm run mac`) instead of on `electron .`. */
const packaged = process.env.CAIRN_APP
const linux = process.platform === 'linux'
const appRoot = () => (packaged ? join(dirname(realpathSync(packaged)), '../Resources/app') : realpathSync('.'))

export async function picture(page: Page, name: string) {
  const info = test.info()
  const path = info.outputPath(name + '.png')
  await page.screenshot({ path, timeout: 5000 })
  const size = await page.evaluate(() => [innerWidth, innerHeight].join('x'))
  info.annotations.push({ type: 'window', description: `${relative(info.project.outputDir, path)} · ${size} · oled` })
}

/** The file list stands beside a file, so from another page this opens the first file. A narrow window hides the list until the user asks for it. */
export async function toFiles(page: Page) {
  if (await page.locator('.rail').count()) return
  const tab = page.locator('.files-tab')
  if ((await tab.getAttribute('aria-current')) !== 'page') await tab.click()
  await page.locator('.rail, .show-files').first().waitFor()
  if (await page.locator('.show-files').count()) await page.locator('.show-files').click()
  await page.locator('.rail').waitFor()
}
/** Opens a file from the list, by a part of its row. */
export async function openFile(page: Page, name: string) {
  await toFiles(page)
  await page.locator('.rail .file', { hasText: name }).click()
}

// A test can close a window early to restart. Always capture and close any others, even on failure.
export const test = base.extend<{ windows: void }>({
  windows: [async ({}, use) => {
    await use()
    const owned = runs.splice(0)
    try {
      for (const [i, { app, page }] of owned.entries()) {
        if (page.isClosed()) continue
        await picture(page, `after-${i}`)
        await checkNetwork(app)
      }
      for (const sample of samples) {
        const path = join(sample.folder, 'missing')
        if (existsSync(path)) throw new Error(`Missing fake reply in ${test.info().title}: ${readFileSync(path, 'utf8')}`)
      }
    } finally {
      samples.clear()
      await Promise.all(owned.map(({ app }) => app.close().catch(() => {})))
      const open = [...servers.values()]
      servers.clear()
      await Promise.all(open.map((server) => server.close()))
    }
  }, { auto: true }],
})

/** The local sign-in server of this fake GitLab. A test ends or expires the login there. */
export async function oauthOf(fake: Fake | undefined) {
  let server = servers.get(fake)
  if (!server) servers.set(fake, (server = await createFakeOAuth(fake?.folder)))
  if (!loopback.test(server.url)) throw new Error('The fake sign-in server must be on 127.0.0.1')
  return server
}

/** Read-only. Refuse a stale build or a window, login or fake from another run. */
export async function doctor({ app, page, oauth }: Run, folder: string, fake: Fake | undefined, visible = false) {
  const source = execFileSync(process.execPath, ['--input-type=module', '-e', "import hash from './scripts/source.mjs'; process.stdout.write(hash)"], { encoding: 'utf8' })
  expect(readFileSync('out/source', 'utf8')).toBe(source)
  // A shown window comes on the screen a moment after it is made.
  if (visible) await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible()))).toBe(true)
  const state = await app.evaluate(({ app, BrowserWindow }) => ({
    pid: process.pid, path: app.getAppPath(), data: app.getPath('userData'), glab: 'CAIRN_GLAB' in process.env,
    server: process.env.CAIRN_OAUTH_SERVER ?? '', client: process.env.CAIRN_CLIENT_ID ?? '',
    fake: process.env.CAIRN_FAKE, visible: BrowserWindow.getAllWindows().some((w) => w.isVisible()),
  }))
  expect(state).toEqual({ pid: app.process().pid, path: appRoot(), data: folder, glab: false, server: oauth.url, client: testClient, fake: fake?.folder ?? '', visible })
  expect(state.server).toMatch(loopback)
  if (fake) expect(fake.state.mr.iid).toBe(12)
  await expect(page.getByLabel('Link to a merge request')).toBeEditable()
}

/**
 * Signs in as a user does, with the browser replaced: cairn's own login, PKCE and loopback callback, against the local fake.
 * The button is the one on the start screen, unless a test passes another "Sign in with GitLab".
 */
export async function signIn({ app, page, oauth }: Run, button: Locator = page.getByRole('button', { name: 'Sign in with GitLab' })) {
  await app.evaluate(({ shell }) => {
    const self = globalThis as any
    self.__signIn = { open: shell.openExternal, asked: [] }
    shell.openExternal = async (url: string) => void self.__signIn.asked.push(url)
  })
  try {
    await button.click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).__signIn.asked.length)).toBe(1)
    const url = new URL(await app.evaluate(() => (globalThis as any).__signIn.asked[0] as string))
    // Never a real browser, and never another server.
    if (url.origin !== oauth.url || url.pathname !== '/oauth/authorize') throw new Error(`The sign-in went to ${url.origin}${url.pathname}, not to the local fake`)
    expect(await (await fetch(url)).text()).toContain('You are signed in')
  } finally {
    await app.evaluate(({ shell }) => {
      const self = globalThis as any
      shell.openExternal = self.__signIn.open
      delete self.__signIn
    })
  }
}

/** What the app says of the login of each account. */
export const states = (page: Page): Promise<string[]> => page.evaluate(async () => (await (window as any).cairn.accounts()).value.map((a: { state: string }) => a.state))

/** Signs out as a user does: on Settings, in the row of the account. From a merge request, go back to the list first. */
export async function signOut(page: Page, user = 'robin') {
  await page.locator('.band').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('group', { name: `@${user}`, exact: true }).getByRole('button', { name: 'Sign out' }).click()
}

/** How a test starts the app: only its own folder, the fake GitLab and the sign-in server of this computer. */
export function launchOptions(folder: string, fake: Fake | undefined, oauth: FakeOAuth, env: Record<string, string> = {}, { shown = false, keepLogin = true, answers }: { shown?: boolean; keepLogin?: boolean; answers?: string[] } = {}) {
  // The key of the login goes to a keychain of this folder, never to the login keychain. A test may name another one, and it always exists:
  // a missing keychain makes macOS show a dialog.
  const keychain: Record<string, string> = process.platform === 'darwin' ? { CAIRN_KEYCHAIN: testKeychain(env.CAIRN_KEYCHAIN ?? `${folder}.keychain-db`)! } : {}
  return {
    executablePath: packaged,
    args: ['-r', join(import.meta.dirname, 'no-dialog.cjs'), ...(keepLogin ? ['-r', join(import.meta.dirname, 'keep-login.cjs')] : []), ...(answers ? ['-r', join(import.meta.dirname, 'answer-dialog.cjs')] : []), ...(packaged ? [] : ['.']), '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--use-mock-keychain',
      // Linux draws on Chromium's headless platform: no screen is needed and nobody can see a window.
      ...(linux ? ['--ozone-platform=headless'] : [])],
    env: {
      // The size of a big Mac screen. The screen of a CI Mac is smaller and would give the narrow layout.
      CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '1000',
      PATH: process.env.PATH!, HOME: folder, TMPDIR: tmpdir(), ...env, ...keychain,
      CAIRN_USER_DATA: folder, CAIRN_WINDOW: shown ? 'inactive' : 'hidden', CAIRN_FAKE: fake?.folder ?? '',
      CAIRN_CLIENT_ID: testClient, CAIRN_OAUTH_SERVER: oauth.url, ...(answers && { CAIRN_ANSWERS: JSON.stringify(answers) }),
    },
  }
}

/**
 * Starts a new process. The folder is the only thing that survives. It signs in with cairn's own login on the fake of this test,
 * unless the folder already holds a login, or `signedOut` is set. `shown`: a window on the screen, without the focus, to measure frames.
 * The login stays after a restart, also on a Linux computer without a key store (keep-login.cjs stores it as plain text there).
 * `keepLogin: false`: for a test about the real storing of the login.
 * `answers`: the buttons that the test chooses when the stored file does not open.
 */
export async function start(folder: string, fake: Fake | undefined, env: Record<string, string> = {}, { signedOut = false, shown = false, keepLogin = true, answers }: { signedOut?: boolean; shown?: boolean; keepLogin?: boolean; answers?: string[] } = {}): Promise<Run> {
  for (const name of ['CAIRN_CLIENT_ID', 'CAIRN_OAUTH_SERVER']) if (name in env) throw new Error(`start() sets ${name} itself`)
  // The app does not read it anymore. A test that sets it still thinks glab matters.
  if ('CAIRN_GLAB' in env) throw new Error('cairn does not use glab')
  if (fake) samples.add(fake)
  const oauth = await oauthOf(fake)
  const app = await _electron.launch(launchOptions(folder, fake, oauth, env, { shown, keepLogin, answers }))
  try {
    const run = { app, page: await app.firstWindow(), oauth }
    runs.push(run)
    await test.step('Check the build, window, profile and fake before driving', async () => {
      await doctor(run, folder, fake, shown).catch((error) => {
        throw new Error('Wrong window or stale build. Stop this test and repeat npm run test:app.', { cause: error })
      })
    })
    // Chromium never draws a hidden window on Linux, and then gives its page one frame per second. Every scroll and focus comes a second late.
    // macOS does draw it, at 60 per second. On the headless platform a shown window is as invisible as a hidden one.
    if (linux) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].showInactive())
    // Without a fake GitLab there is nothing to sign in to.
    if (fake && !signedOut && (await states(run.page)).every((state) => state === 'out')) {
      await test.step('Sign in with cairn on the fake GitLab', async () => {
        await signIn(run)
        await expect(run.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
        // Show the start screen as after a restart with a stored login: the focus is in the link field, not on a gone button.
        await run.page.reload()
        await expect(run.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
        await expect(run.page.getByLabel('Link to a merge request')).toBeFocused()
      })
    }
    // A small screen, like the one on a CI Mac, must not make the window narrower than the test asks.
    expect(await run.page.evaluate(() => innerWidth), 'window width').toBe(Number(env.CAIRN_WIDTH ?? 1440))
    await picture(run.page, `before-${runs.length - 1}`)
    return run
  } catch (error) {
    await app.close().catch(() => {})
    throw error
  }
}

/** Addresses outside the app that a screen tried to load. */
export const outside = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__outside as string[])

export async function checkNetwork(app: ElectronApplication) {
  expect(await outside(app)).toEqual([])
  expect(await app.evaluate(() => (globalThis as any).blocked)).toEqual([])
  expect((await updateRequests(app)).filter((url) => !updateAddress.test(url))).toEqual([])
}

/** Every address the updater asked for. */
export const updateRequests = (app: ElectronApplication) => app.evaluate(() => ((globalThis as any).__updateRequests ?? []) as string[])

/** Check the first window too, before a test closes it to restart. */
export async function close(app: ElectronApplication) {
  await checkNetwork(app)
  await app.close()
}

/** Keeps the diff library away until `release`. It loads by itself soon after a review opens, so only this shows what waits for it. */
export async function holdDiffLibrary(app: ElectronApplication) {
  // Playwright cannot hold a `cairn:` address. The filter of the app itself is `onBeforeRequest`, and that one stays.
  await app.evaluate(({ session }) => {
    const held: (() => void)[] = []
    const hold = ((globalThis as any).__library = { asked: false, open: false, held })
    session.defaultSession.webRequest.onBeforeSendHeaders((details, done) => {
      if (hold.open || !/\/CodeFile-[^/]*\.js$/.test(details.url)) return done({})
      hold.asked = true
      held.push(() => done({}))
    })
  })
  return {
    asked: () => app.evaluate(() => (globalThis as any).__library.asked as boolean),
    release: () => app.evaluate(() => {
      const hold = (globalThis as any).__library
      hold.open = true
      for (const go of hold.held.splice(0)) go()
    }),
  }
}
