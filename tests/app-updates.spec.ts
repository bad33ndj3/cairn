import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { releasePage } from '../src/shared/updates'
import { checkNetwork, close, newFolder, picture, start, test, updateRequests, openFile } from './app'
import { createFake, link, type Files } from './fake-gitlab'
import { createFakeFeed, higher, lower, running, type FakeFeed } from './fake-feed'
import { makeApp } from './update-app'

// The updater runs only on a Mac: it needs ditto, codesign and plutil.
test.skip(process.platform !== 'darwin', 'cairn updates itself only on macOS')

const files: Files = { 'src/worker.ts': { old: 'const tries = 1\n', new: 'const tries = 8\n' } }
const feeds: FakeFeed[] = []
test.afterEach(async () => {
  await Promise.all(feeds.splice(0).map((feed) => feed.close()))
})
const newFeed = async () => {
  const feed = await createFakeFeed()
  feeds.push(feed)
  return feed
}

/** The running version as a tiny app in a folder that plays /Applications. */
const installed = (at: string) => makeApp(join(at + '-Applications'), running)
const versionOf = (app: string) => execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
const quarantined = (path: string) => execFileSync('/usr/bin/xattr', ['-r', path], { encoding: 'utf8' }).includes('com.apple.quarantine')

type Options = { feed?: FakeFeed | string; target?: string; first?: number; gitlab?: ReturnType<typeof createFake> }
const launch = (at: string, { feed, target, first, gitlab }: Options) =>
  start(at, gitlab, {
    ...(feed ? { CAIRN_TEST_FEED: typeof feed === 'string' ? feed : feed.feed } : {}),
    ...(target ? { CAIRN_TEST_TARGET: target } : {}),
    // Without it, the first check waits a minute, as in the app.
    ...(first !== undefined ? { CAIRN_TEST_FIRST_CHECK: String(first) } : {}),
  })

const line = (page: Page) => page.getByRole('status', { name: 'Updates' })
const state = (page: Page) => page.evaluate(async () => (await (window as any).cairn.updates()).value)
/** "Check for Updates…" in the app menu, as the user chooses it. */
const checkForUpdates = (app: ElectronApplication) => app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('check-for-updates')!.click())
/** Clicks "Restart now" and waits until cairn has ended. The network is checked first: the window is gone after. */
const restartNow = async (app: ElectronApplication, page: Page) => {
  await checkNetwork(app)
  const ended = new Promise((done) => app.process().once('exit', done))
  await line(page).getByRole('button', { name: 'Restart now' }).click({ noWaitAfter: true })
  await ended
}
const readyText = `cairn ${higher} is ready. It starts the next time you open cairn.`

