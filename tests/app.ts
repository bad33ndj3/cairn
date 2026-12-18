import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import type { Fake } from './fake-gitlab'

export const newFolder = () => mkdtempSync(join(tmpdir(), 'cairn-app-'))
export type Run = { app: ElectronApplication; page: Page }
export const runs: Run[] = []
const samples = new Set<Fake>()
/** The tests can run on a packaged app (`CAIRN_MAC_INSPECT=1 npm run mac`) instead of on `electron .`. */
const packaged = process.env.CAIRN_APP
const appRoot = () => (packaged ? join(dirname(realpathSync(packaged)), '../Resources/app') : realpathSync('.'))

export async function picture(page: Page, name: string) {
  const info = test.info()
  const path = info.outputPath(name + '.png')
  await page.screenshot({ path, timeout: 5000 })
  const size = await page.evaluate(() => [innerWidth, innerHeight].join('x'))
  info.annotations.push({ type: 'window', description: `${relative(info.project.outputDir, path)} · ${size} · dark` })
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
    }
  }, { auto: true }],
})

/** Read-only. Refuse a stale build or a window, login or fake from another run. */
export async function doctor({ app, page }: Run, folder: string, fake: Fake | undefined, glab: string) {
  const source = execFileSync(process.execPath, ['--input-type=module', '-e', "import hash from './scripts/source.mjs'; process.stdout.write(hash)"], { encoding: 'utf8' })
  expect(readFileSync('out/source', 'utf8')).toBe(source)
  const state = await app.evaluate(({ app, BrowserWindow }) => ({
    pid: process.pid, path: app.getAppPath(), data: app.getPath('userData'), glab: process.env.CAIRN_GLAB,
    fake: process.env.CAIRN_FAKE, visible: BrowserWindow.getAllWindows().some((w) => w.isVisible()),
  }))
  expect(state).toEqual({ pid: app.process().pid, path: appRoot(), data: folder, glab, fake: fake?.folder ?? '', visible: false })
  if (fake) {
    expect(fake.state.mr.iid).toBe(12)
    if (glab !== '/nowhere/glab') accessSync(glab, constants.X_OK)
  }
  await expect(page.getByLabel('Link to a merge request')).toBeEditable()
}

/** Starts a new process, with an invented glab. The folder is the only thing that survives. */
export async function start(folder: string, fake: Fake | undefined, env: Record<string, string> = {}): Promise<Run> {
  if (fake) samples.add(fake)
  const glab = env.CAIRN_GLAB ?? join(import.meta.dirname, 'fake-glab.mjs')
  const app = await _electron.launch({
    executablePath: packaged,
    args: ['-r', join(import.meta.dirname, 'no-dialog.cjs'), ...(packaged ? [] : ['.']), '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain'],
    env: {
      // The size of a big Mac screen. The screen of a CI Mac is smaller and would give the narrow layout.
      CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '1000',
      PATH: process.env.PATH!, HOME: folder, TMPDIR: tmpdir(), CAIRN_CLIENT_ID: '', ...env,
      CAIRN_USER_DATA: folder, CAIRN_WINDOW: 'hidden', CAIRN_GLAB: glab, CAIRN_FAKE: fake?.folder ?? '',
    },
  })
  try {
    const run = { app, page: await app.firstWindow() }
    runs.push(run)
    await test.step('Check the build, window, profile and fake before driving', async () => {
      await doctor(run, folder, fake, glab).catch((error) => {
        throw new Error('Wrong window or stale build. Stop this test and repeat npm run test:app.', { cause: error })
      })
    })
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

async function checkNetwork(app: ElectronApplication) {
  expect(await outside(app)).toEqual([])
  expect(await app.evaluate(() => (globalThis as any).blocked)).toEqual([])
}

/** Check the first window too, before a test closes it to restart. */
export async function close(app: ElectronApplication) {
  await checkNetwork(app)
  await app.close()
}
