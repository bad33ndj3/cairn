import { _electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const newFolder = () => mkdtempSync(join(tmpdir(), 'cairn-prototype-'))

export type Run = { app: ElectronApplication; page: Page }

/** Starts a new process. The folder is the only thing that survives. */
export async function start(folder: string, env: Record<string, string> = {}): Promise<Run> {
  const app = await _electron.launch({
    // No name can be resolved, so every outside request would fail.
    args: ['.', '--host-resolver-rules=MAP * ~NOTFOUND'],
    env: { ...(process.env as Record<string, string>), CAIRN_USER_DATA: folder, CAIRN_WINDOW: 'hidden', ...env },
  })
  const page = await app.firstWindow()
  return { app, page }
}

/** Addresses outside the app that something tried to load. */
export const outside = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__probe.outside as string[])