test.describe('Look for a new version quietly', () => {
  test('Newer version exists: it downloads in the background, shows nothing, and then says once that it is ready', async () => {
    const feed = await newFeed()
    const at = newFolder()
    feed.publish(higher, { hold: true })
    const { app, page } = await launch(at, { feed, target: installed(at), first: 0 })
    await expect.poll(() => feed.paths().length).toBe(2)
    // The zip waits on the server: the download is going on, and the user sees nothing.
    await expect.poll(() => state(page)).toEqual({ state: { kind: 'downloading', version: higher }, asked: false })
    await expect(line(page)).toBeHidden()
    feed.letGo()
    await expect(line(page)).toContainText(readyText)
    await expect(line(page).getByRole('button', { name: 'Restart now' })).toBeVisible()
    // In the data folder of cairn, and without the quarantine mark that a browser gives.
    const unpacked = join(at, 'update', higher, 'cairn.app')
    expect(versionOf(unpacked)).toBe(higher)
    expect(quarantined(unpacked)).toBe(false)
    // The line stays until the user closes it.
    await page.waitForTimeout(1000)
    await expect(line(page)).toBeVisible()
    await line(page).getByRole('button', { name: 'Close' }).click()
    await expect(line(page)).toBeHidden()
    expect(await updateRequests(app)).toEqual([feed.feed, feed.url + feed.paths()[1]])
  })

  test('A check in the background does not hide what the user asked to see', async () => {
    const feed = await newFeed()
    const at = newFolder()
    feed.publish(higher, { hold: true })
    const { app, page } = await launch(at, { feed, target: installed(at), first: 2000 })
    await checkForUpdates(app)
    await expect(line(page)).toContainText(`Downloading cairn ${higher}…`)
    // The first check of the timer comes during the download.
    await page.waitForTimeout(2500)
    await expect(line(page)).toContainText(`Downloading cairn ${higher}…`)
    expect(await state(page)).toEqual({ state: { kind: 'downloading', version: higher }, asked: true })
    feed.letGo()
    await expect(line(page)).toContainText(readyText)
  })

  test('Already the newest: nothing downloads and nothing shows; "Check for Updates…" says it is up to date, and that goes away', async () => {
    const feed = await newFeed()
    const at = newFolder()
    feed.publish(running)
    const { app, page } = await launch(at, { feed, target: installed(at), first: 0 })
    await expect.poll(() => state(page)).toEqual({ state: { kind: 'up-to-date', version: running }, asked: false })
    await expect(line(page)).toBeHidden()
    feed.publish(lower)
    await checkForUpdates(app)
    await expect(line(page)).toHaveText(`cairn ${running} is up to date.`)
    await expect(line(page)).toBeHidden({ timeout: 10_000 })
    expect(feed.paths().filter((p) => p.endsWith('.zip'))).toEqual([])
    expect(existsSync(join(at, 'update'))).toBe(false)
  })

  test('Feed missing or broken: nothing downloads, and only "Check for Updates…" says it, with the release page', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const { app, page } = await launch(at, { feed, target: installed(at), first: 0 })
    await expect.poll(() => state(page)).toEqual({ state: { kind: 'failed', when: 'check' }, asked: false })
    await expect(line(page)).toBeHidden()
    const broken = [
      'not json',
      { version: higher },
      // A zip outside the releases of the project.
      { version: higher, url: `${feed.url}/someone/else/releases/download/v${higher}/cairn.zip`, sha256: 'a'.repeat(64), size: 10 },
    ]
    for (const json of broken) {
      feed.serve(json)
      await checkForUpdates(app)
      await expect(line(page)).toContainText('cairn could not look for updates.')
      await expect.poll(() => state(page)).toEqual({ state: { kind: 'failed', when: 'check' }, asked: true })
    }
    expect(feed.paths().filter((p) => !p.endsWith('.json'))).toEqual([])
    // Could not check: the link opens the release page in the browser.
    await app.evaluate(({ shell }) => {
      ;(globalThis as any).__opened = []
      shell.openExternal = async (url: string) => void (globalThis as any).__opened.push(url)
    })
    await line(page).getByRole('button', { name: 'Release page' }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).__opened)).toEqual([releasePage])
  })

  test('No connection: cairn shows nothing, and the window keeps working', async () => {
    const feed = await newFeed()
    const address = feed.feed
    await feed.close()
    const at = newFolder()
    const { app, page } = await launch(at, { feed: address, target: installed(at), first: 0 })
    await expect.poll(() => state(page)).toEqual({ state: { kind: 'failed', when: 'check' }, asked: false })
    await expect(line(page)).toBeHidden()
    await page.getByLabel('Link to a merge request').fill('typed while offline')
    await checkForUpdates(app)
    await expect(line(page)).toContainText('cairn could not look for updates.')
    await expect(page.getByLabel('Link to a merge request')).toHaveValue('typed while offline')
  })
})

test.describe('Install only an intact release', () => {
  const failsToInstall = async (page: Page, app: ElectronApplication, at: string, target: string) => {
    await checkForUpdates(app)
    // The line may still show the last round. Wait for this check to end first.
    await expect.poll(() => state(page)).toEqual({ state: { kind: 'failed', when: 'install' }, asked: true })
    await expect(line(page)).toContainText('cairn could not install the update.')
    await expect(line(page).getByRole('button', { name: 'Release page' })).toBeVisible()
    expect(existsSync(join(at, 'update'))).toBe(false)
    expect(versionOf(target)).toBe(running)
  }

  test('Wrong checksum, wrong size, or a download that stops halfway: nothing is installed, and the next check downloads again', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    const { app, page } = await launch(at, { feed, target })
    feed.publish(higher, { sha256: 'b'.repeat(64) })
    await failsToInstall(page, app, at, target)
    const path = feed.publish(higher, { cut: true })
    await failsToInstall(page, app, at, target)
    // One download for each check: the broken one is not used again.
    expect(feed.paths().filter((p) => p === path)).toHaveLength(2)
    feed.publish(higher)
    await checkForUpdates(app)
    await expect(line(page)).toContainText(readyText)
  })

  test('Damaged or other app: a broken signature, another identifier or another version is not installed', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    const { app, page } = await launch(at, { feed, target })
    for (const fault of [{ damaged: true }, { id: 'app.other' }, { appVersion: lower }]) {
      feed.publish(higher, fault)
      await failsToInstall(page, app, at, target)
    }
  })
})

