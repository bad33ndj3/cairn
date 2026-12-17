import { _electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Fake } from './fake-gitlab'

export const newFolder = () => mkdtempSync(join(tmpdir(), 'cairn-app-'))
export type Run = { app: ElectronApplication; page: Page }

/** Starts a new process, with an invented glab. The folder is the only thing that survives. */
export async function start(folder: string, fake: Fake | undefined, env: Record<string, string> = {}): Promise<Run> {
  // With CAIRN_APP, the tests run on a packaged app (`CAIRN_MAC_INSPECT=1 npm run mac`) instead of on `electron .`.
  const packaged = process.env.CAIRN_APP
  const app = await _electron.launch({
    executablePath: packaged,
    // The keychain of the user stays out of it. No name can be resolved, so every outside request would fail.
    args: ['-r', join(import.meta.dirname, 'no-dialog.cjs'), ...(packaged ? [] : ['.']), '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain'],
    env: {
      ...(process.env as Record<string, string>),
      CAIRN_USER_DATA: folder,
      CAIRN_WINDOW: 'hidden',
      CAIRN_GLAB: join(import.meta.dirname, 'fake-glab.mjs'),
      CAIRN_FAKE: fake?.folder ?? '',
      // Without a client id, glab does everything.
      CAIRN_CLIENT_ID: '',
      ...env,
    },
  })
  return { app, page: await app.firstWindow() }
}

/** Addresses outside the app that a screen tried to load. */
export const outside = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__outside as string[])