test.describe('Update only from Applications, and only a release build', () => {
  test('Not in Applications: no request, and "Check for Updates…" says to move cairn', async () => {
    const feed = await newFeed()
    feed.publish(higher)
    // No test target: the target is the running app, and `electron .` does not run from /Applications.
    const { app, page } = await launch(newFolder(), { feed, first: 0 })
    await checkForUpdates(app)
    await expect(line(page)).toContainText('Move cairn to Applications to get updates.')
    await expect(line(page).getByRole('button', { name: 'Release page' })).toBeVisible()
    expect(await state(page)).toEqual({ state: { kind: 'off', why: 'elsewhere' }, asked: true })
    expect(feed.paths()).toEqual([])
    expect(await updateRequests(app)).toEqual([])
  })

  test('Cannot write to Applications: no download, and "Check for Updates…" says so', async () => {
    const feed = await newFeed()
    feed.publish(higher)
    const at = newFolder()
    const target = installed(at)
    chmodSync(join(target, '..'), 0o555)
    try {
      const { app, page } = await launch(at, { feed, target, first: 0 })
      await checkForUpdates(app)
      await expect(line(page)).toContainText('cairn cannot update itself in Applications.')
      expect(feed.paths()).toEqual([])
    } finally {
      chmodSync(join(target, '..'), 0o755)
    }
  })

  test('Build from a checkout: no request for updates, and "Check for Updates…" says this build gets none', async () => {
    const { app, page } = await launch(newFolder(), {})
    await checkForUpdates(app)
    await expect(line(page)).toContainText('This build of cairn gets no updates.')
    await expect(line(page).getByRole('button', { name: 'Release page' })).toBeVisible()
    expect(await updateRequests(app)).toEqual([])
  })
})

test.describe('Own updater replaces the app when cairn quits', () => {
  const swapResult = (at: string) => {
    const path = join(at, 'update-swap')
    return existsSync(path) ? readFileSync(path, 'utf8').trim() : ''
  }
  const openCommand = (at: string) => {
    const path = join(at, 'update-swap.open')
    return existsSync(path) ? readFileSync(path, 'utf8').trim() : ''
  }

  test('Restart now: the review does not move, the new app takes the place of the old one, and the typed text is still there', async () => {
    const gitlab = createFake(files)
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    feed.publish(higher, { hold: true })
    const { app, page } = await launch(at, { feed, target, first: 0, gitlab })
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await openFile(page, 'worker.ts')
    await page.locator('[data-additions] [data-column-number="1"], [data-unified] [data-column-number="1"]:not([data-line-type="change-deletion"])').click()
    await page.keyboard.type('Half a sen')
    const field = page.getByRole('textbox')
    await expect(field).toHaveValue('Half a sen')
    const place = await page.locator('.code-notes').first().boundingBox()
    feed.letGo()
    await expect(line(page)).toContainText(readyText)
    // No dialog (the test process stops on one), the focus stays in the text, and the review did not move.
    await expect(field).toBeFocused()
    expect(await page.locator('.code-notes').first().boundingBox()).toEqual(place)
    await picture(page, 'update-ready')
    // What leaves the computer: the feed and the zip, without a token, a cookie or a word of GitLab.
    expect(feed.paths()).toEqual([feed.feed.slice(feed.url.length), expect.stringMatching(new RegExp(`/invented/cairn/releases/download/v${higher}/`))])
    for (const { headers } of feed.asked) {
      expect(Object.keys(headers).filter((name) => /authorization|cookie|token|private/i.test(name))).toEqual([])
      expect(JSON.stringify(headers)).not.toMatch(/gitlab|merge_requests|Half a sen/i)
      expect(headers['user-agent']).toBe('cairn')
    }
    await restartNow(app, page)
    await expect.poll(() => swapResult(at), { timeout: 30_000 }).toBe('swapped')
    expect(openCommand(at)).toBe(`/usr/bin/open ${target}`)
    expect(versionOf(target)).toBe(higher)
    expect(existsSync(target + '.old')).toBe(false)
    expect(quarantined(target)).toBe(false)
    // cairn again, on the same data folder: the text waits at its line.
    const again = await launch(at, { gitlab })
    await again.page.getByLabel('Link to a merge request').fill(link)
    await again.page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(again.page.getByRole('textbox')).toHaveValue('Half a sen')
  })

  test('Next start: a normal quit puts the new version in place, and does not open cairn again', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    feed.publish(higher)
    const { app, page } = await launch(at, { feed, target, first: 0 })
    await expect(line(page)).toContainText(readyText)
    await close(app)
    await expect.poll(() => swapResult(at), { timeout: 30_000 }).toBe('swapped')
    expect(openCommand(at)).toBe('')
    expect(versionOf(target)).toBe(higher)
    expect(readdirSync(join(target, '..'))).toEqual(['cairn.app'])
  })

  test('Swap fails: the old version stays and opens as normal, and the next start tries again', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    feed.publish(higher)
    const first = await launch(at, { feed, target, first: 0 })
    await expect(line(first.page)).toContainText(readyText)
    // Now the folder of the app may not change anymore.
    chmodSync(join(target, '..'), 0o555)
    try {
      await restartNow(first.app, first.page)
      await expect.poll(() => swapResult(at), { timeout: 30_000 }).toBe('failed')
    } finally {
      chmodSync(join(target, '..'), 0o755)
    }
    expect(openCommand(at)).toBe(`/usr/bin/open ${target}`)
    expect(versionOf(target)).toBe(running)
    expect(readdirSync(join(target, '..'))).toEqual(['cairn.app'])
    const { app, page } = await launch(at, { feed, target })
    expect(existsSync(join(at, 'update'))).toBe(false)
    await checkForUpdates(app)
    await expect(line(page)).toContainText(readyText)
  })

  test('Swap keeps failing: no third download, and the line gives the release page', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    feed.publish(higher)
    for (const times of [1, 2]) {
      const { app, page } = await launch(at, { feed, target, first: 0 })
      await expect(line(page)).toContainText(readyText)
      rmSync(join(at, 'update-swap'), { force: true })
      chmodSync(join(target, '..'), 0o555)
      try {
        await close(app)
        await expect.poll(() => swapResult(at), { timeout: 30_000 }).toBe('failed')
      } finally {
        chmodSync(join(target, '..'), 0o755)
      }
      expect(JSON.parse(readFileSync(join(at, 'update-tried'), 'utf8'))).toEqual({ version: higher, times })
    }
    const { app, page } = await launch(at, { feed, target, first: 0 })
    await expect(line(page)).toContainText(`cairn ${higher} could not be installed. Download it from the release page.`)
    await expect(line(page).getByRole('button', { name: 'Release page' })).toBeVisible()
    expect(existsSync(join(at, 'update'))).toBe(false)
    // The user can still try it again.
    await checkForUpdates(app)
    await expect(line(page)).toContainText(readyText)
  })

  test('Swap fails after the old app moved: the script puts the old app back', async () => {
    const feed = await newFeed()
    const at = newFolder()
    const target = installed(at)
    feed.publish(higher)
    const { app, page } = await launch(at, { feed, target, first: 0 })
    await expect(line(page)).toContainText(readyText)
    // The new app is gone: the old one moves aside, the second step fails, and the old one must come back.
    rmSync(join(at, 'update', higher, 'cairn.app'), { recursive: true })
    await restartNow(app, page)
    await expect.poll(() => swapResult(at), { timeout: 30_000 }).toBe('failed')
    expect(versionOf(target)).toBe(running)
    expect(readdirSync(join(target, '..'))).toEqual(['cairn.app'])
    expect(openCommand(at)).toBe(`/usr/bin/open ${target}`)
  })
})
